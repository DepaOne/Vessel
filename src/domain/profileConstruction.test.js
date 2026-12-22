import { createConstruction, fitConstruction, gridAxes, initialConstruction, snapPoint, validConstruction } from './profileConstruction';

const guides = [{ id: 'v', axis: 'x', value: 15 }, { id: 'h', axis: 'y', value: 55 }];
function snap(point, options, extra) {
  const c = createConstruction();
  return snapPoint({ point, construction: { ...c, guides, snap: { ...c.snap, ...options } },
    datum: 110, units: 0.1, ...extra });
}

test('validates exact fields, finite dimensions, integer counts, guide identity and flags', () => {
  const c = { ...createConstruction(), guides };
  expect(validConstruction(c)).toBe(true);
  for (const value of [
    null, undefined, [], { ...c, extra: 1 }, { ...c, visible: 1 }, { ...c, baseline: null },
    { ...c, baseline: Infinity }, { ...c, baseline: '5' }, { ...c, baseline: 5, extra: 1 },
    { ...c, snap: { grid: true } }, { ...c, snap: { ...c.snap, other: true } },
    { ...c, snap: { ...c.snap, guides: 0 } },
    { ...c, height: NaN }, { ...c, width: 0 }, { ...c, columns: 201 }, { ...c, rows: 1.5 },
    { ...c, subdivisions: -1 }, { ...c, guides: null }, { ...c, guides: [...guides, guides[0]] },
    ...[null, { axis: 'z' }, { value: Infinity }, { id: '' }, { id: 1 }, { extra: true }]
      .map(edit => ({ ...c, guides: [edit && { ...guides[0], ...edit }] }))
  ]) expect(validConstruction(value)).toBe(false);
});

test('initialisation and explicit fit include extrema of both coordinates in the authored frame', () => {
  const anchors = [{ x: 0, y: 80, c2: { x: 48, y: 120 } }, { x: 0, y: 80, c1: { x: 48, y: 120 } },
    { x: -12, y: 5 }];
  const c = initialConstruction(anchors, 100);
  expect(c).toEqual({ ...createConstruction(), width: 72, height: 105, baseline: -10 });
  const options = { ...c, columns: 13, guides, snap: { ...c.snap, grid: true } };
  const moved = [{ x: 0, y: 58 }, { x: -51, y: 47 }, { x: 10, y: 18 }];
  expect(fitConstruction(options, moved, 100)).toEqual({
    ...options, width: 102, height: 40, baseline: 42, visible: true
  });
  expect(fitConstruction(c, [], 100)).toBeNull();
  expect(fitConstruction(c, [{ x: 0, y: 0 }, { x: 50, y: 0 }], 100)).toBeNull();
  expect(initialConstruction([], 100)).toEqual(createConstruction());
});

test('an elevated lattice moves its snap extent while drawing zero remains independent', () => {
  const c = createConstruction();
  const construction = { ...c, baseline: 12, snap: { ...c.snap, grid: true } };
  const { y } = gridAxes(construction, 110);
  expect([y.at(0), y.at(y.count)]).toEqual([98, -2]);
  expect(snap({ x: 5.1, y: -1.9 }, {}, { construction }).point).toEqual({ x: 5, y: -2 });
  expect(snap({ x: 5.1, y: 100 }, {}, { construction }).point).toEqual({ x: 5.1, y: 100 });
  construction.snap.baseline = true;
  expect(snap({ x: 5.1, y: 110.3 }, {}, { construction }).point).toEqual({ x: 5.1, y: 110 });
});

test('80 × 100 means full mirrored width with 10 × 20 cells and fixed 5 × 10 subdivisions', () => {
  const { x, y } = gridAxes(createConstruction(), 110);
  expect([x.count, y.count]).toEqual([16, 10]);
  expect([x.at(0), x.at(1), x.at(2), x.at(8), x.at(16)]).toEqual([-40, -35, -30, 0, 40]);
  expect([y.at(0), y.at(1), y.at(2), y.at(10)]).toEqual([110, 100, 90, 10]);
  const odd = gridAxes({ ...createConstruction(), columns: 5, subdivisions: 1 }, 10);
  expect([odd.x.at(2), odd.x.at(3)]).toEqual([-8, 8]);
});

