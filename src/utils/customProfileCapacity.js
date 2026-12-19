import { deriveOrderedVessel } from './orderedVesselGeometry';
import { getProfileBounds, scaleProfilePoints } from './profileDimensions';
import { getFillLineForProfile } from './revolvedProfileVolume';

const roundDimension = value => Number(value.toFixed(2));
const RIM_SEGMENTS = 24;

function getLegacyOuterRadiusProfile(profile, height, diameter, topY = height) {
    const bounds = getProfileBounds(profile);
    if (bounds.width <= 0 || bounds.height <= 0) return [];

    const scaled = scaleProfilePoints(profile, height, diameter)
        .filter(point => Number.isFinite(point.x) && Number.isFinite(point.y))
        .sort((a, b) => a.y - b.y);
    const uniquePoints = [];

    scaled.forEach(point => {
        const previous = uniquePoints[uniquePoints.length - 1];
        if (previous && Math.abs(previous.y - point.y) < 1e-8) {
            previous.x = Math.max(previous.x, point.x);
        } else {
            uniquePoints.push({ ...point });
        }
    });

    if (uniquePoints.length < 2) return [];

    const sampleCount = Math.min(400, Math.max(64, uniquePoints.length));
    const samples = [];
    let segment = 0;

    for (let i = 0; i < sampleCount; i++) {
        const y = topY * i / (sampleCount - 1);
        while (segment < uniquePoints.length - 2 && uniquePoints[segment + 1].y < y) segment++;

        const lower = uniquePoints[segment];
        const upper = uniquePoints[segment + 1];
        const span = upper.y - lower.y;
        const fraction = span <= 0 ? 0 : (y - lower.y) / span;
        samples.push({
            x: Math.max(0, lower.x + (upper.x - lower.x) * fraction),
            y
        });
    }

    return samples;
}

function offsetProfilePerpendicular(points, thickness) {
    if (!Array.isArray(points) || points.length < 2) return [];

    return points.map((point, index) => {
        const previous = points[Math.max(0, index - 1)];
        const next = points[Math.min(points.length - 1, index + 1)];
        const dx = next.x - previous.x;
        const dy = next.y - previous.y;
        const length = Math.hypot(dx, dy);

        if (length < 1e-9) return { x: Math.max(0, point.x - thickness), y: point.y };

        const inwardX = -dy / length;
        const inwardY = dx / length;
        return {
            x: Math.max(0, point.x + inwardX * thickness),
            y: point.y + inwardY * thickness
        };
    });
}

export function getPerpendicularInnerProfile(outerProfile, thickness) {
    return offsetProfilePerpendicular(outerProfile, thickness);
}

function createRimProfiles(outerShoulder, wallThickness, rimRadius, innerOffsetPoint = null) {
    const innerShoulder = Math.max(0, innerOffsetPoint?.x ?? outerShoulder.x - wallThickness);
    const rimProfile = [{ x: outerShoulder.x, y: outerShoulder.y }];
    const innerRimProfile = [];

    if (rimRadius <= 0) {
        rimProfile.push({ x: innerShoulder, y: outerShoulder.y });
        return { rimProfile, innerRimProfile };
    }

    if (rimRadius <= wallThickness / 2) {
        const outerCenter = outerShoulder.x - rimRadius;
        for (let i = 1; i <= RIM_SEGMENTS; i++) {
            const angle = (Math.PI / 2) * i / RIM_SEGMENTS;
            rimProfile.push({
                x: outerCenter + rimRadius * Math.cos(angle),
                y: outerShoulder.y + rimRadius * Math.sin(angle)
            });
        }

        const innerTop = innerShoulder + rimRadius;
        rimProfile.push({ x: innerTop, y: outerShoulder.y + rimRadius });
        const innerCenter = innerShoulder + rimRadius;
        for (let i = 1; i <= RIM_SEGMENTS; i++) {
            const angle = Math.PI / 2 + (Math.PI / 2) * i / RIM_SEGMENTS;
            rimProfile.push({
                x: innerCenter + rimRadius * Math.cos(angle),
                y: outerShoulder.y + rimRadius * Math.sin(angle)
            });
        }

        for (let i = 1; i <= RIM_SEGMENTS; i++) {
            const angle = Math.PI - (Math.PI / 2) * i / RIM_SEGMENTS;
            innerRimProfile.push({
                x: innerCenter + rimRadius * Math.cos(angle),
                y: outerShoulder.y + rimRadius * Math.sin(angle)
            });
        }
    } else {
        const centerRadius = (outerShoulder.x + innerShoulder) / 2;
        const halfWall = (outerShoulder.x - innerShoulder) / 2;

        for (let i = 1; i <= RIM_SEGMENTS; i++) {
            const angle = Math.PI * i / RIM_SEGMENTS;
            rimProfile.push({
                x: centerRadius + halfWall * Math.cos(angle),
                y: outerShoulder.y + rimRadius * Math.sin(angle)
            });
        }

        for (let i = 1; i <= RIM_SEGMENTS / 2; i++) {
            const angle = Math.PI - (Math.PI / 2) * i / (RIM_SEGMENTS / 2);
            innerRimProfile.push({
                x: centerRadius + halfWall * Math.cos(angle),
                y: outerShoulder.y + rimRadius * Math.sin(angle)
            });
        }
    }

    return { rimProfile, innerRimProfile };
}

