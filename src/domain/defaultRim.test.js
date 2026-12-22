/** @jest-environment node */
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { defaultRimLimit, defaultRoundnessLimit } from './defaultRim';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { createEditHost } from '../execution/editHost';
import { createPhysicalEngine } from '../execution/physicalEngine';
import { createJob, validateReply } from '../execution/protocol';
import { readProject } from '../utils/wareDocument';
import { prepareDisplay, validateDisplay } from '../rendering/displayPreparation';
import cup from '../testFixtures/step0/default.json';
import legacy from '../testFixtures/step0/legacy.json';

beforeAll(async () => { await installTestGrowth(); });
const documentFor = (patch = {}) => readProject({ ...cup, dimensions: { ...cup.dimensions, ...patch } }).document;
const active = doc => doc.designs[doc.placements[0].designId];
const design = patch => active(documentFor(patch));
function percentageDesign(patch) {
  const source = design();
  delete source.dimensions.rimRadius;
  Object.assign(source.dimensions, { rimRoundness: 0 }, patch);
  return source;
}

test.each([0, 50, 100])('the seated generated cap at %i%% keeps its shoulder on both angle sweeps', rimRoundness => {
  const thickness = 6;
  const radius = thickness * rimRoundness / 200;
  const source = percentageDesign({ thickness, rimRoundness });
  for (const rimAngle of [-70, -35, 0, 35, 70, 35, 0, -35, -70]) {
    const dimensions = { ...source.dimensions, rimMode: 'custom', rimAngle };
    const g = deriveDesignGeometry({ ...source, dimensions });
    const { height } = dimensions;
    const drop = (thickness - 2 * radius) * Math.tan(rimAngle * Math.PI / 180);
    expect(g.physicalMeasurements.material.available).toBe(true);
    expect(g.physicalMeasurements.rim.radiusMm).toBe(radius);
    expect(g.material.profile[2].y).toBeCloseTo(height - radius, 9);
    expect(g.material.profile.at(-3).y).toBeCloseTo(height - radius - drop, 9);
    expect(g.physicalMeasurements.material.height).toBeCloseTo(height - Math.min(0, drop), 9);
    expect(g.cavity.profile.at(-1).y).toBeCloseTo(g.physicalMeasurements.material.height, 9);
  }
});

test.each([-70, -30, 0, 30, 70])('at %i° sharp means the original cut and full means a single semicircle', rimAngle => {
  const custom = { thickness: 6, rimMode: 'custom', rimAngle };
  const sharp = deriveDesignGeometry(percentageDesign(custom));
  const legacyCut = deriveDesignGeometry({ ...design(), dimensions: { ...design().dimensions, ...custom } });
  expect(sharp.material.profile).toEqual(legacyCut.material.profile);
  const rounded = deriveDesignGeometry(percentageDesign({ ...custom, rimRoundness: 100 }));
  const level = deriveDesignGeometry(design({ thickness: 6, rimRadius: 3 }));
  expect(rounded.material.profile).toEqual(level.material.profile);
  expect(rounded.capacity.brimMl).toBe(level.capacity.brimMl);
});

test.each(['normal', 'horizontal', 'custom'])('a thickness edit preserves %s roundness and updates both radii', rimMode => {
  const host = createEditHost({ design: percentageDesign({ thickness: 10, rimMode, rimAngle: 35, rimRoundness: 100 }) });
  host.measure();
  const initial = host.getSnapshot();
  expect(initial.measurements.rim.radiusMm).toBe(5);
  host.edit('wallThickness', 6);
  const thin = host.getSnapshot();
  expect(thin.design.dimensions.rimRoundness).toBe(100);
  expect(thin.measurements.rim.radiusMm).toBe(3);
  expect(thin.measurements.generated.historicalBrimMl).toBeGreaterThan(initial.measurements.generated.historicalBrimMl);
  host.edit('rimRoundness', 50);
  const half = host.getSnapshot();
  expect(half.measurements.rim.radiusMm).toBe(1.5);
  expect(half.design.dimensions).not.toHaveProperty('rimRadius');
  host.undo();
  expect(host.getSnapshot().design).toEqual(thin.design);
  host.redo();
  expect(host.getSnapshot().design).toEqual(half.design);
  host.dispose();
});

