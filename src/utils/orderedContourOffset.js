import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';

// Physical coordinates are millimetres, y up. Angular tests are dimensionless.
export const OFFSET_SEGMENT_EPSILON = 1e-8;
export const OFFSET_PARALLEL_EPSILON = 1e-8;
export const DEFAULT_MITER_LIMIT = 4;
// Relative roundoff budget for translated positions and line residuals.
export const RELATIVE_OFFSET_EPSILON = 1e-8;
const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const dot = (a, b) => a.x * b.x + a.y * b.y;

// Check representability as well as overflow: a small offset at an enormous
// coordinate must not silently round back to the original position.
function translate(p, v) {
  const q = { x: p.x + v.x, y: p.y + v.y };
  const error = Math.hypot((q.x - p.x) - v.x, (q.y - p.y) - v.y);
  const length = Math.hypot(v.x, v.y);
  return finitePoint(q) && Number.isFinite(length) &&
    error <= length * RELATIVE_OFFSET_EPSILON ? q : null;
}

/**
 * Raw directed OPEN polyline offset; O(n), no source mutation or simplification.
 * options.miterLimit is the maximum vertex displacement / offset distance (>=1).
 *
 * status: generated | unresolved | invalid-input. points is null on any failure,
 * so callers cannot accidentally bridge an unresolved join. Translated segments
 * (null for failed segments) and per-vertex joins remain available for diagnosis.
 * 'generated' says only that local joins were constructed: no intersection,
 * axis, material, cavity or physical-thickness validation is performed here.
 */
export function offsetOrderedContour(points, distance, side, options = {}) {
  const result = { status: 'invalid-input', points: null, segments: [], joins: [], diagnostics: [] };
  const issue = (code, details = {}) => result.diagnostics.push({ code, ...details });
  const miterLimit = options?.miterLimit ?? DEFAULT_MITER_LIMIT;
  if (!Array.isArray(points) || points.length < 2 ||
      !Number.isFinite(distance) || distance <= 0 ||
      !['left', 'right'].includes(side) || !Number.isFinite(miterLimit) || miterLimit < 1) {
    issue('invalid-request');
    return result;
  }
  if (points.length > MAX_EDITOR_SAMPLE_WORK) {
    result.status = 'unresolved';
    issue('workload-limit', { limit: MAX_EDITOR_SAMPLE_WORK });
    return result;
  }
  for (let i = 0; i < points.length; i++) {
    if (!finitePoint(points[i])) {
      issue('non-finite-point', { pointIndex: i });
      return result;
    }
  }
  result.status = 'unresolved';
  const sign = side === 'left' ? 1 : -1;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
    if (!Number.isFinite(length) || length <= OFFSET_SEGMENT_EPSILON) {
      issue(Number.isFinite(length) ? 'degenerate-segment' : 'numerical-range', { segmentIndex: i });
      result.segments.push(null);
      continue;
    }
    const tangent = { x: dx / length, y: dy / length };
    const normal = { x: -sign * tangent.y, y: sign * tangent.x };
    const displacement = { x: distance * normal.x, y: distance * normal.y };
    const start = translate(a, displacement), end = translate(b, displacement);
    if (!start || !end) {
      issue('numerical-range', { segmentIndex: i });
      result.segments.push(null);
    } else result.segments.push({ sourceSegmentIndex: i, tangent, normal, start, end });
  }

  const joined = [result.segments[0]?.start ?? null];
  for (let i = 1; i < points.length - 1; i++) {
    const a = result.segments[i - 1], b = result.segments[i];
    const join = { pointIndex: i, status: 'unresolved', kind: null, nearParallel: false, point: null };
    result.joins.push(join);
    joined.push(null);
    const fail = code => { join.reason = code; issue(code, { pointIndex: i }); };
    if (!a || !b) { fail('unavailable-adjacent-segment'); continue; }
    const cross = a.tangent.x * b.tangent.y - a.tangent.y * b.tangent.x;
    const cosine = Math.max(-1, Math.min(1, dot(a.tangent, b.tangent)));
    join.nearParallel = Math.abs(cross) <= OFFSET_PARALLEL_EPSILON;
    if (cross === 0 && cosine < 0) {
      join.kind = 'retracing';
      fail('exact-retracing');
      continue;
    }
    join.kind = cross === 0 ? 'collinear' : sign * cross > 0 ? 'converging' : 'diverging';
    // Solve the translated tangent lines in coordinates relative to the vertex.
    // s/d = -side*sin(theta)/(1+cos(theta)), u=-s. The equivalent
    // (1-cos)/sin branch avoids cancellation near a 180-degree reversal.
    // Unlike division of translated world coordinates, this also remains stable
    // for near-parallel continuation. No small nonzero turn is flattened.
    const halfTangent = cosine >= 0 ? cross / (1 + cosine) : (1 - cosine) / cross;
    const ratio = Math.hypot(1, halfTangent);
    if (!Number.isFinite(ratio)) { fail('unresolved-miter'); continue; }
    join.miterRatio = ratio;
    if (ratio > miterLimit) { fail('miter-limit-exceeded'); continue; }
    const s = -sign * distance * halfTangent;
    const displacement = {
      x: distance * a.normal.x + s * a.tangent.x,
      y: distance * a.normal.y + s * a.tangent.y
    };
    const point = translate(points[i], displacement);
    if (!Number.isFinite(s) || !point ||
        Math.abs(dot(displacement, a.normal) - distance) > distance * RELATIVE_OFFSET_EPSILON ||
        Math.abs(dot(displacement, b.normal) - distance) > distance * RELATIVE_OFFSET_EPSILON) {
      fail('numerical-range');
      continue;
    }
    Object.assign(join, { status: 'generated', point, incomingParameter: s, outgoingParameter: -s });
    joined[i] = point;
  }
  joined.push(result.segments[result.segments.length - 1]?.end ?? null);
  if (!result.diagnostics.length) {
    result.status = 'generated';
    result.points = joined;
  }
  return result;
}
