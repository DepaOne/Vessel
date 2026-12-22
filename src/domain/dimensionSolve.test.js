/** @jest-environment node */
import { solvePhysicalSize } from './dimensionSolve';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { immutableGeometrySnapshot } from './geometryOwnership';
import {
  bowlDesign, inward, measurementDesign, sampleDesign, signedVolumeMl, smoothWaist, underside
} from '../testFixtures/ordered/integrationProfiles';

function checkLength(actual, expected) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(Math.min(1e-6, 1e-7 * expected));
}

// Rebuild from the untouched source and the two returned construction inputs.
// Measure the material vertices and integrate the classified cavity separately.
function verified(base, request, options = {}) {
  const result = solvePhysicalSize(immutableGeometrySnapshot(base), immutableGeometrySnapshot(request), options);
  expect(result).toMatchObject({ ok: true, reason: null });
  expect(result.evaluations).toBeGreaterThanOrEqual(2);
  expect(result.evaluations).toBeLessThanOrEqual(options.maxEvaluations ?? 128);
  const { height, diameter } = result.design.dimensions;
  expect(result.design.profile).toEqual(base.profile);
  const { thickness, rimRadius, fillLevel } = base.dimensions;
  expect(result.design.dimensions).toMatchObject({ thickness, rimRadius, fillLevel });
  const rebuilt = { ...base, dimensions: { ...base.dimensions, height, diameter } };
  const geometry = deriveDesignGeometry(rebuilt, options.geometryOptions);
  const { material, capacity } = geometry.physicalMeasurements;
  expect(result.measurements).toEqual(geometry.physicalMeasurements);
  const { vertices } = geometry.material.boundary;
  const y = vertices.map(p => p.y);
  expect(material).toMatchObject({
    available: true, height: Math.max(...y) - Math.min(...y), diameter: 2 * Math.max(...vertices.map(p => p.x))
  });
  if (capacity.available) {
    expect(capacity.brimMl).toBeCloseTo(signedVolumeMl(geometry.cavity.boundary), 8);
    expect(capacity.workingMl).toBe(capacity.brimMl * (fillLevel / 100));
  }
  for (const key of ['height', 'diameter', 'brimMl', 'workingMl']) {
    const target = request[key];
    if (target == null) continue;
    const isVolume = key === 'brimMl' || key === 'workingMl';
    const actual = (isVolume ? capacity : material)[key];
    const signed = actual - target, absolute = Math.abs(signed), relative = absolute / target;
    expect(result.residuals[key]).toMatchObject({ target, actual, signed, absolute, relative, passed: true });
    if (isVolume) {
      expect(capacity.available).toBe(true);
      expect(relative).toBeLessThanOrEqual(1e-10);
    } else checkLength(actual, target);
  }
  return result;
}

function rejected(base, request, options = {}) {
  const before = immutableGeometrySnapshot(base);
  const result = solvePhysicalSize(base, request, options);
  expect(result).toMatchObject({ ok: false, reason: expect.any(String), design: null });
  expect(result.evaluations).toBeLessThanOrEqual(options.maxEvaluations ?? 128);
  expect(base).toEqual(before);
  return result;
}

test.each([
  ['flare', 80, 99.7601929202, 80],
  ['flare', 120, 99.6412959499, 120],
  ['lowerReturn', 80, 94, 74],
  ['slopingReturn', 80, 96.7166631158, 73.4038415439]
])('%s achieves physical 100 × %s at full construction precision', (name, diameter, expectedH, expectedD) => {
  const { design } = verified(measurementDesign(name), { height: 100, diameter });
  const { height: h, diameter: d } = design.dimensions;
  checkLength(h, expectedH);
  checkLength(d, expectedD);
  if (name === 'flare') {
    checkLength(h + 3 * d / Math.hypot(10 * h, d), 100);
  } else if (name === 'slopingReturn') {
    const q = d / (8 * h), length = Math.hypot(1, q);
    checkLength(h + 3 + 3 * q / length, 100);
    checkLength(d + 6 * (length + q), diameter);
  }
});

