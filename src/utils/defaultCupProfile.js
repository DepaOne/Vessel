const ARC_SEGMENTS = 24;

export function createDefaultCupProfile(height, diameter, thickness, rimRadius = 0) {
    const outerRadius = diameter / 2;
    const innerRadius = Math.max(0, outerRadius - thickness);
    const baseHeight = thickness;
    const radius = Math.min(Math.max(0, rimRadius), Math.max(0, height - baseHeight - 0.1));
    const shoulderHeight = height - radius;
    const points = [
        { x: 0, y: 0 },
        { x: outerRadius, y: 0 },
        { x: outerRadius, y: shoulderHeight }
    ];
    const innerPoints = [
        { x: 0, y: baseHeight },
        { x: innerRadius, y: baseHeight },
        { x: innerRadius, y: shoulderHeight }
    ];
    const addPoint = (target, point) => {
        const previous = target[target.length - 1];
        if (!previous || Math.hypot(previous.x - point.x, previous.y - point.y) > 1e-9) {
            target.push(point);
        }
    };

    if (radius === 0) {
        addPoint(points, { x: outerRadius, y: height });
        addPoint(points, { x: innerRadius, y: height });
        addPoint(innerPoints, { x: innerRadius, y: height });
    } else if (radius <= thickness / 2) {
        for (let i = 1; i <= ARC_SEGMENTS; i++) {
            const angle = (Math.PI / 2) * i / ARC_SEGMENTS;
            addPoint(points, {
                x: outerRadius - radius + radius * Math.cos(angle),
                y: shoulderHeight + radius * Math.sin(angle)
            });
        }

        addPoint(points, { x: innerRadius + radius, y: height });
        for (let i = 1; i <= ARC_SEGMENTS; i++) {
            const angle = Math.PI / 2 + (Math.PI / 2) * i / ARC_SEGMENTS;
            const point = {
                x: innerRadius + radius + radius * Math.cos(angle),
                y: shoulderHeight + radius * Math.sin(angle)
            };
            addPoint(points, point);
        }
        for (let i = 1; i <= ARC_SEGMENTS; i++) {
            const angle = Math.PI - (Math.PI / 2) * i / ARC_SEGMENTS;
            addPoint(innerPoints, {
                x: innerRadius + radius + radius * Math.cos(angle),
                y: shoulderHeight + radius * Math.sin(angle)
            });
        }
    } else {
        const centerRadius = (outerRadius + innerRadius) / 2;
        const halfWall = (outerRadius - innerRadius) / 2;

        for (let i = 1; i <= ARC_SEGMENTS; i++) {
            const angle = Math.PI * i / ARC_SEGMENTS;
            addPoint(points, {
                x: centerRadius + halfWall * Math.cos(angle),
                y: shoulderHeight + radius * Math.sin(angle)
            });
        }

        for (let i = 1; i <= ARC_SEGMENTS / 2; i++) {
            const angle = Math.PI - (Math.PI / 2) * i / (ARC_SEGMENTS / 2);
            const point = {
                x: centerRadius + halfWall * Math.cos(angle),
                y: shoulderHeight + radius * Math.sin(angle)
            };
            addPoint(innerPoints, point);
        }
    }

    addPoint(points, { x: innerRadius, y: baseHeight });
    addPoint(points, { x: 0, y: baseHeight });

    return { points, innerPoints };
}