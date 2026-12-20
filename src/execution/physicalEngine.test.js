/** @jest-environment node */
import { createPhysicalEngine } from './physicalEngine';
import { createJob, patchedDesign, validateReply } from './protocol';
import { createGeometryOwner } from '../domain/geometryOwnership';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { solvePhysicalSize } from '../domain/dimensionSolve';
import { previewProfileResize, applyProfileResize } from '../domain/physicalParameterEditing';
import { readProject } from '../utils/wareDocument';
import defaultFile from '../testFixtures/step0/default.json';
import editableFile from '../testFixtures/step0/editable.json';
import legacyFile from '../testFixtures/step0/legacy.json';
import { bowlDesign, inward, measurementDesign, sampleDesign, smoothWaist } from '../testFixtures/ordered/integrationProfiles';

const flare = measurementDesign('flare');
const active = file => Object.values(readProject(file).document.designs)[0];
const change = (d, patch) => ({ ...d, dimensions: { ...d.dimensions, ...patch } });
const request = (parameter, value) => ({
  operation: 'edit', intent: { type: 'set-parameter', designId: flare.id, parameter, value }
});

function checked(engine, design, fields) {
  const job = createJob(design, fields);
  const result = engine.execute(job);
  expect(validateReply(job, { ticket: job.ticket, result })).toBe(true);
  expect(result.stats.derivations + result.stats.cacheHits).toBe(result.evaluations);
  expect(result).not.toHaveProperty('design');
  expect(result).not.toHaveProperty('geometry');
  return result;
}

test.each([flare, active(defaultFile), active(legacyFile), active(editableFile), sampleDesign(inward(0, 1e-9))])(
  'Fill only reprojects the current readout on both owners %#', design => {
    const owner = createGeometryOwner('current');
    const engine = createPhysicalEngine();
    const before = owner.publish(design);
    const original = owner.evaluate();
    const first = checked(engine, design);
    expect(first.stats).toMatchObject({ preparations: 1, derivations: 1 });
    const next = change(design, { fillLevel: 57.25, volume: 118.654 });
    const after = owner.publish(next);
    const current = owner.evaluate();
    expect(after.geometryRevision).toBe(before.geometryRevision);
    expect(current.geometry.material).toBe(original.geometry.material);
    expect(current.geometry).toEqual(deriveDesignGeometry(next));
    expect(current.workingVolume.requestedWorkingMl).toBe(118.654);
    expect(current.workingVolume.achievedWorkingMl).toBe(current.physicalMeasurements.capacity.workingMl);
    expect(original.physicalMeasurements.capacity.fillLevel).toBe(design.dimensions.fillLevel);
    expect(Object.isFrozen(current.geometry.capacity)).toBe(true);
    const second = checked(engine, next);
    expect(second.measurements).toEqual(current.physicalMeasurements);
    expect(second.stats).toMatchObject({ preparations: 0, derivations: 0, cacheHits: 1 });
    expect(second.requestedWorkingMl).toBe(118.654);
  });

test('target, presentation and lock changes without resizing avoid derivation', () => {
  const engine = createPhysicalEngine();
  const measured = checked(engine, flare);
  const republished = { ...change(flare, { volume: 10 }), material: { opacity: 0.5 }, preferences: { mirror: true } };
  const next = checked(engine, republished, { publicationRevision: 2 });
  expect(next.stats.derivations).toBe(0);
  expect(next.measurements).toBe(measured.measurements);
  const changed = checked(engine, flare, request('fillPercentage', 65));
  expect(changed.stats.derivations).toBe(0);
  const base = patchedDesign(flare, changed.patch);
  const lock = checked(engine, base, request('lockVolume', true));
  expect(lock.lockedWorkingMl).toBe(changed.achievedWorkingMl);
  expect(lock.stats.derivations).toBe(0);
  const release = checked(engine, base, { ...request('lockVolume', false), lockedWorkingMl: lock.lockedWorkingMl });
  expect(release.stats.derivations).toBe(0);
  expect(release.lockedWorkingMl).toBeNull();
  const restore = checked(engine, base, request('preserveProfileProportions', true));
  expect(restore.stats.derivations).toBe(0);
  expect(restore.patch.preferences.preserveProfileProportions).toBe(true);
});

