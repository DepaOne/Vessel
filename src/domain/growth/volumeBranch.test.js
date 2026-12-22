/** @jest-environment node */
import { installTestGrowth } from '../../testFixtures/installTestGrowth';
import { signedVolumeMl, volumeBranchVessel } from '../../testFixtures/ordered/integrationProfiles';
import { deriveDesignGeometry } from '../deriveDesignGeometry';
import { editPhysicalDesign } from '../physicalParameterEditing';

beforeAll(installTestGrowth);

const measure = d => deriveDesignGeometry(d).physicalMeasurements;
function atScale(d, factor) {
  const { height, diameter } = d.dimensions;
  return measure({ ...d, dimensions: { ...d.dimensions, height: height * factor, diameter: diameter * factor } });
}
const change = (d, lockedWorkingMl, parameter, value) => editPhysicalDesign(d,
  { type: 'set-parameter', designId: d.id, parameter, value }, { lockedWorkingMl });

test.each([{ rimRadius: 4.90547 }, { rimRoundness: 98.1094 }])(
  'Volume lock compensates before a distant wet branch change with %o', rim => {
    const d = volumeBranchVessel(rim);
    const start = measure(d);
    expect(start.material).toMatchObject({ height: 276.53571, diameter: 193.69124 });
    expect(start.rim.radiusMm).toBeCloseTo(4.90547, 9);
    expect(start.capacity.brimMl).toBeCloseTo(4039.04733, 5);
    const lock = start.capacity.workingMl;
    expect(lock).toBeCloseTo(3635.1426, 5);
    // Even a one-point fill change used to fail at the first search probe.
    for (const factor of [0.75, 1.5]) expect(atScale(d, factor).spill.branch).not.toBe(start.spill.branch);
    for (const fill of [89, 91]) {
      const result = change(d, lock, 'fillPercentage', fill);
      expect(result.reason).toBeNull();
      expect(result.lockedWorkingMl).toBe(lock);
      expect(result.design.dimensions).toMatchObject({ ...rim, fillLevel: fill, thickness: 10 });
      expect(result.design.profile).toEqual(d.profile);
      const { physicalMeasurements: m, cavity } = deriveDesignGeometry(result.design);
      expect(m.spill.branch).toBe(start.spill.branch);
      expect(m.material.diameter / m.material.height).toBeCloseTo(start.material.diameter / start.material.height, 7);
      expect(Math.abs(signedVolumeMl(cavity.boundary) * fill / 100 / lock - 1)).toBeLessThanOrEqual(1e-10);
    }
  }
);

test('a target beyond a measured branch loss remains refused, then a nearby target verifies', () => {
  const d = volumeBranchVessel({ rimRoundness: 98.1094 });
  const start = measure(d), lock = start.capacity.workingMl;
  const smaller = atScale(d, 0.75);
  expect(smaller.capacity.workingMl).toBeGreaterThan(1000);
  expect(smaller.spill.branch).not.toBe(start.spill.branch);
  const refused = change(d, lock, 'targetUsableVolume', 1000);
  expect(refused).toMatchObject({ ok: false, reason: 'capacity-branch-changed', lockedWorkingMl: lock,
    design: null, measurements: null });
  const result = change(d, lock, 'targetUsableVolume', 3650);
  expect(result.reason).toBeNull();
  expect(result.lockedWorkingMl).toBe(3650);
  expect(result.measurements.spill.branch).toBe(start.spill.branch);
  expect(Math.abs(result.measurements.capacity.workingMl / 3650 - 1)).toBeLessThanOrEqual(1e-10);
});
