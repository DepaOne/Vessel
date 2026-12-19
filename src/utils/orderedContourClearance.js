import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';
import { OFFSET_SEGMENT_EPSILON } from './orderedContourOffset';
import { orderedSegment, segmentPairDistance } from './orderedSegmentGeometry';

const MAX_PAIR_TESTS = 1000000;
const MAX_NODE_VISITS = 8000000;
const DEFAULT_ABSOLUTE_TOLERANCE = 1e-8; // mm, not a physical thickness adjustment
const DEFAULT_RELATIVE_TOLERANCE = 1e-10;

function bounds(segments) {
  const box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity };
  for (const s of segments) {
    box.minX = Math.min(box.minX, s.minX); box.maxX = Math.max(box.maxX, s.maxX);
    box.minY = Math.min(box.minY, s.minY); box.maxY = Math.max(box.maxY, s.maxY);
  }
  return box;
}
function tree(segments) {
  const box = bounds(segments);
  if (segments.length <= 8) return { ...box, segments };
  const [lo, hi] = box.maxX - box.minX >= box.maxY - box.minY ? ['minX', 'maxX'] : ['minY', 'maxY'];
  segments.sort((a, b) => (a[lo] + a[hi]) - (b[lo] + b[hi]) || a.index - b.index);
  const middle = Math.floor(segments.length / 2);
  return { ...box, left: tree(segments.slice(0, middle)), right: tree(segments.slice(middle)) };
}
function boxDistance(a, b) {
  return Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX),
    Math.max(0, a.minY - b.maxY, b.minY - a.maxY));
}
const classify = (distance, requested, tolerance) => distance < requested - tolerance ? 'violation'
  : distance <= requested + tolerance ? 'tolerance-boundary' : 'satisfied';
const better = (a, b) => !b || a.distance < b.distance || (a.distance === b.distance &&
  (a.candidateSegmentIndex < b.candidateSegmentIndex ||
    (a.candidateSegmentIndex === b.candidateSegmentIndex && a.sourceSegmentIndex < b.sourceSegmentIndex)));

/** Continuous lower-bound clearance between two OPEN polylines, in mm.
 * Results do not establish material validity. Negative x and reversals are allowed.
 * Each candidate segment gets its nearest source witness and clearance status.
 * Exact ties use candidate then source index; a witness need not be unique.
 *
 * Computational tolerance = absoluteTolerance + relativeTolerance * requested.
 * Within this band return tolerance-boundary, not an unqualified pass/fail.
 * BVH pruning uses the same band conservatively, never a requested-radius cutoff:
 * the actual nearest distance is sought even when every pair satisfies clearance.
 *
 * On exhaustion, minimumDistance/nearest remain null globally and for the
 * unfinished segment; observedNearest is only an upper bound on the true minimum.
 * Completed segment results remain valid, but unvisited segments have no result.
 */
