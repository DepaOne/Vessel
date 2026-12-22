/** @jest-environment node */
import { createEditHost } from './editHost';
import { readProject } from '../utils/wareDocument';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import original from '../testFixtures/step0/default.json';
import editable from '../testFixtures/step0/editable.json';
import legacy from '../testFixtures/step0/legacy.json';

beforeAll(async () => { await installTestGrowth(); });

const preserve = 'preserveProfileProportions';
const ratio = ({ dimensions }) => dimensions.diameter / dimensions.height;
const finishedRatio = ({ material }) => material.diameter / material.height;

function open(file, shape) {
  const { document } = readProject(file);
  const active = document.designs[document.placements[0].designId];
  if (shape) {
    const { profile, dimensions } = growthDesign(shape);
    Object.assign(active, { profile, dimensions });
  }
  active.preferences[preserve] = false;
  const host = createEditHost({ document });
  const edit = (parameter, value) => {
    host.edit(parameter, value);
    const state = host.getSnapshot();
    expect(state.error).toBeNull();
    return state.design;
  };
  return { host, edit };
}

test('capture, release and recapture follow each adjusted cylinder through Undo, Redo and reopen', async () => {
  const { host, edit } = open(original, 'cylinder');
  edit('height', 90);
  const adjusted = edit('diameter', 84);
  const before = host.getSnapshot();
  const captured = edit(preserve, true);
  expect(captured.dimensions).toEqual(adjusted.dimensions);
  expect(host.getSnapshot().geometryRevision).toBe(before.geometryRevision);
  const taller = edit('height', 99);
  expect(taller.dimensions.diameter).toBeCloseTo(92.4, 12);
  expect(edit(preserve, false).dimensions).toEqual(taller.dimensions);
  const wider = edit('diameter', 97.123456789);
  expect(wider.dimensions.height).toBeCloseTo(99, 9);
  const recaptured = edit(preserve, true);
  expect(recaptured.dimensions).toEqual(wider.dimensions);
  host.undo();
  expect(host.getSnapshot().design).toEqual(wider);
  host.redo();
  expect(host.getSnapshot().design).toEqual(recaptured);
  const saved = await host.saveSnapshot();
  const next = edit('height', 112.34567891);
  expect(ratio(next)).toBeCloseTo(ratio(wider), 14);
  expect(host.beginOpen().complete(JSON.parse(JSON.stringify(saved.document)))).toBe(true);
  expect(host.getSnapshot().design).toEqual(recaptured);
  expect(edit('height', 112.34567891)).toEqual(next);
  host.dispose();
});

test('repeated measured axes scale the finished pair while wall allowances stay fixed', () => {
  const { host, edit } = open(original, 'return');
  edit('height', 92.4567891);
  const start = edit('diameter', 102.87654321);
  const k = finishedRatio(host.getSnapshot().measurements);
  expect(k).toBeCloseTo(102.87654321 / 92.4567891, 12);
  expect(k).not.toBeCloseTo(ratio(start), 4);
  edit(preserve, true);
  for (let i = 0; i < 40; i++) {
    const axis = i % 2 ? 'diameter' : 'height';
    const target = 90.123456789 + i / 3;
    const next = edit(axis, target);
    expect(host.getSnapshot().measurements.material[axis]).toBeCloseTo(target, 7);
    expect(next.dimensions.thickness).toBe(3);
    expect(finishedRatio(host.getSnapshot().measurements)).toBeCloseTo(k, 13);
  }
  host.dispose();
});

test('Volume compensation retains the adjusted Bézier aspect and an incompatible axis is atomic', () => {
  const { host, edit } = open(original, 'waist');
  const adjusted = edit('height', 71.123456789);
  edit('lockVolume', true);
  const lock = host.getSnapshot().lockedWorkingMl;
  expect(edit(preserve, true).dimensions).toEqual(adjusted.dimensions);
  for (const [key, value] of [['fillPercentage', 85], ['wallThickness', 3.25]]) {
    const next = edit(key, value);
    expect(ratio(next)).toBeCloseTo(ratio(adjusted), 14);
    expect(next.profile).toEqual(adjusted.profile);
    expect(host.getSnapshot().measurements.capacity.workingMl).toBeCloseTo(lock, 7);
  }
  const { design, undoCount } = host.getSnapshot();
  host.edit('height', 90);
  expect(host.getSnapshot()).toMatchObject({ design, undoCount, lockedWorkingMl: lock,
    error: 'incompatible-constraints' });
  host.dispose();
});

test('rounded Volume compensation survives Undo, Redo and reopening with its exact proportions', async () => {
  const { host, edit } = open(original, 'beaker');
  edit('rimMode', 'custom');
  edit('rimAngle', -25);
  const start = edit(preserve, true);
  const k = finishedRatio(host.getSnapshot().measurements);
  edit('lockVolume', true);
  const lock = host.getSnapshot().lockedWorkingMl;
  const rimRoundness = 74.123456789;
  const rounded = edit('rimRoundness', rimRoundness);
  const { measurements, undoCount } = host.getSnapshot();
  expect(rounded.dimensions).toMatchObject({ rimMode: 'custom', rimAngle: -25, rimRoundness });
  expect(rounded.profile).toBe(start.profile);
  expect(finishedRatio(measurements)).toBeCloseTo(k, 10);
  expect(Math.abs(measurements.capacity.workingMl / lock - 1)).toBeLessThanOrEqual(1e-10);
  const thin = edit('wallThickness', 1);
  expect(thin.dimensions).toMatchObject({ thickness: 1, rimRoundness });
  expect(thin.profile).toBe(start.profile);
  const after = host.getSnapshot();
  expect(finishedRatio(after.measurements)).toBeCloseTo(k, 10);
  expect(after).toMatchObject({ lockedWorkingMl: lock, undoCount: undoCount + 1 });
  expect(after.measurements.rim.radiusMm).toBeCloseTo(measurements.rim.radiusMm / 3, 10);
  expect(Math.abs(after.measurements.capacity.workingMl / lock - 1)).toBeLessThanOrEqual(1e-10);
  host.undo();
  expect(host.getSnapshot().design).toEqual(rounded);
  host.undo();
  expect(host.getSnapshot().design).toEqual(start);
  host.redo();
  expect(host.getSnapshot().design).toEqual(rounded);
  const saved = await host.saveSnapshot();
  edit('rimRoundness', 0);
  expect(host.beginOpen().complete(JSON.parse(JSON.stringify(saved.document)))).toBe(true);
  host.measure();
  expect(host.getSnapshot()).toMatchObject({ design: rounded, measurements });
  host.dispose();
});

test.each([legacy, editable])('$name keeps unrounded nominal proportions on the historical volume path', file => {
  const { host, edit } = open(file);
  const adjusted = edit('diameter', 91.23456789);
  expect(edit(preserve, true).dimensions).toEqual(adjusted.dimensions);
  for (const [key, value] of [['height', 99.9], ['targetUsableVolume', 220], ['fillPercentage', 91],
    ['wallThickness', 3], ['rimRadius', 1], ['diameter', 82.22]]) {
    const next = edit(key, value);
    expect(ratio(next)).toBeCloseTo(ratio(adjusted), 14);
    expect(next.profile).toEqual(adjusted.profile);
  }
  host.dispose();
});
