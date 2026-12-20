/** @jest-environment node */
import baseline from '../testFixtures/step2a/parameter-baseline.json';
import defaultProject from '../testFixtures/step0/default.json';
import editableProject from '../testFixtures/step0/editable.json';
import legacyProject from '../testFixtures/step0/legacy.json';
import { editableDesign, inward, sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';
import { readProject } from '../utils/wareDocument';
import { pushDesignEdit, createDesignHistory } from './designHistory';
import { immutableGeometrySnapshot } from './geometryOwnership';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { editUnifiedDesign } from './unifiedParameterEditing';

const projects = { default: defaultProject, editable: editableProject, legacy: legacyProject };
const names = { volume: 'targetUsableVolume', thickness: 'wallThickness', fillLevel: 'fillPercentage' };
const edit = (design, parameter, value, options) => editUnifiedDesign(design,
  { type: 'set-parameter', designId: design.id, parameter, value }, options);

// Replay the same 210 states against the isolated adapter using fixed Step 2A
// expectations. Direct legacy volume updates retain the historical operation order.
test.each(baseline)('unified $fixture lock=$lock $edits retains Step 2A results',
  ({ fixture, lock, edits, expected }) => {
    const { document } = readProject(projects[fixture]);
    let design = document.designs[document.placements[0].designId];
    design.preferences.preserveProfileProportions = lock;
    const source = design.profile;
    edits.forEach(([name, value], i) => {
      const result = edit(design, names[name] || name, value);
      expect(result.reason).toBeNull();
      design = result.design;
      expect(design.profile).toBe(source);
      expect({ ...design.dimensions, preserveProfileProportions: design.preferences.preserveProfileProportions })
        .toEqual({ ...expected[i], volumeMode: 'usable' });
    });
  });

test('direct ordered edits use authored aspect on relock and update only the target from measured volume', () => {
  const initial = immutableGeometrySnapshot({
    ...editableDesign(inward(0, -8)), preferences: { preserveProfileProportions: false }
  });
  const stretched = edit(initial, 'diameter', 80);
  expect(stretched.design.dimensions).toMatchObject({ height: 60, diameter: 80, volume: stretched.measurement.workingMl });
  const relocked = edit(stretched.design, 'preserveProfileProportions', true);
  expect(relocked.design.dimensions).toMatchObject({ height: 60, diameter: 64, volume: relocked.measurement.workingMl });
  const taller = edit(relocked.design, 'height', 90);
  expect(taller.design.dimensions).toMatchObject({ height: 90, diameter: 96, volume: taller.measurement.workingMl });
  const narrower = edit(taller.design, 'diameter', 80);
  expect(narrower.design.dimensions).toMatchObject({ height: 75, diameter: 80 });
  const unlocked = edit(narrower.design, 'preserveProfileProportions', false);
  expect(unlocked.design.dimensions).toEqual(narrower.design.dimensions);
  expect(unlocked.design.profile).toBe(initial.profile);
  expect(unlocked.solve).toBeNull();
  expect(unlocked.measurement).toBeNull();
});

test('an available sub-mL working volume remains distinct from the direct edit target floor', () => {
  const design = sampleDesign(underside(0));
  const result = edit(design, 'diameter', 8);
  expect(result.measurement.workingMl).toBeGreaterThan(0);
  expect(result.measurement.workingMl).toBeLessThan(1);
  expect(result.design.dimensions.volume).toBe(1);
  expect(result.measurement.usableMl).toBeNull();
});

test('a scale-dependent legacy conflict updates without replacing either authored representation', () => {
  const project = JSON.parse(JSON.stringify(editableProject));
  project.profile.data[5].x += 0.005;
  const { document } = readProject(project);
  const design = immutableGeometrySnapshot(document.designs[document.placements[0].designId]);
  const next = edit(design, 'height', 1000).design;
  expect(design.profile.conflict).toBe(false);
  expect(next.profile.conflict).toBe(true);
  expect(next.profile.legacySamples).toBe(design.profile.legacySamples);
  expect(next.profile.editor).toBe(design.profile.editor);
});

test.each([
  ['wallThickness', 8, 3, 'thickness'],
  ['rimRadius', 1, 0, 'rimRadius']
])('an ordered %s can invalidate, preserve and restore capacity directly', (parameter, bad, good, key) => {
  const source = sampleDesign(underside(0));
  source.dimensions.diameter = 16;
  const unavailable = edit(source, parameter, bad);
  expect(unavailable.design.dimensions).toEqual({ ...source.dimensions, [key]: bad });
  expect(unavailable.measurement).toMatchObject({ exteriorValid: true, available: false, workingMl: null });
  expect(unavailable.solve).toBeNull();
  const resized = edit(unavailable.design, 'height', 80);
  expect(resized.design.dimensions).toMatchObject({ height: 80, diameter: 16, volume: source.dimensions.volume });
  const fixed = edit(resized.design, parameter, good);
  expect(fixed.solve).toBeNull();
  expect(fixed.measurement.available).toBe(true);
  expect(fixed.design.dimensions).toEqual({ ...source.dimensions, height: 80, volume: fixed.measurement.workingMl });
});

test.each([['targetUsableVolume', 25], ['fillPercentage', 75]])(
  '%s cannot solve from an unavailable ordered state', (parameter, value) => {
    const design = sampleDesign(underside(0));
    design.dimensions.rimRadius = 1;
    const result = edit(design, parameter, value);
    expect(result.ok).toBe(false);
    expect(result.design).toBe(design);
  });

test.each([true, false])('ordered target, fill and thickness scale the stretched design with lock=%s', lock => {
  const design = sampleDesign(underside(6));
  design.dimensions.diameter = 72;
  design.preferences = { preserveProfileProportions: lock };
  let previous = design;
  for (const [name, value, key] of [['targetUsableVolume', 75, 'volume'], ['fillPercentage', 60, 'fillLevel'],
    ['wallThickness', 2.5, 'thickness']]) {
    const result = edit(previous, name, value);
    expect(result.reason).toBeNull();
    const next = result.design.dimensions;
    const { height, diameter } = previous.dimensions;
    expect(next[key]).toBe(value);
    expect(next.volume).toBe(75);
    expect(Math.abs(next.height * diameter - next.diameter * height)).toBeLessThanOrEqual(0.005 * (height + diameter));
    const geometry = deriveDesignGeometry(result.design);
    expect(geometry.capacity.usableMl).toBeNull();
    expect(result.solve.brimMl).toBe(geometry.capacity.brimMl);
    expect(result.solve.achievedWorkingMl).toBe(geometry.capacity.brimMl * (next.fillLevel / 100));
    expect(result.solve.absoluteResidualMl).toBeLessThanOrEqual(result.solve.toleranceMl);
    expect(result.design.profile).toBe(design.profile);
    previous = result.design;
  }
});

test('a failed solve leaves the committed design identical and adds no history entry', () => {
  const design = immutableGeometrySnapshot(sampleDesign(inward(0, 2)));
  const history = createDesignHistory();
  const failed = edit(design, 'wallThickness', 3.1, { maxEvaluations: 3 });
  expect(failed.ok).toBe(false);
  expect(failed.solve.reason).toBe('evaluation-limit');
  expect(failed.design).toBe(design);
  expect(pushDesignEdit(history, design.id, design, failed.design, 'Wall')).toBe(history);
});

test('identity, type and storage errors never propose a changed design or direct repair', () => {
  const design = immutableGeometrySnapshot(sampleDesign(underside(0)));
  const intent = { type: 'set-parameter', designId: design.id, parameter: 'height', value: 80 };
  for (const patch of [{ designId: 'other' }, { value: Infinity }, { value: NaN }, { value: null },
    { value: 0.0005 }, { parameter: 'diameter', value: 0 }, { parameter: 'wallThickness', value: 0.0005 },
    { parameter: 'wallThickness', value: -1 }, { parameter: 'rimRadius', value: -1 },
    { parameter: 'rimRadius', value: 11 }, { parameter: 'targetUsableVolume', value: 0 },
    { parameter: 'fillPercentage', value: 101 },
    { parameter: 'preserveProfileProportions', value: 1 }, { parameter: 'unknown' }]) {
    const result = editUnifiedDesign(design, { ...intent, ...patch });
    expect(result.ok).toBe(false);
    expect(result.design).toBe(design);
  }
});

test('the construction budget counts current and proposed geometry once, including a fresh final check', () => {
  const design = sampleDesign(inward(0, 2));
  const proposed = { ...design, dimensions: { ...design.dimensions, thickness: 2 } };
  const volume = deriveDesignGeometry(proposed).capacity.brimMl * 0.9;
  design.dimensions.volume = volume;
  const result = edit(design, 'wallThickness', 2, { maxEvaluations: 3 });
  expect(result.solve).toMatchObject({ ok: true, evaluations: 3, iterations: 0, roundingEvaluations: 1 });
  const failed = edit(design, 'wallThickness', 2, { maxEvaluations: 2 });
  expect(failed.design).toBe(design);
  expect(failed.solve).toMatchObject({ ok: false, evaluations: 2, reason: 'evaluation-limit' });
});
