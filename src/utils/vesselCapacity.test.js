import {
    getCapacityForUsableVolumeMl,
    getDiameterForCapacity,
    getDimensionsForCapacity,
    getFilledVolumeMl,
    getHeightForCapacity,
    getInternalCapacityMl
} from './vesselCapacity';
import { createDefaultCupProfile } from './defaultCupProfile';

test('calculates capacity from the interior dimensions', () => {
    const capacity = getInternalCapacityMl(100, 112.8, 1);
    expect(capacity).toBeCloseTo(954.8, 0);
});

test('calculates drink volume from the selected fill level', () => {
    expect(getFilledVolumeMl(1000, 90)).toBe(900);
    expect(getFilledVolumeMl(1000, 110)).toBe(1000);
});

test('converts usable drink volume into the required full capacity', () => {
    expect(getCapacityForUsableVolumeMl(220, 90)).toBeCloseTo(244.44, 2);
});

test('sizes a 220 mL serving to the selected fill percentage', () => {
    const targetCapacity = getCapacityForUsableVolumeMl(220, 90);
    const dimensions = getDimensionsForCapacity(targetCapacity, 100, 112.8, 1);
    const actualCapacity = getInternalCapacityMl(dimensions.height, dimensions.diameter, 1);

    expect(getFilledVolumeMl(actualCapacity, 90)).toBeCloseTo(220, 0);
});

test('sizes overall dimensions to match a target capacity', () => {
    const dimensions = getDimensionsForCapacity(1000, 100, 112.8, 1);

    expect(dimensions.height).toBeGreaterThan(100);
    expect(dimensions.diameter).toBeGreaterThan(112.8);
    expect(getInternalCapacityMl(dimensions.height, dimensions.diameter, 1)).toBeCloseTo(1000, 0);
});

test('accounts for thicker walls when maintaining target capacity', () => {
    const dimensions = getDimensionsForCapacity(1000, 100, 112.8, 2);

    expect(getInternalCapacityMl(dimensions.height, dimensions.diameter, 2)).toBeCloseTo(1000, 0);
    expect(dimensions.height).toBeGreaterThan(100);
    expect(dimensions.diameter).toBeGreaterThan(112.8);
});

test('solves the complementary overall dimension at a fixed height or diameter', () => {
    const diameter = getDiameterForCapacity(1000, 120, 2);
    const height = getHeightForCapacity(1000, 120, 2);

    expect(Math.abs(getInternalCapacityMl(120, diameter, 2) - 1000)).toBeLessThan(0.1);
    expect(Math.abs(getInternalCapacityMl(height, 120, 2) - 1000)).toBeLessThan(0.1);
});

test('rounds rim corners up to half the wall thickness, then forms an elliptical crown', () => {
    const square = createDefaultCupProfile(100, 40, 4, 0);
    const rounded = createDefaultCupProfile(100, 40, 4, 2);
    const elliptical = createDefaultCupProfile(100, 40, 4, 3);

    expect(square.points).toHaveLength(6);
    expect(rounded.points.length).toBeGreaterThan(square.points.length);
    expect(elliptical.points.some(point => point.x === 18 && point.y === 100)).toBe(true);
});

test('preserves usable capacity with an elliptical rim', () => {
    const targetCapacity = getCapacityForUsableVolumeMl(220, 90);
    const dimensions = getDimensionsForCapacity(targetCapacity, 100, 60, 2, 3);
    const capacity = getInternalCapacityMl(dimensions.height, dimensions.diameter, 2, 3);

    expect(getFilledVolumeMl(capacity, 90)).toBeCloseTo(220, 0);
});