test('one preparation serves a gesture, independent compact trials and fresh final verification', () => {
  const engine = createPhysicalEngine();
  const first = checked(engine, flare);
  const preview = checked(engine, flare, { ...request('height', 100), phase: 'preview' });
  expect(preview.stats).toMatchObject({ preparations: 0, cacheHits: 1 });
  expect(preview.stats.derivations).toBeGreaterThan(1);
  expect(checked(engine, flare).measurements).toBe(first.measurements);
  const final = checked(engine, flare, request('height', 100));
  expect(final.measurements).toEqual(preview.measurements);
  expect(final.measurements).not.toBe(preview.measurements);
  expect(final.stats.derivations).toBe(preview.stats.derivations);
  const committed = checked(engine, patchedDesign(flare, final.patch), { geometryRevision: 2 });
  expect(committed.stats.derivations).toBe(0);
  expect(committed.measurements).toBe(final.measurements);
  const limited = checked(engine, flare, { ...request('diameter', 90), maxEvaluations: 2 });
  expect(limited).toMatchObject({ ok: false, reason: 'evaluation-limit', patch: null, measurements: null });
});

test('source, policy, construction options and disposal invalidate the matching data', () => {
  const engine = createPhysicalEngine();
  const first = checked(engine, flare);
  const same = checked(engine, flare);
  expect(same.measurements).toBe(first.measurements);
  const resized = checked(engine, change(flare, { height: 110 }));
  expect(resized.stats).toMatchObject({ preparations: 0, derivations: 1 });
  const limited = checked(engine, flare, { geometryOptions: { capacity: { maxSliceVisits: 1 } } });
  expect(limited.measurements.capacity.available).toBe(false);
  const sublevel = checked(engine, flare, { geometryOptions: { capacity: { fillHeight: 25 } } });
  expect(sublevel.stats.derivations).toBe(1);
  expect(sublevel.measurements.capacity.available).toBe(true);
  const job = createJob(flare);
  for (const key of ['construction', 'classifier', 'integrator', 'validation', 'measurement', 'solver']) {
    // Directly exercise the internal cache key. The protocol rejects
    // unrecognized versions before dispatch in normal operation.
    const ticket = { ...job.ticket, policy: { ...job.ticket.policy, [key]: job.ticket.policy[key] + 1 } };
    expect(engine.execute({ ...job, ticket }).stats.preparations).toBe(1);
  }
  for (const fields of [{ sourceRevision: 2 }, { epoch: 2 }, { lifetime: 2 }, { session: 'new' }]) {
    expect(checked(engine, flare, fields).stats).toMatchObject({ preparations: 1, derivations: 1 });
  }
  const baseline = checked(engine, flare);
  const draft = checked(engine, flare, { context: 'draft' });
  expect(draft.measurements).toEqual(baseline.measurements);
  expect(draft.measurements).not.toBe(baseline.measurements);
  engine.clear('draft');
  expect(checked(engine, flare).measurements).toBe(baseline.measurements);
  expect(checked(engine, flare, { context: 'draft' }).stats.derivations).toBe(1);
  for (let i = 0; i < 2; i++) {
    expect(checked(engine, flare, { context: 'candidate' }).stats.derivations).toBe(1);
  }
  engine.clear();
  expect(checked(engine, flare).stats.preparations).toBe(1);
});

