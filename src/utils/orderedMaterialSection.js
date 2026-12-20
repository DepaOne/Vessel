import { exteriorMeasurements } from './orderedExternalProfile';
import { offsetOrderedContour, OFFSET_SEGMENT_EPSILON } from './orderedContourOffset';
import { analyzeOrderedContourIntersections } from './orderedContourIntersections';
import { analyzeOrderedContourClearance } from './orderedContourClearance';
import { initialOffsetTrim } from './orderedOffsetCorner';

export const MAX_MATERIAL_SECTION_POINTS = 5000;
const copy = p => ({ x: p.x, y: p.y });
const equal = (a, b) => a.x === b.x && a.y === b.y;

// Translation-local compensated shoelace sum. Positive => material lies on the
// left of each oriented boundary edge. No reordering or winding correction.
function signedArea(vertices) {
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

/** Stage 2C.1D.1c: isolated, conservative material-section construction.
 * Input: authoritative ordered OPEN exterior in physical mm, y up, axis x=0.
 * No resampling, source modification, renderer state or inferred cavity/volume.
 *
 * Policy: left-sided bounded miters; first offset line explicitly meets the
 * axis; a straight normal terminal cap joins the exterior and interior. These
 * closure edges are excluded from the interior clearance criterion (their
 * distance starts at zero by design), but included in full boundary validation.
 * No loop resolution, later axis trimming, rim rounding or branch selection.
 *
 * Supported output is one simple CCW ring with explicit edge roles/connectivity.
 * It is a validated planar material candidate, not a certified manifold mesh or
 * a classified liquid cavity. Each call retains raw construction diagnostics.
 */
export function constructOrderedMaterialSection(source, thickness, options = {}) {
  const section = {
    exterior: { state: 'unvalidated', profile: [], measurements: null },
    material: { state: 'unavailable', profile: [], boundary: null, reason: null },
    cavity: { state: 'unavailable', profile: [], capacityAvailable: false },
    capacity: { state: 'unavailable', brimMl: null, usableMl: null, reason: 'Cavity classification is unavailable.' },
    opening: { state: 'unavailable', height: null, geometry: null, reason: 'Deferred to Stage 2C.1D.1d.' },
    spill: { state: 'unavailable', height: null, reason: 'Deferred to Stage 2C.1D.1d.' },
    diagnostics: { classification: 'unavailable', reason: null }
  };
  const result = {
    status: 'invalid-input', units: 'mm', section,
    rawOffset: null, interiorProfile: [], axisConnection: null, clearance: null
  };
  const fail = (status, reason, details = {}) => {
    result.status = status;
    section.material.state = status === 'unsupported' ? 'unsupported' : 'unavailable';
    section.material.reason = reason;
    section.diagnostics = { classification: status === 'unsupported' ? 'unsupported-construction' : status, reason, ...details };
    return result;
  };
  if (!Array.isArray(source) || source.length < 3 || !Number.isFinite(thickness) || thickness <= 0 ||
    !options || typeof options !== 'object') return fail('invalid-input', 'invalid-request');
  if (source.length > MAX_MATERIAL_SECTION_POINTS) return fail('incomplete', 'section-point-budget-exceeded');
  for (const p of source) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      section.exterior.state = 'invalid'; return fail('invalid-exterior', 'non-finite-exterior');
    }
  }
  // Derived snapshots do not share point objects with authored source data.
  section.exterior.profile = source.map(copy);
  if (source.some(p => Math.max(Math.abs(p.x), Math.abs(p.y)) > 1e100)) return fail('incomplete', 'numerical-range');
  section.exterior.measurements = exteriorMeasurements(source);
  if (source[0].x !== 0 || source.slice(1).some(p => p.x <= 0)) {
    section.exterior.state = 'invalid'; return fail('invalid-exterior', 'exterior-axis-contract');
  }
  // Bound each independent analysis; no unbounded all-pairs checks.
  const intersectionOptions = { maxPairVisits: options.maxPairVisits ?? 1000000 };
  const exteriorCheck = analyzeOrderedContourIntersections(source, intersectionOptions);
  if (!exteriorCheck.complete) return fail(exteriorCheck.status === 'invalid-input' ? 'invalid-input' : 'incomplete', 'exterior-analysis-unavailable', { analysis: exteriorCheck });
  if (exteriorCheck.intersections.length || exteriorCheck.degenerates.length) {
    section.exterior.state = 'invalid'; return fail('invalid-exterior', 'invalid-exterior-topology', { analysis: exteriorCheck });
  }
  section.exterior.state = 'valid';
  const raw = offsetOrderedContour(source, thickness, 'left', { miterLimit: options.miterLimit });
  result.rawOffset = raw;
  if (raw.status !== 'generated') return fail(raw.status === 'invalid-input' ? 'invalid-input' : 'unsupported', 'raw-offset-unresolved', { diagnostics: raw.diagnostics });
  const rawCheck = analyzeOrderedContourIntersections(raw.points, intersectionOptions);
  if (!rawCheck.complete) return fail('incomplete', 'raw-offset-analysis-incomplete', { analysis: rawCheck });
  const trim = initialOffsetTrim(source, raw, rawCheck, thickness, options.miterLimit);
  if (!trim && (rawCheck.intersections.length || rawCheck.degenerates.length)) return fail('unsupported', 'raw-offset-topology-unresolved', { analysis: rawCheck });

  // A first-segment negative-x overshoot is a supported axis termination only.
  // Every subsequent point must remain strictly on the radial half-plane.
  if (raw.points.slice(1).some(p => p.x <= OFFSET_SEGMENT_EPSILON)) return fail('unsupported', 'interior-axis-crossing-or-contact');
  const path = trim ? [raw.points[0], trim.point, ...raw.points.slice(trim.firstWallSegment + 1)] : raw.points;
  const sourceIndex = i => trim && i > 0 ? trim.firstWallSegment + i - 1 : i;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i], b = path[i + 1], tangent = raw.segments[sourceIndex(i)].tangent;
    if ((b.x - a.x) * tangent.x + (b.y - a.y) * tangent.y <= OFFSET_SEGMENT_EPSILON) {
      return fail('unsupported', 'offset-segment-collapsed-or-reversed', { segmentIndex: sourceIndex(i) });
    }
  }
  const firstTangent = raw.segments[0].tangent;
  if (firstTangent.x <= 1e-8) return fail('unsupported', 'axis-start-nearly-vertical');
  const axisPoint = { x: 0, y: source[0].y + thickness / firstTangent.x };
  if (!Number.isFinite(axisPoint.y) || axisPoint.y <= source[0].y) return fail('unsupported', 'axis-connection-unresolved');
  const interior = [axisPoint, ...path.slice(1).map(copy)];
  result.axisConnection = {
    policy: 'first-offset-line-to-axis',
    operation: raw.points[0].x < 0 ? 'trim' : raw.points[0].x > 0 ? 'extend' : 'unchanged',
    rawStart: copy(raw.points[0]), axisPoint: copy(axisPoint)
  };
  // Full interior, including any axis extension, must clear ALL source segments.
  const clearance = analyzeOrderedContourClearance(source, interior, thickness, {
    absoluteTolerance: options.absoluteTolerance ?? 1e-8,
    relativeTolerance: options.relativeTolerance ?? 1e-10,
    maxPairTests: options.maxPairTests ?? 1000000,
    maxNodeVisits: options.maxNodeVisits ?? 8000000
  });
  result.clearance = clearance;
  if (!clearance.complete) return fail(clearance.status === 'invalid-input' ? 'invalid-input' : 'incomplete', 'interior-clearance-unavailable', { analysis: clearance });
  if (clearance.status === 'violation') return fail('unsupported', 'interior-clearance-violation', { minimumDistance: clearance.minimumDistance });

  const vertices = [...source.map(copy), ...interior.slice().reverse().map(copy)];
  const boundaryCheck = analyzeOrderedContourIntersections([...vertices, copy(vertices[0])], intersectionOptions);
  if (!boundaryCheck.complete) return fail('incomplete', 'material-boundary-analysis-incomplete', { analysis: boundaryCheck });
  // The open analyser deliberately reports the ring seam as non-adjacent. Only
  // its one ordinary endpoint contact is intentional; overlaps are never waived.
  const forbidden = boundaryCheck.intersections.filter(r => !(r.classification === 'endpoint-contact' &&
    r.segmentIndices[0] === 0 && r.segmentIndices[1] === vertices.length - 1 && equal(r.point, vertices[0])));
  if (forbidden.length || boundaryCheck.degenerates.length) return fail('unsupported', 'invalid-material-boundary', {
    intersections: forbidden, degenerates: boundaryCheck.degenerates
  });
  // Near contacts are ambiguous for manufacturing and must not be sold as a
  // robust topology result merely because represented floats do not intersect.
  if (boundaryCheck.proximities.length) return fail('unsupported', 'material-boundary-numerical-proximity', { proximities: boundaryCheck.proximities });
  const area = signedArea(vertices);
  let span = 1;
  for (const p of vertices) span = Math.max(span, Math.abs(p.x - vertices[0].x), Math.abs(p.y - vertices[0].y));
  const areaTolerance = clearance.tolerance * span;
  if (!Number.isFinite(area) || area <= areaTolerance) return fail('unsupported', 'non-positive-or-unresolved-material-area', { area, areaTolerance });
  const n = source.length;
  const edges = vertices.map((_, i) => ({
    from: i, to: (i + 1) % vertices.length,
    role: i < n - 1 ? 'exterior' : i === n - 1 ? 'rim-closure' : i === vertices.length - 1 ? 'axis-closure' : 'interior',
    sourceSegmentIndex: i < n - 1 ? i : i >= n && i < vertices.length - 1 ? sourceIndex(vertices.length - i - 2) : null
  }));
  result.status = 'supported';
  result.interiorProfile = interior;
  section.material = {
    state: 'supported', profile: vertices, reason: null,
    boundary: { closed: true, orientation: 'counterclockwise', units: 'mm', signedArea: area, vertices, edges },
    closurePolicy: { axis: 'first-offset-line-to-axis', rim: 'straight-normal-cap' },
    clearanceScope: 'interior-to-entire-exterior; axis and rim closure edges intentionally excluded'
  };
  section.diagnostics = {
    classification: 'resolved', reason: null,
    ...(trim && { initialOffsetTrim: trim }),
    scope: 'simple planar material section only; cavity, capacity and mesh validity remain unavailable'
  };
  return result;
}
