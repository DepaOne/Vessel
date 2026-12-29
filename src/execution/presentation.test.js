import { createEditHost } from './editHost';
import { createSyncTransport } from './syncTransport';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import { readProject } from '../utils/wareDocument';
import { createConstruction } from '../domain/profileConstruction';
import { defaultSolidAppearance, defaultSolidOverrides } from '../domain/solidAppearance';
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

test('reference-only Apply, Undo and Redo retain the verified view and locks without any jobs', () => {
  const { host, jobs, finish, read } = delayed();
  finish('display');
  host.edit('lockVolume', true);
  finish('edit');
  finish('display');
  const before = read();
  expect(before.lockedWorkingMl).toBeGreaterThan(0);
  const draft = host.beginDraft();
  draft.flush();
  finish('draft');
  finish('display');
  const grid = { ...createConstruction(), visible: true, baseline: -6.5 };
  function checkReferences(expected) {
    expect(read().design.preferences?.construction).toEqual(expected);
    expect(read().lockedWorkingMl).toBe(before.lockedWorkingMl);
    expect(read().measurements).toBe(before.measurements);
    expect(read().display).toBe(before.display);
    expect(jobs).toHaveLength(0);
  }
  expect(draft.apply(read().preview, grid)).toBe(true);
  checkReferences(grid);
  expect(host.undo()).toBe(true);
  checkReferences(undefined);
  expect(host.redo()).toBe(true);
  checkReferences(grid);
  host.dispose();
});

test('finish, colour and grain use one history step per commit and never replace the verified display', () => {
  const { host, jobs, finish, read } = delayed(cylinder, { document: readProject(file).document });
  finish('display');
  host.edit('lockVolume', true);
  finish('generated-edit');
  finish('display');
  const before = read();
  const red = { ...defaultSolidAppearance, finish: 'red-oxide' };
  const custom = { ...red, finish: 'custom', customColor: '#7d90af' };
  const grain = { ...custom, grain: 200 };
  const verify = (solid, count) => {
    expect(read().design.material).toEqual({ ...before.design.material, ...(solid && { solid }) });
    expect(read().design.profile).toBe(before.design.profile);
    expect(read().design.dimensions).toBe(before.design.dimensions);
    expect(read().lockedWorkingMl).toBe(before.lockedWorkingMl);
    expect(read().measurements).toBe(before.measurements);
    expect(read().display).toBe(before.display);
    expect(read().geometryRevision).toBe(before.geometryRevision);
    expect(read().sourceRevision).toBe(before.sourceRevision);
    expect(read().undoCount).toBe(before.undoCount + count);
    expect(jobs).toHaveLength(0);
  };
  expect(host.setSolidAppearance({ ...red, exposure: 2 })).toBe(false);
  verify(null, 0);
  expect(host.setSolidAppearance(red)).toBe(true);
  verify(red, 1);
  expect(host.setSolidAppearance({ ...red })).toBe(true);
  verify(red, 1);
  host.setSolidAppearance(custom);
  host.setSolidAppearance(grain);
  verify(grain, 3);
  host.undo();
  verify(custom, 2);
  host.undo();
  verify(red, 1);
  host.undo();
  verify(null, 0);
  host.redo();
  verify(red, 1);
  host.setSolidAppearance({ ...red, grain: 0 });
  verify({ ...red, grain: 0 }, 2);
  expect(read().redoCount).toBe(0);
  host.dispose();
});

