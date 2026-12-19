import { analyzeOrderedContourIntersections as analyze } from './orderedContourIntersections';
import { offsetOrderedContour } from './orderedContourOffset';
import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';

const pts = pairs => pairs.map(([x, y]) => ({ x, y }));
const direct = pairs => analyze(pts(pairs));
const record = (result, a, b) => result.intersections.find(r => r.segmentIndices[0] === a && r.segmentIndices[1] === b);
const closePoint = (a, b) => { expect(a.x).toBeCloseTo(b.x, 10); expect(a.y).toBeCloseTo(b.y, 10); };
const derived = (pairs, thickness) => {
  const raw = offsetOrderedContour(pts(pairs), thickness, 'left');
  expect(raw.status).toBe('generated');
  return analyze(raw.points);
};

it('ignores ordinary adjacent endpoints in an open cylinder', () => {
  const result = derived([[0, 0], [32, 0], [32, 60]], 3);
  expect(result.status).toBe('complete');
  expect(result.intersections).toEqual([]);
  expect(result.proximities).toEqual([]);
});

it('locates an analytical crossing, including first/last segments of an open contour', () => {
  const result = direct([[0, 0], [10, 10], [0, 10], [10, 0]]);
  expect(result.intersections).toHaveLength(1);
  expect(record(result, 0, 2)).toMatchObject({ classification: 'proper-crossing',
    point: { x: 5, y: 5 }, parameters: [0.5, 0.5] });
});

it('reports multiple crossings in segment-index order', () => {
  const result = direct([[0, 0], [10, 10], [0, 10], [10, 0], [0, 0], [10, 5]]);
  expect(record(result, 0, 2).classification).toBe('proper-crossing');
  expect(record(result, 2, 4).classification).toBe('proper-crossing');
  closePoint(record(result, 2, 4).point, { x: 20 / 3, y: 10 / 3 });
  expect(result.intersections.map(r => r.segmentIndices)).toEqual([[0, 2], [0, 3], [0, 4], [2, 4]]);
});

it('distinguishes non-adjacent endpoint and endpoint-interior contacts', () => {
  const vertex = direct([[0, 0], [10, 0], [10, 10], [0, 0]]);
  expect(record(vertex, 0, 2)).toMatchObject({ classification: 'endpoint-contact',
    point: { x: 0, y: 0 }, parameters: [0, 1] });
  const interior = direct([[0, 0], [10, 0], [10, 10], [5, 0]]);
  expect(record(interior, 0, 2)).toMatchObject({ classification: 'endpoint-interior-contact',
    point: { x: 5, y: 0 }, parameters: [0.5, 1] });
});

it.each([
  [[[0, 0], [10, 0], [10, 5], [5, 0], [15, 0]], [[5, 0], [10, 0]], [[0.5, 1], [0, 0.5]], false],
  [[[0, 0], [10, 0], [10, 5], [10, 0], [0, 0]], [[0, 0], [10, 0]], [[0, 1], [1, 0]], true]
])('reports partial/complete collinear overlap %#', (source, overlap, parameters, complete) => {
  const r = record(direct(source), 0, 3);
  expect(r).toMatchObject({ classification: 'collinear-overlap', overlap: pts(overlap), parameters,
    diagnostics: { complete } });
});

it('reports adjacent retracing but not collinear continuation', () => {
  const result = direct([[0, 0], [10, 0], [3, 0]]);
  expect(result.intersections).toHaveLength(1);
  expect(result.intersections[0]).toMatchObject({ classification: 'adjacent-overlap',
    overlap: pts([[3, 0], [10, 0]]), parameters: [[0.3, 1], [1, 0]], diagnostics: { retracing: true } });
  expect(direct([[0, 0], [10, 0], [20, 0]]).intersections).toEqual([]);
});

it('distinguishes near-collinear proximity from an actual overlap', () => {
  const result = direct([[0, 0], [10, 0], [10, 10], [2, 1e-10], [8, 1e-10]]);
  expect(record(result, 0, 3)).toBeUndefined();
  expect(result.proximities.find(r => r.segmentIndices.join() === '0,3')).toMatchObject({
    classification: 'numerical-proximity', distance: 1e-10, diagnostics: { nearParallel: true, nearCollinear: true }
  });
});

