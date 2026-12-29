/** @jest-environment node */
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { installTestGrowth } from '../testFixtures/installTestGrowth';
import { growthDesign } from '../testFixtures/ordered/growthProfiles';
import legacy from '../testFixtures/step0/legacy.json';
import { readProject } from '../utils/wareDocument';
import { displayTransfers, prepareDisplay, validateDisplay } from './displayPreparation';
import { bindDisplay } from './vesselBuffers';
import { legacyVesselDisplay } from './legacyVesselDisplay';
import { meridianLengths } from './solidMesh';

beforeAll(installTestGrowth);

const spec = { mode: 'surface', quality: 'full', roughness: 0 };
function display(design, options = spec) {
  const result = deriveDesignGeometry(design);
  const packet = prepareDisplay(result, options);
  expect(validateDisplay(packet, options, result.physicalMeasurements)).toBe(true);
  const shape = bindDisplay(packet);
  const { wareInside } = shape.geometry.attributes;
  return { packet, shape, weights: wareInside?.array, measurements: result.physicalMeasurements };
}

test('Solid keeps the accepted lathe and separates both sides of a sharp inner rim', () => {
  const { packet, shape, weights } = display(growthDesign('cylinder'));
  const { geometry } = shape;
  expect(displayTransfers(packet)).toHaveLength(5);
  expect(geometry.attributes.position.array).toBe(packet.position);
  expect(geometry.attributes.normal.array).toBe(packet.normal);
  expect(geometry.index.array).toBe(packet.index);
  expect(geometry.attributes.wareInside.count).toBe(geometry.attributes.position.count);
  expect(shape.solidMeta).toEqual({ radius: 32, height: 60, foot: 32, bottom: -30, cavity: 1 });
  const n = packet.meshRings[0];
  const { first } = packet.solidSpan;
  expect(packet.position.slice(3 * first, 3 * first + 3)).toEqual(packet.position.slice(3 * first - 3, 3 * first));
  expect(weights[first - 1]).toBe(0);
  expect(weights[first]).toBe(1);
  expect(weights[n - 1]).toBe(0);
  expect(weights.slice(-n)).toEqual(weights.slice(0, n));
});

test('wheel marks follow the descending lip and all crease twins around the seam', () => {
  const { packet, shape } = display(growthDesign('descending'));
  const s = shape.geometry.attributes.wareSectionMM.array;
  const stride = packet.meshRings[0];
  expect(s[0]).toBe(0);
  expect(s.length).toBe(packet.position.length / 3);
  expect(s.slice(-stride)).toEqual(s.slice(0, stride));
  let length = 0, reversals = 0, twins = 0;
  for (let i = 1; i < stride; ++i) {
    const k = i * 3;
    const dy = packet.position[k + 1] - packet.position[k - 2];
    length += Math.hypot(dy, packet.position[k + 2] - packet.position[k - 1]);
    expect(s[i]).toBeCloseTo(length, 4);
    if (dy < 0) reversals++;
    if (s[i] === s[i - 1]) twins++;
  }
  expect(reversals).toBeGreaterThan(1);
  expect(twins).toBeGreaterThan(0);
});

test('separate contours restart their wheel coordinate and unknown traversal disables the effect', () => {
  const loop = (h, r) => [0, h, r, 0, h - 3, r + 4, 0, h, r];
  const positions = new Float32Array([...Array(4).fill(loop(7, 1)), ...Array(4).fill(loop(40, 37))].flat());
  expect(meridianLengths(positions, [3, 3], 3)).toEqual(new Float32Array(Array(8).fill([0, 5, 10]).flat()));
  expect(meridianLengths(positions, [3], 3).every(value => value < 0)).toBe(true);
  const { shape } = display(growthDesign('cylinder'), { ...spec, roughness: .04 });
  expect(shape.geometry.attributes.wareSectionMM.array.every(value => value < 0)).toBe(true);
});

test.each(['default', 'ordered'])('%s rounded rim blends into the wall and leaves the outside untouched', kind => {
  const design = growthDesign('cylinder');
  if (kind === 'default') design.profile = { kind: 'default' };
  delete design.dimensions.rimRadius;
  Object.assign(design.dimensions, { rimRoundness: 50, rimMode: 'normal' });
  const { packet, weights, shape } = display(design, { ...spec, quality: 'preview' });
  expect(shape.solidMeta.foot).toBe(32);
  const { rim, first, last } = packet.solidSpan;
  expect(first).toBeGreaterThan(rim + 1);
  expect(weights.slice(0, rim + 1).every(weight => weight === 0)).toBe(true);
  expect(weights.slice(rim + 1, first).every(weight => weight > 0 && weight < 1)).toBe(true);
  expect(weights.slice(first, last + 1).every(weight => weight === 1)).toBe(true);
});

test.each([['plate-rect', 42], ['plate-round', 39], ['projection', 0], ['recess', 32]])(
  '%s uses the actual standing contact', (id, foot) => {
    const { shape, measurements } = display(growthDesign(id));
    expect(shape.solidMeta.foot).toBeCloseTo(foot, 8);
    expect(shape.solidMeta.bottom).toBeCloseTo(measurements.material.standingY - shape.centerY, 5);
    expect(shape.solidMeta.radius).toBeCloseTo(measurements.material.diameter / 2, 4);
  });

test.each(['descending', 'vase', 'deep-crown'])('%s attenuates approximate depth for complex interiors', id => {
  const { shape } = display(growthDesign(id));
  expect(shape.solidMeta.cavity).toBeGreaterThan(0);
  expect(shape.solidMeta.cavity).toBeLessThan(1);
});

test.each(['growth-collapse', 'rim-collision', 'legacy'])('%s has no assumed contact or interior', id => {
  const design = id === 'legacy' ? Object.values(readProject(legacy).document.designs)[0] : growthDesign(id);
  const { shape, packet, weights } = display(design);
  expect(packet.solidSpan).toBeNull();
  expect(shape.solidMeta).toMatchObject({ foot: 0, cavity: 0 });
  expect(weights.every(weight => weight === 0)).toBe(true);
});

test('rejects malformed meridian metadata and omits contact for displaced mesh packets', () => {
  const { packet, measurements } = display(growthDesign('cylinder'));
  for (const change of [{ first: -1 }, { rim: 2, first: 2 }, { rim: NaN },
    { last: packet.meshRings[0] }, { cavity: Infinity }]) {
    const altered = { ...packet, solidSpan: { ...packet.solidSpan, ...change } };
    expect(validateDisplay(altered, spec, measurements)).toBe(false);
  }
  const { shape } = display(growthDesign('cylinder'), { ...spec, roughness: .05 });
  expect(shape.solidMeta.foot).toBe(0);
});

test.each(['wireframe', 'technical'])('leaves %s mesh attributes alone', mode => {
  const { packet, weights, shape } = display(growthDesign('cylinder'), { ...spec, mode });
  expect(packet.solidSpan).toBeUndefined();
  expect(weights).toBeUndefined();
  expect(shape.solidMeta).toBeUndefined();
});

test('standalone viewport also supplies a Solid attribute for a default cup', () => {
  const shape = legacyVesselDisplay({ renderMode: 'surface', height: 60, diameter: 64, thickness: 3 });
  expect(shape.solidMeta).toEqual({ radius: 32, height: 60, foot: 32, bottom: -30, cavity: 1 });
  expect(shape.geometry.attributes.wareInside.array.slice(0, 6)).toEqual(new Float32Array([0, 0, 0, 1, 1, 1]));
});
