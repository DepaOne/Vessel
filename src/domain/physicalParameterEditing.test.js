/** @jest-environment node */
import { applyProfileResize, editPhysicalDesign, previewProfileResize } from './unifiedParameterEditing';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { solvePhysicalSize } from './dimensionSolve';
import { immutableGeometrySnapshot } from './geometryOwnership';
import { measurementDesign, sampleDesign, smoothWaist, underside, inward } from '../testFixtures/ordered/integrationProfiles';
import { readProject } from '../utils/wareDocument';
import defaultFile from '../testFixtures/step0/default.json';
import legacyFile from '../testFixtures/step0/legacy.json';

const cylinder = immutableGeometrySnapshot(sampleDesign(underside(0)));
const flare = immutableGeometrySnapshot(measurementDesign('flare', {}, true));
const measure = design => deriveDesignGeometry(design).physicalMeasurements;
const edit = (design, parameter, value, lockedWorkingMl = null, options = {}) =>
  editPhysicalDesign(design, { type: 'set-parameter', designId: design.id, parameter, value },
    { lockedWorkingMl, ...options });
function success(result) {
  expect(result).toMatchObject({ ok: true, reason: null, stage: 'verified' });
  expect(result.measurements).toEqual(measure(result.design));
  expect(result.evaluations).toBeLessThanOrEqual(128);
  expect(Object.isFrozen(result.design.dimensions)).toBe(true);
  for (const residual of Object.values(result.residuals)) expect(residual.passed).toBe(true);
  return result;
}
function failure(result, lock = null) {
  expect(result).toMatchObject({ ok: false, design: null, measurements: null,
    reason: expect.any(String), lockedWorkingMl: lock });
}
const close = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(1e-10 * b);

test.each([['height', 100, 'diameter'], ['diameter', 120, 'height']])(
  'editing %s with P and V independently on or off', (axis, target, other) => {
    const initial = measure(flare);
    const free = success(edit(flare, axis, target));
    expect(free.measurements.material[axis]).toBeCloseTo(target, 7);
    expect(free.measurements.material[other]).toBeCloseTo(initial.material[other], 7);
    expect(free.constraints.held).toBe(other);
    expect(free.requestedWorkingMl).toBe(100);
    expect(free.lockedWorkingMl).toBeNull();
    const p = success(edit(flare, 'preserveProfileProportions', true)).design;
    const proportional = success(edit(p, axis, target));
    expect(proportional.measurements.material[axis]).toBeCloseTo(target, 7);
    expect(proportional.measurements.material[other]).not.toBeCloseTo(initial.material[other]);
    const { height, diameter } = proportional.design.dimensions;
    expect(diameter / height).toBeCloseTo(4 / 3, 12);
    const lock = initial.capacity.workingMl;
    const compensated = success(edit(flare, axis, target, lock));
    expect(compensated.measurements.material[axis]).toBeCloseTo(target, 7);
    close(compensated.achievedWorkingMl, lock);
    expect(compensated.measurements.material[other]).not.toBeCloseTo(initial.material[other]);
    const incompatible = edit(p, axis, target, lock);
    failure(incompatible, lock);
    expect(incompatible.reason).toBe('incompatible-constraints');
    expect(incompatible.residuals.workingMl.passed).toBe(false);
    expect(success(edit(p, axis, initial.material[axis], lock)).design).toEqual(p);
  });

test('a stored intention never locks Volume, capture is unrounded and a failed replacement is atomic', () => {
  const locked = success(edit(cylinder, 'lockVolume', true));
  const w = measure(cylinder).capacity.workingMl;
  expect(locked).toMatchObject({ design: cylinder, requestedWorkingMl: 100, achievedWorkingMl: w, lockedWorkingMl: w });
  expect(w).not.toBe(Number(w.toFixed(2)));
  const explicit = success(edit(cylinder, 'targetUsableVolume', 225, w));
  expect(explicit).toMatchObject({ requestedWorkingMl: 225, lockedWorkingMl: 225, design: { dimensions: { volume: 225 } } });
  close(explicit.achievedWorkingMl, 225);
  close(explicit.brimMl, 250);
  expect(success(edit(explicit.design, 'lockVolume', true, 225)).lockedWorkingMl).toBe(225);
  const released = success(edit(explicit.design, 'lockVolume', false, 225));
  expect(released).toMatchObject({ design: explicit.design, lockedWorkingMl: null });
  const lip = sampleDesign(inward(0, -8));
  const lock = measure(lip).capacity.workingMl;
  failure(edit(lip, 'targetUsableVolume', 1, lock), lock);
  expect(lip.dimensions.volume).toBe(100);
});

