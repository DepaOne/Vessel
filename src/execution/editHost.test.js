/** @jest-environment node */
import { serialize, deserialize } from 'v8';
import { createEditHost } from './editHost';
import { createSyncTransport } from './syncTransport';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { editPhysicalDesign } from '../domain/physicalParameterEditing';
import { immutableGeometrySnapshot } from '../domain/geometryOwnership';
import { measurementDesign, sampleDesign, underside, inward } from '../testFixtures/ordered/integrationProfiles';

const base = immutableGeometrySnapshot(sampleDesign(underside(0)));
const flare = immutableGeometrySnapshot(measurementDesign('flare'));
const achieved = design => deriveDesignGeometry(design).physicalMeasurements.capacity.workingMl;
const direct = (design, parameter, value, lockedWorkingMl = null) => editPhysicalDesign(design,
  { type: 'set-parameter', designId: design.id, parameter, value }, { lockedWorkingMl });

function delayed(design = base, options = {}) {
  const jobs = [];
  const createTransport = () => {
    const sync = createSyncTransport();
    return { ...sync, run(job, reply, fail) {
      sync.run(job, response => {
        const data = serialize(response);
        jobs.push({ job, fail, deliver: () => reply(deserialize(data)),
          corrupt(mutator) { const copy = deserialize(data); mutator(copy); reply(copy); } });
      }, fail);
    } };
  };
  return { jobs, host: createEditHost({ design, createTransport, ...options }) };
}

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('a queued rim scrub uses the newly confirmed thickness and keeps the first pixel back', () => {
  const design = { ...base, profile: { kind: 'default' }, dimensions: { ...base.dimensions, height: 10, thickness: 3 } };
  const { host, jobs } = delayed(design);
  host.measure();
  jobs[0].deliver();
  expect(host.getSnapshot().rimRoundnessLimit).toBe(100);
  host.edit('wallThickness', 8);
  const gesture = host.beginGesture('rimRoundness', true);
  gesture.input(100);
  gesture.input(99.5);
  gesture.end();
  jobs[1].deliver();
  expect(jobs[2].job.ticket.intent.value).toBe(47);
  jobs[2].deliver();
  expect(host.getSnapshot()).toMatchObject({ rimRoundnessLimit: 47.5, undoCount: 2,
    design: { dimensions: { thickness: 8, rimRoundness: 47 } } });
  host.dispose();
});

test.each([
  ['height', 100], ['diameter', 75], ['wallThickness', 4], ['rimRadius', 1],
  ['fillPercentage', 80], ['targetUsableVolume', 225], ['preserveProfileProportions', true],
  ['lockVolume', true], ['lockVolume', false]
])('gesture release and direct entry agree with 3a.7 for %s', (parameter, value) => {
  for (const lock of [null, achieved(flare)]) {
    const options = { design: flare, lockedWorkingMl: lock };
    const host = createEditHost(options);
    const gesture = host.beginGesture(parameter);
    gesture.input(typeof value === 'boolean' ? !value : 0);
    jest.advanceTimersByTime(16);
    expect(host.getSnapshot().design).toEqual(flare);
    expect(host.getSnapshot().undoCount).toBe(0);
    gesture.end(value);
    const result = host.getSnapshot();
    const entered = createEditHost(options);
    entered.edit(parameter, value);
    const expected = direct(flare, parameter, value, lock);
    expect(result).toEqual(entered.getSnapshot());
    expect(result).toMatchObject({ error: expected.reason, lockedWorkingMl: expected.lockedWorkingMl,
      design: expected.design ?? flare, pending: false, preview: null });
    expect(gesture.end(value)).toBe(false);
    host.dispose();
    entered.dispose();
  }
});

test.each([
  [64, 'targetUsableVolume', 136, 137], [16, 'wallThickness', 8, 4]
])('3a.4 slider counterexample Ø%s retains its frozen base', (diameter, parameter, intermediate, final) => {
  const design = { ...base, dimensions: { ...base.dimensions, diameter } };
  design.dimensions.volume = achieved(design);
  const host = createEditHost({ design });
  const gesture = host.beginGesture(parameter);
  gesture.input(intermediate);
  jest.advanceTimersByTime(16);
  expect(host.getSnapshot().preview).toBeTruthy();
  expect(host.getSnapshot().design.dimensions).toEqual(design.dimensions);
  gesture.input(final);
  expect(host.getSnapshot().preview).toBeNull();
  gesture.end();
  expect(host.getSnapshot()).toMatchObject({ design: direct(design, parameter, final).design, undoCount: 1 });
  host.dispose();
});

