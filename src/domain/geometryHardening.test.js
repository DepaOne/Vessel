/** @jest-environment node */
import { deriveDesignGeometry as derive } from './deriveDesignGeometry';
import { createGeometryOwner } from './geometryOwnership';
import { selectDrawableGeometry, selectWorkingVolume } from './geometrySelectors';
import { curvedRecessEditor, validProfiles } from '../testFixtures/ordered/profiles';
import { editableDesign, sampleDesign, signedVolumeMl, underside } from '../testFixtures/ordered/integrationProfiles';

// The cubic starts at the sharp foot, unlike the smooth-waist control with a straight lead-in.
test.each([[0, 9], [6, 11], [-6, 8]])('wall sampled from the foot at z=%s keeps its offset and source spans', (z, firstWallEdge) => {
  const design = editableDesign(underside(z));
  const { anchors, segments } = design.profile.editor;
  anchors[1].c2 = { x: 24, y: 40 };
  anchors[2].c1 = { x: 24, y: 20 };
  segments[1].type = 'cubic';
  const before = JSON.stringify(design);
  const { exterior, material, cavity, capacity, diagnostics } = derive(design);
  expect(exterior.status).toBe('valid');
  expect(exterior.profile).toHaveLength(130);
  const { rawOffset, clearance } = diagnostics.material;
  expect(rawOffset.points[2].y).toBeLessThan(rawOffset.points[1].y);
  expect(rawOffset.points).toHaveLength(exterior.profile.length);
  expect(material.status).toBe('supported');
  expect(diagnostics.material.section.initialOffsetTrim.firstWallSegment).toBe(firstWallEdge);
  const { edges, vertices } = material.boundary;
  expect(vertices.slice(0, exterior.profile.length)).toEqual(exterior.profile);
  expect(edges.filter(e => e.role === 'exterior').map(e => e.authoredSource)).toEqual(exterior.sourceEdgeProvenance);
  const interior = edges.filter(e => e.role === 'interior').reverse();
  expect(interior.map(e => e.sourceSegmentIndex)).toEqual([
    0, ...rawOffset.segments.slice(firstWallEdge).map(s => s.sourceSegmentIndex)
  ]);
  expect(interior[1].authoredSource).toMatchObject({ sourceSegmentId: 's1', t0: (firstWallEdge - 1) / 128 });
  expect(cavity.boundary.edges[1].authoredSource).toEqual(interior[1].authoredSource);
  // Each retained segment lies on the true normal translate of its own sampled source.
  for (const edge of interior) {
    const { normal } = rawOffset.segments[edge.sourceSegmentIndex];
    const p = exterior.profile[edge.sourceSegmentIndex];
    for (const v of [vertices[edge.from], vertices[edge.to]]) {
      expect((v.x - p.x) * normal.x + (v.y - p.y) * normal.y).toBeCloseTo(3, 10);
    }
  }
  expect(clearance.minimumDistance).toBeCloseTo(3, 10);
  expect(capacity.brimMl).toBeCloseTo(signedVolumeMl(cavity.boundary), 8);
  expect(JSON.stringify(design)).toBe(before);
});

function corpusDesign(name, scale = 1) {
  const profile = name === 'curvedRecessEditor'
    ? { kind: 'bezier', sectionKind: 'complete-exterior', editor: curvedRecessEditor }
    : sampleDesign(validProfiles[name]).profile;
  return { id: 'recess', profile, dimensions: { height: 59 * scale, diameter: 92 * scale,
    thickness: 2, rimRadius: 0, fillLevel: 90 } };
}

test.each(['horizontalFoot', 'deepRecess', 'reversals', 'curvedRecessEditor'])(
  '%s retains both adjacent elevations in the classified cavity', name => {
    const { cavity } = derive(corpusDesign(name));
    expect(cavity.profile.map(p => p.y)).toEqual(expect.arrayContaining([2 - Number.EPSILON, 2]));
  });

test.each([...Object.keys(validProfiles).filter(name => name !== 'reentrantCorner'), 'curvedRecessEditor'])(
  '%s integrates the classified basin at the audit dimensions', name => {
    const { cavity, capacity, spill } = derive(corpusDesign(name));
    expect(cavity.status).toBe('resolved');
    expect(capacity).toMatchObject({ status: 'resolved', spillHeight: spill.height, usableMl: null });
    expect(capacity.brimMl).toBeCloseTo(signedVolumeMl(cavity.boundary), 8);
  });

test('the reentrant corner still exceeds the miter limit at the audit dimensions', () => {
  const result = derive(corpusDesign('reentrantCorner'));
  expect(result.diagnostics.material.rawOffset.diagnostics[0].code).toBe('miter-limit-exceeded');
  expect(selectDrawableGeometry(result).kind).toBe('exterior');
  expect(result.capacity.brimMl).toBeNull();
});

test('the horizontal foot stays continuous through the failing scale', () => {
  const values = [0.999, 1, 1.001].map(scale => derive(corpusDesign('horizontalFoot', scale)).capacity.brimMl);
  expect(values[0]).toBeCloseTo(294.873, 3);
  expect(values[1]).toBeGreaterThan(values[0]);
  expect(values[1]).toBeLessThan(values[2]);
  expect(values[2]).toBeCloseTo(296.721, 3);
});

test('the 3a resize sweep yields fresh volumes through all 60 curved recess evaluations', () => {
  const owner = createGeometryOwner('current');
  let previous = 0;
  for (let j = 1; j <= 60; j++) {
    owner.publish(corpusDesign('curvedRecessEditor', 1 + 0.0005 * j));
    const { geometry, workingVolume } = owner.evaluate();
    expect(workingVolume.brimMl).toBeGreaterThan(previous);
    expect(workingVolume.brimMl).toBeCloseTo(signedVolumeMl(geometry.cavity.boundary), 8);
    previous = workingVolume.brimMl;
  }
  owner.publish(corpusDesign('curvedRecessEditor'), { options: { capacity: { maxSliceVisits: 1 } } });
  const unavailable = owner.evaluate();
  expect(unavailable.geometry.capacity.status).toBe('incomplete');
  expect(unavailable.workingVolume).toMatchObject({ brimMl: null, targetWorkingMl: null, usableMl: null });
  expect(unavailable.preview.drawable.kind).toBe('material');
});

test('the 5,000 point cylinder keeps all samples and respects the material budget', () => {
  const cylinder = count => sampleDesign([{ x: 0, y: 0 }, ...Array.from({ length: count - 1 },
    (_, i) => ({ x: 32, y: 60 * i / (count - 2) }))]);
  const result = derive(cylinder(5000));
  expect(result.exterior.profile).toHaveLength(5000);
  expect(result.capacity.brimMl).toBeCloseTo(Math.PI * 29 ** 2 * 57 / 1000, 9);
  for (const count of [5001, 10000]) {
    const dense = derive(cylinder(count));
    expect(dense.exterior.profile).toHaveLength(count);
    expect(dense.material).toMatchObject({ status: 'incomplete', reason: 'section-point-budget-exceeded' });
    expect(selectDrawableGeometry(dense).kind).toBe('exterior');
    expect(selectWorkingVolume(dense, 90).brimMl).toBeNull();
  }
});
