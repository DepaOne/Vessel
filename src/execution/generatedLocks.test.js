/** @jest-environment node */
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { readProject } from '../utils/wareDocument';
import cup from '../testFixtures/step0/default.json';
import { createPhysicalEngine } from './physicalEngine';
import { createJob, validateReply } from './protocol';

const axes = ['height', 'diameter'];
function generated(locked, changes = {}) {
  const doc = readProject(cup).document;
  const source = doc.designs[doc.placements[0].designId];
  const dimensions = { ...source.dimensions, height: 72.123456789, diameter: 76.234567891,
    thickness: 4, rimMode: 'custom', rimAngle: -32, rimRoundness: 40, ...changes };
  delete dimensions.rimRadius;
  const design = { ...source, dimensions };
  const { material } = deriveDesignGeometry(design).physicalMeasurements;
  expect(material.available).toBe(true);
  if (locked.length) design.dimensionLocks = Object.fromEntries(locked.map(key => [key, material[key]]));
  return design;
}

function edit(design, parameter, value, lockedWorkingMl = null) {
  const job = createJob(design, { operation: 'generated-edit', lockedWorkingMl,
    intent: { type: 'set-parameter', designId: design.id, parameter, value } });
  const result = createPhysicalEngine().execute(job);
  expect(validateReply(job, { ticket: job.ticket, result })).toBe(true);
  return result;
}

test.each(axes)('a generated %s lock reserves one axis for Volume and preserves the actual crest', axis => {
  const start = generated([axis]);
  const fixed = start.dimensionLocks[axis];
  const free = axis === 'height' ? 'diameter' : 'height';
  const target = edit(start, 'targetUsableVolume', 220);
  expect(target.ok).toBe(true);
  expect(target.measurements.material[axis]).toBeCloseTo(fixed, 10);
  expect(target.measurements.material[free]).not.toBeCloseTo(start.dimensions[free], 3);
  expect(target.measurements.generated.historicalBrimMl).toBeCloseTo(220 / 0.9, 7);
  const sized = { ...start, ...target.patch };
  const lock = edit(sized, 'lockVolume', true);
  expect(lock.lockedWorkingMl).toBeCloseTo(220, 7);
  expect(lock.patch).toEqual(target.patch);
  let current = sized;
  for (const [key, value] of [['wallThickness', 5.5], ['rimRoundness', 60], ['rimAngle', 25],
    ['rimMode', 'horizontal'], ['fillPercentage', 85]]) {
    const result = edit(current, key, value, lock.lockedWorkingMl);
    expect(result.ok).toBe(true);
    expect(result.measurements.generated.historicalWorkingMl).toBeCloseTo(220, 7);
    expect(result.measurements.material[axis]).toBeCloseTo(fixed, 10);
    expect(result.lockedWorkingMl).toBe(lock.lockedWorkingMl);
    current = { ...current, ...result.patch };
  }
  expect(current.dimensions).toMatchObject({ thickness: 5.5, rimRoundness: 60, rimMode: 'horizontal', fillLevel: 85 });
  expect(edit(current, axis, fixed + 1)).toMatchObject({ ok: false, reason: 'incompatible-constraints' });
  expect(edit(current, free, 94, lock.lockedWorkingMl)).toMatchObject({ ok: false, reason: 'incompatible-constraints' });
  const released = edit(current, free, 94);
  expect(released.measurements.material[free]).toBeCloseTo(94, 10);
  expect(released.measurements.material[axis]).toBeCloseTo(fixed, 10);
});

test('a fixed pair verifies exactly the requested shape, including compatible Volume edits', () => {
  const start = generated(axes);
  const rounded = edit(start, 'rimRoundness', 100);
  expect(rounded.patch.dimensions.height).toBe(start.dimensionLocks.height);
  expect(rounded.measurements.material).toMatchObject(start.dimensionLocks);
  const full = { ...start, ...rounded.patch };
  const locked = rounded.measurements.generated.historicalWorkingMl;
  const tilted = edit(full, 'rimAngle', 50, locked);
  expect(tilted.ok).toBe(true);
  expect(tilted.measurements.generated.historicalWorkingMl).toBe(locked);
  expect(tilted.measurements.material).toMatchObject(start.dimensionLocks);
  for (const [key, value] of [['wallThickness', 6], ['fillPercentage', 70], ['targetUsableVolume', 220]]) {
    expect(edit(full, key, value, locked)).toMatchObject({ ok: false, reason: 'incompatible-constraints',
      evaluations: 1, lockedWorkingMl: locked, patch: null });
  }
  expect(edit(full, 'targetUsableVolume', 220)).toMatchObject({ ok: false, reason: 'incompatible-constraints' });
  expect(edit(full, 'wallThickness', 6).measurements.material).toMatchObject(start.dimensionLocks);
});

test.each([-60, 60])('a shallow fixed height retains the physical rim stop at %i degrees during compensation', rimAngle => {
  const design = generated(['height'], { height: 10, thickness: 6, rimAngle, rimRoundness: 100 });
  const { lockedWorkingMl } = edit(design, 'lockVolume', true);
  expect(edit(design, 'rimRoundness', 50, lockedWorkingMl)).toMatchObject({
    ok: false, reason: 'rim-radius-wall-limit', patch: null, lockedWorkingMl
  });
  const feasible = edit(design, 'rimRoundness', 95, lockedWorkingMl);
  expect(feasible.measurements.material.height).toBeCloseTo(10, 10);
  expect(feasible.measurements.generated.historicalWorkingMl).toBeCloseTo(lockedWorkingMl, 8);
});

test('an otherwise valid free-axis Volume solve cannot bypass an active dimension lock', () => {
  const original = generated([]);
  const result = edit(original, 'targetUsableVolume', 220);
  const design = { ...original, dimensionLocks: { diameter: original.dimensions.diameter } };
  const job = createJob(design, { operation: 'generated-edit',
    intent: { type: 'set-parameter', designId: design.id, parameter: 'targetUsableVolume', value: 220 } });
  expect(validateReply(job, { ticket: job.ticket, result })).toBe(false);
});
