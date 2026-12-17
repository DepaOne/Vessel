import {
    getFillLineForProfile,
    getRevolvedProfileVolumeMl
} from './revolvedProfileVolume';

test('places a cylindrical fill line halfway through usable volume', () => {
    const interior = [
        { x: 0, y: 2 },
        { x: 18, y: 2 },
        { x: 18, y: 100 }
    ];
    const line = getFillLineForProfile(interior, 50);

    expect(line.y).toBeCloseTo(51, 2);
    expect(line.radius).toBeCloseTo(18, 2);
});

test('solves fill height by cumulative volume for a tapered profile', () => {
    const interior = [
        { x: 0, y: 2 },
        { x: 10, y: 2 },
        { x: 20, y: 100 }
    ];
    const line = getFillLineForProfile(interior, 50);
    const fullVolume = getRevolvedProfileVolumeMl(interior);
    const filledVolume = getRevolvedProfileVolumeMl(interior, line.y);

    expect(filledVolume).toBeCloseTo(fullVolume / 2, 2);
    expect(line.y).not.toBeCloseTo(51, 0);
});

test('does not draw a line for an empty vessel', () => {
    expect(getFillLineForProfile([{ x: 0, y: 2 }, { x: 18, y: 100 }], 0)).toBeNull();
});