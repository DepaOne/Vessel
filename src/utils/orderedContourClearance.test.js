import { analyzeOrderedContourClearance as analyze } from './orderedContourClearance';
import { offsetOrderedContour } from './orderedContourOffset';
import { analyzeOrderedContourIntersections } from './orderedContourIntersections';
import { orderedSegment, segmentPairDistance } from './orderedSegmentGeometry';
import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';

const pts = pairs => pairs.map(([x, y]) => ({ x, y }));
const direct = (source, candidate, distance = 3, options) => analyze(pts(source), pts(candidate), distance, options);
const closePoint = (a, b) => { expect(a.x).toBeCloseTo(b.x, 10); expect(a.y).toBeCloseTo(b.y, 10); };
const integrate = (pairs, thickness) => {
  const source = pts(pairs), raw = offsetOrderedContour(source, thickness, 'left');
  expect(raw.status).toBe('generated');
  return { clearance: analyze(source, raw.points, thickness), intersections: analyzeOrderedContourIntersections(raw.points), raw };
};

it.each([[3, 'tolerance-boundary'], [4, 'satisfied'], [2, 'violation'], [3 + 1e-9, 'tolerance-boundary'], [3 - 1e-9, 'tolerance-boundary']])(
  'classifies parallel clearance %s as %s', (height, status) => {
    const result = direct([[0, 0], [10, 0]], [[0, height], [10, height]]);
    expect(result.complete).toBe(true); expect(result.status).toBe(status);
    expect(result.minimumDistance).toBe(height);
    expect(result.nearest).toMatchObject({ sourceSegmentIndex: 0, candidateSegmentIndex: 0,
      sourcePoint: { x: 0, y: 0 }, candidatePoint: { x: 0, y: height }, sourceParameter: 0, candidateParameter: 0,
      diagnostics: { nearParallel: true } });
  }
);

it('keeps physical clearance separate from an explicit computational tolerance', () => {
  const result = direct([[0, 0], [10, 0]], [[0, 2.999], [10, 2.999]], 3,
    { absoluteTolerance: 0.002, relativeTolerance: 0 });
  expect(result.status).toBe('tolerance-boundary');
  expect(result.requestedClearance).toBe(3);
  expect(result.minimumDistance).toBe(2.999);
  expect(result.tolerance).toBe(0.002);
});

it('reports a perpendicular interior crossing as exactly zero clearance', () => {
  const result = direct([[-5, 0], [5, 0]], [[0, -5], [0, 5]]);
  expect(result.status).toBe('violation'); expect(result.minimumDistance).toBe(0);
  expect(result.nearest).toMatchObject({ sourceParameter: 0.5, candidateParameter: 0.5,
    sourcePoint: { x: 0, y: 0 }, candidatePoint: { x: 0, y: 0 }, diagnostics: { relation: 'proper-crossing' } });
});

it('reports endpoint contact as zero without suppressing cross-contour shared endpoints', () => {
  const result = direct([[0, 0], [5, 0]], [[5, 0], [5, 5]]);
  expect(result.minimumDistance).toBe(0);
  expect(result.nearest.diagnostics.relation).toBe('endpoint-contact');
});

it('projects an endpoint onto the continuous interior of a segment', () => {
  const result = direct([[0, 0], [10, 0]], [[4, 2], [4, 5]]);
  expect(result.minimumDistance).toBe(2);
  expect(result.nearest).toMatchObject({ sourcePoint: { x: 4, y: 0 }, candidatePoint: { x: 4, y: 2 },
    sourceParameter: 0.4, candidateParameter: 0 });
});

it.each([
  [[[12, 0], [20, 0]], 2, 'separated'],
  [[[5, 0], [20, 0]], 0, 'collinear-overlap'],
  [[[10, 0], [0, 0]], 0, 'collinear-overlap']
])('handles collinear separation and overlap %#', (candidate, distance, relation) => {
  const result = direct([[0, 0], [10, 0]], candidate);
  expect(result.minimumDistance).toBe(distance);
  expect(result.nearest.diagnostics.relation).toBe(relation);
});

it('detects a segment-interior violation even when every candidate vertex satisfies clearance', () => {
  const source = [[0, -1], [0, 1]], candidate = [[-10, 3], [10, 3]];
  for (const vertex of candidate) expect(direct(source, [vertex, vertex]).status).toBe('satisfied');
  const result = direct(source, candidate);
  expect(result.status).toBe('violation'); expect(result.minimumDistance).toBe(2);
  expect(result.nearest).toMatchObject({ candidateParameter: 0.5, sourceParameter: 1,
    sourcePoint: { x: 0, y: 1 }, candidatePoint: { x: 0, y: 3 } });
});

