/** @jest-environment node */
import { installTestGrowth } from '../../testFixtures/installTestGrowth';
import { growthDesign } from '../../testFixtures/ordered/growthProfiles';
import { bowlDesign, inward, measurementDesign, sampleDesign, signedVolumeMl, smoothWaist, underside }
  from '../../testFixtures/ordered/integrationProfiles';
import step0 from '../../testFixtures/step0/default.json';
import { readProject, versionDocument } from '../../utils/wareDocument';
import { profileBounds } from '../measurementExtrema';
import { deriveDesignGeometry } from '../deriveDesignGeometry';
import { solvePhysicalSize } from '../dimensionSolve';
import { editPhysicalDesign } from '../physicalParameterEditing';
import { lengthTolerance } from '../sizingVerification';
import { checkGrowthSize } from './growthSizingVerification';

beforeAll(async () => { await installTestGrowth(); });
const { document: project } = readProject(step0);
const active = project.designs[project.placements[0].designId];
const design = ({ profile, dimensions }) => ({ ...active, profile, dimensions,
  preferences: { ...active.preferences, preserveProfileProportions: false } });
const control = {
  straight: sampleDesign(underside(0)), ascending: sampleDesign(inward(0, 8)),
  taper: sampleDesign([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 25, y: 60 }]),
  horizontal: sampleDesign(inward(0, 0)), descending: sampleDesign(inward(0, -8)),
  steep: sampleDesign(inward(0, -21.6887)), curvedWaist: smoothWaist(6), bowl: bowlDesign(257)
};
const baseFor = id => design(control[id] ?? measurementDesign(id));
const read = d => deriveDesignGeometry(d).physicalMeasurements;
const close = (a, b) => expect(Math.abs(a - b)).toBeLessThanOrEqual(lengthTolerance(b));
const change = (d, parameter, value, lock = null) => editPhysicalDesign(d,
  { type: 'set-parameter', designId: d.id, parameter, value }, { lockedWorkingMl: lock });

// Reopen the exact source plus returned construction dimensions. The raw
// Boolean contours and signed cavity integral provide independent checks.
function verify(base, goals) {
  const result = solvePhysicalSize(base, goals);
  expect(result.reason).toBeNull();
  expect(result.evaluations).toBeLessThanOrEqual(128);
  const { height, diameter } = result.design.dimensions;
  const next = { ...base, dimensions: { ...base.dimensions, height, diameter } };
  expect(result.design).toEqual(next);
  const doc = versionDocument({ ...project, designs: { ...project.designs, [base.id]: next } });
  const reopened = readProject(JSON.parse(JSON.stringify(doc))).document.designs[base.id];
  expect(reopened).toEqual(next);
  const { material, cavity, physicalMeasurements: m } = deriveDesignGeometry(reopened);
  expect(m.material.available).toBe(true);
  const { minY, maxY, maxX } = profileBounds(material.contours.flat());
  expect(Math.abs(m.material.standingY - minY)).toBeLessThanOrEqual(lengthTolerance(m.material.height));
  for (const [axis, measured] of Object.entries({ height: maxY - minY, diameter: 2 * maxX })) {
    close(measured, result.measurements.material[axis]);
    if (goals[axis] != null) close(measured, goals[axis]);
  }
  if (m.capacity.available) {
    const brim = signedVolumeMl(cavity.boundary);
    expect(Math.abs(brim / result.measurements.capacity.brimMl - 1)).toBeLessThanOrEqual(1e-10);
  }
  if (goals.workingMl != null) {
    expect(m.spill.branch).toBe(read(base).spill.branch);
    expect(Math.abs(m.capacity.workingMl / goals.workingMl - 1)).toBeLessThanOrEqual(1e-10);
  }
  return result;
}

test.each(['straight', 'flare', 'lowerReturn', 'downWall', 'slopingReturn', 'shelf', 'wideFoot',
  'ascending', 'horizontal', 'descending', 'steep', 'twoCrests'])('%s accepts all 49 physical size pairs', id => {
  const base = baseFor(id);
  for (const height of [30, 45, 60, 75, 90, 100, 130]) {
    for (const diameter of [40, 55, 64, 80, 95, 110, 140]) verify(base, { height, diameter });
  }
});

