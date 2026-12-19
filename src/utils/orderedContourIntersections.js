import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';
import { OFFSET_SEGMENT_EPSILON } from './orderedContourOffset';
import { OFFSET_PROXIMITY_EPSILON, classifySegmentPair, orderedSegment } from './orderedSegmentGeometry';
export { OFFSET_PROXIMITY_EPSILON } from './orderedSegmentGeometry';

const MAX_PAIR_VISITS = 1000000;
const MAX_RECORDS = 10000;
const copy = p => ({ x: p.x, y: p.y });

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
    const a = points[i], b = points[i + 1];
    const s = orderedSegment(a, b, i);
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
      const pair = p.index < s.index ? classifySegmentPair(p, s, s.index === p.index + 1) : classifySegmentPair(s, p, p.index === s.index + 1);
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
