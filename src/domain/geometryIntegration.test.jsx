/** @jest-environment node */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { deriveDesignGeometry as derive } from './deriveDesignGeometry';
import { selectWorkingVolume } from './geometrySelectors';
import { prepareDerivedGeometry } from '../rendering/derivedGeometryAdapter';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import ContainerSVG from '../components/ContainerSVG';
import {
  underside, inward, sampleDesign, editableDesign, smoothWaist, signedVolumeMl, measurementDesign, bowlDesign
} from '../testFixtures/ordered/integrationProfiles';

// Scan every material vertex independently of the constructor's reported bounds.
function checkMaterial(result) {
  const m = result.physicalMeasurements;
  const { vertices } = result.material.boundary;
  const x = vertices.map(p => p.x), y = vertices.map(p => p.y);
  const bounds = { minX: Math.min(...x), maxX: Math.max(...x), minY: Math.min(...y), maxY: Math.max(...y) };
  expect(m.measurementVersion).toBe(1);
  expect(m.material).toMatchObject({
    available: true, bounds, standingY: bounds.minY, height: bounds.maxY - bounds.minY, diameter: 2 * bounds.maxX
  });
  const terminal = result.exterior.profile.at(-1);
  expect(m.terminal).toMatchObject({ radius: terminal.x, y: terminal.y, z: terminal.y - bounds.minY });
  if (result.spill.status === 'resolved') {
    const position = { y: result.spill.height, z: result.spill.height - bounds.minY };
    expect(m.spill).toMatchObject(position);
    expect(m.opening).toMatchObject({ ...position, radius: result.opening.geometry.radius });
  } else {
    expect(m.spill).toMatchObject({ available: false, y: null, z: null });
    expect(m.opening).toMatchObject({ available: false, radius: null });
  }
  if (result.capacity.status === 'resolved') {
    expect(m.capacity.brimMl).toBeCloseTo(signedVolumeMl(result.cavity.boundary), 8);
    expect(m.capacity.workingMl).toBe(m.capacity.brimMl * 0.9);
  } else {
    expect(m.capacity).toMatchObject({ available: false, brimMl: null, workingMl: null });
  }
  return m;
}

