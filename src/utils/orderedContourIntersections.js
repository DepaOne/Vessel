/* global BigInt */
import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';
import { OFFSET_SEGMENT_EPSILON, OFFSET_PARALLEL_EPSILON } from './orderedContourOffset';

export const OFFSET_PROXIMITY_EPSILON = 1e-8; // mm; NEVER used to declare an intersection
const MAX_PAIR_VISITS = 1000000;
const MAX_RECORDS = 10000;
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
function classify(a, b) {
  const adjacent = b.index === a.index + 1;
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
  if (nearest.distance <= OFFSET_PROXIMITY_EPSILON) return { proximity: {
    ...base, classification: 'numerical-proximity', ...nearest,
    diagnostics: { ...diagnostics, nearCollinear: diagnostics.nearParallel }
  } };
  return {};
}

/** Analyse a raw OPEN candidate point array (e.g. offsetOrderedContour(...).points).
 * No axis rules, repairs or physical validity claims. Coordinates are mm, y up.
 * Exact intersection topology is relative to the supplied floating-point values;
 * closeness <=1e-8 mm is returned separately, never snapped into an intersection.
 * Sweep along the largest extent, with expanded AABBs; bounded active-list visits
 * and record count. status='incomplete' explicitly marks any partial result.
 */
export function analyzeOrderedContourIntersections(points, options = {}) {
  const result = { status: 'invalid-input', complete: false, intersections: [], proximities: [],
    degenerates: [], diagnostics: [], stats: { pairVisits: 0, candidatePairs: 0, segmentCount: 0 } };
  const maxPairVisits = options?.maxPairVisits ?? MAX_PAIR_VISITS;
  const maxRecords = options?.maxRecords ?? MAX_RECORDS;
  const stop = code => { result.status = 'incomplete'; result.diagnostics.push({ code }); };
  if (!Array.isArray(points) || points.length < 2 ||
      !Number.isSafeInteger(maxPairVisits) || maxPairVisits < 1 || maxPairVisits > MAX_PAIR_VISITS ||
      !Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > MAX_RECORDS) {
    result.diagnostics.push({ code: 'invalid-request' }); return result;
  }
  if (points.length > MAX_EDITOR_SAMPLE_WORK) { stop('point-budget-exceeded'); return result; }
  for (const p of points) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      result.diagnostics.push({ code: 'non-finite-point' }); return result;
    }
    // Keep ordinary distance/projection products well within the double range.
    if (Math.max(Math.abs(p.x), Math.abs(p.y)) > 1e100) { stop('numerical-range'); return result; }
  }
  const segments = [];
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1], dx = b.x - a.x, dy = b.y - a.y;
    const s = { a, b, dx, dy, index: i, length: Math.hypot(dx, dy),
      minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
    segments.push(s);
    minX = Math.min(minX, s.minX); maxX = Math.max(maxX, s.maxX);
    minY = Math.min(minY, s.minY); maxY = Math.max(maxY, s.maxY);
    if (s.length <= OFFSET_SEGMENT_EPSILON) result.degenerates.push({ classification: 'degenerate-segment',
      segmentIndices: [i], endpoints: [copy(a), copy(b)], parameters: [0, 1],
      diagnostics: { length: s.length, exactlyZero: s.length === 0, tolerance: OFFSET_SEGMENT_EPSILON } });
    if (result.degenerates.length >= maxRecords) { stop('record-budget-exceeded'); return result; }
  }
  result.stats.segmentCount = segments.length;
  const [lo, hi, otherLo, otherHi] = maxX - minX >= maxY - minY
    ? ['minX', 'maxX', 'minY', 'maxY'] : ['minY', 'maxY', 'minX', 'maxX'];
  segments.sort((a, b) => a[lo] - b[lo] || a.index - b.index);
  let active = [];
  outer: for (const s of segments) {
    const next = [];
    for (const p of active) {
      if (result.stats.pairVisits >= maxPairVisits) { stop('pair-budget-exceeded'); break outer; }
      result.stats.pairVisits++;
      if (p[hi] + OFFSET_PROXIMITY_EPSILON < s[lo]) continue;
      next.push(p);
      if (p[otherHi] + OFFSET_PROXIMITY_EPSILON < s[otherLo] || s[otherHi] + OFFSET_PROXIMITY_EPSILON < p[otherLo]) continue;
      result.stats.candidatePairs++;
      const pair = p.index < s.index ? classify(p, s) : classify(s, p);
      if (pair.intersection) result.intersections.push(pair.intersection);
      if (pair.proximity) result.proximities.push(pair.proximity);
      if (result.intersections.length + result.proximities.length + result.degenerates.length >= maxRecords) {
        stop('record-budget-exceeded'); break outer;
      }
    }
    next.push(s); active = next;
  }
  const order = (a, b) => a.segmentIndices[0] - b.segmentIndices[0] || a.segmentIndices[1] - b.segmentIndices[1];
  result.intersections.sort(order); result.proximities.sort(order);
  if (result.status !== 'incomplete') { result.status = 'complete'; result.complete = true; }
  return result;
}