test('a Solid recipe and temporary piece edits share normal Undo without changing physical inputs', () => {
  const { host, jobs, finish, read, next } = delayed(cylinder, { document: readProject(file).document });
  finish('display');
  const custom = { finish: 'custom', customColor: '#dadbe0', grain: 137 };
  const porcelain = { ...custom, finish: 'porcelain' };
  host.setSolidAppearance(custom);
  const before = read();
  const recipe = { ...defaultSolidOverrides, grainStrength: 3, wheelMarks: 44 };
  expect(host.setSolidAppearance(porcelain, recipe)).toBe(true);
  expect(host.setSolidAppearance({ ...porcelain }, { ...recipe })).toBe(true);
  expect(read()).toMatchObject({ undoCount: 2, solidOverrides: recipe, design: { material: { solid: porcelain } } });
  expect(read().display).toBe(before.display);
  expect(read().measurements).toBe(before.measurements);
  expect(read().design.profile).toBe(before.design.profile);
  host.undo();
  expect(read().design.material.solid).toEqual(custom);
  expect(read().solidOverrides).toEqual(defaultSolidOverrides);
  host.redo();
  const active = read().design;
  const local = { grainStrength: 10, wheelMarks: 100, particleSize: 4, particleDensity: 30 };
  expect(host.setSolidAppearance(undefined, local)).toBe(true);
  local.grainStrength = 2.8;
  local.particleSize = .05;
  expect(read().solidOverrides).toEqual({ grainStrength: 10, wheelMarks: 100, particleSize: 4, particleDensity: 30 });
  expect(Object.isFrozen(read().solidOverrides)).toBe(true);
  expect(read().design).toBe(active);
  host.undo();
  expect(read().solidOverrides).toEqual(recipe);
  expect(read().design).toBe(active);
  expect(jobs).toHaveLength(0);
  host.edit('height', 73);
  const edit = next('generated-edit');
  expect(JSON.stringify(edit.job)).not.toMatch(/solidOverrides|wheelMarks|grainStrength|particleSize|particleDensity/);
  edit.deliver();
  finish('display');
  expect(read()).toMatchObject({ solidOverrides: recipe, undoCount: 3, redoCount: 0 });
  host.undo();
  finish('measure');
  finish('display');
  expect(read().solidOverrides).toEqual(recipe);
  host.undo();
  expect(read()).toMatchObject({ undoCount: 1, design: { material: { solid: custom } },
    solidOverrides: defaultSolidOverrides });
  expect(jobs).toHaveLength(0);
  host.dispose();
});

test('invalid Solid overrides reject the entire edit, including the saved finish', () => {
  const { host, jobs, finish, read } = delayed();
  finish('display');
  const before = read();
  for (const invalid of [null, {}, { grain: 300 }, { grainStrength: 2 }, { grainStrength: 10.00001 },
    { grainStrength: NaN }, { grainStrength: '3' }, { particleSize: .04999 }, { particleSize: 4.00001 },
    { particleSize: Infinity }, { particleDensity: -1 }, { particleDensity: 30.00001 }, { particleDensity: '4' },
    { wheelMarks: -1 }, { wheelMarks: 100.01 }, { wheelMarks: '44' }, { wheelMarks: Infinity }, { haze: 10 }]) {
    const overrides = invalid && Object.keys(invalid).length ? { ...defaultSolidOverrides, ...invalid } : invalid;
    expect(host.setSolidAppearance(defaultSolidAppearance, overrides)).toBe(false);
  }
  expect(host.setSolidAppearance({ ...defaultSolidAppearance, grain: 300 }, defaultSolidOverrides)).toBe(false);
  expect(read()).toEqual(before);
  expect(jobs).toHaveLength(0);
  host.dispose();
});

test('a Solid edit keeps in-flight measurements and buffers valid without requesting another job', () => {
  const { host, jobs, finish, read } = delayed(cylinder, { document: readProject(file).document }, true);
  const clay = { ...defaultSolidAppearance, finish: 'terracotta' };
  expect(host.setSolidAppearance(clay)).toBe(true);
  host.undo();
  expect(jobs).toHaveLength(1);
  finish('measure');
  host.redo();
  expect(jobs).toHaveLength(1);
  finish('display');
  expect(read()).toMatchObject({ pending: false, displayPending: false, error: null,
    display: { freshness: 'current' }, design: { material: { solid: clay } } });
  expect(read().display.measurements).toBe(read().measurements);
  host.edit('height', 73);
  expect(host.setSolidAppearance(defaultSolidAppearance)).toBe(true);
  finish('generated-edit');
  finish('display');
  expect(read().design.dimensions.height).toBe(73);
  expect(read().design.material.solid).toEqual(defaultSolidAppearance);
  expect(jobs).toHaveLength(0);
  host.dispose();
});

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