test('a diameter edit adjusts both inputs to hold the measured height', () => {
  const first = verified(measurementDesign('flare'), { height: 100 });
  checkLength(first.measurements.material.diameter, 80);
  const next = verified(first.design, { diameter: 120 });
  expect(next.residuals.height).toMatchObject({ target: first.measurements.material.height, passed: true });
  checkLength(next.measurements.material.height, first.measurements.material.height);
  checkLength(next.design.dimensions.height, 99.6412959499);
});

test('the adjusted flare keeps its finished aspect and remeasures the normal allowance', () => {
  const base = measurementDesign('flare', { height: 77, diameter: 93 });
  const result = verified(base, { height: 100, preserveProfileProportions: true });
  const { height, diameter } = result.design.dimensions;
  const originalHeight = 77 + 3 * 9.3 / Math.hypot(77, 9.3);
  checkLength(diameter, 100 * 93 / originalHeight);
  checkLength(height, 100 - 3 * (diameter / 10) / Math.hypot(height, diameter / 10));
});

const primary = [
  ...[0, 6, -6].flatMap(z => [false, true].map(waist =>
    [`underside ${z}, waist ${waist}`, underside(z, waist)])),
  ...[0, 3].flatMap(z => [8, 0, -8].map(q => [`base ${z}, inward rise ${q}`, inward(z, q)]))
];

test.each(primary)('%s reaches H100 with the original physical diameter', (_, points) => {
  const { measurements } = verified(sampleDesign(points), { height: 100 });
  checkLength(measurements.material.diameter, 64);
  expect(measurements.capacity.available).toBe(true);
});

test('the editable curved waist retains handles and source intervals', () => {
  const { measurements } = verified(smoothWaist(6), { height: 100 });
  checkLength(measurements.material.diameter, 64);
  expect(measurements.material.extrema.widest[0].last.outgoing.authoredSource)
    .toMatchObject({ sourceSegmentId: 's2', t0: 0 });
});

test('the 1,025-point bowl uses its own sampled tangent for H100', () => {
  const { design } = verified(bowlDesign(1025), { height: 100, diameter: 80 });
  checkLength(design.dimensions.height, 99.606091702);
});

test.each([
  [0.8, 51.6, -0.6, 70, 7],
  [1.2, 75, 0, 103.2, 1]
])('standing and widest features leave the original ties at scale %s', (scale, height, standingY, diameter, start) => {
  const shelf = verified(measurementDesign('shelf'), { height, diameter: 80 * scale + 6 });
  expect(shelf.measurements.material.standingY).toBeCloseTo(standingY, 6);
  checkLength(shelf.design.dimensions.height, 60 * scale);
  const foot = verified(measurementDesign('wideFoot'), { height: 60 * scale + 3, diameter });
  checkLength(foot.design.dimensions.diameter, 86 * scale);
  expect(foot.measurements.material.extrema.widest.map(run => run.start)).toEqual([start]);
});

test.each([2, -8])('inward rise %s solves the 9 mL regression without a display grid', q => {
  const base = sampleDesign(inward(0, q));
  const { design, measurements } = verified(base, { workingMl: 9 });
  checkLength(design.dimensions.height, design.dimensions.diameter * base.dimensions.height / 64);
  expect(measurements.capacity.brimMl).toBeCloseTo(10, 8);
});

test('switching the spill crest blocks a hard volume even if both dimensions and the volume would match', () => {
  const at = s => measurementDesign('twoCrests', { height: 60 * s, diameter: 100 * s });
  const change = Math.hypot(1, 1.7) - 1;
  const from = at(change - 1e-6);
  const reference = deriveDesignGeometry(at(change + 1e-6)).physicalMeasurements;
  const { height, diameter } = reference.material;
  const moved = verified(from, { height, diameter });
  expect(moved.measurements.capacity.brimMl).toBeCloseTo(8.284071, 5);
  const { dimensions } = moved.design;
  const rounded = measurementDesign('twoCrests', {
    height: Number(dimensions.height.toFixed(2)), diameter: Number(dimensions.diameter.toFixed(2))
  });
  expect(deriveDesignGeometry(rounded).capacity.brimMl).toBeCloseTo(34.960918, 6);
  const crossing = rejected(from, { height, diameter, workingMl: reference.capacity.workingMl });
  expect(crossing.reason).toBe('capacity-branch-changed');
  for (const delta of [-1e-9, 0, 1e-9]) {
    const ambiguous = rejected(at(change + delta), { workingMl: 18 });
    expect(ambiguous.reason).toBe('ambiguous-cavity');
  }
  expect(rejected(at(0.8), { workingMl: 18 }).reason).toBe('capacity-branch-changed');
  verified(at(1), { workingMl: 18 });
});

