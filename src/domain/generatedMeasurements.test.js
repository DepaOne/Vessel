import { deriveDesignGeometry } from './deriveDesignGeometry';
import { generatedMeasurements } from './generatedMeasurements';
import { readProject } from '../utils/wareDocument';
import cup from '../testFixtures/step0/default.json';
import legacy from '../testFixtures/step0/legacy.json';
import editable from '../testFixtures/step0/editable.json';

function measure(fixture, patch) {
  const { document } = readProject({ ...fixture, dimensions: { ...fixture.dimensions, ...patch } });
  const before = JSON.stringify(document);
  const design = document.designs[document.placements[0].designId];
  const result = deriveDesignGeometry(design);
  expect(JSON.stringify(document)).toBe(before);
  const m = result.physicalMeasurements;
  expect(m.exterior.available).toBe(false);
  expect(m.opening.available).toBe(false);
  expect(m.spill.available).toBe(false);
  expect(m.capacity).toMatchObject({ available: false, brimMl: null, workingMl: null });
  expect(m.generated.historicalBrimMl).toBe(result.capacity.brimMl);
  expect(m.generated.historicalWorkingMl).toBe(result.capacity.brimMl * (design.dimensions.fillLevel / 100));
  expect(Object.isFrozen(m.generated.bounds)).toBe(true);
  const xs = result.material.profile.map(p => p.x), ys = result.material.profile.map(p => p.y);
  expect(m.generated.bounds).toEqual({
    minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys)
  });
  return result;
}

const unavailable = { available: false, height: null, diameter: null, standingY: null };

test.each([
  [0, 444.573060], [0.5, 444.585941], [1, 444.624734], [3, 444.729299]
])('the complete default section at rim %s establishes physical extent independently of spill', (rimRadius, brim) => {
  const result = measure(cup, { rimRadius });
  const { material, generated } = result.physicalMeasurements;
  expect(generated).toMatchObject({ height: 100, diameter: 80, reason: null, verified: true });
  expect(material).toMatchObject({ available: true, standingY: 0, height: 100, diameter: 80 });
  expect(material.bounds).toEqual(generated.bounds);
  expect(result.capacity.brimMl).toBeCloseTo(brim, 6);
});

test.each([
  [{ height: 10, thickness: 12 }, 'invalid-default-depth', 12],
  [{ thickness: 41 }, 'invalid-default-bore', 100],
  [{ height: 10, rimRadius: 9 }, 'clamped-default-rim', 10]
])('withholds physical authority from an inadmissible default %j', (patch, reason, height) => {
  const result = measure(cup, patch);
  expect(result.physicalMeasurements.generated).toMatchObject({ verified: false, height, reason });
  expect(result.physicalMeasurements.material).toMatchObject(unavailable);
});

test('nominal dimensions and a matching box cannot certify damaged default traversal or closure', () => {
  const { dimensions } = cup;
  const result = deriveDesignGeometry({ profile: { kind: 'default' }, dimensions });
  const damaged = result.material.profile.slice();
  damaged.splice(3, 0, { x: 37, y: 100 });
  const check = profile => generatedMeasurements({ ...result, material: { ...result.material, profile } }, dimensions);
  expect(check(damaged).generated.reason).toBe('invalid-default-cap');
  expect(check(result.material.profile.slice(0, -1)).verified).toBe(false);
  expect(check([...damaged, { x: NaN, y: 0 }]).generated.bounds).toBeNull();
});

test.each([
  ['sampled', 0, legacy, 80, 340.476874],
  ['sampled', 1, legacy, 79.8, 340.221169],
  ['sampled', 3, legacy, 79.4, 339.634905],
  ['editable', 0, editable, 79.974885, 382.791434],
  ['editable', 1, editable, 79.986852, 384.865970],
  ['editable', 3, editable, 79.991326, 385.256136]
])('%s historical material at rim %s has generated bounds only', (_, rimRadius, fixture, diameter, brim) => {
  const result = measure(fixture, { rimRadius });
  const { generated } = result.physicalMeasurements;
  expect(result.physicalMeasurements.material).toMatchObject(unavailable);
  expect(generated).toMatchObject({ height: 100, verified: false });
  expect(generated.diameter).toBeCloseTo(diameter, 6);
  expect(result.capacity.brimMl).toBeCloseTo(brim, 6);
});

test('a taller cavity and a self-intersecting rim each remain independent of nominal dimensions', () => {
  const sharp = measure(legacy, { rimRadius: 0 });
  expect(Math.max(...sharp.cavity.profile.map(p => p.y))).toBeCloseTo(100.199007, 6);
  expect(sharp.physicalMeasurements.generated.height).toBe(100);
  const rounded = measure(legacy, { rimRadius: 1 });
  expect(rounded.physicalMeasurements.generated).toMatchObject({
    reason: 'legacy-rim-self-intersection', edgeIndices: [87, 89]
  });
});

test('a conflicting editable import measures the selected legacy samples and retains the original editor', () => {
  const copy = JSON.parse(JSON.stringify(editable));
  copy.profile.data[10].x = 32;
  const m = measure(copy, { rimRadius: 0 }).physicalMeasurements;
  expect(m.source.representation).toBe('legacy-samples');
  expect(m.generated.historicalBrimMl).toBeCloseTo(372.784438, 6);
  expect(m.material).toMatchObject(unavailable);
});

test('signed historical geometry retains the negative radius diagnostic and its independent calculation', () => {
  const file = { ...cup, profile: { ...cup.profile, data: [{ x: 1, y: 0 }, { x: 0, y: 1 }] } };
  const result = measure(file, { diameter: 40, thickness: 3, rimRadius: 1 });
  expect(result.physicalMeasurements.material).toMatchObject(unavailable);
  expect(result.physicalMeasurements.generated.reason).toBe('negative-generated-radius');
  expect(result.physicalMeasurements.generated.bounds.minX).toBeCloseTo(-0.8, 12);
  expect(result.capacity.brimMl).toBeCloseTo(22.849287, 6);
});