export function analyzeOrderedContourClearance(source, candidate, requestedClearance, options = {}) {
  const result = { status: 'invalid-input', complete: false, minimumDistance: null, nearest: null,
    observedNearest: null, segments: [], violatingCandidateSegments: [], boundaryCandidateSegments: [],
    diagnostics: [], stats: { sourceSegments: 0, candidateSegments: 0, pairTests: 0, nodeVisits: 0 } };
  const absoluteTolerance = options?.absoluteTolerance ?? DEFAULT_ABSOLUTE_TOLERANCE;
  const relativeTolerance = options?.relativeTolerance ?? DEFAULT_RELATIVE_TOLERANCE;
  const maxPairTests = options?.maxPairTests ?? MAX_PAIR_TESTS;
  const maxNodeVisits = options?.maxNodeVisits ?? MAX_NODE_VISITS;
  if (!Array.isArray(source) || !Array.isArray(candidate) || source.length < 2 || candidate.length < 2 ||
      !Number.isFinite(requestedClearance) || requestedClearance < 0 ||
      !Number.isFinite(absoluteTolerance) || absoluteTolerance < 0 ||
      !Number.isFinite(relativeTolerance) || relativeTolerance < 0 ||
      !Number.isSafeInteger(maxPairTests) || maxPairTests < 1 || maxPairTests > MAX_PAIR_TESTS ||
      !Number.isSafeInteger(maxNodeVisits) || maxNodeVisits < 1 || maxNodeVisits > MAX_NODE_VISITS) {
    result.diagnostics.push({ code: 'invalid-request' }); return result;
  }
  const tolerance = absoluteTolerance + relativeTolerance * requestedClearance;
  if (!Number.isFinite(tolerance) || tolerance <= 0) {
    result.diagnostics.push({ code: 'invalid-tolerance' }); return result;
  }
  Object.assign(result, { requestedClearance, tolerance });
  const incomplete = code => { result.status = 'incomplete'; result.diagnostics.push({ code }); return result; };
  if (source.length > MAX_EDITOR_SAMPLE_WORK || candidate.length > MAX_EDITOR_SAMPLE_WORK) return incomplete('point-budget-exceeded');
  let coordinateScale = 0;
  for (const contour of [source, candidate]) for (const p of contour) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      result.diagnostics.push({ code: 'non-finite-point' }); return result;
    }
    coordinateScale = Math.max(coordinateScale, Math.abs(p.x), Math.abs(p.y));
  }
  // Guard floating projection and distance calculations at extreme translations.
  // Robust topology alone cannot guarantee well-resolved Euclidean distances.
  if (coordinateScale > 1e100) return incomplete('numerical-range');
  if (Math.max(64 * Number.MIN_VALUE, 64 * Number.EPSILON * coordinateScale) > tolerance) return incomplete('coordinate-resolution-exceeds-tolerance');
  const toSegments = contour => contour.slice(1).map((p, i) => orderedSegment(contour[i], p, i));
  const sourceSegments = toSegments(source), candidateSegments = toSegments(candidate);
  result.stats.sourceSegments = sourceSegments.length;
  result.stats.candidateSegments = candidateSegments.length;
  result.degenerateSourceSegments = sourceSegments.filter(s => s.length <= OFFSET_SEGMENT_EPSILON).map(s => s.index);
  result.degenerateCandidateSegments = candidateSegments.filter(s => s.length <= OFFSET_SEGMENT_EPSILON).map(s => s.index);
  // Degenerate diagnostics never replace a small nonzero segment with a point.
  const root = tree(sourceSegments);
  let globalNearest = null;
  for (const c of candidateSegments) {
    let nearest = null, stopped = null;
    const stack = [{ node: root, lower: boxDistance(c, root) }];
    while (stack.length) {
      const { node, lower } = stack.pop();
      if (nearest && lower > nearest.distance + tolerance) continue;
      if (result.stats.nodeVisits >= maxNodeVisits) { stopped = 'node-budget-exceeded'; break; }
      result.stats.nodeVisits++;
      if (node.segments) {
        for (const s of node.segments) {
          if (nearest && boxDistance(c, s) > nearest.distance + tolerance) continue;
          if (result.stats.pairTests >= maxPairTests) { stopped = 'pair-budget-exceeded'; break; }
          result.stats.pairTests++;
          const pair = { ...segmentPairDistance(s, c), sourceSegmentIndex: s.index, candidateSegmentIndex: c.index };
          if (!Number.isFinite(pair.distance)) { stopped = 'numerical-range'; break; }
          if (better(pair, nearest)) nearest = pair;
        }
        if (stopped) break;
      } else {
        const left = { node: node.left, lower: boxDistance(c, node.left) };
        const right = { node: node.right, lower: boxDistance(c, node.right) };
        // Near child first; left wins equal lower bounds. Original segment IDs
        // settle equal-distance witnesses independently of spatial ordering.
        if (left.lower <= right.lower) stack.push(right, left);
        else stack.push(left, right);
      }
    }
    if (nearest && better(nearest, globalNearest)) globalNearest = nearest;
    if (stopped) {
      result.segments.push({ candidateSegmentIndex: c.index, status: 'incomplete',
        minimumDistance: null, nearest: null, observedNearest: nearest });
      result.observedNearest = globalNearest;
      return incomplete(stopped);
    }
    const status = classify(nearest.distance, requestedClearance, tolerance);
    result.segments.push({ candidateSegmentIndex: c.index, status, minimumDistance: nearest.distance, nearest });
    if (status === 'violation') result.violatingCandidateSegments.push(c.index);
    if (status === 'tolerance-boundary') result.boundaryCandidateSegments.push(c.index);
  }
  result.complete = true;
  result.minimumDistance = globalNearest.distance;
  result.nearest = globalNearest;
  result.status = classify(globalNearest.distance, requestedClearance, tolerance);
  return result;
}