test.each([0, 15, -15])('a short generated wall keeps a real percentage stop at %i°', rimAngle => {
  const source = percentageDesign({ thickness: 8, height: 11, rimMode: 'custom', rimAngle });
  const stop = defaultRoundnessLimit(source.dimensions);
  expect(stop).toBeGreaterThan(0);
  expect(stop).toBeLessThan(100);
  const material = rimRoundness => deriveDesignGeometry({ ...source,
    dimensions: { ...source.dimensions, rimRoundness } }).physicalMeasurements.material;
  expect(material(stop).available).toBe(true);
  expect(material(stop + 0.00001).available).toBe(false);
  expect(material(100).available).toBe(false);
});

test('a steep Custom cut that reaches the floor is refused without moving the fully rounded rim', () => {
  const source = percentageDesign({ thickness: 6, height: 10, rimMode: 'custom', rimAngle: 60, rimRoundness: 100 });
  const host = createEditHost({ design: source });
  host.measure();
  expect(host.getSnapshot().measurements.material.height).toBe(10);
  host.edit('rimRoundness', 50);
  expect(host.getSnapshot()).toMatchObject({ design: source, error: 'rim-radius-wall-limit', undoCount: 0 });
  host.dispose();
});

test.each([['rimMode', 'normal'], ['rimAngle', -30], ['wallThickness', 6]])(
  'an explicit %s edit can replace an old angled radius with its equivalent percentage', (parameter, value) => {
    const source = design({ thickness: 10, rimRadius: 2.5 });
    Object.assign(source.dimensions, { rimMode: 'custom', rimAngle: 30 });
    const engine = createPhysicalEngine();
    const job = createJob(source, { operation: 'generated-edit', intent: {
      type: 'set-parameter', designId: source.id, parameter, value, rimRoundness: 50
    } });
    const result = engine.execute(job);
    expect(validateReply(job, { ticket: job.ticket, result })).toBe(true);
    expect(result.patch.dimensions.rimRoundness).toBe(50);
    expect(result.patch.dimensions).not.toHaveProperty('rimRadius');
    expect(result.measurements.rim.radiusMm).toBe(parameter === 'wallThickness' ? 1.5 : 2.5);
    expect(source.dimensions.rimRadius).toBe(2.5);
    engine.clear();
  });

test.each([3, 10])('Normal and Horizontal keep the generated %f mm wall exactly', thickness => {
  const source = design({ thickness, rimRadius: thickness / 2 });
  const plain = deriveDesignGeometry(source);
  for (const rimMode of ['normal', 'horizontal', 'custom']) {
    const dimensions = { ...source.dimensions, rimMode, rimAngle: 0 };
    const g = deriveDesignGeometry({ ...source, dimensions });
    expect(g.material).toEqual(plain.material);
    expect(g.cavity).toEqual(plain.cavity);
    expect(g.capacity).toEqual(plain.capacity);
    expect(defaultRimLimit(dimensions)).toBe(thickness / 2);
  }
});

test.each([-70, -30, -0.001, 0.001, 30, 70])('Custom %f° agrees with the physical straight wall', rimAngle => {
  const profile = { kind: 'default' };
  const straight = growthDesign('cylinder');
  for (const rimRadius of [0, 0.75, 1.5]) {
    const dimensions = { ...straight.dimensions, rimMode: 'custom', rimAngle, rimRadius };
    const g = deriveDesignGeometry({ ...straight, profile, dimensions });
    const reference = deriveDesignGeometry({ ...straight, dimensions });
    expect(g.physicalMeasurements.material.available).toBe(true);
    expect(g.physicalMeasurements.material.height).toBeCloseTo(reference.physicalMeasurements.material.height, 9);
    expect(g.cavity.profile.at(-1).y).toBeCloseTo(reference.spill.height, 9);
    expect(g.capacity.brimMl).toBeCloseTo(reference.capacity.brimMl, 8);
    expect(defaultRimLimit(dimensions)).toBe(1.5);
    expect(profile).toEqual({ kind: 'default' });
  }
});

test.each([-0.00001, 0.00001])('a small pointer increment works on a nearly level %f° Custom face', rimAngle => {
  const straight = growthDesign('cylinder');
  const dimensions = { ...straight.dimensions, rimMode: 'custom', rimAngle, rimRadius: 0.01 };
  for (const profile of [straight.profile, { kind: 'default' }]) {
    const { physicalMeasurements: m } = deriveDesignGeometry({ ...straight, profile, dimensions });
    expect(m.material).toMatchObject({ available: true, reason: null });
    expect(m.material.height).toBeCloseTo(dimensions.height, 5);
  }
});