it('does not snap a near endpoint miss into a crossing', () => {
  const result = direct([[0, 0], [10, 0], [20, 10], [5, 1e-10]]);
  expect(result.intersections).toEqual([]);
  expect(result.proximities[0]).toMatchObject({ segmentIndices: [0, 2], classification: 'numerical-proximity' });
  const far = direct([[0, 0], [10, 0], [20, 10], [5, 1e-5]]);
  expect(far.intersections).toEqual([]);
  expect(far.proximities).toEqual([]);
});

it('detects a genuine near-parallel crossing without using angular tolerance as collinearity', () => {
  const result = direct([[0, 0], [10, 1e-10], [0, 1e-10], [10, 0]]);
  expect(record(result, 0, 2)).toMatchObject({ classification: 'proper-crossing',
    parameters: [0.5, 0.5], diagnostics: { nearParallel: true } });
  closePoint(record(result, 0, 2).point, { x: 5, y: 5e-11 });
});

it('uses exact predicates for cancellation-sensitive collinearity and small genuine separation', () => {
  const result = direct([[0, 0], [1e10, 1e10], [1e10, 0], [0, 1], [1e10, 1e10 + 1]]);
  expect(record(result, 0, 3)).toBeUndefined();
  const collinear = direct([[0, 0], [1e10, 1e10], [0, 1e10], [5e9, 5e9], [2e10, 2e10]]);
  expect(record(collinear, 0, 3)).toMatchObject({ classification: 'collinear-overlap', diagnostics: { exactPredicateUsed: true } });
});

it('reports zero and short segments separately, without non-finite parameters', () => {
  const result = direct([[0, 0], [0, 0], [5e-9, 0], [10, 0], [0, 0]]);
  expect(result.degenerates.map(r => r.segmentIndices)).toEqual([[0], [1]]);
  expect(result.degenerates[0].diagnostics.exactlyZero).toBe(true);
  expect(record(result, 0, 3)).toMatchObject({ classification: 'endpoint-contact', parameters: [0, 1] });
  const numbers = [];
  const collect = value => {
    if (typeof value === 'number') numbers.push(value);
    else if (value && typeof value === 'object') Object.values(value).forEach(collect);
  };
  collect(result);
  expect(numbers.every(Number.isFinite)).toBe(true);
});

it('finds a degenerate segment created by actual offset joins', () => {
  const result = derived([[0, 0], [10, 0], [10, 10], [0, 10]], 5);
  expect(result.degenerates.map(r => r.segmentIndices)).toContainEqual([1]);
});

it.each([
  ['recessed underside', [[0, 6], [10, 6], [10, 0], [20, 0], [20, 40]], 2, 6],
  ['returning profile', [[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]], 1, 5]
])('detects intersections developing in the %s offset', (_, source, thin, thick) => {
  expect(derived(source, thin).intersections).toEqual([]);
  expect(derived(source, thick).intersections.some(r => r.classification === 'proper-crossing')).toBe(true);
});

it('preserves geometric classifications and locations when traversal is reversed', () => {
  const source = pts([[0, 0], [10, 10], [0, 10], [10, 0], [0, 0], [10, 5]]);
  const forward = analyze(source), reverse = analyze([...source].reverse()), last = source.length - 2;
  expect(forward.intersections).toHaveLength(reverse.intersections.length);
  for (const r of forward.intersections) {
    const other = record(reverse, last - r.segmentIndices[1], last - r.segmentIndices[0]);
    expect(other.classification).toBe(r.classification);
    closePoint(other.point, r.point);
    expect(other.parameters[0]).toBeCloseTo(1 - r.parameters[1], 12);
    expect(other.parameters[1]).toBeCloseTo(1 - r.parameters[0], 12);
  }
});

it('is deterministic and leaves frozen input unchanged, including diagnostic coordinates', () => {
  const source = pts([[0, 0], [10, 10], [0, 10], [10, 0]]);
  const snapshot = JSON.stringify(source);
  source.forEach(Object.freeze); Object.freeze(source);
  const first = analyze(source);
  expect(analyze(source)).toEqual(first);
  first.intersections[0].point.x = 999;
  expect(JSON.stringify(source)).toBe(snapshot);
});

it('analyses a large sampled contour with a linear number of broad-phase visits', () => {
  const source = Array.from({ length: MAX_EDITOR_SAMPLE_WORK }, (_, i) => ({ x: i / 100, y: Math.sin(i / 1000) }));
  const result = analyze(source);
  expect(result.status).toBe('complete');
  expect(result.intersections).toEqual([]);
  expect(result.stats.pairVisits).toBeLessThan(source.length * 3);
});