test('hidden grid snaps independently, with free travel beyond the boundary', () => {
  const point = { x: 19.9, y: 100.4 };
  expect(snap(point, {})).toEqual({ point });
  expect(snap(point, { grid: true }).point).toEqual({ x: 20, y: 100 });
  expect(snap({ x: 40.5, y: 9.8 }, { grid: true }).point).toEqual({ x: 40, y: 10 });
  const outside = { x: 45.15, y: 99.9 };
  expect(snap(outside, { grid: true })).toEqual({ point: outside });
  const visible = { ...createConstruction(), visible: true };
  expect(snap(point, {}, { construction: visible })).toEqual({ point });
});

test('axis, baseline and guide targets are independent, constrained to allowed travel', () => {
  const nearOrigin = { x: 0.3, y: 110.2 };
  expect(snap(nearOrigin, { axis: true }).point).toEqual({ x: 0, y: 110.2 });
  expect(snap(nearOrigin, { baseline: true }).point).toEqual({ x: 0.3, y: 110 });
  const both = { x: 14.7, y: 55.1 };
  expect(snap(both, { guides: true }).point).toEqual({ x: 15, y: 55 });
  expect(snap(both, { guides: true }, { axis: 'x' }).point).toEqual({ x: 15, y: 55.1 });
  expect(snap(both, { guides: true }, { axis: 'y' }).point).toEqual({ x: 14.7, y: 55 });
});

test('anchor points are atomic and never include the moving group', () => {
  const anchors = [{ x: 20, y: 42 }, { x: 20.1, y: 42.3 }];
  const point = { x: 20.15, y: 42.25 };
  const options = { anchors: true };
  expect(snap(point, options, { anchors }).point).toEqual(anchors[1]);
  expect(snap(point, options, { anchors, exclude: new Set([1]) }).point).toEqual(anchors[0]);
  expect(snap(point, options, { anchors, exclude: new Set([0, 1]) })).toEqual({ point });
  expect(snap(point, options, { anchors, axis: 'x' })).toEqual({ point });
  const remote = { x: 20, y: 98 };
  expect(snap(remote, options, { anchors })).toEqual({ point: remote });
  expect(snap({ x: 20.5, y: 42.5 }, options, { anchors: anchors.slice(0, 1) })).toEqual({
    point: { x: 20.5, y: 42.5 }
  });
});

test('horizontal and vertical alignment combine coordinates from different anchors', () => {
  const anchors = [{ x: 20, y: 90 }, { x: 12, y: 42 }];
  const point = { x: 20.2, y: 41.8 };
  expect(snap(point, { horizontal: true }, { anchors }).point).toEqual({ x: 20.2, y: 42 });
  expect(snap(point, { vertical: true }, { anchors }).point).toEqual({ x: 20, y: 41.8 });
  const alignment = snap(point, { horizontal: true, vertical: true }, { anchors });
  expect(alignment).toMatchObject({ point: { x: 20, y: 42 }, x: { kind: 'vertical' }, y: { kind: 'horizontal' } });
});

test.each([0.01, 0.25, 1, 10])('acquisition and hysteresis have fixed pixel radii at %s mm per pixel', units => {
  const at = (px, previous) => snap({ x: units * px, y: 1 }, { axis: true }, { units, previous });
  const caught = at(5.9);
  expect(caught.point.x).toBe(0);
  expect(at(6.1).x).toBeUndefined();
  expect(at(7.9, caught).point.x).toBe(0);
  expect(at(8.1, caught).x).toBeUndefined();
});

test('crossing a midpoint does not oscillate and deliberate movement reaches the next target', () => {
  const at = (x, previous) => snap({ x, y: 10 }, { grid: true }, { previous, units: 0.5 });
  const left = at(2.45);
  expect(left.point.x).toBe(0);
  expect(at(2.55, left).point.x).toBe(0);
  const right = at(3.5, left);
  expect(right.point.x).toBe(5);
  expect(at(2.45, right).point.x).toBe(5);
});