test('draft motion stays full quality, cancellation during Apply and undo revoke obsolete packets', () => {
  const { host, next, finish, read } = delayed(growthDesign('waist'), { graceMs: 0 });
  finish('display');
  const original = read().display;
  const draft = host.beginDraft();
  draft.change(growthDesign('waist', 2));
  draft.flush();
  finish('draft');
  finish('display');
  expect(read().display.spec.quality).toBe('full');
  expect(read().display.payload.sectors).toBe(original.payload.sectors);
  jest.advanceTimersByTime(200);
  expect(read().displayPending).toBe(false);
  draft.change(growthDesign('recess'));
  draft.flush();
  finish('draft');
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

test.each(['wireframe', 'technical', 'surface'])('sustained %s drag completes one frame then samples the newest input', mode => {
  const { host, jobs, next, finish, read } = delayed(cylinder, { presentation: { mode, roughness: .01 } });
  finish('display');
  const start = read();
  const g = host.beginGesture('height');
  g.input(61);
  jest.advanceTimersByTime(1);
  const calculation = next('edit');
  for (let i = 62; i < 80; i++) g.input(i);
  calculation.deliver();
  const packet = next('display');
  for (let i = 80; i <= 100; i++) g.input(i);
  expect(jobs).toHaveLength(0);
  packet.deliver();
  expect(read()).toMatchObject({ pending: true, preview: null, undoCount: 0,
    display: { freshness: 'pending', measurements: null, spec: { mode, quality: 'full', roughness: .01 },
      payload: { sectors: start.display.payload.sectors } } });
  expect(read().display.payload).not.toBe(start.display.payload);
  expect(read().rangeFeedback.measurements.material.height).toBeCloseTo(61);
  const newest = next('edit');
  expect(newest.job.ticket.intent.value).toBe(100);
  expect(newest.job.design).toBe(calculation.job.design);
  newest.deliver();
  const superseded = next('display');
  g.input(82);
  g.end();
  superseded.deliver();
  expect(read().display.payload).toBe(packet.response.result.payload);
  finish('edit');
  finish('display');
  expect(read()).toMatchObject({ undoCount: 1, rangeFeedback: null, display: { freshness: 'current',
    measurements: { material: { height: 82 } }, spec: { mode, quality: 'full' } } });
  expect(host.stats()).toMatchObject({ starts: 1, preemptions: 0 });
  host.dispose();
});

test('a drawing edited during a solve may show motion but cannot confirm the older proposal', () => {
  const { host, next, finish, read } = delayed();
  finish('display');
  const draft = host.beginDraft();
  draft.change(growthDesign('recess'));
  jest.advanceTimersByTime(1);
  const a = next('draft');
  draft.change(growthDesign('projection'));
  a.deliver();
  draft.change(growthDesign('beaker'));
  finish('display');
  expect(read()).toMatchObject({ preview: null, display: { freshness: 'pending', measurements: null } });
  const last = next('draft');
  expect(last.job.design).toBe(read().draft);
  last.deliver();
  finish('display');
  expect(read().preview.ticket.sourceRevision).toBe(read().display.ticket.sourceRevision);
  expect(read().display.freshness).toBe('current');
  expect(read().undoCount).toBe(0);
  host.dispose();
});

test('an invalid next sample retains the last displayed drawing without restoring its proposal', () => {
  const { host, next, finish, read } = delayed();
  finish('display');
  const draft = host.beginDraft();
  const good = growthDesign('recess');
  draft.change(good);
  jest.advanceTimersByTime(1);
  const sample = next('draft');
  draft.change({ ...good, profile: { ...good.profile, editor: { ...good.profile.editor, anchors: [] } } });
  sample.deliver();
  finish('display');
  const visible = read().display;
  finish('draft');
  expect(read()).toMatchObject({ error: 'invalid-source', preview: { freshness: 'retained',
    measurements: null, retained: { sourceRevision: visible.ticket.sourceRevision, design: good } },
    display: { freshness: 'retained', measurements: null } });
  expect(read().display.payload).toBe(visible.payload);
  expect(draft.apply(read().preview)).toBe(false);
  draft.cancel();
  expect(read().design).toEqual(cylinder);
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
