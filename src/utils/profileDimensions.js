export function getProfileBounds(points) {
    const validPoints = Array.isArray(points)
        ? points.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y))
        : [];

    if (validPoints.length === 0) {
        return { minX: 0, minY: 0, width: 0, height: 0 };
    }

    const minX = Math.min(...validPoints.map(point => point.x));
    const minY = Math.min(...validPoints.map(point => point.y));
    const maxX = Math.max(...validPoints.map(point => point.x));
    const maxY = Math.max(...validPoints.map(point => point.y));

    return {
        minX,
        minY,
        width: maxX - minX,
        height: maxY - minY
    };
}

export function getDiameterForProfileHeight(points, height) {
    const bounds = getProfileBounds(points);
    if (bounds.height <= 0) return 0;
    return Number((height * bounds.width * 2 / bounds.height).toFixed(2));
}

export function getHeightForProfileDiameter(points, diameter) {
    const bounds = getProfileBounds(points);
    if (bounds.width <= 0) return 0;
    return Number((diameter * bounds.height / (bounds.width * 2)).toFixed(2));
}

export function scaleProfilePoints(points, height, diameter) {
    const bounds = getProfileBounds(points);
    if (bounds.width <= 0 || bounds.height <= 0) return [];

    const horizontalScale = diameter / (bounds.width * 2);
    const verticalScale = height / bounds.height;

    return points.map(point => ({
        x: (point.x - bounds.minX) * horizontalScale,
        y: (point.y - bounds.minY) * verticalScale
    }));
}