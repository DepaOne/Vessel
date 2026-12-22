/** @jest-environment node */
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import { readProject, validateDocument } from '../utils/wareDocument';
import original from '../testFixtures/step0/default.json';
import { createEditHost } from './editHost';
import { createJob, validateJob, validateReply } from './protocol';
import { createPhysicalEngine } from './physicalEngine';

beforeAll(installTestGrowth);
const copy = value => JSON.parse(JSON.stringify(value));
const active = doc => doc.designs[doc.placements[0].designId];
function open(kind, changes = {}) {
  const { document } = readProject(original);
  const design = active(document);
  const { dimensions, profile } = growthDesign(kind);
  Object.assign(design, { dimensions: { ...dimensions, ...changes }, profile });
  design.preferences.preserveProfileProportions = false;
  const host = createEditHost({ document });
  host.measure();
  const edit = (key, value) => {
    host.edit(key, value);
    const state = host.getSnapshot();
    expect([key, state.error]).toEqual([key, null]);
    return state;
  };
  return { host, edit };
}

test('locks capture physical extents without rounding, persist independently and stay local to one design', async () => {
  const { host, edit } = open('return', { height: 61.987654321, diameter: 81.012345678 });
  const start = host.getSnapshot();
  const { height, diameter } = start.measurements.material;
  expect(height).toBeCloseTo(67.987654321, 11);
  expect(diameter).toBeCloseTo(87.012345678, 11);
  edit('lockHeight', true);
  const both = edit('lockDiameter', true);
  expect(both.design).toEqual({ ...start.design, dimensionLocks: { height, diameter } });
  expect(both.design.profile).toBe(start.design.profile);
  expect(both.measurements).toBe(start.measurements);
  expect(both.geometryRevision).toBe(start.geometryRevision);
  expect(host.beginImport()).toBeNull();
  const next = edit('wallThickness', 4);
  expect(next.measurements.material.height).toBeCloseTo(height, 8);
  expect(next.measurements.material.diameter).toBeCloseTo(diameter, 8);
  expect(next.design.dimensions.height).toBeCloseTo(height - 8, 8);
  const saved = copy((await host.saveSnapshot()).document);
  expect(saved.version).toBe(3);
  saved.designs.second = { ...start.design, id: 'second' };
  saved.placements.push({ ...saved.placements[0], id: 'other', designId: 'second' });
  expect(active(saved).dimensionLocks).toEqual({ height, diameter });
  expect(host.beginOpen().complete(saved)).toBe(true);
  host.measure();
  expect(host.getSnapshot()).toMatchObject({ design: next.design, undoCount: 0 });
  expect(edit('lockHeight', false).design.dimensionLocks).toEqual({ diameter });
  expect(edit('height', 80).measurements.material.diameter).toBeCloseTo(diameter, 8);
  host.undo();
  host.undo();
  expect(host.getSnapshot().design).toEqual(next.design);
  host.redo();
  expect(host.getSnapshot().design.dimensionLocks).toEqual({ diameter });
  saved.workspace.activePlacementId = 'other';
  expect(host.beginOpen().complete(saved)).toBe(true);
  host.measure();
  expect(host.getSnapshot().design.dimensionLocks).toBeUndefined();
  expect(host.getSnapshot().undoCount).toBe(0);
  expect(active(host.document()).dimensionLocks).toEqual({ height, diameter });
  host.dispose();
});

test.each(['height', 'diameter'])('%s and Volume hold on a tapered rounded cup as the wall and rim change', axis => {
  const { host, edit } = open('beaker');
  const held = axis === 'height' ? 'lockHeight' : 'lockDiameter';
  const first = edit(held, true);
  const mm = first.measurements.material[axis];
  const sized = edit('targetUsableVolume', 220);
  expect(sized.measurements.capacity.brimMl).toBeCloseTo(220 / 0.9, 7);
  const anchor = edit('lockVolume', true).lockedWorkingMl;
  expect(anchor).toBe(sized.measurements.capacity.workingMl);
  for (const [parameter, value] of [['rimRoundness', 45], ['wallThickness', 3.8], ['fillPercentage', 85],
    ['rimMode', 'custom'], ['rimAngle', -15]]) {
    const { design, measurements, lockedWorkingMl } = edit(parameter, value);
    expect(measurements.material[axis]).toBeCloseTo(mm, 8);
    expect(measurements.capacity.workingMl).toBeCloseTo(220, 7);
    expect(lockedWorkingMl).toBe(anchor);
    expect(design.profile).toBe(first.design.profile);
    expect(design.dimensions.rimRoundness).toBe(45);
    expect(design.dimensionLocks).toEqual({ [axis]: mm });
  }
  const fixed = edit('preserveProfileProportions', true);
  host.edit('targetUsableVolume', 250);
  expect(host.getSnapshot()).toMatchObject({ design: fixed.design, error: 'incompatible-constraints',
    lockedWorkingMl: anchor, undoCount: fixed.undoCount });
  edit('preserveProfileProportions', false);
  expect(edit('targetUsableVolume', 250).lockedWorkingMl).toBe(250);
  host.dispose();
});