// 3a recorded brim to 0.001 mL. Check full precision independently on the classified polygon.
test.each([
  // name, exterior, opening radius, spill, brim, non-degenerate triangles at 64 sectors
  ['straight flat', underside(0), 29, 60, 150.599, 512],
  ['straight recess', underside(6), 29, 60, 144.185, 512],
  ['straight projection', underside(-6), 29, 66, 156.735, 512],
  ['waisted flat', underside(0, true), 29, 60, 131.311, 1280],
  ['waisted recess', underside(6, true), 29, 60, 124.898, 1280],
  ['waisted projection', underside(-6, true), 29, 66, 137.448, 1280],
  ['flat ascent', inward(0, 8), 20, 68, 161.963, 768],
  ['flat horizontal', inward(0, 0), 20, 60, 146.442, 768],
  ['flat descent', inward(0, -8), 32, 60, 146.556, 768],
  ['recess ascent', inward(3, 8), 20, 68, 158.790, 768],
  ['recess horizontal', inward(3, 0), 20, 60, 143.270, 768],
  ['recess descent', inward(3, -8), 32, 60, 143.384, 768]
])('%s preserves the authored contour through material, spill, capacity and display', (_, points, radius, spill, brim, triangles) => {
  const result = derive(sampleDesign(points));
  const { exterior, material, cavity, capacity, diagnostics } = result;
  expect(exterior).toMatchObject({ status: 'valid', profile: points });
  expect(exterior.measurements.absolute.terminalEndpointY).toBe(points.at(-1).y);
  expect(diagnostics.material.rawOffset).toMatchObject({ status: 'generated', diagnostics: [] });
  expect(diagnostics.material.clearance.minimumDistance).toBeCloseTo(3, 10);
  expect(material.status).toBe('supported');
  const { vertices, edges } = material.boundary;
  const n = points.length - 1;
  expect(edges.map(e => e.role)).toEqual([
    ...Array(n).fill('exterior'), 'rim-closure', ...Array(n).fill('interior'), 'axis-closure'
  ]);
  // The cap is normal to the terminal segment, even when it returns below the crest.
  const lip = points[n], innerLip = vertices[edges[n].to];
  const dx = lip.x - points[n - 1].x, dy = lip.y - points[n - 1].y;
  expect(innerLip.x).toBeCloseTo(lip.x - 3 * dy / Math.hypot(dx, dy), 10);
  expect(innerLip.y).toBeCloseTo(lip.y + 3 * dx / Math.hypot(dx, dy), 10);
  const editable = editableDesign(points);
  const fromEditor = derive(editable);
  for (const current of [result, fromEditor]) {
    const m = checkMaterial(current);
    expect(m.material).toMatchObject({ height: spill, diameter: 64, standingY: 0 });
  }
  expect(fromEditor.material.boundary.vertices).toEqual(vertices);
  expect(fromEditor.material.boundary.edges.slice(0, n).map(e => e.authoredSource.sourceSegmentId))
    .toEqual(editable.profile.editor.segments.map(s => s.id));
  expect(cavity.status).toBe('resolved');
  expect(result.opening).toMatchObject({ status: 'resolved', geometry: { radius } });
  expect(result.spill).toMatchObject({ status: 'resolved', height: spill });
  expect(capacity).toMatchObject({ status: 'resolved', usableMl: null });
  expect(capacity.brimMl).toBeCloseTo(brim, 3);
  expect(capacity.brimMl).toBeCloseTo(signedVolumeMl(cavity.boundary), 8);
  expect(fromEditor.capacity).toEqual(capacity);
  expect(selectWorkingVolume(result, 90).targetWorkingMl).toBeCloseTo(capacity.brimMl * 0.9, 10);

  const adapted = prepareDerivedGeometry(result);
  expect(adapted).toMatchObject({ available: true, closed: true, fillLine: null });
  const mesh = createOrderedLatheGeometry(adapted.boundary, 64);
  expect(mesh.attributes.position.array.every(Number.isFinite)).toBe(true);
  expect(mesh.index.count / 3).toBe(triangles);
  mesh.dispose();
  const view = renderToStaticMarkup(<ContainerSVG derivedGeometry={result} />);
  expect(view.match(/<path d="M [^"]+ Z"/g)).toHaveLength(2);
  expect(view).toContain('scale(-1 1)');
});

test.each([[0, 131.305], [6, 124.892], [-6, 137.441]])('smooth waist with a straight lead-in, axis z=%s', (z, brim) => {
  const design = smoothWaist(z), before = JSON.stringify(design);
  const result = derive(design);
  expect(result.capacity.brimMl).toBeCloseTo(brim, 3);
  expect(checkMaterial(result).material).toMatchObject({ height: z < 0 ? 66 : 60, diameter: 64, standingY: 0 });
  expect(JSON.stringify(design)).toBe(before);
});

test.each([-1, 1])('near-level crest ambiguity with sign %s preserves the material', sign => {
  const resolved = derive(sampleDesign(inward(0, sign * 1e-6)));
  expect(resolved.opening.geometry.radius).toBe(sign < 0 ? 32 : 20);
  const ambiguous = derive(sampleDesign(inward(0, sign * 1e-9)));
  expect(checkMaterial(ambiguous).material.height).toBe(60 + Math.max(0, sign * 1e-9));
  expect(ambiguous.cavity).toMatchObject({ status: 'ambiguous', reason: 'near-level-crest' });
  expect(ambiguous.spill.height).toBeNull();
  expect(ambiguous.capacity.brimMl).toBeNull();
  expect(prepareDerivedGeometry(ambiguous)).toMatchObject({ kind: 'material', closed: true });
});

test('the shoulder miter limit still gates a steep inward return', () => {
  expect(derive(sampleDesign(inward(0, -21.6887))).capacity.status).toBe('resolved');
  const points = inward(0, -21.6888), failed = derive(sampleDesign(points));
  expect(failed.diagnostics.material.rawOffset.diagnostics[0].code).toBe('miter-limit-exceeded');
  expect(failed.material.status).toBe('unsupported');
  expect(prepareDerivedGeometry(failed)).toMatchObject({ kind: 'exterior', closed: false, points });
  expect(selectWorkingVolume(failed, 90)).toMatchObject({ brimMl: null, targetWorkingMl: null, usableMl: null });
});

// 3a.5 forward controls. Each line source also runs with stable editor identities.
function sourceForms(design) {
  if (design.profile.kind === 'bezier') return [design];
  const editor = editableDesign(design.profile.points);
  return [design, { ...editor, dimensions: { ...design.dimensions } }];
}

test.each([
  // name, input, physical H, D, standing y, terminal y, aperture radius, spill y, brim mL
  ['straight', sampleDesign(underside(0)), 60, 64, 0, 60, 29, 60, 150.598527],
  ['inward +8', sampleDesign(inward(0, 8)), 68, 64, 0, 68, 20, 68, 161.962548],
  ['inward 0', sampleDesign(inward(0, 0)), 60, 64, 0, 60, 20, 60, 146.442200],
  ['inward −8', sampleDesign(inward(0, -8)), 60, 64, 0, 52, 32, 60, 146.556177],
  ['flare', measurementDesign('flare'), 60.396491, 80, 0, 60, 37.026316, 60.396491, 199.630588],
  ['flare h100', measurementDesign('flare', { height: 100 }), 100.239236, 80, 0, 100, 37.009554, 100.239236, 336.638409],
  ['wide flare', measurementDesign('flare', { height: 100, diameter: 133.33 }), 100.396481, 133.33, 0, 100, 63.691315, 100.396481, 1005.360937],
  ['down wall', measurementDesign('downWall'), 63, 86, 0, 20, 17, 63, 54.475217],
  ['lower return', measurementDesign('lowerReturn'), 66, 86, -3, 0, 17, 63, 54.475217],
  ['lower return h100', measurementDesign('lowerReturn', { height: 100 }), 106, 86, -3, 0, 17, 103, 90.792028],
  ['recess', sampleDesign(underside(6)), 60, 64, 0, 60, 29, 60, 144.185464],
  ['projection', sampleDesign(underside(-6)), 66, 64, 0, 66, 29, 66, 156.735341],
  ['cubic waist', smoothWaist(6), 60, 64, 0, 60, 29, 60, 124.891612],
  ['bowl', bowlDesign(257), 40.895827, 80, 0, 40, 38.211846, 40.895827, 88.473046],
  ['sloping return', measurementDesign('slopingReturn', { height: 100 }), 103.298511, 86.629925, -0.298511, 0, 17, 103, 90.792028]
])('%s measures the complete section in both frames', (_, design, height, diameter, base, end, radius, spill, brim) => {
  for (const input of sourceForms(design)) {
    const m = checkMaterial(derive(input));
    expect(m.exterior.height).toBeCloseTo(input.dimensions.height, 12);
    expect(m.exterior.diameter).toBeCloseTo(input.dimensions.diameter, 12);
    expect(m.material.height).toBeCloseTo(height, 6);
    expect(m.material.diameter).toBeCloseTo(diameter, 6);
    expect(m.material.standingY).toBeCloseTo(base, 6);
    expect(m.terminal.z).toBeCloseTo(end - base, 6);
    expect(m.opening.radius).toBeCloseTo(radius, 6);
    expect(m.spill.z).toBeCloseTo(spill - base, 6);
    expect(m.capacity.brimMl).toBeCloseTo(brim, 6);
  }
});

// Fixed construction inputs from the plan, without solving for dimensions.
test.each([
  ['straight', sampleDesign(underside(0)), 100, 64, 64, 256.281704],
  ['inward +8', sampleDesign(inward(0, 8)), 100, 64, 64, 243.439654],
  ['inward 0', sampleDesign(inward(0, 0)), 100, 64, 64, 252.125377],
  ['inward −8', sampleDesign(inward(0, -8)), 100, 64, 64, 251.662778],
  ['recess', sampleDesign(underside(6)), 100, 64, 64, 245.445463],
  ['projection', sampleDesign(underside(-6)), 100, 64, 64, 241.456634],
  ['cubic waist', smoothWaist(6), 100, 64, 64, 214.473124],
  ['flare', measurementDesign('flare'), 99.76019292023437, 80, 80, 335.815813],
  ['down wall', measurementDesign('downWall'), 97, 80, 86, 88.068267],
  ['narrow down wall', measurementDesign('downWall'), 97, 74, 80, 73.212461],
  ['lower return', measurementDesign('lowerReturn'), 94, 80, 86, 85.344506],
  ['narrow lower return', measurementDesign('lowerReturn'), 94, 74, 80, 70.948158],
  ['sloping return', measurementDesign('slopingReturn'), 96.7166631158118, 73.40384154392333, 80, 71.601526],
  ['bowl', bowlDesign(257), 99.6055339098653, 80, 80, 218.477406],
  ['ambiguous crest', sampleDesign(inward(0, 1e-9)), 100, 64, 64, null]
])('%s measures 100 mm overall at the recorded construction inputs', (_, design, height, diameter, overallD, brim) => {
  for (const source of sourceForms(design)) {
    const m = checkMaterial(derive({ ...source, dimensions: { ...source.dimensions, height, diameter } }));
    expect(m.material.height).toBeCloseTo(100, 9);
    expect(m.material.diameter).toBeCloseTo(overallD, 9);
    expect(m.capacity.brimMl).toEqual(brim === null ? null : expect.closeTo(brim, 6));
  }
});

test.each([100, 99.75, 99.76, 99.77, 99.7602, 99.760193, 99.76019292023437])(
  'flare h=%s preserves the analytic normal extension to full precision', height => {
    const m = checkMaterial(derive(measurementDesign('flare', { height })));
    expect(m.material.height).toBeCloseTo(height + 24 / Math.hypot(height, 8), 12);
  });

test.each([0.8, 1, 1.2])('standing and widest features can switch at scale %s', scale => {
  const height = 60 * scale;
  const shelf = checkMaterial(derive(measurementDesign('shelf', { height, diameter: 80 * scale })));
  const foot = checkMaterial(derive(measurementDesign('wideFoot', { height, diameter: 86 * scale })));
  const base = Math.min(0, 3 * scale - 3);
  expect(shelf.material.standingY).toBeCloseTo(base, 12);
  expect(shelf.material.height).toBeCloseTo(height + 3 - base, 12);
  expect(foot.material.diameter).toBeCloseTo(Math.max(86 * scale, 80 * scale + 6), 12);
});

test('near-tied crests can change capacity discontinuously while retaining measurable material', () => {
  const switchScale = Math.hypot(1, 1.7) - 1;
  const at = delta => {
    const s = switchScale + delta;
    const result = derive(measurementDesign('twoCrests', { height: 60 * s, diameter: 100 * s }));
    const m = checkMaterial(result);
    expect(m.material.height).toBeCloseTo(Math.max(60 * s + 3, 57 * s + 3 * Math.hypot(1, 1.7)), 12);
    return m;
  };
  for (const delta of [-1e-9, 0, 1e-9]) expect(at(delta).capacity.brimMl).toBeNull();
  const before = at(-1e-6), after = at(1e-6);
  expect(before.opening.radius).toBeCloseTo(38.892292, 6);
  expect(after.opening.radius).toBeCloseTo(6.723093, 6);
  expect(before.capacity.brimMl).toBeCloseTo(34.960474, 6);
  expect(after.capacity.brimMl).toBeCloseTo(8.284071, 6);
  const rounded = checkMaterial(derive(measurementDesign('twoCrests', { height: 58.34, diameter: 97.23 })));
  expect(rounded.capacity.brimMl).toBeCloseTo(34.960918, 6);
  for (const key of ['height', 'diameter']) {
    expect(Math.abs(rounded.material[key] - after.material[key])).toBeLessThan(0.002);
  }
});

test('integration work exhaustion retains physical measurements and the classified opening and spill', () => {
  const failed = derive(measurementDesign('flare'), { capacity: { maxSliceVisits: 1 } });
  expect(failed.capacity.status).toBe('incomplete');
  const m = checkMaterial(failed);
  expect(m.material.height).toBeCloseTo(60.396491, 6);
  expect(m.opening.radius).toBeCloseTo(37.026316, 6);
  expect(m.spill.z).toBeCloseTo(60.396491, 6);
  expect(m.capacity.workingMl).toBeNull();
});

test('unsupported or incomplete construction keeps only a verified exterior', () => {
  const steep = sampleDesign(inward(0, -21.6887));
  const size = (height, diameter) => ({ ...steep, dimensions: { ...steep.dimensions, height, diameter } });
  expect(checkMaterial(derive(size(60.006, 64.0064))).capacity.brimMl).toBeCloseTo(144.660415, 6);
  for (const input of [
    size(60.01, 64.01), measurementDesign('lowerReturn', { height: 100, rimRadius: 1 }), bowlDesign(5001)
  ]) {
    const m = derive(input).physicalMeasurements;
    expect(m.exterior.available).toBe(true);
    expect(m.exterior.height).toBeCloseTo(input.dimensions.height, 12);
    expect(m.exterior.diameter).toBeCloseTo(input.dimensions.diameter, 12);
    expect(m.material).toMatchObject({ available: false, height: null, diameter: null, bounds: null, standingY: null });
    expect(m.terminal.z).toBeNull();
    expect(m.capacity.workingMl).toBeNull();
  }
});
