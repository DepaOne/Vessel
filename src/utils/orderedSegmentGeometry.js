/* global BigInt */
import { OFFSET_PARALLEL_EPSILON } from './orderedContourOffset';

export const OFFSET_PROXIMITY_EPSILON = 1e-8; // mm; never used to declare an intersection
const same = (a, b) => a.x === b.x && a.y === b.y;
const copy = p => ({ x: p.x, y: p.y });
const cross = (x, y, u, v) => x * v - y * u;

// Exact dyadic arithmetic only for uncertain orientation signs / crossing ratios.
// Every finite IEEE double is an integer multiple of 2^-1074. This fallback
// distinguishes represented collinearity from mere proximity without dependencies.
const buffer = new DataView(new ArrayBuffer(8));
function integer(value) {
  buffer.setFloat64(0, value);
  const hi = buffer.getUint32(0), lo = buffer.getUint32(4);
  const exponent = (hi >>> 20) & 2047;
  let mantissa = (BigInt(hi & 0xfffff) << BigInt(32)) | BigInt(lo);
  if (exponent) mantissa |= BigInt(1) << BigInt(52);
  const magnitude = mantissa << BigInt(Math.max(0, exponent - 1));
  return hi >>> 31 ? -magnitude : magnitude;
}
function exactOrientation(a, b, c) {
  const ax = integer(a.x), ay = integer(a.y);
  return (integer(b.x) - ax) * (integer(c.y) - ay) -
    (integer(b.y) - ay) * (integer(c.x) - ax);
}
function orientation(a, b, c, diagnostics) {
  if (same(a, c) || same(b, c) || same(a, b)) return 0;
  const left = (b.x - a.x) * (c.y - a.y), right = (b.y - a.y) * (c.x - a.x);
  const det = left - right;
  // Conservative roundoff filter; underflow also takes the exact path.
  if (Math.abs(det) > (Math.abs(left) + Math.abs(right)) * 8 * Number.EPSILON &&
      Math.abs(det) > 1e-280) return Math.sign(det);
  diagnostics.exactPredicateUsed = true;
  const exact = exactOrientation(a, b, c);
  return exact > BigInt(0) ? 1 : exact < BigInt(0) ? -1 : 0;
}
// Sign of the turn in the supplied doubles, before normalizing either edge.
export function orderedTurnSign(a, b, c) {
  return orientation(a, b, c, {});
}
function fraction(n, d) {
  // In this use 0 < n/d < 1. Scale independently to avoid BigInt->Number overflow.
  n = n < BigInt(0) ? -n : n;
  d = d < BigInt(0) ? -d : d;
  const ns = Math.max(0, n.toString(2).length - 53);
  const ds = Math.max(0, d.toString(2).length - 53);
  return Number(n >> BigInt(ns)) / Number(d >> BigInt(ds)) * Math.pow(2, ns - ds);
}
const between = (p, s) => p.x >= s.minX && p.x <= s.maxX && p.y >= s.minY && p.y <= s.maxY;
function parameter(p, s) {
  if (same(p, s.a)) return 0;
  if (same(p, s.b)) return 1;
  return Math.abs(s.dx) >= Math.abs(s.dy) ? (p.x - s.a.x) / s.dx : (p.y - s.a.y) / s.dy;
}
function closest(p, s) {
  if (!s.length) return { point: copy(s.a), parameter: 0, distance: Math.hypot(p.x - s.a.x, p.y - s.a.y) };
  const t = Math.max(0, Math.min(1, ((p.x - s.a.x) * (s.dx / s.length) +
    (p.y - s.a.y) * (s.dy / s.length)) / s.length));
  const point = { x: s.a.x + t * s.dx, y: s.a.y + t * s.dy };
  return { point, parameter: t, distance: Math.hypot(p.x - point.x, p.y - point.y) };
}
export function classifySegmentPair(a, b, adjacent = false) {
  const sine = a.length && b.length ? cross(a.dx / a.length, a.dy / a.length, b.dx / b.length, b.dy / b.length) : 0;
  const diagnostics = { adjacent, normalizedCross: sine, nearParallel: Math.abs(sine) <= OFFSET_PARALLEL_EPSILON, exactPredicateUsed: false };
  const signs = [orientation(a.a, a.b, b.a, diagnostics), orientation(a.a, a.b, b.b, diagnostics),
    orientation(b.a, b.b, a.a, diagnostics), orientation(b.a, b.b, a.b, diagnostics)];
  const base = { segmentIndices: [a.index, b.index], diagnostics };
  if (signs[0] * signs[1] < 0 && signs[2] * signs[3] < 0) {
    const x = exactOrientation(b.a, b.b, a.a), y = exactOrientation(b.a, b.b, a.b);
    const z = exactOrientation(a.a, a.b, b.a), w = exactOrientation(a.a, a.b, b.b);
    const t = fraction(x, x - y), u = fraction(z, z - w);
    diagnostics.exactPredicateUsed = true;
    const point = { x: a.a.x + t * a.dx, y: a.a.y + t * a.dy };
    // Topology is exact for the input doubles; reported coordinates/parameters
    // are approximate. Expose loss of resolution rather than snap the topology.
    diagnostics.coordinateResidual = Math.hypot(point.x - (b.a.x + u * b.dx), point.y - (b.a.y + u * b.dy));
    diagnostics.parameterRoundedToEndpoint = t === 0 || t === 1 || u === 0 || u === 1;
    return { intersection: { ...base, classification: 'proper-crossing', point, parameters: [t, u] } };
  }
  const contacts = [];
  const add = p => { if (!contacts.some(q => same(p, q))) contacts.push(p); };
  if (!signs[0] && between(b.a, a)) add(b.a);
  if (!signs[1] && between(b.b, a)) add(b.b);
  if (!signs[2] && between(a.a, b)) add(a.a);
  if (!signs[3] && between(a.b, b)) add(a.b);
  if (contacts.length > 1) {
    contacts.sort((p, q) => parameter(p, a) - parameter(q, a));
    const first = contacts[0], last = contacts[contacts.length - 1];
    return { intersection: { ...base, classification: adjacent ? 'adjacent-overlap' : 'collinear-overlap',
      overlap: [copy(first), copy(last)],
      parameters: [[parameter(first, a), parameter(last, a)], [parameter(first, b), parameter(last, b)]],
      diagnostics: { ...diagnostics, retracing: a.dx * b.dx + a.dy * b.dy < 0,
        complete: (same(first, a.a) && same(last, a.b)) &&
          ((same(first, b.a) && same(last, b.b)) || (same(first, b.b) && same(last, b.a))) } } };
  }
  if (contacts.length) {
    const p = contacts[0];
    if (adjacent && same(p, a.b) && same(p, b.a)) return {};
    const t = parameter(p, a), u = parameter(p, b);
    return { intersection: { ...base, classification: (t === 0 || t === 1) && (u === 0 || u === 1)
      ? 'endpoint-contact' : 'endpoint-interior-contact', point: copy(p), parameters: [t, u] } };
  }
  // Tolerance is diagnostic only. Near-collinear disjoint lines are NOT overlaps.
  let nearest = null;
  for (const [p, target, t, reverse] of [
    [a.a, b, 0, false], [a.b, b, 1, false],
    [b.a, a, 0, true], [b.b, a, 1, true]
  ]) {
    const q = closest(p, target);
    if (!nearest || q.distance < nearest.distance) nearest = {
      distance: q.distance, points: reverse ? [q.point, copy(p)] : [copy(p), q.point],
      parameters: reverse ? [q.parameter, t] : [t, q.parameter]
    };
  }
  if (nearest.distance <= OFFSET_PROXIMITY_EPSILON) return { nearest: { ...base, ...nearest }, proximity: {
    ...base, classification: 'numerical-proximity', ...nearest,
    diagnostics: { ...diagnostics, nearCollinear: diagnostics.nearParallel }
  } };
  return { nearest: { ...base, ...nearest } };
}