it('reports bounded pathological analysis as incomplete, preserving explicitly partial findings', () => {
  const source = Array.from({ length: 100 }, (_, i) => ({ x: i % 2 ? 10 : 0, y: i / 100 }));
  const result = analyze(source, { maxPairVisits: 100 });
  expect(result.status).toBe('incomplete'); expect(result.complete).toBe(false);
  expect(result.stats.pairVisits).toBe(100);
  expect(result.diagnostics).toEqual([{ code: 'pair-budget-exceeded' }]);
  const limited = analyze(pts([[0, 0], [10, 10], [0, 10], [10, 0]]), { maxRecords: 1 });
  expect(limited.status).toBe('incomplete');
  expect(limited.intersections).toHaveLength(1);
  expect(limited.diagnostics).toEqual([{ code: 'record-budget-exceeded' }]);
});

it.each([null, [], [{ x: NaN, y: 0 }, { x: 1, y: 1 }]])('rejects malformed input %#', source => {
  expect(analyze(source).status).toBe('invalid-input');
});
it('explicitly bounds point counts and numerical range', () => {
  expect(analyze(new Array(MAX_EDITOR_SAMPLE_WORK + 1)).diagnostics).toEqual([{ code: 'point-budget-exceeded' }]);
  expect(direct([[0, 0], [1e101, 0]]).diagnostics).toEqual([{ code: 'numerical-range' }]);
});

const elevations = [-3, -1, -0.1, -0.01, 0, 0.01, 0.1, 1, 3];
it.each(elevations)('preserves the analytical underside-axis transition at h=%s mm', h => {
  const source = pts([[0, h], [32, 0], [32, 60]]), snapshot = JSON.stringify(source);
  source.forEach(Object.freeze); Object.freeze(source);
  const raw = offsetOrderedContour(source, 3, 'left'), length = Math.hypot(32, h);
  expect(raw.status).toBe('generated');
  closePoint(raw.segments[0].normal, { x: h / length, y: 32 / length });
  closePoint(raw.points[0], { x: 3 * h / length, y: h + 96 / length });
  expect(Math.hypot(raw.points[0].x, raw.points[0].y - h)).toBeCloseTo(3, 12);
  expect(Math.sign(raw.points[0].x)).toBe(Math.sign(h));
  closePoint(raw.points[2], { x: 29, y: 60 });
  const result = analyze(raw.points);
  expect(result.status).toBe('complete');
  expect(result.intersections).toEqual([]);
  expect(result.proximities).toEqual([]);
  expect(result.degenerates).toEqual([]);
  expect(result.diagnostics).toEqual([]);
  expect(JSON.stringify(source)).toBe(snapshot);
});
it('has continuous start positions and unchanged join classification through the horizontal transition', () => {
  const starts = elevations.map(h => {
    const raw = offsetOrderedContour(pts([[0, h], [32, 0], [32, 60]]), 3, 'left');
    expect(raw.joins[0].kind).toBe('converging');
    return raw.points[0];
  });
  starts.slice(1).forEach((point, i) => {
    const previous = starts[i], delta = elevations[i + 1] - elevations[i];
    expect(point.x).toBeGreaterThan(previous.x);
    expect(Math.hypot(point.x - previous.x, point.y - previous.y)).toBeLessThan(delta * 1.1);
  });
});

it('reverses overlap endpoint order and both directed parameter intervals consistently', () => {
  const source = pts([[0, 0], [10, 0], [10, 5], [5, 0], [15, 0]]);
  const forward = record(analyze(source), 0, 3);
  const reverse = record(analyze([...source].reverse()), 0, 3);
  expect(reverse.classification).toBe(forward.classification);
  expect(reverse.overlap).toEqual([...forward.overlap].reverse());
  expect(reverse.parameters).toEqual([
    [...forward.parameters[1]].reverse().map(t => 1 - t),
    [...forward.parameters[0]].reverse().map(t => 1 - t)
  ]);
});

it('retains finite output at very small and very large coordinate scales', () => {
  for (const scale of [1e-200, 1e90]) {
    const result = direct([[0, 0], [10 * scale, 10 * scale], [0, 10 * scale], [10 * scale, 0]]);
    const crossing = record(result, 0, 2);
    expect(crossing.classification).toBe('proper-crossing');
    expect(crossing.parameters).toEqual([0.5, 0.5]);
    expect(crossing.point.x / scale).toBeCloseTo(5, 12);
    expect(crossing.point.y / scale).toBeCloseTo(5, 12);
  }
});