test.each([[0.8, 0.71382734205], [1, 1.10139584968]])(
  'the two-crest 12 mL target stays on the local branch from scale %s', (s, expectedScale) => {
    const base = measurementDesign('twoCrests', { height: 60 * s, diameter: 100 * s });
    const before = deriveDesignGeometry(base).physicalMeasurements.spill;
    const { design, measurements } = verified(base, { workingMl: 12 });
    checkLength(design.dimensions.height, 60 * expectedScale);
    checkLength(design.dimensions.diameter, 100 * expectedScale);
    expect(measurements.spill.crestVertexIndices).toEqual(before.crestVertexIndices);
  }
);

test('a descending return cannot reach 1 mL on its supported branch', () => {
  const result = rejected(sampleDesign(inward(0, -8)), { workingMl: 1 });
  expect(result.reason).toBe('support-boundary');
  expect(result.lastSupportedResiduals.workingMl.actual).toBeGreaterThan(5);
});

test('brim alone and either physical axis with working volume agree with the cylinder formula', () => {
  const cylinder = sampleDesign(underside(0));
  const brim = verified(cylinder, { brimMl: 250 });
  expect(brim.measurements.capacity.workingMl).toBeCloseTo(225, 7);
  const tall = verified(cylinder, { height: 100, workingMl: 225 });
  checkLength(tall.measurements.material.diameter, 2 * (3 + Math.sqrt(250000 / (Math.PI * 97))));
  const narrow = verified(cylinder, { diameter: 64, workingMl: 225 });
  checkLength(narrow.measurements.material.height, 3 + 250000 / (Math.PI * 29 ** 2));
});

test('the flare reduction verifies H100 and 225 mL independently', () => {
  const { design } = verified(measurementDesign('flare'), { height: 100, workingMl: 225 });
  checkLength(design.dimensions.height, 99.7902736233);
  checkLength(design.dimensions.diameter, 69.9332746854);
});

test('unavailable capacity permits physical sizing and blocks a hard volume', () => {
  const ambiguous = sampleDesign(inward(0, 1e-9));
  const sized = verified(ambiguous, { height: 100 });
  expect(sized.measurements.capacity).toMatchObject({ available: false, reason: 'near-level-crest' });
  rejected(ambiguous, { workingMl: 100 });
  const options = { geometryOptions: { capacity: { maxSliceVisits: 1 } } };
  const flare = measurementDesign('flare');
  const limited = verified(flare, { height: 100 }, options);
  expect(limited.measurements.capacity).toMatchObject({ available: false, reason: 'capacity-slice-work-budget-exceeded' });
  rejected(flare, { brimMl: 250 }, options);
});

test('exterior-only geometry and malformed profiles cannot supply physical dimensions', () => {
  rejected(measurementDesign('lowerReturn', { rimRadius: 1 }), { height: 100 });
  const invalid = measurementDesign('flare');
  invalid.profile.points = [];
  rejected(invalid, { height: 100 });
});

test.each([
  { height: NaN }, { diameter: Infinity }, { height: 0 }, { workingMl: 0 }, { brimMl: -1 },
  { workingMl: 225, brimMl: 200 }
])('rejects an invalid or incompatible cylinder request %p', request => {
  rejected(sampleDesign(underside(0)), request);
});

