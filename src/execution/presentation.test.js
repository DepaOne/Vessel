import { createEditHost } from './editHost';
import { createSyncTransport } from './syncTransport';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import { readProject } from '../utils/wareDocument';
import file from '../testFixtures/step0/default.json';

const style = { mode: 'surface' };
const cylinder = growthDesign('cylinder');
beforeAll(async () => { await installTestGrowth(); });
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

function delayed(design = cylinder, options = {}, pendingStart = false) {
  const jobs = [];
  const host = createEditHost({ design, presentation: style, ...options, createTransport: () => {
    const sync = createSyncTransport();
    return { ...sync, run(job, reply, fail) {
      sync.run(job, response => jobs.push({ job, response, fail,
        deliver: (packet = response) => reply(packet) }), fail);
    } };
  } });
  function next(operation) {
    const task = jobs.shift();
    expect(task?.job.ticket.operation).toBe(operation);
    return task;
  }
  const finish = operation => next(operation).deliver();
  host.measure();
  if (!pendingStart) finish('measure');
  return { host, jobs, next, finish, read: host.getSnapshot };
}

test.each(['slider', 'cancel', 'failure'])('recovers an interrupted first measure after %s', action => {
  const { host, next, finish, read } = delayed(cylinder, {}, true);
  const superseded = next('measure');
  if (action === 'slider') host.beginGesture('wallThickness').end();
  if (action === 'cancel') host.beginDraft().cancel();
  if (action === 'failure') host.edit('height', -5);
  superseded.deliver();
  if (action === 'failure') finish('edit');
  finish('measure');
  finish('display');
  expect(read().pending).toBe(false);
  expect(read().display.measurements).toBe(read().measurements);
  expect(read().measurements.material.available).toBe(true);
  expect(read().undoCount).toBe(0);
  expect(!!read().error).toBe(action === 'failure');
  host.dispose();
});

test('mode changes coalesce across calculation and delivery without repeating a physical derive', () => {
  const { host, next, read, jobs } = delayed();
  const old = next('display');
  host.setPresentation({ mode: 'wireframe' });
  host.setPresentation({ mode: 'section' });
  old.deliver();
  const fresh = next('display');
  expect(fresh.job.ticket.intent.spec.mode).toBe('section');
  expect(fresh.job.ticket.intent.presentationRevision).toBeGreaterThan(old.job.ticket.intent.presentationRevision);
  old.deliver();
  expect(read().display).toBeNull();
  fresh.deliver();
  expect(read().display.stats.derivations).toBe(0);
  host.edit('height', 100);
  const physical = next('edit');
  host.setPresentation({ mode: 'technical', roughness: 0.05 });
  physical.deliver();
  expect(read()).toMatchObject({ undoCount: 1, displayPending: true, measurements: { material: { height: 100 } } });
  const view = next('display');
  view.deliver();
  const { display, measurements, geometryRevision } = read();
  expect(display.measurements).toBe(measurements);
  expect(display.ticket.geometryRevision).toBe(geometryRevision);
  expect(display.ticket.intent.physicalRequestId).toBe(physical.job.ticket.requestId);
  expect(display).toMatchObject({ stats: { derivations: 0 }, spec: { mode: 'technical', quality: 'full', roughness: 0.05 } });
  fresh.deliver();
  physical.deliver();
  view.deliver();
  expect(read().display).toBe(display);
  expect(read().undoCount).toBe(1);
  expect(jobs).toHaveLength(0);
  host.dispose();
});

test.each(['quality', 'revision', 'index', 'mode', 'bounds', 'position'])('rejects damaged %s without losing a verified edit', key => {
  const { host, read, next, finish } = delayed();
  finish('display');
  host.edit('height', 88);
  finish('edit');
  const task = next('display');
  const { result, ticket } = task.response;
  const p = result.payload;
  if (key === 'index') p.index[0] = 65535;
  if (key === 'bounds') p.bounds.maxY += 10;
  if (key === 'mode') p.mode = 'wireframe';
  if (key === 'position') p.position[12] = NaN;
  if (key === 'quality') p.quality = 'preview';
  task.deliver({ result, ticket: key === 'revision' ? { ...ticket, geometryRevision: 1 } : ticket });
  expect(read()).toMatchObject({ displayError: 'invalid-reply', display: null,
    undoCount: 1, design: { dimensions: { height: 88 } }, measurements: { material: { height: 88 } } });
  host.setPresentation(style);
  finish('display');
  expect(read().display.ticket.generation).toBeGreaterThan(ticket.generation);
  expect(read().display.measurements).toBe(read().measurements);
  expect(read().undoCount).toBe(1);
  host.dispose();
});

test('invalidating restoration on draft change, cancellation during Apply and undo while presenting', () => {
  const { host, next, finish, read } = delayed(growthDesign('waist'), { graceMs: 0 });
  finish('display');
  const original = read().display;
  const draft = host.beginDraft();
  draft.change(growthDesign('waist', 2));
  draft.flush();
  finish('draft');
  finish('display');
  expect(read().display.spec.quality).toBe('preview');
  jest.advanceTimersByTime(100);
  const obsolete = next('display');
  draft.change(growthDesign('waist', 1));
  draft.apply();
  const apply = next('apply');
  draft.cancel();
  apply.deliver();
  obsolete.deliver();
  expect(read().display).toBe(original);
  expect(read().undoCount).toBe(0);
  host.edit('height', 70);
  finish('edit');
  const tall = next('display');
  host.undo();
  tall.deliver();
  finish('measure');
  const restored = next('display');
  host.redo();
  restored.deliver();
  finish('measure');
  finish('display');
  expect(read().display).toMatchObject({ spec: { quality: 'full' }, ticket: { epoch: 3 } });
  expect(read().undoCount).toBe(1);
  expect(read().display.measurements.material.height).toBeCloseTo(70, 7);
  host.dispose();
});

test('same-ID replacement and disposal invalidate display buffers before installation', () => {
  const doc = readProject(file).document;
  const { host, read, next, finish } = delayed(Object.values(doc.designs)[0]);
  const old = next('display');
  expect(host.beginOpen().complete(doc)).toBe(true);
  host.measure();
  old.deliver();
  finish('measure');
  const current = next('display');
  expect(read().display).toBeNull();
  expect(current.job.ticket.session).not.toBe(old.job.ticket.session);
  host.dispose();
  current.deliver();
  expect(read().disposed).toBe(true);
});

test('default Volume captures the historical integral. Fill and locked axis edits verify it without resizing on unlock', () => {
  const host = createEditHost({ document: readProject(file).document, presentation: style });
  host.measure();
  host.edit('targetUsableVolume', 225);
  const start = host.getSnapshot();
  expect(start.measurements.generated.historicalWorkingMl).toBeCloseTo(225, 7);
  host.edit('fillPercentage', 80);
  const filled = host.getSnapshot();
  expect(filled.measurements.generated.historicalWorkingMl).toBeCloseTo(200, 7);
  expect(filled.geometryRevision).toBe(start.geometryRevision);
  host.edit('lockVolume', true);
  host.edit('height', 110);
  const sized = host.getSnapshot();
  expect(sized.measurements.material.height).toBe(110);
  expect(sized.measurements.generated.historicalWorkingMl).toBeCloseTo(200, 7);
  expect(sized.lockedWorkingMl).toBe(filled.measurements.generated.historicalWorkingMl);
  host.edit('lockVolume', false);
  expect(host.getSnapshot().design).toEqual(sized.design);
  expect(host.getSnapshot().lockedWorkingMl).toBeNull();
  host.dispose();
});