// Exact historical requests, plus the equivalent lock on current material.
test.each([
  ['straight', 66, 70.4, 135.5386743316205],
  ['lowerReturn', 72.60000000000001, 94.60000000000001, 49.027694951922314],
  ['slopingReturn', 69.84251665810768, 95.79103878332806, 49.027694951922314],
  ['flare', 66.43614027630036, 88, 179.66752957172162],
  ['descending', 66, 70.4, 131.90055949310312],
  ['curvedWaist', 66, 70.4, 112.40245048567431],
  ['twoCrests', 69.30000000000001, 115.68876582004128, 8.312654161398592],
  ['bowl', 44.98540931095465, 88, 79.62574117308517]
])('%s mixed requests retain the supported 3a.7 combinations', (id, height, diameter, workingMl) => {
  const base = baseFor(id), m = read(base);
  for (const [axis, value] of Object.entries({ height, diameter })) {
    const unsupported = id === 'slopingReturn' || id === 'twoCrests' || (id === 'bowl' && axis === 'height');
    for (const goals of [{ [axis]: value, workingMl }, { [axis]: 1.1 * m.material[axis], workingMl: m.capacity.workingMl }]) {
      const result = unsupported ? solvePhysicalSize(base, goals) : verify(base, goals);
      expect(result.reason).toBe(unsupported ? 'unsupported-combination' : null);
    }
  }
});

test.each([2, -8])('inward rise %s solves the 9 mL regression with the verified working volume', q => {
  verify(design(sampleDesign(inward(0, q))), { workingMl: 9 });
});

test('horizontal and custom modes share the sizing solver but avoid normal-only inverses', () => {
  const d = baseFor('straight');
  const horizontal = change(d, 'rimMode', 'horizontal');
  expect(horizontal.ok).toBe(true);
  const custom = change(horizontal.design, 'rimMode', 'custom');
  const angled = change(custom.design, 'rimAngle', -30);
  expect(angled.ok).toBe(true);
  const sized = verify(angled.design, { height: 100, diameter: 80 });
  close(sized.design.dimensions.height, 100 - 3 * Math.tan(Math.PI / 6));
  expect(sized.design.dimensions).toMatchObject({ rimRadius: 0, rimMode: 'custom', rimAngle: -30 });
  expect(change(angled.design, 'rimAngle', -71).ok).toBe(false);
  expect(change(baseFor('horizontal'), 'rimMode', 'horizontal').reason).toMatch(/parallel/);
  expect(change(angled.design, 'height', 110, angled.achievedWorkingMl).reason).toBe('unsupported-combination');
});

test.each([
  ['straight', 'normal', 0, 1.5], ['flare', 'normal', 0, 0.75],
  ['taper', 'normal', 0, 1.5], ['descending', 'normal', 0, 0.75],
  ['flare', 'horizontal', 0, 1], ['flare', 'custom', 30, 0.75], ['flare', 'custom', -30, 0.75]
])('%s %s %s° rounded sizing holds measured axes and compensates for Volume', (id, rimMode, rimAngle, rimRadius) => {
  const base = baseFor(id);
  const rounded = { ...base, dimensions: { ...base.dimensions, rimMode, rimAngle, rimRadius } };
  const m = read(rounded);
  expect(m.capacity.available).toBe(true);
  expect(m.material.diameter < m.exterior.diameter).toBe(id === 'flare');
  const workingMl = m.capacity.workingMl;
  for (const [axis, other] of [['height', 'diameter'], ['diameter', 'height']]) {
    const target = 1.1 * m.material[axis];
    const sized = verify(rounded, { [axis]: target });
    expect(sized.method).toBe('dimension-correction');
    close(sized.measurements.material[other], m.material[other]);
    const locked = verify(rounded, { [axis]: target, workingMl });
    expect(locked.method).toBe('rounded-compensation');
    expect(locked.measurements.material[other]).not.toBeCloseTo(m.material[other], 4);
  }
});