test('a competing volume reports the measured discrepancy even with both dimensions satisfied', () => {
  const result = rejected(sampleDesign(underside(0)), { height: 100, diameter: 64, workingMl: 225 });
  expect(result.residuals).toMatchObject({
    height: { passed: true }, diameter: { passed: true }, workingMl: { target: 225, passed: false }
  });
  expect(result.residuals.workingMl.signed).toBeCloseTo(0.9 * Math.PI * 29 ** 2 * 97 / 1000 - 225, 9);
});

test('a sloping return with one free axis and a hard volume needs an unsupported coupled solve', () => {
  const base = measurementDesign('slopingReturn');
  const workingMl = deriveDesignGeometry(base).physicalMeasurements.capacity.workingMl;
  expect(rejected(base, { height: 100, workingMl }).reason).toBe('unsupported-combination');
});

test.each([
  ['straight', sampleDesign(underside(0)), true, true],
  ['lower return', measurementDesign('lowerReturn'), true, true],
  ['sloping return', measurementDesign('slopingReturn'), false, false],
  ['flare', measurementDesign('flare'), true, true],
  ['descending', sampleDesign(inward(0, -8)), true, true],
  ['curved waist', smoothWaist(6), true, true],
  ['competing crests', measurementDesign('twoCrests'), false, false],
  ['bowl', bowlDesign(257), false, true]
])('3a.5 mixed probe, each axis up 10%% at fixed working volume on %s', (_, base, h, d) => {
  const { material, capacity } = deriveDesignGeometry(base).physicalMeasurements;
  for (const [key, supported] of [['height', h], ['diameter', d]]) {
    const request = { [key]: material[key] * 1.1, workingMl: capacity.workingMl };
    const result = supported ? verified(base, request) : rejected(base, request);
    expect(result.reason).toBe(supported ? null : 'unsupported-combination');
  }
});

test('both axes, both volumes and P can agree or conflict independently', () => {
  const base = measurementDesign('lowerReturn');
  const reference = deriveDesignGeometry(measurementDesign('lowerReturn',
    { height: 93, diameter: 123 })).physicalMeasurements;
  const { workingMl, brimMl } = reference.capacity;
  // The 6 mm allowances are fixed. The 66 × 86 mm material pair scales by 1.5.
  const all = { height: 99, diameter: 129, workingMl, brimMl, preserveProfileProportions: true };
  const result = verified(base, all);
  expect(result).toMatchObject({ method: 'fixed-allowance', evaluations: 2 });
  for (const field of ['workingMl', 'brimMl']) {
    const conflict = rejected(base, { ...all, [field]: all[field] + 0.001 });
    expect(conflict.reason).toBe('incompatible-constraints');
    expect(conflict.residuals[field].passed).toBe(false);
  }
  const conflict = rejected(base, { height: 96, diameter: 120, preserveProfileProportions: true });
  expect(conflict.residuals.aspect.passed).toBe(false);
});

test('final verification is an actual fresh measurement even after an exact direct inverse', () => {
  const base = sampleDesign(underside(0));
  const request = { height: 100, workingMl: 225 };
  const module = require('./deriveDesignGeometry');
  const derive = module.deriveDesignGeometry;
  const spy = jest.spyOn(module, 'deriveDesignGeometry').mockImplementationOnce(derive)
    .mockImplementationOnce((candidate, options) => derive({ ...candidate,
      dimensions: { ...candidate.dimensions, thickness: 2 } }, options));
  try {
    const failure = rejected(base, request);
    expect(failure).toMatchObject({ stage: 'verification', reason: 'protected-input-changed', evaluations: 2 });
    expect(spy).toHaveBeenCalledTimes(2);
  } finally {
    spy.mockRestore();
  }
});

test('the shared evaluation limit includes verification and leaves no partial candidate', () => {
  const base = measurementDesign('slopingReturn');
  const request = { height: 100, diameter: 80 };
  const complete = verified(base, request);
  for (const limit of [1, complete.evaluations - 1]) {
    const failed = rejected(base, request, { maxEvaluations: limit });
    expect(failed).toMatchObject({ reason: 'evaluation-limit', evaluations: Math.max(1, limit - 1) });
  }
});
