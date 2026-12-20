/** @jest-environment node */
import { createEditHost } from './editHost';
import { createSyncTransport } from './syncTransport';
import { readProject, validateDocument } from '../utils/wareDocument';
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
