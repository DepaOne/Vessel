import { DEFAULT_MITER_LIMIT, OFFSET_PARALLEL_EPSILON, OFFSET_SEGMENT_EPSILON,
  RELATIVE_OFFSET_EPSILON } from './orderedContourOffset';
import { classifySegmentPair, orderedSegment, orderedTurnSign } from './orderedSegmentGeometry';

const project = (a, b, direction) => (b.x - a.x) * direction.x + (b.y - a.y) * direction.y;

// A converging first miter can consume the start of a finely sampled wall.
// Only the first wall edge may run backwards. The following joined translates
// must advance strictly through the base plane, with no new converging corner.
// This gives a unique intersection within the finite translated base. Both
// original chains remain intact for diagnostics and source attribution.
export function initialOffsetTrim(source, raw, analysis, thickness, miterLimit) {
  const { points, segments, joins } = raw;
  if (segments.length < 3 || joins[0].kind !== 'converging' || joins[0].nearParallel ||
      project(points[1], points[2], segments[1].tangent) > 0 ||
      analysis.degenerates.some(d => d.segmentIndices[0] !== 1)) return null;

  const base = segments[0], line = orderedSegment(base.start, base.end, 0);
  const reach = thickness * (miterLimit ?? DEFAULT_MITER_LIMIT);
  const residualLimit = thickness * RELATIVE_OFFSET_EPSILON;
  const withinCorner = p => Math.hypot(p.x - source[1].x, p.y - source[1].y) <= reach &&
    project(base.start, p, base.tangent) > 0 && project(p, base.end, base.tangent) > 0;
  if (!withinCorner(points[1]) || project(base.start, points[2], base.normal) > 0) return null;

  let collinear = true;
  for (let i = 2; i < segments.length; i++) {
    const a = points[i], b = points[i + 1], wall = segments[i];
    const edge = orderedSegment(a, b, i);
    const turn = orderedTurnSign(source[i - 1], source[i], source[i + 1]);
    if (!withinCorner(a) || turn > 0 ||
        project(a, b, wall.tangent) <= OFFSET_SEGMENT_EPSILON ||
        project(a, b, base.normal) <= OFFSET_PARALLEL_EPSILON * edge.length) return null;
    collinear = collinear && turn === 0;
    const { intersection: hit } = classifySegmentPair(line, edge);
    if (!hit) continue;
    const { point, diagnostics, parameters } = hit;
    if (!point || diagnostics.nearParallel || diagnostics.parameterRoundedToEndpoint ||
        diagnostics.coordinateResidual > residualLimit ||
        !withinCorner(point) || point.x <= OFFSET_SEGMENT_EPSILON) return null;
    if (parameters[1] === 1) continue; // Attribute an exact vertex to the next surviving edge.

    // A subdivided straight wall has just one offset line. Rounding the
    // translated endpoints can report its retrace as a tiny crossing. Require
    // exact source collinearity AND agreement with the original first miter.
    if (analysis.intersections.length) {
      if (!collinear || Math.hypot(point.x - points[1].x, point.y - points[1].y) > residualLimit) return null;
      for (const { segmentIndices: [j, k] } of analysis.intersections) {
        if (j > 1 || k > i) return null;
      }
    }
    for (const index of [0, i]) {
      const distance = project(source[index], point, segments[index].normal);
      if (Math.abs(distance - thickness) > residualLimit) return null;
    }
    return { firstWallSegment: i, point, collinear, rawContactCount: analysis.intersections.length };
  }
  return null;
}
