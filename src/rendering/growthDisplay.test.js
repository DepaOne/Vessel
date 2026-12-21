/** @jest-environment node */
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { examples, growthDesign } from '../testFixtures/ordered/growthProfiles';
import { createEditorModel } from '../utils/editableProfile';
import { exteriorBounds, sampleExteriorEditor } from '../utils/orderedExternalProfile';
import { identifyEditor } from '../utils/wareDocument';
import { displayRings, prepareDisplay, validateDisplay } from './displayPreparation';

beforeAll(installTestGrowth);

function prepared(geometry, mode, quality = 'full') {
  const spec = { mode, roughness: 0, quality };
  const p = prepareDisplay(geometry, spec);
  expect(p.ok).toBe(true);
  expect(validateDisplay(p, spec, geometry.physicalMeasurements)).toBe(true);
  return p;
}

// Measure the actual line endpoints sent to LineSegments. The standing
// plane and mesh centre can both move when the axis descends below the foot.
function baseSpokes({ edges, position }) {
  const spokes = [];
  for (let i = 0; i < edges.length; i += 6) {
    const a = !edges[i] && !edges[i + 2] ? i : i + 3;
    if (edges[a] || edges[a + 2] || edges[a + 1] !== position[1]) continue;
    const b = a === i ? i + 3 : i;
    spokes.push(edges[a + 1] - edges[b + 1]);
  }
  return spokes;
}

test.each([[105.11, 118.57, .1], [105.11, 118.57, 3], [60, 64, .1], [60, 64, 3]])(
  'base centre edits remain visible at %s × %s mm, thickness %s mm', (h, d, thickness) => {
    const design = growthDesign('cylinder', thickness);
    const saved = d === 64 ? design.profile.editor : null;
    const editor = identifyEditor(createEditorModel(null, saved, h, d, true, true, saved?.sectionKind));
    let previousBrim = Infinity;
    for (const rise of [-11, -6, -1, -.5, -.1, 0, .1, .5, 1, 6, 11]) {
      editor.anchors[0].y = h - rise;
      const { height, diameter } = exteriorBounds(sampleExteriorEditor(editor.anchors));
      const geometry = deriveDesignGeometry({ ...design, profile: { ...design.profile, editor },
        dimensions: { ...design.dimensions, height, diameter } });
      const { material, capacity } = geometry.physicalMeasurements;
      expect(material.height).toBeCloseTo(h - Math.min(rise, 0), 10);
      expect(material.diameter).toBe(d);
      expect(capacity.brimMl).toBeLessThan(previousBrim);
      previousBrim = capacity.brimMl;
      for (const quality of ['preview', 'full']) {
        const p = prepared(geometry, 'wireframe', quality);
        expect(p.profile[1] - p.profile[3]).toBeCloseTo(rise, 10);
        const delta = p.position[1] - p.position[4];
        expect(delta).toBeCloseTo(rise, 4);
        expect(baseSpokes(p)).toEqual(Array(p.sectors).fill(delta));
      }
      const technical = prepared(geometry, 'technical');
      expect(technical.position[1] - technical.position[4]).toBeCloseTo(rise, 4);
      expect(baseSpokes(technical)).toEqual([]);
    }
  });

test.each(examples.map(({ id }) => id))('%s shares exact traversal across section and surface', id => {
  const geometry = deriveDesignGeometry(growthDesign(id));
  expect(geometry.construction).toBe('growth');
  const section = prepared(geometry, 'section');
  const surface = prepared(geometry, 'surface');
  expect(surface.profile).toEqual(section.profile);
  expect(surface.rings).toEqual(section.rings);
  expect(surface.measurements).toEqual(section.measurements);
  expect(surface.fillLine).toBeNull();
});

test('central crown retains complete height when its annular cavity cannot be verified', () => {
  const geometry = deriveDesignGeometry(growthDesign('deep-crown'));
  const p = prepared(geometry, 'wireframe');
  expect(geometry.physicalMeasurements.capacity.available).toBe(false);
  expect(p.kind).toBe('material');
  expect(p.measurements.height).toBeCloseTo(65.4, 10);
  expect(p.measurements.diameter).toBe(92);
});

test('collision leaves only the editable exterior, without invented closures or material labels', () => {
  const geometry = deriveDesignGeometry(growthDesign('rim-collision'));
  const p = prepared(geometry, 'technical');
  expect(p.closed).toBe(false);
  expect(p.measurements.basis).toBe('authored-exterior');
  expect(displayRings(p)).toEqual([geometry.exterior.profile]);
});

test('a sharp foot has separate shading normals without a collapsed triangle or cut through the opening', () => {
  const geometry = deriveDesignGeometry(growthDesign('cylinder'));
  const p = prepared(geometry, 'technical');
  expect(p.normal[4]).toBeCloseTo(-1);
  expect(p.normal[7]).toBeCloseTo(0);
  expect(p.normal[8]).toBeCloseTo(1);
  expect(p.triangles).toBe(512);
  expect(p.lines).toBeGreaterThan(0);
});

test('merged foot corners and the seam draw each wireframe edge only once', () => {
  const geometry = deriveDesignGeometry(growthDesign('plate-rect'));
  for (const quality of ['preview', 'full']) {
    const { edges, lines } = prepared(geometry, 'wireframe', quality);
    const point = i => [0, 1, 2].map(k => Math.round(edges[i + k] * 1e4)).join(',');
    const unique = new Set();
    for (let i = 0; i < edges.length; i += 6) unique.add([point(i), point(i + 3)].sort().join('|'));
    expect(unique.size).toBe(lines);
  }
});

test.each(['growth-collapse', 'growth-neck'])('%s displays exact loops without certifying the unclassified body', id => {
  const geometry = deriveDesignGeometry(growthDesign(id));
  const p = prepared(geometry, 'technical');
  expect(geometry.physicalMeasurements.material.available).toBe(false);
  expect(p.measurements).toBeNull();
  expect(p.closed).toBe(true);
  expect(displayRings(p)).toEqual(geometry.material.contours.map(loop => [...loop, loop[0]]));
  expect(p.frame.height).toBe(geometry.material.bounds.maxY - geometry.material.bounds.minY);
});

test('disjoint contour strips have independent indices and preserve hole winding', () => {
  const source = deriveDesignGeometry(growthDesign('growth-collapse'));
  const outer = [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 30, y: 12 }, { x: 0, y: 12 }];
  const hole = [{ x: 18, y: 3 }, { x: 18, y: 9 }, { x: 24, y: 9 }, { x: 24, y: 3 }];
  const bounds = { minX: 0, maxX: 30, minY: 0, maxY: 12 };
  const geometry = { ...source, material: { ...source.material, contours: [outer, hole], bounds },
    physicalMeasurements: { ...source.physicalMeasurements, contourBounds: bounds } };
  const p = prepared(geometry, 'technical');
  expect(displayRings(p)).toEqual([[...outer, outer[0]], [...hole, hole[0]]]);
  const firstCount = p.meshRings[0] * (p.sectors + 1);
  let bridges = 0;
  for (let i = 0; i < p.index.length; i += 3) {
    const first = p.index[i] < firstCount;
    if ((p.index[i + 1] < firstCount) !== first || (p.index[i + 2] < firstCount) !== first) bridges++;
  }
  expect(bridges).toBe(0);
  expect(p.index.some(i => i >= firstCount)).toBe(true);
  p.index[1] = firstCount;
  expect(validateDisplay(p, p, geometry.physicalMeasurements)).toBe(false);
});
