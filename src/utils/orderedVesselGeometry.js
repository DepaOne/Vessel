import { validateExterior, scaleExterior, findIntersection, segmentsIntersect, exteriorMeasurements } from './orderedExternalProfile';
const cache = new WeakMap();
const distance = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
// Only exactly collinear derived vertices are omitted for offset work. Exterior
// rendering and persisted sources retain every point, including equal-height ones.
function collinear(points) {
  const result = [];
  for (const p of points) {
    while (result.length > 1) {
      const a = result[result.length - 2], b = result[result.length - 1];
      if (Math.abs((b.x - a.x) * (p.y - b.y) - (b.y - a.y) * (p.x - b.x)) > 1e-10) break;
      result.pop();
    }
    result.push(p);
  }
  return result;
}
function unavailableSection(reason, validation, exteriorProfile = []) {
  const measurements = exteriorProfile.length ? exteriorMeasurements(exteriorProfile) : null;
  return {
    exterior: { state: validation.valid ? 'valid' : 'invalid', profile: exteriorProfile, measurements },
    material: { state: 'unavailable', profile: [], reason },
    cavity: { state: validation.valid ? 'unsupported' : 'invalid', profile: [], capacityAvailable: false },
    opening: { state: 'unavailable', height: null, geometry: null, reason: 'Opening geometry is derived after material and cavity construction.' },
    spill: { state: 'unavailable', height: null, reason: 'Spill height is derived after opening geometry is resolved.' },
    diagnostics: { classification: validation.valid ? 'unsupported-construction' : 'invalid', reason, exteriorValidation: validation }
  };
}
export function deriveOrderedVessel(points, height, diameter, thickness, rimRadius = 0) {
  const key = [height, diameter, thickness, rimRadius].join(':');
  const previous = cache.get(points);
  if (previous?.key === key) return previous.result;
  const validation = validateExterior(points);
  if (!validation.valid) {
    const section = unavailableSection(validation.reason, validation);
    return { status: 'invalid-exterior', validation, outerProfile: [], innerProfile: [], latheProfile: [], reason: validation.reason, section };
  }
  const exterior = scaleExterior(points, height, diameter);
  const unsupported = reason => {
    const section = unavailableSection(reason, validation, exterior);
    section.diagnostics.exteriorValidation = validation;
    return { status: 'unsupported-interior', reason, validation, outerProfile: exterior, innerProfile: [], latheProfile: exterior, section };
  };
  const build = () => {
    if (!(height > 0 && diameter > 0 && thickness > 0)) return unsupported('Invalid construction dimensions.');
    if (rimRadius > 0) return unsupported('Rounded rims on complete exterior profiles require Stage 2C.1D. Set rim radius to zero for the supported cavity.');
    const outer = collinear(exterior);
    if (outer.length > 512) return unsupported('Interior validation exceeds the current 512-turn budget; the complete exterior is preserved.');
    let foot = 0;
    outer.forEach((p, i) => { if (Math.abs(p.y) < 1e-8) foot = i; });
    const base = outer.slice(0, foot + 1), wall = outer.slice(foot);
    const floorY = Math.max(...base.map(p => p.y)) + thickness;
    if (wall.length < 2 || wall[wall.length - 1].y < height - 1e-8 || floorY >= height) return unsupported('No supported open cavity above the underside.');
    for (let i = 1; i < wall.length; i++) if (wall[i].y <= wall[i - 1].y) return unsupported('Returning walls and horizontal wall ledges need a general interior offset.');
    const normals = wall.slice(1).map((p, i) => {
      const dx = p.x - wall[i].x, dy = p.y - wall[i].y, l = Math.hypot(dx, dy);
      return { x: -dy / l, y: dx / l };
    });
    const offset = wall.map((p, i) => {
      const a = normals[Math.max(0, i - 1)], b = normals[Math.min(i, normals.length - 1)];
      const divisor = 1 + a.x * b.x + a.y * b.y;
      return { x: p.x + thickness * (a.x + b.x) / divisor, y: p.y + thickness * (a.y + b.y) / divisor };
    });
    if (offset.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x <= 0)) return unsupported('Wall thickness reaches or crosses the axis.');
    for (let i = 1; i < offset.length; i++) if (offset[i].y <= offset[i - 1].y) return unsupported('The generated inner wall reverses vertically.');
    // Clip the offset wall at the floor and rim. Extend only its last straight
    // segment to the rim plane; exterior points are never changed.
    const last = offset[offset.length - 1], prev = offset[offset.length - 2];
    if (last.y < height) offset.push({ x: last.x + (last.x - prev.x) * (height - last.y) / (last.y - prev.y), y: height });
    const atY = y => {
      for (let i = 1; i < offset.length; i++) if (y >= offset[i - 1].y && y <= offset[i].y) {
        const a = offset[i - 1], b = offset[i], t = (y - a.y) / (b.y - a.y);
        return { x: a.x + t * (b.x - a.x), y };
      }
      return null;
    };
    const floor = atY(floorY), rim = atY(height);
    if (!floor || !rim || rim.x <= 0 || rim.x >= exterior[exterior.length - 1].x) return unsupported('Cannot connect the generated floor and rim safely.');
    const inner = [{ x: 0, y: floorY }, floor, ...offset.filter(p => p.y > floorY && p.y < height), rim];
    if (findIntersection(inner)) return unsupported('Generated interior self-intersects.');
    // Validate segment clearance, not just vertex clearance. Includes the floor
    // over the recess, so the underside cannot intrude into the liquid cavity.
    for (let i = 1; i < inner.length; i++) for (let j = 1; j < outer.length; j++) {
      const a = inner[i - 1], b = inner[i], c = outer[j - 1], d = outer[j];
      if (segmentsIntersect(a, b, c, d) || Math.min(distance(a, c, d), distance(b, c, d), distance(c, a, b), distance(d, a, b)) < thickness - 1e-6) {
        return unsupported('Requested thickness cannot be maintained by the supported interior offset.');
      }
    }
    const section = {
      exterior: { state: 'valid', profile: exterior, measurements: exteriorMeasurements(exterior) },
      material: { state: 'supported', profile: [...exterior, ...inner.slice().reverse()], reason: null },
      cavity: { state: 'supported', profile: inner, capacityAvailable: true },
      opening: { state: 'unavailable', height: null, geometry: null, reason: 'Opening geometry is derived after material and cavity construction.' },
      spill: { state: 'unavailable', height: null, reason: 'Spill height is derived after opening geometry is resolved.' },
      diagnostics: { classification: 'resolved', reason: null, exteriorValidation: validation }
    };
    return {
      status: 'valid', validation, outerProfile: exterior, innerProfile: inner,
      latheProfile: [...exterior, ...inner.slice().reverse()], section
    };
  };
  const result = build(); cache.set(points, { key, result }); return result;
}
