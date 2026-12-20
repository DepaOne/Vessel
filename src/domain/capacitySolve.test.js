/** @jest-environment node */
import { editDesign } from './parameterEditing';
import { getCustomProfileCapacityMl } from '../utils/customProfileCapacity';
import { getFilledVolumeMl } from '../utils/vesselCapacity';
import { createGeometryOwner, createSolverCandidateEvaluator } from './geometryOwnership';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { selectVisualFillGeometry } from './geometrySelectors';
import { solveCapacity } from './capacitySolve';
import { curvedRecessEditor } from '../testFixtures/ordered/profiles';
import { inward, sampleDesign, signedVolumeMl, underside } from '../testFixtures/ordered/integrationProfiles';

// Historical 1C control while production activation remains deferred.
test('the production search still reproduces the audit false solution at 9 mL', () => {
  const base = sampleDesign(inward(0, 2));
  const { dimensions, profile } = editDesign(base, {
    type: 'set-parameter', designId: base.id, parameter: 'targetUsableVolume', value: 9
  });
  const { height, diameter, thickness, rimRadius, fillLevel } = dimensions;
  expect(dimensions).toMatchObject({ volume: 9, height: 56.57, diameter: 58.39 });
  const measure = (h, d) => getCustomProfileCapacityMl(profile.points, h, d, thickness, rimRadius, profile.sectionKind);
  expect(measure(31, 32)).toBeNull(); // A missing half-scale trial is not a zero-volume lower bound.
  const brim = measure(height, diameter);
  expect(brim).toBeCloseTo(109.205652, 6);
  expect(getFilledVolumeMl(brim, fillLevel)).toBeCloseTo(98.285087, 6);
});

// Independent reconstruction for inward(0, 2). Rounding H and Ø separately
// slightly changes the slope, so derive both components from the final size.
function normalCapBrim({ height, diameter, thickness }) {
  const lip = 20 * diameter / 64, wall = diameter / 2 - thickness;
  const rise = 2 * height / 62, run = 12 * diameter / 64, length = Math.hypot(run, rise);
  const shoulder = height - rise - thickness * run / (length + rise);
  const innerLip = lip - thickness * rise / length;
  const capRise = thickness * run / length;
  const frustum = (r, s, h) => Math.PI * h * (r * r + r * s + s * s) / 3000;
  return frustum(wall, wall, shoulder - thickness) +
    frustum(wall, innerLip, height - capRise - shoulder) + frustum(innerLip, lip, capRise);
}

test('the unified straight-normal cap independently verifies a feasible 9 mL neighbourhood', () => {
  const base = sampleDesign(inward(0, 2));
  const dimensions = { ...base.dimensions, height: 28.19, diameter: 29.10 };
  const { geometry, workingVolume } = createSolverCandidateEvaluator(base)(dimensions);
  expect(geometry.capacity.status).toBe('resolved');
  expect(geometry.capacity.brimMl).toBeCloseTo(normalCapBrim(dimensions), 11);
  expect(geometry.capacity.brimMl).toBeCloseTo(9.996573, 6);
  expect(workingVolume.targetWorkingMl).toBeCloseTo(8.996916, 6);
});

// Measure the returned dimensions from the original source, independently
// of the trial owner and the capacity sweep's numerical integration.
function checkedSolve(base, target, options) {
  const result = solveCapacity(base, target, options);
  expect(result).toMatchObject({ ok: true, requestedWorkingMl: target, dimensions: { volume: target } });
  const { dimensions, achievedWorkingMl, brimMl, absoluteResidualMl } = result;
  const { height, diameter, fillLevel } = dimensions;
  expect(height).toBe(Number(height.toFixed(2)));
  expect(diameter).toBe(Number(diameter.toFixed(2)));
  const geometry = deriveDesignGeometry({ ...base, dimensions });
  expect(geometry.capacity).toMatchObject({ status: 'resolved', usableMl: null });
  expect(selectVisualFillGeometry(geometry)).toBeNull();
  expect(brimMl).toBeCloseTo(signedVolumeMl(geometry.cavity.boundary), 8);
  expect(achievedWorkingMl).toBeCloseTo(brimMl * fillLevel / 100, 9);
  expect(absoluteResidualMl).toBeCloseTo(Math.abs(achievedWorkingMl - target), 11);
  expect(result.relativeResidual).toBeCloseTo(absoluteResidualMl / target, 11);
  expect(Number.isFinite(result.toleranceMl)).toBe(true);
  expect(absoluteResidualMl).toBeLessThanOrEqual(result.toleranceMl);
  expect(result.iterations).toBeGreaterThan(0);
  expect(result.roundingEvaluations).toBeGreaterThan(0);
  expect(result.evaluations).toBeGreaterThan(result.roundingEvaluations);
  return result;
}

