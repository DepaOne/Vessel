import {
    getDiameterForProfileHeight,
    getHeightForProfileDiameter,
    getProfileBounds,
    scaleProfilePoints
} from './profileDimensions';

const profile = [
    { x: 0, y: 0 },
    { x: 20, y: 50 },
    { x: 10, y: 100 }
];

test('measures the profile bounds and derives locked dimensions', () => {
    expect(getProfileBounds(profile)).toEqual({ minX: 0, minY: 0, width: 20, height: 100 });
    expect(getDiameterForProfileHeight(profile, 200)).toBe(80);
    expect(getHeightForProfileDiameter(profile, 100)).toBe(250);
});

test('scales profile points to the requested independent dimensions', () => {
    const scaled = scaleProfilePoints(profile, 200, 100);

    expect(Math.max(...scaled.map(point => point.y))).toBe(200);
    expect(Math.max(...scaled.map(point => point.x)) * 2).toBe(100);
});