test('250 mL brim at 90% becomes 200 mL working unlocked or 281.25 mL brim locked', () => {
  const original = success(edit(cylinder, 'targetUsableVolume', 225));
  const base = original.design;
  const unlocked = success(edit(base, 'fillPercentage', 80));
  expect(unlocked.design).toEqual({ ...base, dimensions: { ...base.dimensions, fillLevel: 80 } });
  expect(unlocked.brimMl).toBe(original.brimMl);
  expect(unlocked.requestedWorkingMl).toBe(225);
  expect(unlocked.lockedWorkingMl).toBeNull();
  close(unlocked.achievedWorkingMl, 200);
  const lock = success(edit(base, 'lockVolume', true)).lockedWorkingMl;
  const compensated = success(edit(base, 'fillPercentage', 80, lock));
  expect(compensated.design.dimensions.fillLevel).toBe(80);
  expect(compensated.lockedWorkingMl).toBe(lock);
  close(compensated.brimMl, 281.25);
  close(compensated.achievedWorkingMl, 225);
  expect(compensated.residuals.brimMl.target).toBe(lock / 0.8);
  expect(compensated.residuals.workingMl.target).toBe(lock);
});

test('relock restores the authored ratio at measured H or at fixed W, release changes only P', () => {
  const stretched = measurementDesign('flare', { height: 74, diameter: 88 }, true);
  const w = measure(stretched).capacity.workingMl;
  const h = measure(stretched).material.height;
  const relock = lock => success(edit(stretched, 'preserveProfileProportions', true, lock));
  const free = relock(null);
  expect(free.measurements.material.height).toBeCloseTo(h, 7);
  const fixed = relock(w);
  close(fixed.achievedWorkingMl, w);
  expect(fixed.measurements.material.height).not.toBeCloseTo(h);
  for (const result of [free, fixed]) {
    const { height, diameter } = result.design.dimensions;
    expect(diameter / height).toBeCloseTo(4 / 3, 12);
    expect(result.design.profile).toEqual(stretched.profile);
    const released = success(edit(result.design, 'preserveProfileProportions', false, result.lockedWorkingMl));
    expect(released.design.dimensions).toEqual(result.design.dimensions);
    expect(released.lockedWorkingMl).toBe(result.lockedWorkingMl);
    expect(released.design.preferences.preserveProfileProportions).toBe(false);
  }
  // A reopened mismatch survives lock capture and unlocked Fill.
  const loaded = { ...stretched, preferences: { preserveProfileProportions: true } };
  expect(success(edit(loaded, 'lockVolume', true)).design).toEqual(loaded);
  const fill = success(edit(loaded, 'fillPercentage', 50));
  expect(fill.design.dimensions).toMatchObject({ height: 74, diameter: 88 });
  const changed = success(edit(loaded, 'targetUsableVolume', 225));
  expect(changed.residuals.ratio.target).toBe(4 / 3);
  const unlocked = success(edit(stretched, 'targetUsableVolume', 225));
  expect(unlocked.residuals.ratio.target).toBe(88 / 74);
});

test('thickness edits retain the requested wall and either construction inputs or locked working mL', () => {
  const free = success(edit(flare, 'wallThickness', 4));
  expect(free.design.dimensions).toEqual({ ...flare.dimensions, thickness: 4 });
  expect(free.measurements.material.height).toBeGreaterThan(measure(flare).material.height);
  const w = measure(flare).capacity.workingMl;
  expect(free.achievedWorkingMl).toBeLessThan(w);
  for (const p of [false, true]) {
    const base = { ...flare, preferences: { preserveProfileProportions: p } };
    const locked = success(edit(base, 'wallThickness', 4, w));
    expect(locked.measurements.construction.thickness).toBe(4);
    expect(locked.design.dimensions.height).toBeGreaterThan(60);
    close(locked.achievedWorkingMl, w);
  }
});

test.each([['rimRadius', 1, 0], ['wallThickness', 35, 3]])(
  'explicit %s support loss and repair remain available without a hard goal', (parameter, value, repair) => {
    const lost = success(edit(cylinder, parameter, value));
    expect(lost).toMatchObject({ exteriorOnly: true, achievedWorkingMl: null, brimMl: null,
      requestedWorkingMl: 100, measurements: { exterior: { available: true }, material: { available: false } } });
    expect(lost.design.dimensions[parameter === 'wallThickness' ? 'thickness' : parameter]).toBe(value);
    failure(edit(lost.design, 'lockVolume', true));
    failure(edit(lost.design, 'height', 100));
    failure(edit(lost.design, 'targetUsableVolume', 225));
    expect(success(edit(lost.design, parameter, repair)).design).toEqual(cylinder);
    const w = measure(cylinder).capacity.workingMl;
    failure(edit(cylinder, parameter, value, w), w);
  });

test('an unresolved crest allows Fill and physical edits but no working-volume lock', () => {
  const ambiguous = sampleDesign(inward(0, 1e-9));
  expect(success(edit(ambiguous, 'fillPercentage', 75)).achievedWorkingMl).toBeNull();
  expect(success(edit(ambiguous, 'height', 100)).exteriorOnly).toBe(false);
  failure(edit(ambiguous, 'lockVolume', true));
});

function activeDesign(file) {
  const { document } = readProject(file);
  return document.designs[document.placements[0].designId];
}