test('the isolated solver reaches the 9 mL solution through supported geometry', () => {
  const result = checkedSolve(sampleDesign(inward(0, 2)), 9);
  const continuous = result.continuous.dimensions;
  expect(continuous.height / continuous.diameter).toBeCloseTo(62 / 64, 12);
  expect(normalCapBrim(continuous) * 0.9).toBeCloseTo(9, 8);
  expect(result.dimensions).toMatchObject({ height: 28.19, diameter: 29.10 });
  expect(result.brimMl).toBeCloseTo(normalCapBrim(result.dimensions), 11);
  expect(result.achievedWorkingMl).toBeCloseTo(8.996916, 6);
  const [lower, upper] = result.neighbors;
  expect(lower.workingMl).toBeLessThan(9);
  expect(upper.workingMl).toBeGreaterThan(9);
  expect(result.absoluteResidualMl).toBeCloseTo(0.0030840946874, 11);
  expect(result.toleranceMl).toBeCloseTo((upper.workingMl - result.achievedWorkingMl) / 2, 8);
  for (const neighbor of result.neighbors) {
    expect(neighbor.workingMl).toBeCloseTo(normalCapBrim({ ...result.dimensions, ...neighbor }) * 0.9, 10);
  }
});

test('a feasible descending return can approach a detected support limit from the supported side', () => {
  const result = checkedSolve(sampleDesign(inward(0, -8)), 9);
  expect(result.barrier.measurement.available).toBe(false);
  expect(result.continuous.scale).toBeGreaterThan(result.barrier.x);
  expect(result.achievedWorkingMl).toBeCloseTo(9, 2);
});

test.each([1, 10000])('cylinder target %d mL lies inside the physical rounding interval', target => {
  const result = checkedSolve(sampleDesign(underside(0)), target);
  const { height, diameter, thickness } = result.dimensions;
  const work = delta => 0.9 * Math.PI * ((diameter + delta) / 2 - thickness) ** 2 *
    (height + delta - thickness) / 1000;
  expect(result.achievedWorkingMl).toBeCloseTo(work(0), 9);
  expect(work(-0.005)).toBeLessThanOrEqual(target);
  expect(work(0.005)).toBeGreaterThanOrEqual(target);
});

const primary = [
  ...[0, 6, -6].flatMap(z => [false, true].map(waist =>
    [`underside ${z}, waist ${waist}`, underside(z, waist)])),
  ...[0, 3].flatMap(z => [8, 0, -8].map(q => [`base ${z}, inward rise ${q}`, inward(z, q)]))
];

test.each(primary)('%s reaches a known scale with its original traversal', (_, points) => {
  const base = sampleDesign(points);
  const height = base.dimensions.height * 1.25, diameter = base.dimensions.diameter * 1.25;
  const reference = deriveDesignGeometry({ ...base, dimensions: { ...base.dimensions, height, diameter } });
  const target = 0.9 * signedVolumeMl(reference.cavity.boundary);
  const result = checkedSolve(base, target);
  expect(result.dimensions).toMatchObject({ height, diameter, thickness: 3, rimRadius: 0 });
  expect(result.absoluteResidualMl).toBeLessThan(1e-9);
});