it('finds competing nearest sources for each candidate segment and breaks exact ties by source index', () => {
  const source = [[0, 0], [0, 10], [10, 10], [10, 0]];
  const result = direct(source, [[3, 2], [5, 3], [8, 2]], 4);
  expect(result.segments.map(s => s.nearest.sourceSegmentIndex)).toEqual([0, 2]);
  expect(result.segments.map(s => s.minimumDistance)).toEqual([3, 2]);
  expect(result.violatingCandidateSegments).toEqual([0, 1]);
  expect(result.nearest.candidateSegmentIndex).toBe(1);
  expect(direct(source, [[5, 2], [5, 3]], 4).nearest.sourceSegmentIndex).toBe(0);
});

it('preserves a unique nearest witness under reversed traversal', () => {
  const source = pts([[0, 0], [10, 0], [10, -10]]), candidate = pts([[4, 2], [4, 5], [8, 8]]);
  const forward = analyze(source, candidate, 3);
  const reverse = analyze([...source].reverse(), [...candidate].reverse(), 3);
  expect(reverse.status).toBe(forward.status); expect(reverse.minimumDistance).toBe(forward.minimumDistance);
  closePoint(reverse.nearest.sourcePoint, forward.nearest.sourcePoint);
  closePoint(reverse.nearest.candidatePoint, forward.nearest.candidatePoint);
  expect(reverse.nearest.sourceSegmentIndex).toBe(source.length - 2 - forward.nearest.sourceSegmentIndex);
  expect(reverse.nearest.candidateSegmentIndex).toBe(candidate.length - 2 - forward.nearest.candidateSegmentIndex);
  expect(reverse.nearest.sourceParameter).toBeCloseTo(1 - forward.nearest.sourceParameter, 12);
  expect(reverse.nearest.candidateParameter).toBeCloseTo(1 - forward.nearest.candidateParameter, 12);
});

it('is translation invariant and accepts negative radial coordinates', () => {
  const source = pts([[0, 0], [10, 0]]), candidate = pts([[4, 2], [4, 5]]);
  const shift = p => ({ x: p.x - 1000, y: p.y + 2000 });
  const first = analyze(source, candidate, 3), shifted = analyze(source.map(shift), candidate.map(shift), 3);
  expect(shifted.status).toBe(first.status); expect(shifted.minimumDistance).toBe(first.minimumDistance);
  closePoint(shifted.nearest.sourcePoint, shift(first.nearest.sourcePoint));
  closePoint(shifted.nearest.candidatePoint, shift(first.nearest.candidatePoint));
});

it('supports zero-length segments without replacing short nonzero segments with points', () => {
  const result = direct([[0, 0], [0, 0]], [[3, 4], [3, 4]], 4);
  expect(result.minimumDistance).toBe(5); expect(result.status).toBe('satisfied');
  expect(result.degenerateSourceSegments).toEqual([0]); expect(result.degenerateCandidateSegments).toEqual([0]);
  const small = direct([[0, 0], [1e-9, 0]], [[5e-10, 1e-9], [5e-10, 2e-9]], 1e-9,
    { absoluteTolerance: 1e-15, relativeTolerance: 0 });
  expect(small.status).toBe('tolerance-boundary');
  expect(small.nearest.sourceParameter).toBe(0.5);
});

it('does not turn near-parallel proximity into zero clearance', () => {
  const result = direct([[0, 0], [10, 0]], [[0, 1e-10], [10, 2e-10]], 1e-10,
    { absoluteTolerance: 1e-12, relativeTolerance: 0 });
  expect(result.minimumDistance).toBe(1e-10);
  expect(result.nearest.diagnostics.nearParallel).toBe(true);
  expect(result.nearest.diagnostics.relation).toBe('separated');
});

it('is deterministic and leaves both frozen inputs unchanged', () => {
  const source = pts([[0, 0], [10, 0]]), candidate = pts([[4, 2], [4, 5]]);
  const snapshot = JSON.stringify([source, candidate]);
  for (const contour of [source, candidate]) { contour.forEach(Object.freeze); Object.freeze(contour); }
  const result = analyze(source, candidate, 3);
  expect(analyze(source, candidate, 3)).toEqual(result);
  result.nearest.sourcePoint.x = 999; result.nearest.candidatePoint.x = 999;
  expect(JSON.stringify([source, candidate])).toBe(snapshot);
});

it.each([-3, -1, -0.1, -0.01, 0, 0.01, 0.1, 1, 3])('maintains cylindrical clearance through underside elevation %s', h => {
  const { clearance, intersections, raw } = integrate([[0, h], [32, 0], [32, 60]], 3);
  expect(clearance.status).toBe('tolerance-boundary');
  expect(clearance.minimumDistance).toBeCloseTo(3, 12);
  expect(clearance.violatingCandidateSegments).toEqual([]);
  expect(intersections.intersections).toEqual([]);
  expect(Math.sign(raw.points[0].x)).toBe(Math.sign(h));
});

