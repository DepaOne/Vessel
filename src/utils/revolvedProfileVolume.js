export function getRevolvedProfileVolumeMl(profile, maxY = Infinity) {
    if (!Array.isArray(profile) || profile.length < 2) return 0;
    let volumeMm3 = 0;

    for (let i = 1; i < profile.length; i++) {
        const lower = profile[i - 1];
        const upper = profile[i];
        const segmentHeight = Math.min(upper.y, maxY) - lower.y;
        if (segmentHeight <= 0 || upper.y <= lower.y) continue;

        const fraction = Math.min(1, segmentHeight / (upper.y - lower.y));
        const upperRadius = lower.x + (upper.x - lower.x) * fraction;
        volumeMm3 += Math.PI * segmentHeight * (
            lower.x ** 2 + lower.x * upperRadius + upperRadius ** 2
        ) / 3;
    }

    return volumeMm3 / 1000;
}

function getProfileRadiusAtY(profile, y) {
    for (let i = 1; i < profile.length; i++) {
        const lower = profile[i - 1];
        const upper = profile[i];
        if (upper.y <= lower.y || y > upper.y) continue;

        const fraction = Math.max(0, Math.min(1, (y - lower.y) / (upper.y - lower.y)));
        return Math.max(0, lower.x + (upper.x - lower.x) * fraction);
    }

    return Math.max(0, profile[profile.length - 1].x);
}

export function getFillLineForProfile(profile, fillPercent) {
    if (!Array.isArray(profile) || profile.length < 2 || fillPercent <= 0) return null;

    const capacity = getRevolvedProfileVolumeMl(profile);
    if (capacity <= 0) return null;

    const percentage = Math.min(100, Math.max(0, fillPercent));
    const targetVolume = capacity * percentage / 100;
    let low = profile[0].y;
    let high = profile[profile.length - 1].y;

    for (let i = 0; i < 60; i++) {
        const middle = (low + high) / 2;
        if (getRevolvedProfileVolumeMl(profile, middle) < targetVolume) low = middle;
        else high = middle;
    }

    const y = (low + high) / 2;
    return { y, radius: getProfileRadiusAtY(profile, y) };
}