test('held navigation keys form one edit through the last key up, repeated ends and no-ops are inert', () => {
  const host = createEditHost({ design: base });
  host.beginGesture('height').end();
  host.edit('height', 60);
  expect(host.getSnapshot().undoCount).toBe(0);
  const g = host.beginGesture('height');
  g.keyDown('ArrowUp');
  for (let height = 61; height < 100; height++) {
    g.keyDown('ArrowUp');
    g.input(height);
  }
  g.keyDown('PageUp');
  g.keyUp('ArrowUp');
  expect(host.getSnapshot().undoCount).toBe(0);
  g.input(100);
  g.keyUp('PageUp');
  expect(g.end(100)).toBe(false);
  expect(host.getSnapshot()).toMatchObject({ undoCount: 1, design: { dimensions: { height: 100 } } });
  host.dispose();
});

function permutations(items) {
  if (!items.length) return [[]];
  return items.flatMap((x, i) => permutations(items.filter((_, j) => j !== i)).map(rest => [x, ...rest]));
}

test('all 24 orders of two stale replies, final and duplicate final install exactly once', () => {
  for (const order of permutations([0, 1, 2, 2])) {
    const { host, jobs } = delayed(base, { graceMs: 0 });
    const g = host.beginGesture('targetUsableVolume');
    g.input(101);
    jest.advanceTimersByTime(16);
    jobs[0].deliver();
    g.input(0);
    jest.advanceTimersByTime(16);
    g.end(102);
    for (const index of order) jobs[index].deliver();
    expect(host.getSnapshot()).toMatchObject({ error: null, pending: false, undoCount: 1,
      design: direct(base, 'targetUsableVolume', 102).design });
    expect(host.stats().preemptions).toBe(1);
    host.dispose();
  }
});

test('a following confirmation binds only after the first final has settled, including a second range', () => {
  const { host, jobs } = delayed(flare);
  host.edit('height', 100);
  const second = host.beginGesture('diameter');
  second.input(120);
  jest.advanceTimersByTime(100);
  expect(jobs).toHaveLength(1);
  second.end();
  expect(host.edit('wallThickness', 4)).toBe(false);
  jobs[0].deliver();
  const first = direct(flare, 'height', 100).design;
  expect(jobs[1].job.design).toEqual(first);
  expect(host.getSnapshot()).toMatchObject({ pending: true, undoCount: 1, preview: null });
  jobs[0].fail('obsolete');
  jobs[1].deliver();
  expect(host.getSnapshot()).toMatchObject({ design: direct(first, 'diameter', 120).design, undoCount: 2,
    pending: false, error: null });
  host.dispose();
});

test('undo, redo and save never adopt provisional work or silently solve restored targets', async () => {
  const { host, jobs } = delayed();
  const g = host.beginGesture('height');
  g.input(100);
  host.undo();
  expect(jobs[0].job.ticket.phase).toBe('final');
  expect(await host.saveSnapshot()).toMatchObject({ ok: false, reason: 'busy' });
  jobs[0].deliver();
  expect(host.getSnapshot()).toMatchObject({ design: base, epoch: 2, undoCount: 0, redoCount: 1 });
  expect(jobs[1].job.ticket.operation).toBe('measure');
  expect((await host.saveSnapshot()).design).toEqual(base);
  host.redo();
  jobs[1].deliver();
  jobs[2].deliver();
  const edited = direct(base, 'height', 100).design;
  expect(host.getSnapshot()).toMatchObject({ design: edited, epoch: 3, undoCount: 1, redoCount: 0 });
  expect((await host.saveSnapshot()).design).toEqual(edited);
  expect(Object.keys(host.history().byDesign[base.id].past[0]).sort()).toEqual(['after', 'before', 'label']);
  host.dispose();
});