test('a short inner wall can support an inclined cap but reject its fillet', () => {
  const base = baseFor('straight');
  const sharp = { ...base, dimensions: { ...base.dimensions, rimMode: 'custom', height: 5 } };
  expect(change(sharp, 'rimAngle', 30).ok).toBe(true);
  const rounded = change(sharp, 'rimRadius', 0.75);
  expect(rounded.ok).toBe(true);
  expect(change(rounded.design, 'rimAngle', 30)).toMatchObject({
    ok: false, design: null, reason: 'rim-radius-wall-limit'
  });
});

test('rounded construction edits preserve the lock or reject without losing the previous material', () => {
  const initial = baseFor('straight');
  const lock = read(initial).capacity.workingMl;
  let d = initial;
  for (const [parameter, value] of [
    ['rimRadius', 0.25], ['rimRadius', 0.75], ['rimRadius', 1.5], ['wallThickness', 4], ['rimRadius', 0]
  ]) {
    const changed = change(d, parameter, value, lock);
    expect(changed.reason).toBeNull();
    expect(changed.lockedWorkingMl).toBe(lock);
    expect(changed.design.profile).toEqual(initial.profile);
    expect(changed.measurements).toEqual(read(changed.design));
    expect(Math.abs(changed.achievedWorkingMl / lock - 1)).toBeLessThanOrEqual(1e-10);
    d = changed.design;
  }
  const rounded = change(initial, 'rimRadius', 1.5).design;
  for (const locked of [null, read(rounded).capacity.workingMl]) {
    for (const [parameter, value] of [['rimRadius', 1.51], ['wallThickness', 2.99]]) {
      const refused = change(rounded, parameter, value, locked);
      expect(refused).toMatchObject({ ok: false, reason: 'rim-radius-cap-limit', lockedWorkingMl: locked,
        design: null, measurements: null });
    }
  }
  const limited = solvePhysicalSize(rounded, { height: 75, workingMl: lock }, { maxEvaluations: 2 });
  expect(limited).toMatchObject({ ok: false, reason: 'evaluation-limit', design: null });
});

test('a changing wet feature rejects a lock even when a proposed target would match', () => {
  const before = growthDesign('plate-rect', 2.9), contact = growthDesign('plate-rect', 3);
  const lock = read(before).capacity.workingMl;
  const failed = change(before, 'wallThickness', 3, lock);
  expect(failed.reason).toBe('capacity-branch-changed');
  expect(failed.lockedWorkingMl).toBe(lock);
  expect(failed.design).toBeNull();
  const merged = read(growthDesign('plate-rect', 3.1));
  const resized = solvePhysicalSize(contact, { thickness: 3.1, workingMl: merged.capacity.workingMl });
  expect(resized.ok).toBe(true);
  expect(resized.measurements.spill.branch).toBe(merged.spill.branch);

  // The integrated rolled-lip replay reaches the same spill feature but a
  // different set of wet source strips on its first upward search probe.
  const rolled = growthDesign('rolled-lip');
  const d = rolled.dimensions;
  const expanded = read({ ...rolled, dimensions: { ...d, height: 1.5 * d.height, diameter: 1.5 * d.diameter } });
  const initial = read(rolled).spill.branch.split('/');
  const probe = expanded.spill.branch.split('/');
  expect(probe.slice(2)).toEqual(initial.slice(2));
  expect(probe[1]).not.toBe(initial[1]);
  expect(change(rolled, 'targetUsableVolume', 224).reason).toBe('capacity-branch-changed');
});

test('the independent sizing check rejects corrupt physical and liquid evidence', () => {
  const d = baseFor('straight');
  const geometry = deriveDesignGeometry(d);
  expect(checkGrowthSize(geometry, d, {})).toBeNull();
  const rounded = { ...d, dimensions: { ...d.dimensions, rimRadius: 1 } };
  expect(checkGrowthSize(geometry, rounded, {})).toBe('rim-radius-unsupported');
  geometry.material.contours[0][0].x += 100;
  expect(checkGrowthSize(geometry, d, {})).toBe('physical-size-mismatch');
  const altered = deriveDesignGeometry(d);
  altered.cavity.boundary.vertices[1].x += 1;
  expect(checkGrowthSize(altered, d, {})).toBe('signed-volume-mismatch');
});