test('mutable callers cannot change a prepared profile, its identifiers or frozen measurement records', () => {
  const design = measurementDesign('flare', {}, true);
  const engine = createPhysicalEngine();
  Object.freeze(design.profile);
  const original = checked(engine, design);
  expect(Object.isFrozen(design.profile.editor)).toBe(false);
  design.profile.editor.segments[0].id = 'changed';
  const updated = checked(engine, design);
  expect(updated.stats.preparations).toBe(1);
  expect(updated.measurements).toEqual(deriveDesignGeometry(design).physicalMeasurements);
  expect(Object.isFrozen(original.measurements.source)).toBe(true);
  const wrongShape = { ...design, profile: { ...design.profile, editor: {
    ...design.profile.editor, segments: { ...design.profile.editor.segments }
  } } };
  expect(checked(engine, wrongShape)).toMatchObject({ ok: false, reason: 'invalid-source' });
  design.profile.editor.segments[0].from = 'bad';
  expect(checked(engine, design)).toMatchObject({ ok: false, reason: 'invalid-source', patch: null });
});

test('legacy dual-source conflict evidence is required for a valid unchanged draft', () => {
  const engine = createPhysicalEngine();
  const design = active(editableFile);
  const draft = { context: 'draft', operation: 'apply' };
  expect(checked(engine, design, draft).measurements.source.representation).toBe('legacy-samples');
  const inconsistent = { ...design, profile: { ...design.profile, conflict: !design.profile.conflict } };
  expect(checked(engine, inconsistent, draft)).toMatchObject({ ok: false, reason: 'invalid-source', patch: null });
});

test('manual locked compensation repeats the bounded solve, requires the exact proposal and preserves handles', () => {
  const engine = createPhysicalEngine();
  const design = smoothWaist(6);
  const before = JSON.stringify(design);
  const options = { lockedWorkingMl: 135.55 };
  const expected = previewProfileResize(design, options);
  const preview = checked(engine, design, { ...options, context: 'draft', operation: 'draft', phase: 'final' });
  expect(preview.measurements).toEqual(expected.measurements);
  expect(preview.patch.dimensions).toMatchObject(expected.proposedSize);
  const intent = { proposedSize: expected.proposedSize };
  const fields = { ...options, context: 'draft', operation: 'apply', intent };
  const applied = checked(engine, design, fields);
  expect(applied.measurements).toEqual(applyProfileResize(design, expected, options).measurements);
  expect(applied.stats).toMatchObject({ preparations: 0, cacheHits: 1 });
  expect(applied.stats.derivations).toBeGreaterThan(1);
  const wrong = { proposedSize: { ...intent.proposedSize, height: 99 } };
  expect(checked(engine, design, { ...fields, intent: wrong })).toMatchObject({
    ok: false, reason: 'stale-preview', patch: null, lockedWorkingMl: 135.55
  });
  expect(JSON.stringify(design)).toBe(before);
});

test.each([
  [measurementDesign('slopingReturn'), { height: 100, diameter: 80 }],
  [measurementDesign('twoCrests'), { workingMl: 12 }],
  [sampleDesign(inward(0, 2)), { workingMl: 9 }],
  [sampleDesign(inward(0, -8)), { workingMl: 1 }],
  [sampleDesign(inward(0, 1e-9)), { workingMl: 100 }],
  [measurementDesign('flare', { rimRadius: 1 }), { height: 100 }],
  [bowlDesign(1025), { height: 100 }]
])('prepared execution preserves exact 3a.7 measurements and refusal rules %#', (design, intent) => {
  const engine = createPhysicalEngine();
  const direct = solvePhysicalSize(design, intent);
  const result = checked(engine, design, { operation: 'solve', intent });
  expect(result.ok).toBe(direct.ok);
  expect(result.reason).toBe(direct.reason);
  expect(result.evaluations).toBe(direct.evaluations);
  expect(result.residuals).toEqual(direct.residuals);
  expect(result.measurements).toEqual(direct.measurements);
  expect(result.patch?.dimensions).toEqual(direct.design?.dimensions);
});
