/** @jest-environment node */
import { serialize, deserialize } from 'v8';
import { createJob, validateJob, validateReply } from './protocol';
import { createSyncTransport } from './syncTransport';
import { createScheduler } from './scheduler';
import { solvePhysicalSize } from '../domain/dimensionSolve';
import { editPhysicalDesign } from '../domain/physicalParameterEditing';
import { readProject } from '../utils/wareDocument';
import defaultFile from '../testFixtures/step0/default.json';
import legacy from '../testFixtures/step0/legacy.json';
import { measurementDesign, sampleDesign, underside, inward, smoothWaist } from '../testFixtures/ordered/integrationProfiles';

const clone = o => deserialize(serialize(o));
const flare = measurementDesign('flare', {}, true);
const base = sampleDesign(underside(0));
const edit = (parameter, value) => ({ type: 'set-parameter', designId: flare.id, parameter, value });
const active = file => Object.values(readProject(file).document.designs)[0];
function run(design, fields) {
  const job = createJob(design, fields);
  const transport = createSyncTransport();
  let reply;
  transport.run(job, message => { reply = clone(message); }, reason => { throw Error(reason); });
  transport.dispose();
  return { job, reply };
}

test.each([
  [base], [active(defaultFile)], [active(legacy)], [measurementDesign('lowerReturn')],
  [sampleDesign(inward(0, 1e-9))], [measurementDesign('flare', { rimRadius: 1 })],
  [smoothWaist(6)], [measurementDesign('twoCrests')]
])('validates the clone and restores immutable evidence %#', design => {
  const { job, reply } = run(design);
  expect(validateReply(job, reply)).toBe(true);
  expect(Object.isFrozen(reply.result.measurements.capacity)).toBe(true);
  expect(Object.isFrozen(reply.result.patch.dimensions)).toBe(true);
});

test.each([active(defaultFile), active(legacy)])('historical measurements agree with the submitted Fill %#', design => {
  const { job, reply } = run(design);
  reply.result.measurements.generated.historicalWorkingMl += 1;
  expect(validateReply(job, reply)).toBe(false);
});

test('the verified scrub stop is bounded worker feedback, never a saved dimension', () => {
  const { job, reply } = run(active(defaultFile));
  expect(reply.result.rimRoundnessLimit).toBe(100);
  expect(reply.result.patch.dimensions).not.toHaveProperty('rimRoundnessLimit');
  for (const limit of [NaN, -0.01, 100.01, '1']) {
    reply.result.rimRoundnessLimit = limit;
    expect(validateReply(job, reply)).toBe(false);
  }
  const old = run(active(legacy));
  old.reply.result.rimRoundnessLimit = 1;
  expect(validateReply(old.job, old.reply)).toBe(false);
});

test('percentage edits bind intent and derived radius independently', () => {
  const design = active(defaultFile);
  const intent = { ...edit('rimRoundness', 60), designId: design.id };
  const { job, reply } = run(design, { operation: 'generated-edit', intent });
  expect(reply.result.measurements.rim).toEqual({ fullRadiusMm: 1, radiusMm: 0.6 });
  expect(validateReply(job, reply)).toBe(true);
  const wrong = clone(reply);
  wrong.result.measurements.rim.radiusMm = 0.61;
  expect(validateReply(job, wrong)).toBe(false);
  const altered = clone(reply);
  altered.result.patch.dimensions.rimRoundness = 100;
  altered.result.measurements.construction.rimRoundness = 100;
  altered.result.measurements.rim.radiusMm = 1;
  expect(validateReply(job, altered)).toBe(false);
});

test('a reply cannot add a rim mode to an unrelated edit or supply a historical fallback', () => {
  const { job, reply } = run(flare, { operation: 'solve', intent: { height: 100 } });
  const altered = clone(reply);
  altered.result.patch.dimensions.rimMode = 'horizontal';
  altered.result.measurements.construction.rimMode = 'horizontal';
  expect(validateReply(job, altered)).toBe(false);
  reply.result.measurements.generated = { historicalBrimMl: 50, historicalWorkingMl: 45 };
  expect(validateReply(job, reply)).toBe(false);
});