it.each([
  ['narrow recessed foot', [[0, 6], [10, 6], [10, 0], [20, 0], [20, 40]], 2, 6, 4],
  ['returning profile', [[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]], 1, 5, 3]
])('finds non-local clearance violations in a %s', (_, source, thin, thick, expected) => {
  expect(integrate(source, thin).clearance.status).toBe('tolerance-boundary');
  const { clearance, intersections } = integrate(source, thick);
  expect(clearance.status).toBe('violation');
  expect(clearance.minimumDistance).toBeCloseTo(expected, 12);
  expect(intersections.intersections.length).toBeGreaterThan(0);
});

it('finds non-local source clearance violations even without raw self-intersections', () => {
  const { clearance, intersections, raw } = integrate([[0, 0], [10, 0], [10, 10], [0, 10]], 6);
  expect(intersections.intersections).toEqual([]);
  expect(clearance.status).toBe('violation'); expect(clearance.minimumDistance).toBe(4);
  expect(clearance.segments[0].nearest.sourceSegmentIndex).toBe(2);
  expect(clearance.segments[0].nearest.candidateSegmentIndex).toBe(0);
  // Its own source base is still exactly six millimetres away.
  expect(raw.points[0].y).toBe(6); expect(raw.points[1].y).toBe(6);
});

it('matches exhaustive continuous distances on a deterministic mixed contour fixture', () => {
  const source = Array.from({ length: 70 }, (_, i) => ({ x: (i * 17) % 31, y: (i * 13) % 29 }));
  const candidate = Array.from({ length: 50 }, (_, i) => ({ x: 50 + (i * 11) % 17, y: (i * 7) % 23 }));
  const result = analyze(source, candidate, 4);
  expect(result.complete).toBe(true);
  for (const r of result.segments) {
    const c = orderedSegment(candidate[r.candidateSegmentIndex], candidate[r.candidateSegmentIndex + 1], r.candidateSegmentIndex);
    const distances = source.slice(1).map((p, i) => segmentPairDistance(orderedSegment(source[i], p, i), c).distance);
    expect(r.minimumDistance).toBeCloseTo(Math.min(...distances), 12);
    expect(r.nearest.sourceSegmentIndex).toBe(distances.indexOf(Math.min(...distances)));
  }
});

it('prunes large separated contours rather than comparing every pair', () => {
  const source = Array.from({ length: MAX_EDITOR_SAMPLE_WORK }, (_, i) => ({ x: i / 10, y: 0 }));
  const candidate = source.map(p => ({ x: p.x, y: 3 }));
  const result = analyze(source, candidate, 3);
  expect(result.status).toBe('tolerance-boundary'); expect(result.minimumDistance).toBe(3);
  expect(result.segments).toHaveLength(candidate.length - 1);
  expect(result.stats.pairTests).toBeLessThan(source.length * 8);
  expect(result.stats.nodeVisits).toBeLessThan(source.length * 40);
}, 15000);

it('reports pair and tree workload exhaustion explicitly without claiming a global minimum', () => {
  const source = pts([[0, 0], [10, 0], [10, 10], [0, 10]]), candidate = pts([[5, 4], [5, 6]]);
  const result = analyze(source, candidate, 3, { maxPairTests: 1 });
  expect(result.status).toBe('incomplete'); expect(result.complete).toBe(false);
  expect(result.minimumDistance).toBeNull(); expect(result.nearest).toBeNull();
  expect(result.observedNearest.distance).toBe(4);
  expect(result.segments[0].status).toBe('incomplete');
  expect(result.diagnostics).toEqual([{ code: 'pair-budget-exceeded' }]);
  const many = Array.from({ length: 100 }, (_, x) => ({ x, y: 0 }));
  const nodes = analyze(many, candidate, 3, { maxNodeVisits: 1 });
  expect(nodes.status).toBe('incomplete'); expect(nodes.minimumDistance).toBeNull();
  expect(nodes.diagnostics).toEqual([{ code: 'node-budget-exceeded' }]);
});

it('bounds malformed requests, point counts and unresolved numerical precision', () => {
  const source = pts([[0, 0], [10, 0]]);
  expect(analyze([], source, 3).status).toBe('invalid-input');
  expect(analyze(source, source, -1).status).toBe('invalid-input');
  expect(analyze(source, source, 3, { absoluteTolerance: -1 }).status).toBe('invalid-input');
  expect(analyze(source, source, 3, { maxPairTests: Infinity }).status).toBe('invalid-input');
  expect(analyze(source, [{ x: NaN, y: 0 }, { x: 1, y: 2 }], 3).status).toBe('invalid-input');
  expect(analyze(new Array(MAX_EDITOR_SAMPLE_WORK + 1), source, 3).diagnostics).toEqual([{ code: 'point-budget-exceeded' }]);
  expect(direct([[0, 0], [1e101, 0]], [[0, 2], [10, 2]]).diagnostics).toEqual([{ code: 'numerical-range' }]);
  expect(direct([[1e10, 0], [1e10 + 10, 0]], [[1e10, 2], [1e10 + 10, 2]]).diagnostics)
    .toEqual([{ code: 'coordinate-resolution-exceeds-tolerance' }]);
});
