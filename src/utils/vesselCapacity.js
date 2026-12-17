import { createDefaultCupProfile } from './defaultCupProfile';
import { getFillLineForProfile } from './revolvedProfileVolume';

const roundDimension = value => Number(value.toFixed(2));

export function getInternalCapacityMl(height, diameter, thickness, rimRadius = 0) {
    const { innerPoints } = createDefaultCupProfile(height, diameter, thickness, rimRadius);
    let volumeMm3 = 0;

    for (let i = 1; i < innerPoints.length; i++) {
        const lower = innerPoints[i - 1];
        const upper = innerPoints[i];
        const segmentHeight = upper.y - lower.y;
        if (segmentHeight <= 0) continue;

        volumeMm3 += Math.PI * segmentHeight * (
            lower.x ** 2 + lower.x * upper.x + upper.x ** 2
        ) / 3;
    }

    return volumeMm3 / 1000;
}

export function getDefaultCupFillLine(height, diameter, thickness, rimRadius, fillLevel) {
    const { innerPoints } = createDefaultCupProfile(height, diameter, thickness, rimRadius);
    return getFillLineForProfile(innerPoints, fillLevel);
}

export function getFilledVolumeMl(capacityMl, fillLevel) {
    const percentage = Math.min(100, Math.max(0, fillLevel));
    return capacityMl * percentage / 100;
}

export function getCapacityForUsableVolumeMl(usableVolumeMl, fillLevel) {
    const percentage = Math.min(100, Math.max(1, fillLevel));
    return usableVolumeMl * 100 / percentage;
}

export function getDimensionsForCapacity(volumeMl, height, diameter, thickness, rimRadius = 0) {
    const baseHeight = Math.max(height, thickness + 0.1);
    const baseDiameter = Math.max(diameter, thickness * 2 + 0.2);
    const minimumScale = Math.max(
        (thickness + 0.1) / baseHeight,
        (thickness * 2 + 0.2) / baseDiameter
    );
    const capacityAtScale = scale => getInternalCapacityMl(
        baseHeight * scale,
        baseDiameter * scale,
        thickness,
        rimRadius
    );

    let low = minimumScale;
    let high = Math.max(1, low * 2);
    while (capacityAtScale(high) < volumeMl) high *= 2;

    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (capacityAtScale(middle) < volumeMl) low = middle;
        else high = middle;
    }

    const scale = (low + high) / 2;
    return {
        height: roundDimension(baseHeight * scale),
        diameter: roundDimension(baseDiameter * scale)
    };
}

export function getDiameterForCapacity(volumeMl, height, thickness, rimRadius = 0) {
    let low = thickness * 2 + 0.2;
    let high = Math.max(10, low * 2);

    while (getInternalCapacityMl(height, high, thickness, rimRadius) < volumeMl) high *= 2;
    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (getInternalCapacityMl(height, middle, thickness, rimRadius) < volumeMl) low = middle;
        else high = middle;
    }

    return roundDimension((low + high) / 2);
}

export function getHeightForCapacity(volumeMl, diameter, thickness, rimRadius = 0) {
    let low = thickness + 0.1;
    let high = Math.max(10, low * 2);

    while (getInternalCapacityMl(high, diameter, thickness, rimRadius) < volumeMl) high *= 2;
    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (getInternalCapacityMl(middle, diameter, thickness, rimRadius) < volumeMl) low = middle;
        else high = middle;
    }

    return roundDimension((low + high) / 2);
}