test('default dimensions and verified rim remain available, generated estimates cannot back a lock', () => {
  const base = activeDesign(defaultFile);
  const resized = success(edit(base, 'height', 90));
  expect(resized.design.dimensions.diameter).toBe(base.dimensions.diameter);
  expect(success(edit(base, 'rimRadius', 2)).measurements.construction.rimRadius).toBe(2);
  const short = { ...base, dimensions: { ...base.dimensions, height: 5 } };
  failure(edit(short, 'rimRadius', 4));
  failure(edit(base, 'lockVolume', true));
  failure(edit(base, 'targetUsableVolume', 225));
  const legacy = activeDesign(legacyFile);
  failure(edit(legacy, 'height', 100));
  failure(edit(legacy, 'lockVolume', true));
});

test('locked manual compensation is previewed on the edited curve and applied only to the exact draft', () => {
  const draft = smoothWaist(6);
  draft.preferences = { preserveProfileProportions: true };
  const options = { lockedWorkingMl: measure(cylinder).capacity.workingMl };
  const before = immutableGeometrySnapshot(draft);
  const preview = previewProfileResize(draft, options);
  expect(preview).toMatchObject({ ok: true, design: null });
  expect(preview.proposedSize.height).not.toBe(draft.dimensions.height);
  expect(draft).toEqual(before);
  const applied = success(applyProfileResize(draft, preview, options));
  expect(applied.design.profile).toEqual(draft.profile);
  expect(applied.design.dimensions).toMatchObject(preview.proposedSize);
  close(applied.achievedWorkingMl, options.lockedWorkingMl);
  close(preview.proposedSize.diameter / preview.proposedSize.height, 64 / 60);
  expect(draft).toEqual(before);
  failure(applyProfileResize(draft, preview, { lockedWorkingMl: 45 }), 45);
  failure(applyProfileResize(draft, { ...preview, proposedSize: {} }, options), options.lockedWorkingMl);
  draft.profile.editor.anchors[2].c2.x -= 1;
  const stale = applyProfileResize(draft, preview, options);
  failure(stale, options.lockedWorkingMl);
  expect(stale.reason).toBe('stale-preview');
  failure(previewProfileResize(draft));
  failure(previewProfileResize(sampleDesign(inward(0, -8)), { lockedWorkingMl: 1 }), 1);
});

test('replaying the same intentions does not drift or rebase the lock', () => {
  let design = success(edit(flare, 'height', 100)).design;
  const lock = measure(design).capacity.workingMl;
  const changes = [['height', 100, null], ['diameter', 90, lock], ['fillPercentage', 80, lock],
    ['wallThickness', 4, lock], ['targetUsableVolume', 225, null]];
  for (const [parameter, value, anchor] of changes) {
    const initial = success(edit(design, parameter, value, anchor));
    design = initial.design;
    for (let n = 0; n < 10; n++) {
      const again = edit(design, parameter, value, anchor);
      expect(again.design?.dimensions).toEqual(initial.design.dimensions);
      expect(again.lockedWorkingMl).toBe(anchor);
      design = again.design;
    }
  }
});

test('explicit volume survives exact file replay without lock metadata or calculation output', () => {
  const { document } = readProject(defaultFile);
  const active = document.designs[document.placements[0].designId];
  const base = { ...active, profile: flare.profile, dimensions: flare.dimensions };
  const saved = success(edit(base, 'targetUsableVolume', 230.123456789, measure(flare).capacity.workingMl));
  document.designs[active.id] = saved.design;
  const reopened = activeDesign(JSON.parse(JSON.stringify(document)));
  expect(reopened).toStrictEqual(saved.design);
  expect(measure(reopened)).toStrictEqual(saved.measurements);
  expect(success(edit(reopened, 'fillPercentage', 50)).lockedWorkingMl).toBeNull();
});

test('invalid values, duplicate source IDs and exhausted budgets have no installable result', () => {
  for (const [key, value] of [['unknown', 1], ['wallThickness', 0], ['fillPercentage', 101],
    ['rimRadius', -1], ['lockVolume', 1], ['preserveProfileProportions', 1], ['height', NaN]]) {
    failure(edit(flare, key, value));
  }
  const invalid = smoothWaist(6);
  invalid.profile.editor.anchors[1].id = invalid.profile.editor.anchors[0].id;
  failure(edit(invalid, 'height', 100));
  const w = measure(flare).capacity.workingMl;
  failure(edit(flare, 'fillPercentage', 80, w, { maxEvaluations: 2 }), w);
  failure(edit(flare, 'wallThickness', 4, w, { maxEvaluations: 129 }), w);
  failure(edit(flare, ['targetUsableVolume'], 123, w), w);
  failure(edit({ ...flare, id: 42 }, 'height', 100));
  failure(edit({ ...flare, preferences: { preserveProfileProportions: 'false' } }, 'height', 100));
  expect(solvePhysicalSize(flare, { fillLevel: 80, preserveProfileProportions: true }))
    .toMatchObject({ ok: false, design: null });
  expect(solvePhysicalSize(flare, { height: 100, thickness: 1 })).toMatchObject({ ok: false, design: null });
});