test('the curved recess can be solved across adjacent representable floor elevations', () => {
  const base = {
    id: 'curved', profile: { kind: 'bezier', sectionKind: 'complete-exterior', editor: curvedRecessEditor },
    dimensions: { height: 59, diameter: 92, thickness: 2, rimRadius: 0, fillLevel: 90, volume: 100, volumeMode: 'usable' }
  };
  const result = checkedSolve(base, 325);
  expect(result.dimensions.height).toBeGreaterThan(59);
  expect(result.dimensions.diameter).toBeGreaterThan(92);
});

test('a densely subdivided wall solves through the corrected first offset join', () => {
  const points = [{ x: 0, y: 0 }, ...Array.from({ length: 1024 }, (_, i) => ({ x: 32, y: 60 * i / 1023 }))];
  const dense = checkedSolve(sampleDesign(points), 105);
  const plain = checkedSolve(sampleDesign(underside(0)), 105);
  expect(dense.dimensions).toEqual(plain.dimensions);
  expect(dense.brimMl).toBeCloseTo(plain.brimMl, 9);
});

test('a descending rim cannot shrink through a collapsed return to a 1 mL target', () => {
  // Forward length of the inner return requires s L > m. Even the cylinder
  // below the inner shoulder at that limiting scale exceeds the target.
  const length = Math.hypot(12, 8), m = 3 * 12 / (length - 8), s = m / length;
  expect(0.9 * Math.PI * (32 * s - 3) ** 2 * (60 * s - m - 3) / 1000).toBeGreaterThan(1);
  const result = solveCapacity(sampleDesign(inward(0, -8)), 1);
  expect(result).toMatchObject({ ok: false, dimensions: null, requestedWorkingMl: 1,
    achievedWorkingMl: null, brimMl: null, barrier: { measurement: { available: false } } });
});

test('rounding a supported return past its shoulder miter limit cannot certify a solve', () => {
  const base = sampleDesign(inward(0, -21.6887));
  const candidate = createSolverCandidateEvaluator(base);
  const continuous = candidate({ height: 60.006, diameter: 64.0064 }); // Uniform scale 1.0001.
  expect(continuous.geometry.capacity.status).toBe('resolved');
  const rounded = candidate({ height: 60.01, diameter: 64.01 });
  expect(rounded.geometry.diagnostics.material.rawOffset.diagnostics[0].code).toBe('miter-limit-exceeded');
  const result = solveCapacity(base, continuous.workingVolume.targetWorkingMl);
  expect(result).toMatchObject({ ok: false, reason: 'unsupported-rounded', dimensions: null });
  expect(result.roundingEvaluations).toBeGreaterThan(0);
});

test.each([
  ['excessive miter', inward(0, -24), {}],
  ['ambiguous opening', inward(0, 1e-9), {}],
  ['incomplete integration', inward(0, 2), { geometryOptions: { capacity: { maxSliceVisits: 1 } } }]
])('%s cannot supply a starting measurement', (_, points, options) => {
  const result = solveCapacity(sampleDesign(points), 9, options);
  expect(result).toMatchObject({ ok: false, reason: 'unsupported-start', dimensions: null });
});

test('repeated solves isolate wall and percentage patches from the original design and both owners', () => {
  const base = sampleDesign(inward(0, 2)), before = JSON.stringify(base);
  const current = createGeometryOwner('current'), draft = createGeometryOwner('draft');
  current.publish(base);
  draft.publish(sampleDesign(underside(6)));
  const original = current.evaluate(), preview = draft.evaluate();
  const first = checkedSolve(base, 9);
  const patch = { thickness: 2, fillLevel: 75 };
  const changed = checkedSolve(base, 9, { patch });
  expect(changed.dimensions).toMatchObject(patch);
  expect(changed.brimMl).toBeCloseTo(normalCapBrim(changed.dimensions), 11);
  expect(checkedSolve(base, 9).dimensions).toEqual(first.dimensions);
  expect(current.evaluate()).toBe(original);
  expect(draft.evaluate()).toBe(preview);
  expect(JSON.stringify(base)).toBe(before);
});
