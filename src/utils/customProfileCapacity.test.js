import {
    createCustomCupLatheProfile,
    getCustomProfileCapacityMl,
    getCustomProfileInterior,
    getDimensionsForCustomProfileCapacity,
    getPerpendicularInnerProfile
} from './customProfileCapacity';

const cylinderProfile = [
    { x: 0, y: 0 },
    { x: 20, y: 0 },
    { x: 20, y: 100 }
];

test('offsets a sloped wall perpendicular to its profile', () => {
    const outerProfile = [{ x: 20, y: 0 }, { x: 30, y: 100 }];
    const innerProfile = getPerpendicularInnerProfile(outerProfile, 5);

    expect(innerProfile[1].x).toBeLessThan(30);
    expect(innerProfile[1].x).toBeGreaterThan(20);
    expect(innerProfile[1].y).toBeGreaterThan(100);
});

test('produces exact vertical inner walls for a cylinder', () => {
    const { innerProfile } = getCustomProfileInterior(cylinderProfile, 100, 40, 2, 0);

    expect(innerProfile.some(point => point.x === 18 && point.y === 100)).toBe(true);
    expect(innerProfile.some(point => point.x === 18 && point.y === 2)).toBe(true);
});

test('calculates a hollow cylindrical profile capacity including wall and floor thickness', () => {
    const capacity = getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2);
    const expected = Math.PI * 18 ** 2 * 98 / 1000;

    expect(capacity).toBeCloseTo(expected, 1);
});

test('creates a closed lathe section with an inner wall and base', () => {
    const points = createCustomCupLatheProfile(cylinderProfile, 100, 40, 2);

    expect(points[0]).toEqual({ x: 0, y: 0 });
    expect(points[points.length - 1]).toEqual({ x: 0, y: 2 });
    expect(points.some(point => point.x === 18 && point.y === 100)).toBe(true);
});

test('rounds both sides of the custom rim and supports an elliptical crown', () => {
    const square = createCustomCupLatheProfile(cylinderProfile, 100, 40, 2, 0);
    const rounded = createCustomCupLatheProfile(cylinderProfile, 100, 40, 2, 1);
    const elliptical = createCustomCupLatheProfile(cylinderProfile, 100, 40, 2, 4);

    expect(getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2, 0))
        .toBeCloseTo(getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2), 5);
    expect(rounded.length).toBeGreaterThan(square.length);
    expect(elliptical.some(point => point.y === 100)).toBe(true);
    expect(getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2, 1))
        .not.toBeCloseTo(getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2, 0), 3);
});

test('resizes a custom profile to meet a target capacity', () => {
    const targetCapacity = getCustomProfileCapacityMl(cylinderProfile, 100, 40, 2) * 1.5;
    const dimensions = getDimensionsForCustomProfileCapacity(targetCapacity, cylinderProfile, 100, 40, 2, 3);

    expect(getCustomProfileCapacityMl(cylinderProfile, dimensions.height, dimensions.diameter, 2, 3)).toBeCloseTo(targetCapacity, 0);
    expect(dimensions.height / dimensions.diameter).toBeCloseTo(2.5, 1);
});