test('failure restores redo and transient anchors, successful edits clear redo and history stays bounded', () => {
  const design = sampleDesign(inward(0, -8));
  const host = createEditHost({ design });
  host.edit('lockVolume', true);
  host.edit('targetUsableVolume', 100);
  host.undo();
  const start = host.getSnapshot();
  expect(start).toMatchObject({ design, lockedWorkingMl: achieved(design), redoCount: 1 });
  const g = host.beginGesture('targetUsableVolume');
  g.input(125);
  jest.advanceTimersByTime(16);
  g.end(1);
  expect(host.getSnapshot()).toMatchObject({ design: start.design, error: 'support-boundary',
    lockedWorkingMl: start.lockedWorkingMl, undoCount: 0, redoCount: 1 });
  host.redo();
  expect(host.getSnapshot().lockedWorkingMl).toBe(100);
  host.undo();
  host.edit('lockVolume', false);
  for (let n = 0; n < 104; n++) host.edit('height', 70 + n / 2);
  expect(host.getSnapshot()).toMatchObject({ undoCount: 100, redoCount: 0 });
  expect(host.history().byDesign.test.past[0].before.dimensions.height).toBe(71.5);
  host.dispose();
});

test('an unverified or exhausted answer cannot replace history, a subsequent confirmed action still runs', () => {
  const { host, jobs } = delayed();
  host.edit('height', 100);
  host.edit('diameter', 70);
  jobs[0].corrupt(r => { r.result.measurements.material.height++; });
  jobs[1].corrupt(r => { r.result.patch.dimensions.thickness = 2; });
  expect(jobs[2].job.design).toEqual(base);
  jobs[2].deliver();
  expect(host.getSnapshot()).toMatchObject({ design: direct(base, 'diameter', 70).design, undoCount: 1, error: null });
  host.dispose();
  const limited = createEditHost({ design: flare, maxEvaluations: 2 });
  limited.edit('height', 100);
  expect(limited.getSnapshot()).toMatchObject({ design: flare, error: 'evaluation-limit', undoCount: 0 });
  limited.dispose();
});

test('a changed following gesture suppresses the preceding failure as soon as it binds', () => {
  const { host, jobs } = delayed();
  host.edit('height', 0);
  const g = host.beginGesture('height');
  g.input(80);
  jobs[0].deliver();
  expect(host.getSnapshot()).toMatchObject({ error: null, pending: true, undoCount: 0 });
  g.end();
  jobs[1].deliver();
  expect(host.getSnapshot()).toMatchObject({ error: null, pending: false, undoCount: 1 });
  host.dispose();
});

test('Apply before cadence reads the last actual move, and Cancel during Apply revokes even cleanup', () => {
  const { host, jobs } = delayed(base, { graceMs: 0 });
  const first = host.beginDraft();
  first.change(measurementDesign('downWall'));
  first.change(flare);
  first.apply();
  expect(jobs[0].job.design).toEqual(flare);
  expect(jobs[0].job.ticket.operation).toBe('apply');
  first.cancel();
  const next = host.beginDraft();
  const target = measurementDesign('slopingReturn', {}, true);
  next.change(target);
  next.apply();
  expect(first.apply()).toBe(false);
  expect(first.cancel()).toBe(false);
  jobs[0].deliver();
  jobs[0].fail('late-failure');
  expect(host.getSnapshot()).toMatchObject({ draft: target, pending: true, design: base, undoCount: 0 });
  jobs[1].deliver();
  jest.advanceTimersByTime(250);
  expect(jobs).toHaveLength(2);
  expect(host.getSnapshot()).toMatchObject({ draft: null, pending: false, design: target, undoCount: 1 });
  host.undo();
  expect(host.getSnapshot().design).toEqual(base);
  jobs[2].deliver();
  host.redo();
  expect(host.getSnapshot().design).toEqual(target);
  jobs[3].deliver();
  host.dispose();
});

test('the draft timer reads the current model and exposes retained evidence only on invalid drafts', () => {
  const host = createEditHost({ design: base });
  const draft = host.beginDraft();
  draft.change(flare);
  jest.advanceTimersByTime(100);
  const second = measurementDesign('lowerReturn');
  draft.change(second);
  jest.advanceTimersByTime(20);
  expect(host.getSnapshot().preview.measurements).toEqual(deriveDesignGeometry(second).physicalMeasurements);
  draft.change({ ...second, profile: { ...second.profile, points: [] } });
  expect(host.getSnapshot().preview).toBeNull();
  draft.apply();
  expect(host.getSnapshot()).toMatchObject({ design: base, error: 'invalid-source', undoCount: 0,
    preview: { freshness: 'retained', retained: { design: second }, measurements: null } });
  draft.change(sampleDesign(inward(0, -50)));
  jest.advanceTimersByTime(120);
  expect(host.getSnapshot().preview).toMatchObject({ freshness: 'current',
    measurements: { exterior: { available: true }, material: { available: false } } });
  draft.undo();
  draft.undo();
  expect(host.getSnapshot()).toMatchObject({ draft: second, preview: null, undoCount: 0 });
  draft.redo();
  draft.apply();
  expect(host.getSnapshot().error).toBe('invalid-source');
  draft.undo();
  draft.apply();
  expect(host.getSnapshot()).toMatchObject({ design: second, error: null, undoCount: 1 });
  host.dispose();
});