test('a curved shoulder is drawn freely, compensated live and verified again for a single Apply', () => {
  const { host, edit } = open('waist');
  edit('targetUsableVolume', 220);
  edit('lockHeight', true);
  const before = edit('lockVolume', true);
  const { height, diameter } = before.measurements.material;
  const free = copy(before.design);
  const draft = host.beginDraft();
  const change = x => {
    free.profile.editor.anchors[2].c2.x = x;
    draft.change(free);
    draft.flush();
    const { preview, design, draft: model } = host.getSnapshot();
    expect(design).toBe(before.design);
    expect(model).toEqual(free);
    expect(preview.measurements.material.height).toBeCloseTo(height, 8);
    expect(preview.measurements.material.diameter).not.toBeCloseTo(diameter, 4);
    expect(preview.measurements.capacity.workingMl).toBeCloseTo(220, 7);
    return preview;
  };
  const stale = change(30);
  const latest = change(28);
  expect(draft.apply(stale)).toBe(false);
  expect(draft.apply(latest)).toBe(true);
  const accepted = host.getSnapshot();
  expect(accepted.design.profile).toEqual(free.profile);
  expect(accepted.design.dimensions).toMatchObject(latest.proposedSize);
  expect(accepted.measurements).toEqual(latest.measurements);
  expect(accepted.undoCount).toBe(before.undoCount + 1);
  host.undo();
  expect(host.getSnapshot().design).toEqual(before.design);
  host.redo();
  expect(host.getSnapshot().design).toEqual(accepted.design);
  const both = edit('lockDiameter', true);
  const conflict = host.beginDraft();
  conflict.change(before.design);
  conflict.flush();
  expect(host.getSnapshot()).toMatchObject({ error: 'incompatible-constraints', preview: null });
  conflict.cancel();
  expect(host.getSnapshot()).toMatchObject({ design: both.design, error: null, undoCount: both.undoCount });
  host.dispose();
});

test('a dimensional lock alone applies to draft sizes, Fill and the verified worker envelope', () => {
  const { host, edit } = open('recess');
  const held = edit('lockHeight', true);
  const next = edit('fillPercentage', 85);
  expect(next.measurements.capacity.brimMl).toBe(held.measurements.capacity.brimMl);
  const draft = host.beginDraft(), free = copy(next.design);
  free.dimensions.height += 5;
  free.dimensions.diameter += 7;
  draft.change(free);
  draft.flush();
  const proposal = host.getSnapshot().preview;
  expect(proposal.measurements.material.height).toBeCloseTo(held.design.dimensionLocks.height, 8);
  expect(proposal.measurements.material.diameter).toBeCloseTo(free.dimensions.diameter, 8);
  draft.apply(proposal);
  const { design } = host.getSnapshot();
  expect(design.dimensions).toMatchObject(proposal.proposedSize);
  const job = createJob(design, { operation: 'edit', intent: {
    type: 'set-parameter', designId: design.id, parameter: 'targetUsableVolume', value: 220 } });
  const result = createPhysicalEngine().execute(job);
  expect(result.reason).toBeNull();
  expect(validateReply(job, { ticket: job.ticket, result })).toBe(true);
  expect(validateJob({ ...job, design: { ...design, dimensionLocks: { height: 30 } } })).toBe(false);
  const ticket = { ...job.ticket, dimensionLocks: { height: 30 } };
  expect(validateReply(job, { ticket, result })).toBe(false);
  expect(validateReply(job, { ticket: job.ticket,
    result: { ...result, patch: { ...result.patch, dimensionLocks: {} } } })).toBe(false);
  host.dispose();
});

test.each(['default', 'cylinder'])('a shallow %s cut can reach the full crown on the first drag after locking Height', kind => {
  const { document } = readProject(original);
  const design = active(document);
  if (kind !== 'default') design.profile = growthDesign(kind).profile;
  Object.assign(design.dimensions, { height: 10, diameter: 64, thickness: 8,
    rimMode: 'custom', rimAngle: -30, rimRoundness: 0 });
  delete design.dimensions.rimRadius;
  design.preferences.preserveProfileProportions = false;
  document.version = 3;
  const host = createEditHost({ document });
  host.measure();
  const free = host.getSnapshot();
  expect(free.rimRoundnessLimit).toBeLessThan(100);
  host.edit('lockHeight', true);
  expect(host.getSnapshot().rimRoundnessLimit ?? 100).toBe(100);
  const drag = host.beginGesture('rimRoundness', true);
  drag.input(100);
  drag.end();
  const end = host.getSnapshot();
  expect(end.error).toBeNull();
  expect(end.design.dimensions.rimRoundness).toBe(100);
  expect(end.measurements.material.height).toBeCloseTo(free.measurements.material.height, 8);
  host.dispose();
});

test('old files open unlocked and invalid or incompatible lock records are refused', () => {
  const { document } = readProject(original);
  expect(active(document)).not.toHaveProperty('dimensionLocks');
  active(document).dimensionLocks = { height: 10 };
  expect(() => validateDocument(document)).toThrow(/dimension locks/);
  document.version = 3;
  for (const locks of [{}, null, { height: 0 }, { height: '10' }, { diameter: Infinity }, { volume: 100 }]) {
    active(document).dimensionLocks = locks;
    expect(() => validateDocument(document)).toThrow(/dimension locks/);
  }
});