export function getCustomProfileInterior(profile, height, diameter, thickness, rimRadius = 0, sectionKind) {
    if (sectionKind === 'complete-exterior') return deriveOrderedVessel(profile, height, diameter, thickness, rimRadius);
    if (height <= 0) return { outerProfile: [], innerProfile: [], latheProfile: [] };

    const wallThickness = Math.max(0, thickness);
    const floorY = Math.min(wallThickness, Math.max(0, height - 0.01));
    const actualRimRadius = Math.min(
        Math.max(0, rimRadius),
        Math.max(0, height - floorY - 0.01)
    );
    const shoulderY = height - actualRimRadius;
    const outerProfile = getLegacyOuterRadiusProfile(profile, height, diameter, shoulderY);
    if (outerProfile.length < 2) return { outerProfile: [], innerProfile: [], latheProfile: [] };

    const outerShoulder = outerProfile[outerProfile.length - 1];
    const innerShoulderOffset = offsetProfilePerpendicular([outerProfile[outerProfile.length - 2], outerShoulder], wallThickness);
    const { rimProfile, innerRimProfile } = createRimProfiles(
        outerShoulder,
        wallThickness,
        actualRimRadius,
        innerShoulderOffset[innerShoulderOffset.length - 1]
    );
    let floorOuterRadius = 0;
    for (let i = 1; i < outerProfile.length; i++) {
        const lower = outerProfile[i - 1];
        const upper = outerProfile[i];
        if (upper.y < floorY) continue;
        const span = upper.y - lower.y;
        const fraction = span <= 0 ? 0 : (floorY - lower.y) / span;
        floorOuterRadius = lower.x + (upper.x - lower.x) * fraction;
        break;
    }

    const innerWallProfile = [
        { x: 0, y: floorY },
        { x: Math.max(0, floorOuterRadius - wallThickness), y: floorY }
    ];

    offsetProfilePerpendicular(outerProfile, wallThickness)
        .filter(point => point.y > floorY)
        .sort((a, b) => a.y - b.y)
        .forEach(point => {
            const previous = innerWallProfile[innerWallProfile.length - 1];
            if (previous && Math.abs(previous.y - point.y) < 1e-8) {
                previous.x = Math.max(previous.x, point.x);
            } else {
                innerWallProfile.push(point);
            }
        });

    const innerProfile = [...innerWallProfile, ...innerRimProfile];
    const latheProfile = [{ x: 0, y: 0 }, ...outerProfile, ...rimProfile.slice(1)];
    for (let i = innerWallProfile.length - 2; i >= 0; i--) {
        latheProfile.push(innerWallProfile[i]);
    }

    return { outerProfile, innerProfile, latheProfile };
}

export function createCustomCupLatheProfile(profile, height, diameter, thickness, rimRadius = 0, sectionKind) {
    return getCustomProfileInterior(profile, height, diameter, thickness, rimRadius, sectionKind).latheProfile;
}

export function getCustomProfileCapacityMl(profile, height, diameter, thickness, rimRadius = 0, sectionKind) {
    const geometry = getCustomProfileInterior(profile, height, diameter, thickness, rimRadius, sectionKind);
    if (geometry.status && geometry.status !== 'valid') return null;
    const { innerProfile } = geometry;
    let volumeMm3 = 0;

    for (let i = 1; i < innerProfile.length; i++) {
        const lower = innerProfile[i - 1];
        const upper = innerProfile[i];
        const segmentHeight = upper.y - lower.y;
        if (segmentHeight <= 0) continue;

        volumeMm3 += Math.PI * segmentHeight * (
            lower.x ** 2 + lower.x * upper.x + upper.x ** 2
        ) / 3;
    }

    return volumeMm3 / 1000;
}

export function getCustomProfileFillLine(profile, height, diameter, thickness, fillLevel, rimRadius = 0, sectionKind) {
    const geometry = getCustomProfileInterior(profile, height, diameter, thickness, rimRadius, sectionKind);
    if (geometry.status && geometry.status !== 'valid') return null;
    const { innerProfile } = geometry;
    return getFillLineForProfile(innerProfile, fillLevel);
}

export function getDimensionsForCustomProfileCapacity(volumeMl, profile, height, diameter, thickness, rimRadius = 0, sectionKind) {
    const bounds = getProfileBounds(profile);
    if (bounds.width <= 0 || bounds.height <= 0 || volumeMl <= 0) {
        return { height, diameter };
    }

    const capacityAtScale = scale => getCustomProfileCapacityMl(
        profile,
        height * scale,
        diameter * scale,
        thickness,
        rimRadius, sectionKind
    );

    if (sectionKind === 'complete-exterior' && capacityAtScale(1) === null) throw new Error('Capacity unavailable for this exterior and construction.');
    let low = 0;
    let high = 1;
    let attempts = 0;
    while (capacityAtScale(high) < volumeMl) {
        if (++attempts > 60) throw new Error('Capacity solver could not bracket the target.');
        high *= 2;
    }

    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (capacityAtScale(middle) < volumeMl) low = middle;
        else high = middle;
    }

    const scale = (low + high) / 2;
    const result = {
        height: roundDimension(height * scale),
        diameter: roundDimension(diameter * scale)
    };
    if (sectionKind === 'complete-exterior' && getCustomProfileCapacityMl(profile, result.height, result.diameter, thickness, rimRadius, sectionKind) === null) throw new Error('Capacity solve produced an unsupported interior.');
    return result;
}