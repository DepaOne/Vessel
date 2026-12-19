import { offsetOrderedContour, OFFSET_SEGMENT_EPSILON } from './orderedContourOffset';
import { MAX_EDITOR_SAMPLE_WORK } from './profileLimits';

const points = pairs => pairs.map(([x, y]) => ({ x, y }));
const expectPoints = (actual, expected) => {
  expect(actual).toHaveLength(expected.length);
  actual.forEach((p, i) => {
    expect(p.x).toBeCloseTo(expected[i].x, 9);
    expect(p.y).toBeCloseTo(expected[i].y, 9);
  });
};
const offset = (pairs, side = 'left', distance = 2, options) =>
  offsetOrderedContour(points(pairs), distance, side, options);

it.each([
  ['east', [[0, 0], [10, 0]], [[0, 2], [10, 2]]],
  ['west', [[10, 0], [0, 0]], [[10, -2], [0, -2]]],
  ['north', [[0, 0], [0, 10]], [[-2, 0], [-2, 10]]],
  ['south', [[0, 10], [0, 0]], [[2, 10], [2, 0]]],
  ['slope', [[0, 0], [3, 4]], [[-1.6, 1.2], [1.4, 5.2]]]
])('offsets a single %s segment on both sides, with no caps', (_, source, expected) => {
  for (const side of ['left', 'right']) {
    const result = offset(source, side);
    expect(result.status).toBe('generated');
    expect(result.joins).toEqual([]);
    const target = side === 'left' ? expected : expected.map((p, i) =>
      [2 * source[i][0] - p[0], 2 * source[i][1] - p[1]]);
    expectPoints(result.points, points(target));
    const { tangent, normal, start, end } = result.segments[0];
    expect(Math.hypot(tangent.x, tangent.y)).toBeCloseTo(1, 14);
    expect(Math.hypot(normal.x, normal.y)).toBeCloseTo(1, 14);
    expect(tangent.x * normal.x + tangent.y * normal.y).toBeCloseTo(0, 14);
    expectPoints([start, end], points(target));
  }
});

it.each([
  ['left', 10, 'converging', [8, 2], -2],
  ['right', 10, 'diverging', [12, -2], 2],
  ['left', -10, 'diverging', [12, 2], 2],
  ['right', -10, 'converging', [8, -2], -2]
])('constructs %s offset with turn to y=%s (%s)', (side, y, kind, expected, s) => {
  const result = offset([[0, 0], [10, 0], [10, y]], side);
  expect(result.status).toBe('generated');
  expectPoints([result.points[1]], points([expected]));
  expect(result.joins[0]).toMatchObject({ kind, incomingParameter: s, outgoingParameter: -s });
  expect(result.joins[0].miterRatio).toBeCloseTo(Math.SQRT2, 14);
});

it.each([
  ['open cylinder', [[0, 0], [40, 0], [40, 80]], [[0, 2], [38, 2], [38, 80]]],
  ['recessed underside', [[0, 8], [20, 8], [20, 0], [40, 0], [40, 80]],
    [[0, 10], [22, 10], [22, 2], [38, 2], [38, 80]]],
  ['returning rim', [[0, 0], [40, 0], [40, 80], [30, 80], [30, 60]],
    [[0, 2], [38, 2], [38, 78], [32, 78], [32, 60]]],
  ['axis overshoot', [[0, 0], [1, 0], [1, 80]], [[0, 2], [-1, 2], [-1, 80]]],
  ['collinear continuation', [[0, 0], [5, 0], [10, 0]], [[0, 2], [5, 2], [10, 2]]]
])('preserves ordered raw %s geometry', (_, source, expected) => {
  const result = offset(source);
  expect(result.status).toBe('generated');
  expect(result.diagnostics).toEqual([]);
  expectPoints(result.points, points(expected));
});

it.each(['left', 'right'])('places oblique miters on both translated tangent lines (%s)', side => {
  const source = points([[2, 3], [14, 19], [30, 12], [28, -5]]);
  const result = offsetOrderedContour(source, 1.7, side);
  expect(result.status).toBe('generated');
  result.joins.forEach((join, i) => {
    const incoming = result.segments[i], outgoing = result.segments[i + 1];
    const onLine = (origin, tangent, parameter) => ({
      x: origin.x + parameter * tangent.x,
      y: origin.y + parameter * tangent.y
    });
    expectPoints([join.point], [onLine(incoming.end, incoming.tangent, join.incomingParameter)]);
    expectPoints([join.point], [onLine(outgoing.start, outgoing.tangent, join.outgoingParameter)]);
    for (const segment of [incoming, outgoing]) {
      const delta = { x: join.point.x - source[i + 1].x, y: join.point.y - source[i + 1].y };
      expect(delta.x * segment.normal.x + delta.y * segment.normal.y).toBeCloseTo(1.7, 12);
    }
  });
});

it('retains rather than closes or repairs a globally crossing candidate', () => {
  const result = offset([[0, 0], [20, 20], [0, 20], [20, 0]], 'left', 1);
  expect(result.status).toBe('generated');
  expect(result.points).toHaveLength(4);
  // First and last candidate segments still cross at the vertical symmetry line.
  expect(result.points[0].x).toBeLessThan(10);
  expect(result.points[1].x).toBeGreaterThan(10);
  expect(result.points[2].x).toBeLessThan(10);
  expect(result.points[3].x).toBeGreaterThan(10);
});

