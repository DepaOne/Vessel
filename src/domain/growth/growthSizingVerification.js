import { RELATIVE_PRECISION } from '../capacitySearch';
import { lengthTolerance } from '../sizingVerification';

const close = (value, expected, tolerance) =>
  Number.isFinite(value) && Number.isFinite(expected) && Math.abs(value - expected) <= tolerance;

// Signed solids of revolution independently check the slice integrator on
// the classified polygon, including returns and descending liquid edges.
function signedBrim(vertices) {
  if (!vertices || vertices.length < 3) return NaN;
  let sum = 0, correction = 0;
  for (let i = 0; i < vertices.length; i++) {
    const a = vertices[i], b = vertices[(i + 1) % vertices.length];
    const delta = (b.y - a.y) * (a.x * a.x + a.x * b.x + b.x * b.x) - correction;
    const next = sum + delta;
    correction = next - sum - delta;
    sum = next;
  }
  return Math.PI * sum / 3000;
}

// This gate certifies sizing only. A construction edit with unavailable
// material remains a refusal here, even if the editor can still show it.
export function checkGrowthSize(geometry, design, constraints) {
  const { material, cavity, physicalMeasurements: m } = geometry;
  if (!m.material.available) return 'material-unavailable';
  // Never certify a sharp or clamped result for a nonzero radius.
  const { rimRoundness, rimRadius } = design.dimensions;
  const requested = rimRoundness == null ? rimRadius :
    rimRoundness === 0 ? 0 : geometry.growth.fullRimRadius * (rimRoundness / 100);
  const rounded = material.boundary?.rounding;
  if ((rounded?.radius ?? 0) !== requested ||
      (rimRoundness === 100 && (!rounded || rounded.innerCap !== rounded.outerCap))) {
    return 'rim-radius-unsupported';
  }
  // Use the finished contours (including rim extrema), independent of
  // canonical indexing and the extent witnesses used by the controls.
  const rings = material.contours;
  if (!rings?.length) return 'missing-sizing-boundary';
  let low = Infinity, high = -Infinity, radius = 0;
  for (const ring of rings) for (const { x, y } of ring) {
    low = Math.min(low, y);
    high = Math.max(high, y);
    radius = Math.max(radius, x);
  }
  const physical = { height: high - low, diameter: 2 * radius };
  if (!close(low, m.material.standingY, lengthTolerance(physical.height))) return 'standing-plane-mismatch';
  for (const [axis, size] of Object.entries(physical)) {
    const target = constraints[axis];
    if (!Number.isFinite(size) || size <= 0 || !close(m.material[axis], size, lengthTolerance(size)) ||
        (target != null && !close(size, target, lengthTolerance(target)))) return 'physical-size-mismatch';
  }

  if (constraints.brimMl != null && (!constraints.branch || m.spill.branch !== constraints.branch)) {
    return 'capacity-branch-changed';
  }
  if (!m.capacity.available) return constraints.brimMl == null ? null : 'capacity-unavailable';
  const brimMl = signedBrim(cavity.boundary?.vertices);
  const workingMl = brimMl * design.dimensions.fillLevel / 100;
  for (const [key, volume] of Object.entries({ brimMl, workingMl })) {
    const target = constraints[key];
    if (!(volume > 0) || !close(volume, m.capacity[key], volume * RELATIVE_PRECISION) ||
        (target != null && !close(volume, target, target * RELATIVE_PRECISION))) return 'signed-volume-mismatch';
  }
  return null;
}