/** Shared segment representation; no validation, caller supplies finite coordinates. */
export function orderedSegment(a, b, index) {
  const dx = b.x - a.x, dy = b.y - a.y;
  return { a, b, dx, dy, index, length: Math.hypot(dx, dy),
    minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x),
    minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
}

/** Continuous 2D segment distance: intersection first, otherwise the minimum
 * of the four endpoint-to-segment projections. This is exact geometrically
 * for straight segments, not vertex-only sampling. Returned coordinates are
 * copies; floating-point distance/coordinate calculations remain approximate.
 */
export function segmentPairDistance(source, candidate) {
  const relation = classifySegmentPair(source, candidate);
  const hit = relation.intersection;
  if (hit) {
    const point = hit.point || hit.overlap[0];
    return { distance: 0, sourcePoint: copy(point), candidatePoint: copy(point),
      sourceParameter: hit.point ? hit.parameters[0] : hit.parameters[0][0],
      candidateParameter: hit.point ? hit.parameters[1] : hit.parameters[1][0],
      diagnostics: { ...hit.diagnostics, relation: hit.classification } };
  }
  const nearest = relation.nearest;
  return { distance: nearest.distance, sourcePoint: nearest.points[0], candidatePoint: nearest.points[1],
    sourceParameter: nearest.parameters[0], candidateParameter: nearest.parameters[1],
    diagnostics: { ...nearest.diagnostics, relation: 'separated' } };
}
