/** @jest-environment node */
import { createEditHost } from './editHost';
import { createSyncTransport } from './syncTransport';
import { readProject, validateDocument } from '../utils/wareDocument';
import { defaultSolidOverrides, getSolidPiece, splitSolidPiece } from '../domain/solidAppearance';
import { measurementDesign, sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';
import originalFile from '../testFixtures/step0/default.json';

function orderedDocument() {
  const { document } = readProject(originalFile);
  const design = document.designs[document.placements[0].designId];
  const { profile, dimensions } = sampleDesign(underside(0));
  document.designs[design.id] = { ...design, profile, dimensions };
  document.designs.inactive = { ...design, id: 'inactive' };
  return validateDocument(document);
}

function paused(document) {
  const replies = [];
  const host = createEditHost({ document, graceMs: 0, createTransport() {
    const sync = createSyncTransport();
    return { ...sync, run(job, reply, fail) {
      sync.run(job, data => { replies.push(() => reply(data)); }, fail);
    } };
  } });
  return { host, replies };
}

test('identical-content, same-ID replacement clears history, anchors, queued edits and late failures', () => {
  const document = orderedDocument();
  const { host, replies } = paused(document);
  host.edit('height', 100);
  replies[0]();
  host.edit('lockVolume', true);
  replies[1]();
  host.edit('height', 0);
  host.edit('fillPercentage', 80);
  const replacement = host.beginOpen();
  expect(replacement.complete(document)).toBe(true);
  host.edit('diameter', 99);
  const next = host.getSnapshot();
  expect(next).toMatchObject({ session: '2', undoCount: 0, redoCount: 0, error: null, pending: true,
    lockedWorkingMl: null, measurements: null });
  replies[2]();
  expect(host.getSnapshot()).toEqual(next);
  replies[3]();
  expect(host.getSnapshot()).toMatchObject({ session: '2', undoCount: 1, pending: false, error: null });
  expect(replies).toHaveLength(4);
  host.dispose();
});

test('failed, cancelled and superseded reads preserve an outstanding Apply and the old session', async () => {
  const document = orderedDocument();
  const { host, replies } = paused(document);
  const draft = host.beginDraft();
  const start = host.getSnapshot().design;
  const changed = { ...start, profile: measurementDesign('flare', {}, true).profile };
  draft.change(changed);
  draft.apply();
  const pending = host.getSnapshot();
  const older = host.beginOpen();
  expect(host.beginOpen().complete({ ...document, version: 999 })).toBe(false);
  expect(older.complete(document)).toBe(false);
  const cancelled = host.beginOpen();
  cancelled.cancel();
  expect(cancelled.complete(document)).toBe(false);
  expect(host.getSnapshot()).toEqual(pending);
  replies[0]();
  expect(host.getSnapshot()).toMatchObject({ session: '1', design: changed, undoCount: 1, draft: null });
  const save = await host.saveSnapshot();
  expect(save.document.designs.inactive).toEqual(document.designs.inactive);
  expect(readProject(JSON.parse(JSON.stringify(save.document))).document).toEqual(save.document);
  host.dispose();
});

test('a same-ID reopen revokes pending Apply, stale controls and late imports', () => {
  const document = orderedDocument();
  const { host, replies } = paused(document);
  const first = host.beginImport();
  const draft = host.beginDraft();
  const source = measurementDesign('lowerReturn').profile;
  draft.change({ ...host.getSnapshot().design, profile: source });
  draft.apply();
  host.beginOpen().complete(document);
  replies[0]();
  expect(first.complete(source)).toBe(false);
  expect(draft.apply()).toBe(false);
  expect(draft.cancel()).toBe(false);
  const stale = host.beginImport();
  host.beginOpen().complete(document);
  expect(stale.complete(source)).toBe(false);
  const superseded = host.beginImport();
  const current = host.beginImport();
  expect(superseded.complete(source)).toBe(false);
  expect(current.complete(source)).toBe(true);
  host.beginOpen().complete(document);
  replies[1]();
  expect(host.getSnapshot()).toMatchObject({ session: '4', draft: null, undoCount: 0, pending: false,
    design: document.designs[document.placements[0].designId] });
  host.dispose();
});

test('invalid imports cannot change source, while an accepted import is one undoable edit', async () => {
  const host = createEditHost({ document: orderedDocument() });
  const start = host.getSnapshot().design;
  const pending = host.beginImport();
  host.edit('height', 60);
  expect(pending.complete(start.profile)).toBe(false);
  host.beginImport().complete({ ...start.profile, points: [] });
  expect(host.getSnapshot()).toMatchObject({ design: start, undoCount: 0, error: 'invalid-source' });
  const profile = measurementDesign('flare', {}, true).profile;
  host.beginImport().complete(profile);
  expect(host.getSnapshot()).toMatchObject({ undoCount: 1, design: { profile }, error: null });
  host.undo();
  expect((await host.saveSnapshot()).design).toEqual(start);
  host.redo();
  expect((await host.saveSnapshot()).design.profile).toEqual(profile);
  host.dispose();
});

test('migration protection survives copies and failed opens, a pending destination check cannot cross sessions', async () => {
  const host = createEditHost({ document: orderedDocument() });
  const original = { name: 'source.json' };
  expect(host.beginOpen().complete(originalFile, original)).toBe(true);
  expect(await host.saveSnapshot()).toMatchObject({ reason: 'save-as-required' });
  expect(await host.saveSnapshot(original)).toMatchObject({ reason: 'protected-original' });
  const saved = await host.saveSnapshot({ name: 'copy.json', isSameEntry: async () => false });
  expect(saved).toMatchObject({ ok: true, requiresSaveAs: true,
    document: { migration: { type: 'vessel-project', version: 6 } } });
  expect(host.beginOpen().complete(null)).toBe(false);
  expect(await host.saveSnapshot({ name: 'source.json' })).toMatchObject({ reason: 'protected-original' });
  expect(await host.saveSnapshot({ name: 'alias.json', isSameEntry: async () => true }))
    .toMatchObject({ reason: 'protected-original' });
  let agree;
  const saving = host.saveSnapshot({ name: 'later.json', isSameEntry: () => new Promise(resolve => { agree = resolve; }) });
  host.beginOpen().complete(orderedDocument());
  agree(false);
  expect(await saving).toEqual({ ok: false, reason: 'obsolete-session' });
  host.dispose();
});

test('Solid converts only explicit percentage fields and preserves existing precision', () => {
  for (const [grain, grainStrength] of [[0, 0], [1, .01], [100, 1], [125, 1.25], [300, 3]]) {
    const piece = getSolidPiece({ finish: 'porcelain', customColor: '#aaaaaa', grain });
    expect(piece).toEqual({ finish: 'porcelain', customColor: '#aaaaaa', grainStrength,
      wheelMarks: 0, particleSize: .8, particleDensity: 0 });
    expect(getSolidPiece(piece)).toEqual(piece);
  }
  expect(getSolidPiece(undefined, { grain: 300, wheelMarks: 44 })).toMatchObject({
    grainStrength: 3, wheelMarks: 44, particleSize: .8, particleDensity: 0
  });
  const saved = { finish: 'charcoal', customColor: '#aaaaaa', grain: 110.00000000000001 };
  const piece = getSolidPiece(saved);
  expect(splitSolidPiece({ ...piece, particleDensity: 4 }, saved).solid).toBeUndefined();
  expect(splitSolidPiece({ ...piece, finish: 'custom' }, saved).solid.grain).toBe(saved.grain);
});

test('v5 saves exact compatible settings and keeps one history entry for a complete recipe', async () => {
  const host = createEditHost({ document: orderedDocument() });
  const live = () => getSolidPiece(host.getSnapshot().design.material.solid, host.getSnapshot().solidOverrides);
  function commit(piece) {
    const { solid, overrides } = splitSolidPiece(piece, host.getSnapshot().design.material.solid);
    expect(host.setSolidAppearance(solid, overrides)).toBe(true);
    expect(live()).toEqual(piece);
  }
  const initial = { ...live(), grainStrength: 1.23456 };
  commit(initial);
  const terracotta = { ...initial, finish: 'custom', customColor: '#873521', grainStrength: 3, wheelMarks: 46.17578 };
  commit(terracotta);
  commit(terracotta);
  expect(host.getSnapshot().undoCount).toBe(2);
  host.undo();
  expect(live()).toEqual(initial);
  host.redo();
  expect(live()).toEqual(terracotta);
  commit({ ...terracotta, grainStrength: 6, particleSize: 1.8, particleDensity: 14 });
  const { document } = await host.saveSnapshot();
  expect(document.version).toBe(5);
  expect(document.designs[host.getSnapshot().design.id].material.solid)
    .toEqual({ finish: 'custom', customColor: '#873521', grain: 123.456 });
  expect(host.beginOpen().complete(JSON.parse(JSON.stringify(document)))).toBe(true);
  expect(live()).toEqual({ ...initial, finish: 'custom', customColor: '#873521' });
  host.dispose();
});

test('temporary Solid edits keep old files unchanged and clear only on a successful Open', async () => {
  const disk = orderedDocument();
  disk.version = 4;
  const host = createEditHost({ document: disk });
  const accepted = host.document();
  const overrides = { ...defaultSolidOverrides, particleSize: .05, particleDensity: 4 };
  expect(host.setSolidAppearance(undefined, overrides)).toBe(true);
  expect(host.getSnapshot()).toMatchObject({ solidOverrides: overrides, undoCount: 1, requiresSaveAs: false });
  expect(host.document()).toBe(accepted);
  host.undo();
  expect(host.document()).toBe(accepted);
  host.redo();
  expect((await host.saveSnapshot()).document).toEqual(disk);
  expect(host.beginOpen().complete(null)).toBe(false);
  expect(host.getSnapshot().solidOverrides).toEqual(overrides);
  expect(host.beginOpen().complete(disk)).toBe(true);
  expect(host.getSnapshot()).toMatchObject({ solidOverrides: defaultSolidOverrides, undoCount: 0 });
  host.dispose();
});

test('returning to a savable grain clears the override and Undo restores the exact earlier pair', async () => {
  const host = createEditHost({ document: orderedDocument() });
  const finish = { finish: 'porcelain', customColor: '#452318', grain: 98 };
  const local = { grainStrength: 3, wheelMarks: 46.17578, particleSize: 1.8, particleDensity: 14 };
  host.setSolidAppearance(finish, local);
  const draft = host.beginDraft();
  expect(host.setSolidAppearance(undefined, { ...local, grainStrength: 2.2 })).toBe(false);
  expect(draft.change({ ...host.getSnapshot().design, profile: measurementDesign('flare', {}, true).profile })).toBe(true);
  expect(draft.apply()).toBe(true);
  expect(host.getSnapshot()).toMatchObject({ draft: null, undoCount: 2, solidOverrides: local });
  const saved = { ...finish, grain: 200 };
  const next = { ...local, grainStrength: null };
  host.setSolidAppearance(saved, next);
  const capture = await host.saveSnapshot();
  expect(capture.design.material.solid).toEqual(saved);
  expect(host.getSnapshot()).toMatchObject({ undoCount: 3, solidOverrides: next });
  host.undo();
  expect(host.getSnapshot()).toMatchObject({ undoCount: 2, solidOverrides: local, design: { material: { solid: finish } } });
  host.redo();
  expect(host.beginOpen().complete(capture.document)).toBe(true);
  expect(host.getSnapshot()).toMatchObject({ solidOverrides: defaultSolidOverrides,
    design: { material: { solid: saved } } });
  host.dispose();
});

test('Solid upgrades protect the original Ware file and preserve inactive designs through reopen', async () => {
  const disk = orderedDocument();
  disk.version = 4;
  disk.placements.push({ id: 'second', designId: 'inactive', x: 150, y: 0 });
  const original = { name: 'source.json' };
  const host = createEditHost({ document: disk });
  expect(host.beginOpen().complete(disk, original)).toBe(true);
  expect((await host.saveSnapshot(original)).document).toEqual(disk);
  const solid = { finish: 'custom', customColor: '#873521', grain: 75 };
  const overrides = { ...defaultSolidOverrides, grainStrength: 3, wheelMarks: 46.17578 };
  expect(host.setSolidAppearance(solid, overrides)).toBe(true);
  const id = host.getSnapshot().design.id;
  expect(host.getSnapshot().requiresSaveAs).toBe(true);
  expect((await host.saveSnapshot()).reason).toBe('save-as-required');
  expect((await host.saveSnapshot(original)).reason).toBe('protected-original');
  const copy = await host.saveSnapshot({ name: 'copy.json', isSameEntry: async () => false });
  expect(copy.document.version).toBe(5);
  expect(copy.document.designs.inactive).toEqual(disk.designs.inactive);
  expect(copy.document.designs[id].material).toEqual({ ...disk.designs[id].material, solid });
  expect(host.getSnapshot().solidOverrides).toEqual(overrides);
  expect(JSON.stringify(copy.document)).not.toMatch(/solidOverrides|wheelMarks|grainStrength|particleSize|particleDensity/);
  expect(disk.designs[id].material).not.toHaveProperty('solid');

  const reopened = JSON.parse(JSON.stringify(copy.document));
  reopened.workspace.activePlacementId = 'second';
  expect(host.beginOpen().complete(reopened)).toBe(true);
  expect(host.getSnapshot().solidOverrides).toEqual(defaultSolidOverrides);
  expect(host.getSnapshot()).toMatchObject({ requiresSaveAs: false, undoCount: 0, design: disk.designs.inactive });
  const other = { ...solid, finish: 'charcoal', customColor: '#354154' };
  host.setSolidAppearance(other);
  const saved = await host.saveSnapshot();
  expect(saved.document.designs[id]).toEqual(copy.document.designs[id]);
  expect(saved.document.designs.inactive.material.solid).toEqual(other);
  host.undo();
  expect(host.document().designs).toEqual(reopened.designs);
  host.redo();
  expect(host.document()).toEqual(saved.document);
  host.dispose();
});