test('the locked draft is free until an explicit acceptance of its exact latest compensation', () => {
  const lock = achieved(base);
  const host = createEditHost({ design: base, lockedWorkingMl: lock });
  const draft = host.beginDraft();
  const edited = measurementDesign('flare', {}, true);
  draft.change(edited);
  draft.apply();
  const preview = host.getSnapshot().preview;
  expect(preview.proposedSize).not.toMatchObject({ height: 60, diameter: 80 });
  expect(host.getSnapshot()).toMatchObject({ draft: edited, design: base, undoCount: 0 });
  draft.change(measurementDesign('lowerReturn'));
  draft.undo();
  expect(draft.apply(preview)).toBe(false);
  jest.advanceTimersByTime(120);
  const current = host.getSnapshot().preview;
  expect(draft.apply({ ...current })).toBe(false);
  expect(draft.apply(current)).toBe(true);
  const state = host.getSnapshot();
  expect(state).toMatchObject({ design: { profile: edited.profile, dimensions: current.proposedSize },
    lockedWorkingMl: lock, draft: null, undoCount: 1, pending: false });
  expect(state.measurements.capacity.workingMl).toBeCloseTo(lock, 7);
  expect(edited.dimensions).toMatchObject({ height: 60, diameter: 80 });
  host.dispose();
});

test('a newer move or local undo invalidates a delayed preview and pending Apply immediately', () => {
  const { host, jobs } = delayed(base, { graceMs: 0 });
  const draft = host.beginDraft();
  draft.change(flare);
  jest.advanceTimersByTime(120);
  draft.change(measurementDesign('lowerReturn'));
  jobs[0].deliver();
  expect(host.getSnapshot()).toMatchObject({ pending: true, preview: null });
  // Freeing the slot immediately starts the newest drawing. Neither that
  // sample nor the Apply it precedes can outlive the subsequent local undo.
  expect(jobs[1].job.ticket.operation).toBe('draft');
  draft.apply();
  expect(jobs[2].job.ticket.operation).toBe('apply');
  draft.undo();
  jobs[1].deliver();
  jobs[2].deliver();
  expect(host.getSnapshot()).toMatchObject({ draft: flare, design: base, error: null, undoCount: 0 });
  draft.apply();
  expect(jobs[3].job.design).toEqual(flare);
  jobs[3].deliver();
  expect(host.getSnapshot()).toMatchObject({ draft: null, design: flare, undoCount: 1 });
  host.dispose();
});

test('repeated cancellation and disposal release timers and silence old callbacks', () => {
  const onChange = jest.fn();
  const { host, jobs } = delayed(base, { onChange });
  for (let i = 0; i < 20; i++) {
    const d = host.beginDraft();
    d.change(flare);
    d.cancel();
  }
  host.edit('diameter', 100);
  host.dispose();
  host.dispose();
  onChange.mockClear();
  jobs[0].deliver();
  jobs[0].fail('obsolete');
  jest.runAllTimers();
  expect(jest.getTimerCount()).toBe(0);
  expect(onChange).not.toHaveBeenCalled();
  expect(host.stats()).toMatchObject({ running: false, disposed: true, starts: 1, retirements: 1 });
});

test('verified locked Apply feeds a subsequent read without preparing or deriving a second time', () => {
  const captures = [];
  const host = createEditHost({ design: base, lockedWorkingMl: achieved(base), createTransport() {
    const sync = createSyncTransport();
    return { ...sync, run(job, reply, fail) {
      sync.run(job, message => { captures.push(message.result.stats); reply(message); }, fail);
    } };
  } });
  const draft = host.beginDraft();
  draft.change(flare);
  draft.apply();
  draft.apply(host.getSnapshot().preview);
  const applied = host.getSnapshot().measurements;
  host.measure();
  expect(captures[2]).toMatchObject({ preparations: 0, derivations: 0, cacheHits: 1 });
  expect(host.getSnapshot().measurements).toBe(applied);
  host.dispose();
});