it.each([1e-10, -1e-10, 1e-7])('resolves near-parallel continuation without flattening the turn %s', angle => {
  const result = offset([[0, 0], [10, 0], [20, 10 * Math.tan(angle)]]);
  expect(result.status).toBe('generated');
  const join = result.joins[0];
  expect(join.nearParallel).toBe(Math.abs(angle) <= 1e-8);
  expect(join.kind).toBe(angle > 0 ? 'converging' : 'diverging');
  expect(join.incomingParameter).toBeCloseTo(-2 * Math.tan(angle / 2), 14);
  expect(join.incomingParameter).not.toBe(0);
});

it.each([
  ['exact-retracing', [[0, 0], [10, 0], [0, 0]]],
  ['miter-limit-exceeded', [[0, 0], [10, 0], [0, 0.01]]],
  ['miter-limit-exceeded', [[0, 0], [10, 0], [0, 1e-10]]],
  ['degenerate-segment', [[0, 0], [0, 0], [10, 0]]]
])('reports %s without inventing a replacement join or physical impossibility', (code, source) => {
  const result = offset(source);
  expect(result.status).toBe('unresolved');
  expect(result.points).toBeNull();
  expect(result.diagnostics).toEqual(expect.arrayContaining([expect.objectContaining({ code })]));
  expect(result.segments).toHaveLength(2);
  expect(result.joins[0].point).toBeNull();
});

it('enforces explicit miter and segment-length boundaries', () => {
  const corner = [[0, 0], [10, 0], [10, 10]];
  expect(offset(corner, 'left', 2, { miterLimit: Math.SQRT2 }).status).toBe('generated');
  expect(offset(corner, 'left', 2, { miterLimit: Math.SQRT2 - 1e-10 }).status).toBe('unresolved');
  expect(offset([[0, 0], [OFFSET_SEGMENT_EPSILON, 0]]).status).toBe('unresolved');
  expect(offset([[0, 0], [OFFSET_SEGMENT_EPSILON * 2, 0]]).status).toBe('generated');
});

it.each(['left', 'right'])('converges to the analytical circular offset radius (%s)', side => {
  const radius = 50, distance = 3;
  const expectedRadius = radius + (side === 'left' ? -distance : distance);
  const errors = [8, 16, 32, 64].map(count => {
    const source = Array.from({ length: count + 1 }, (_, i) => {
      const angle = i * Math.PI / (2 * count);
      return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
    });
    const result = offsetOrderedContour(source, distance, side);
    expect(result.status).toBe('generated');
    return Math.max(...result.points.map(p => Math.abs(Math.hypot(p.x, p.y) - expectedRadius)));
  });
  errors.slice(1).forEach((error, i) => expect(error).toBeLessThan(errors[i] * 0.26));
  expect(errors[3]).toBeLessThan(0.001);
});

it('is invariant under reversal plus opposite side, and never mutates or aliases input', () => {
  const source = points([[0, 8], [20, 8], [20, 0], [40, 0], [40, 80], [30, 80], [30, 60]]);
  const snapshot = JSON.stringify(source);
  source.forEach(Object.freeze);
  Object.freeze(source);
  const forward = offsetOrderedContour(source, 2, 'left');
  const reversed = offsetOrderedContour([...source].reverse(), 2, 'right');
  expect(forward.status).toBe('generated');
  expect(reversed.status).toBe('generated');
  expectPoints(forward.points, reversed.points.slice().reverse());
  forward.points[0].x = 999;
  expect(JSON.stringify(source)).toBe(snapshot);
});

it.each([
  [null, 2, 'left', {}], [[], 2, 'left', {}], [[{ x: 0, y: 0 }], 2, 'left', {}],
  [points([[0, 0], [1, 0]]), 0, 'left', {}],
  [points([[0, 0], [1, 0]]), -1, 'left', {}],
  [points([[0, 0], [1, 0]]), Infinity, 'left', {}],
  [points([[0, 0], [1, 0]]), 1, 'inside', {}],
  [points([[0, 0], [1, 0]]), 1, 'left', { miterLimit: 0.5 }],
  [points([[0, 0], [1, 0]]), 1, 'left', { miterLimit: Infinity }],
  [points([[0, 0], [NaN, 1]]), 1, 'left', {}]
])('rejects malformed request %#', (source, distance, side, options) => {
  expect(offsetOrderedContour(source, distance, side, options).status).toBe('invalid-input');
});

it.each([
  [[[-1e308, 0], [1e308, 0]], 1],
  [[[0, 1e308], [10, 1e308]], 1e308],
  [[[0, 1e20], [10, 1e20]], 1]
])('reports numerical range failure without non-finite output %#', (source, distance) => {
  const result = offset(source, 'left', distance);
  expect(result.status).toBe('unresolved');
  const check = value => {
    if (typeof value === 'number') expect(Number.isFinite(value)).toBe(true);
    else if (value && typeof value === 'object') Object.values(value).forEach(check);
  };
  check(result);
});

it('supports the existing derived-sample budget and rejects excess without simplification', () => {
  const source = Array.from({ length: MAX_EDITOR_SAMPLE_WORK }, (_, x) => ({ x, y: 0 }));
  const result = offsetOrderedContour(source, 2, 'left');
  expect(result.status).toBe('generated');
  expect(result.points).toHaveLength(source.length);
  source.push({ x: source.length, y: 0 });
  expect(offsetOrderedContour(source, 2, 'left').diagnostics).toEqual([
    { code: 'workload-limit', limit: MAX_EDITOR_SAMPLE_WORK }
  ]);
});
