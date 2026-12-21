import { analyzeOrderedContourIntersections } from '../../utils/orderedContourIntersections';
import { analyzeOrderedContourClearance } from '../../utils/orderedContourClearance';
import { traceReturn } from './growthProvenance';

const same = (a, b) => a.x === b.x && a.y === b.y;
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// Translation-local compensated shoelace sum. Positive => material lies on the
// left of each oriented boundary edge. No reordering or winding correction.
export function signedArea(vertices) {
  const origin = vertices[0];
  let sum = 0, compensation = 0;
  for (let i = 1; i < vertices.length - 1; i++) {
    const a = vertices[i], b = vertices[i + 1];
    const term = (a.x - origin.x) * (b.y - origin.y) - (a.y - origin.y) * (b.x - origin.x);
    const y = term - compensation, next = sum + y;
    compensation = (next - sum) - y; sum = next;
  }
  return sum / 2;
}

// Match two ordered paths without relying on a particular Boolean seam.
// Only collinear subdivisions may change. Both endpoints must be exact.
function follows(actual, expected) {
  let i = 1, j = 1, p = actual[0];
  if (!same(p, expected[0]) || !same(actual.at(-1), expected.at(-1))) return false;
  while (i < actual.length && j < expected.length) {
    const a = actual[i], b = expected[j];
    if (same(a, b)) {
      i++; j++; p = a;
    } else {
      const u = distance(a, p), v = distance(b, p);
      const det = (a.x - p.x) * (b.y - p.y) - (a.y - p.y) * (b.x - p.x);
      if (Math.abs(det) > 1e-9 * Math.max(u, v) ||
          (a.x - p.x) * (b.x - p.x) + (a.y - p.y) * (b.y - p.y) <= 0) return false;
      if (u < v) { i++; p = a; } else { j++; p = b; }
    }
  }
  return i === actual.length && j === expected.length;
}

export function boundaryError(vertices, options) {
  const check = analyzeOrderedContourIntersections([...vertices, vertices[0]], options);
  if (!check.complete) return 'material-boundary-analysis-incomplete';
  if (check.proximities.length) return 'material-boundary-numerical-proximity';
  if (check.degenerates.length || check.intersections.some(hit =>
    hit.classification !== 'endpoint-contact' || hit.segmentIndices[0] !== 0 ||
    hit.segmentIndices[1] !== vertices.length - 1 || !same(hit.point, vertices[0]))) return 'invalid-material-boundary';
  return null;
}

export function validateGrowthSection(result, patches, thickness, options = {}) {
  const { profile, sourceEdgeProvenance: sources } = result.exterior;
  const { contours, bounds } = result.material;
  const [x, y] = result.diagnostics.growth.capEndpoints[1];
  const exterior = analyzeOrderedContourIntersections(profile, options);
  const areas = contours.map(signedArea);
  const ring = contours[areas.findIndex(a => a > 0)];
  // Count contiguous intervals, not facets. A second isolated axis
  // contact is also rejected below, even if it has zero vertical length.
  const axisEdges = ring?.filter((p, i) => p.x === 0 && ring.at(i - 1).x !== 0 &&
    ring[(i + 1) % ring.length].x === 0).length ?? 0;
  const holes = areas.filter(a => a < 0).length;
  const topology = { axisEdges, holes, sealed: x === 0, solidified: [] };
  const evidence = { status: 'unsupported', reason: null, topology };
  const fail = reason => ({ ...evidence, reason });
  if (!exterior.complete || exterior.intersections.length || exterior.degenerates.length) return fail('invalid-exterior-topology');
  if (!ring || areas.some(a => !Number.isFinite(a) || !a) || areas.length - topology.holes !== 1) {
    return fail('invalid-material-orientation');
  }
  if (topology.sealed) return fail('sealed-opening');
  if (topology.holes) return fail('multiple-material-rings');
  if (axisEdges !== 1) return fail('multiple-or-missing-axis-attachments');
  const start = ring.findIndex(p => same(p, profile[0]));
  if (start < 0 || profile[0].x !== 0) return fail('invalid-axis-origin');
  const path = [...ring.slice(start), ...ring.slice(0, start)];
  // Intersections can round a Boolean endpoint by a few ulps. Require
  // one unique match, record the error and recheck the entire canonical
  // ring with the authored cap, including clearance and proximities.
  const tolerance = Math.min(1e-9, 32 * Number.EPSILON * Math.max(1, bounds.maxX, Math.abs(y)));
  const matches = path.filter(p => distance(p, { x, y }) <= tolerance);
  if (matches.length !== 1) return fail('ambiguous-or-missing-rim-end');
  const cap = path.indexOf(matches[0]);
  evidence.capErrorMm = distance(path[cap], { x, y });
  const actualError = boundaryError(path, options);
  if (actualError) return fail(actualError);
  path[cap] = { x, y };
  if (cap < 1 || !follows(path.slice(0, cap + 1), [...profile, { x, y }])) return fail('exterior-or-rim-mismatch');
  // The validated raw axis chain now reduces to its two endpoints.
  while (path.length > cap + 1 && path.at(-2).x === 0 && path.at(-1).x === 0) path.pop();
  const interior = path.slice(cap);
  if (interior.length < 2 || interior.at(-1).x !== 0 || interior.at(-1).y <= profile[0].y ||
      interior.slice(0, -1).some(p => p.x <= 1e-8)) return fail('additional-or-invalid-axis-contact');
  const vertices = [...profile, ...interior];
  const invalid = boundaryError(vertices, options);
  if (invalid) return fail(invalid);
  const clearance = analyzeOrderedContourClearance(profile, interior, thickness, options);
  evidence.clearance = clearance;
  if (!clearance.complete) return fail('interior-clearance-unavailable');
  if (clearance.status === 'violation') return fail('interior-clearance-violation');
  const area = signedArea(vertices);
  const span = Math.max(1, bounds.maxX, bounds.maxY - bounds.minY);
  if (!Number.isFinite(area) || area <= clearance.tolerance * span ||
      Math.abs(area - areas[0]) > clearance.tolerance * span) return fail('material-area-unresolved');
  const trace = traceReturn(patches, sources, bounds);
  const edges = [];
  for (let i = 0; i < vertices.length; i++) {
    const role = i < sources.length ? 'exterior' : i === sources.length ? 'rim-closure' :
      i === vertices.length - 1 ? 'axis-closure' : 'interior';
    const edge = { from: i, to: (i + 1) % vertices.length, role, sourceSegmentIndex: null, authoredSource: null };
    if (role === 'exterior') Object.assign(edge, { sourceSegmentIndex: i, authoredSource: sources[i] });
    if (role === 'interior') {
      const witness = trace.match(vertices[i], vertices[i + 1]);
      if (!witness) return fail('untraced-return-edge');
      Object.assign(edge, witness);
    }
    edges.push(edge);
  }
  topology.solidified = trace.solidified();
  return { ...evidence, status: 'supported',
    boundary: { units: 'mm', orientation: 'counterclockwise', closed: true, signedArea: area, vertices, edges } };
}