test('every identity field and each policy component binds a single request', () => {
  const { job, reply } = run(flare, { operation: 'solve', intent: { height: 100 } });
  expect(validateJob(job)).toBe(true);
  expect(validateReply(job, reply)).toBe(true);
  for (const key of Object.keys(job.ticket)) {
    const message = clone(reply);
    delete message.ticket[key];
    expect(validateReply(job, message)).toBe(false);
  }
  for (const key of Object.keys(job.ticket.policy)) {
    const invalid = clone(job);
    invalid.ticket.policy[key] = 999;
    expect(validateJob(invalid)).toBe(false);
  }
  const wrong = clone(job);
  wrong.design.dimensions.volume++;
  expect(validateJob(wrong)).toBe(false);
});

test('the receiving side checks the actual patch, measurements, witnesses and tolerances', () => {
  const { job, reply } = run(flare, { operation: 'solve', intent: { height: 100, workingMl: 225 } });
  expect(validateReply(job, reply)).toBe(true);
  for (const corrupt of [
    r => { r.patch.profile = base.profile; },
    r => { r.patch.dimensions.thickness--; },
    r => { r.measurements.material.bounds.maxY = NaN; },
    r => { r.measurements.material.extrema.highest.pop(); },
    r => { r.measurements.capacity.workingMl += 1; },
    r => { r.measurements.spill.branch = 'other'; },
    r => { r.measurements.units.length = 'cm'; },
    r => { r.measurements.construction.height = Infinity; },
    r => { r.evaluations = 129; },
    r => { r.constraints.workingMl--; },
    r => { r.residuals.workingMl.tolerance = 10; },
    r => { r.lockedWorkingMl = 1; }
  ]) {
    const message = clone(reply);
    corrupt(message.result);
    expect(validateReply(job, message)).toBe(false);
  }
});

test('the synchronous scheduler shares physical sizing semantics including failures', () => {
  const scheduler = createScheduler({ createTransport: createSyncTransport });
  const results = [];
  const requests = [{ height: 100 }, { diameter: 95 }, { height: 100, workingMl: 225 },
    { diameter: 100, workingMl: 15 }, { workingMl: 0 }, { height: 100, diameter: 90, workingMl: 1 }];
  requests.forEach((intent, i) => {
    scheduler.submit(createJob(flare, { operation: 'solve', intent, requestId: i + 1 }), r => results.push(r));
    const expected = solvePhysicalSize(flare, intent);
    expect(results[i].reason).toBe(expected.reason);
    expect(results[i].measurements).toEqual(expected.measurements);
    expect(results[i].patch?.dimensions).toEqual(expected.design?.dimensions);
  });
  expect(scheduler.stats()).toMatchObject({ starts: 1, retries: 0, running: false });
  scheduler.dispose();
});

test('edit responses check held values, stored intention, lock and proportion preferences', () => {
  for (const intent of [edit('height', 90), edit('diameter', 60), edit('wallThickness', 4),
    edit('fillPercentage', 80), edit('rimRadius', 1), edit('targetUsableVolume', 150),
    edit('preserveProfileProportions', true), edit('lockVolume', true), edit('lockVolume', false)]) {
    for (const lockedWorkingMl of [null, 155]) {
      const { job, reply } = run(flare, { operation: 'edit', intent, lockedWorkingMl });
      expect({ parameter: intent.parameter, lockedWorkingMl, valid: validateReply(job, reply) })
        .toMatchObject({ valid: true });
      const expected = editPhysicalDesign(flare, intent, { lockedWorkingMl });
      expect(reply.result.reason).toBe(expected.reason);
      expect(reply.result.patch?.dimensions).toEqual(expected.design?.dimensions);
    }
  }
});

test.each([[flare, 'edit'], [active(legacy), 'generated-edit']])(
  'a proportion toggle cannot install a resized profile %#', (source, operation) => {
    const design = { ...source, preferences: { ...source.preferences, preserveProfileProportions: false } };
    const intent = { ...edit('preserveProfileProportions', true), designId: design.id };
    const { job, reply } = run(design, { operation, intent });
    expect(reply.result.patch.dimensions).toEqual(design.dimensions);
    expect(validateReply(job, reply)).toBe(true);
    // Even a self-consistent measurement of the same source at a different
    // construction size is ineligible for this preference-only command.
    const other = { ...design, dimensions: { ...design.dimensions, diameter: 84 } };
    const resized = run(other, { operation, intent });
    expect(validateReply(job, { ticket: job.ticket, result: resized.reply.result })).toBe(false);
  });