test.each(['section', 'surface', 'technical', 'wireframe'])('the %s display uses the inclined cap and fill', mode => {
  const source = percentageDesign({ thickness: 3, rimMode: 'custom', rimAngle: -30, rimRoundness: 50 });
  const g = deriveDesignGeometry(source);
  const spec = { mode, quality: 'full', roughness: 0 };
  const display = prepareDisplay(g, spec);
  expect(validateDisplay(display, spec, g.physicalMeasurements)).toBe(true);
  expect(display.frame.height).toBeGreaterThan(source.dimensions.height);
  expect(display.fillLine.y).toBeLessThan(display.frame.height);
});

test('a short generated wall stops at the last supported tangent on the selected cap', () => {
  const dimensions = { ...design().dimensions, thickness: 6, height: 10, rimMode: 'custom', rimAngle: 30 };
  const limit = defaultRimLimit(dimensions);
  expect(limit).toBeGreaterThan(0);
  expect(limit).toBeLessThan(3);
  const material = rimRadius => deriveDesignGeometry({ profile: { kind: 'default' },
    dimensions: { ...dimensions, rimRadius } }).physicalMeasurements.material;
  expect(material(limit).available).toBe(true);
  expect(material(limit + 0.00001).available).toBe(false);
});

test('a level cap accepts exact decimal contact and rejects typed excess at the floor', () => {
  const host = createEditHost({ document: documentFor({ height: 4.1, thickness: 3 }) });
  host.measure();
  expect(defaultRoundnessLimit(host.getSnapshot().design.dimensions)).toBe(66.66666);
  host.edit('rimRoundness', 200 / 3);
  expect(host.getSnapshot()).toMatchObject({ error: null, design: { dimensions: { rimRoundness: 200 / 3 } } });
  host.edit('rimRoundness', 66.66667);
  expect(host.getSnapshot()).toMatchObject({ error: 'rim-radius-wall-limit', undoCount: 1 });
  host.dispose();
});

test('default edits and lock compensation retain the actual source through history and reopening', async () => {
  const host = createEditHost({ document: documentFor({ thickness: 10 }) });
  host.measure();
  const edit = (parameter, value) => {
    host.edit(parameter, value);
    const snapshot = host.getSnapshot();
    expect(snapshot.error).toBeNull();
    return snapshot;
  };
  const initial = host.getSnapshot();
  expect(defaultRoundnessLimit(initial.design.dimensions)).toBe(100);
  host.edit('rimRoundness', 100.01);
  expect(host.getSnapshot()).toMatchObject({ design: initial.design, undoCount: 0, error: 'invalid-parameter-value' });
  edit('rimMode', 'horizontal');
  edit('rimMode', 'custom');
  edit('rimAngle', -30);
  const { lockedWorkingMl } = edit('lockVolume', true);
  for (const [key, value] of [['rimRoundness', 100], ['wallThickness', 6], ['rimAngle', 30],
    ['rimRoundness', 50], ['rimAngle', -30], ['height', 110], ['diameter', 80]]) {
    const next = edit(key, value);
    expect(next.design.profile).toBe(initial.design.profile);
    expect(next.measurements.generated.historicalWorkingMl).toBeCloseTo(lockedWorkingMl, 6);
  }
  const sized = edit('height', 105);
  expect(sized.measurements.material.height).toBeCloseTo(105, 9);
  host.undo();
  expect(host.getSnapshot().design.dimensions.diameter).toBe(80);
  host.redo();
  expect(host.getSnapshot().design).toEqual(sized.design);
  const saved = await host.saveSnapshot();
  expect(saved.document.version).toBe(3);
  expect(sized.design.dimensions.rimRoundness).toBe(50);
  expect(sized.design.dimensions).not.toHaveProperty('rimRadius');
  const reopened = active(readProject(JSON.parse(JSON.stringify(saved.document))).document);
  expect(reopened).toEqual(sized.design);
  expect(deriveDesignGeometry(reopened).physicalMeasurements).toEqual(sized.measurements);
  host.dispose();
});

test('legacy walls reject terminations and saved implicit ellipses retain their section', () => {
  const host = createEditHost({ document: readProject(legacy).document });
  host.measure();
  host.edit('rimMode', 'custom');
  expect(host.getSnapshot().error).toBeTruthy();
  expect(host.getSnapshot().undoCount).toBe(0);
  host.dispose();
  const old = design({ rimRadius: 3 });
  const g = deriveDesignGeometry(old);
  expect(g.capacity.brimMl).toBeCloseTo(444.729299, 6);
  expect(defaultRimLimit(old.dimensions)).toBe(1);
});
