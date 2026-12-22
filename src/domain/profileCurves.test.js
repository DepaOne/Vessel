import {
  appendAnchor, bendSegment, deleteAnchors, moveHandle, nearestSegment, placeHandles,
  retractHandle, setBehavior, setSegmentType, smoothSelection, splitSegment
} from './profileCurves';
import { anchorsToPath } from '../utils/editableProfile';
import { inspectExteriorEditor } from '../utils/orderedExternalProfile';

const point = (x, y) => ({ x, y });
const outline = coords => coords.map(([x, y], i) => ({ id: 'a' + i, x, y }));
const cup = outline([[0, 100], [40, 100], [40, 0], [36, 4]]);
const bend = [
  { ...cup[0], c2: point(12, 100) },
  { ...cup[1], c1: point(36, 104), c2: point(44, 96), behavior: 'symmetrical' },
  { ...cup[2], c1: point(51, 12), c2: point(38, 0) },
  { ...cup[3], c1: point(36, 1) }
];
for (const profile of [cup, bend]) {
  Object.freeze(profile);
  profile.forEach(p => {
    Object.freeze(p);
    if (p.c1) Object.freeze(p.c1);
    if (p.c2) Object.freeze(p.c2);
  });
}

function at(anchors, index, t) {
  const a = anchors[index], d = anchors[index + 1];
  const u = 1 - t;
  const coordinate = k => a.c2 && d.c1
    ? u ** 3 * a[k] + 3 * u ** 2 * t * a.c2[k] + 3 * u * t ** 2 * d.c1[k] + t ** 3 * d[k]
    : u * a[k] + t * d[k];
  return point(coordinate('x'), coordinate('y'));
}

function expectPoint(actual, expected) {
  expect(actual.x).toBeCloseTo(expected.x, 10);
  expect(actual.y).toBeCloseTo(expected.y, 10);
}

test('picking a straight segment uses the perpendicular projection and clips at endpoints', () => {
  expect(nearestSegment(cup, point(43, 53), 3)).toEqual({ i: 1, t: 0.47, x: 40, y: 53, dist: 3 });
  expect(nearestSegment(cup, point(43, 53), 2.99)).toBeNull();
  expect(nearestSegment(cup, point(-2, 100))).toMatchObject({ i: 0, t: 0, dist: 2 });
  expect(nearestSegment(cup, point(36, 4))).toMatchObject({ i: 2, t: 1, dist: 0 });
  expect(nearestSegment([], point(2, 1))).toBeNull();
});

test.each([0.012345, 0.4, 0.709, 0.817283, 0.999])('picking resolves the actual cubic parameter %f', t => {
  // The x-coordinate reverses twice. Choose between several local minima.
  const loop = [
    { x: 5, y: 0, c2: point(55, 100) },
    { x: 5, y: 2, c1: point(-45, 100) }
  ];
  const hit = nearestSegment(loop, at(loop, 0, t), 1e-5);
  expect(hit.i).toBe(0);
  expect(hit.t).toBeCloseTo(t, 10);
  expect(hit.dist).toBeLessThan(1e-10);
});

test('picking handles degree-reduced cubics and dense contours', () => {
  const straight = setSegmentType(cup, 1, 'curve');
  expect(nearestSegment(straight, point(42, 52)).t).toBeCloseTo(0.48, 10);
  const retracted = [{ x: 100, y: 0, c2: point(0, 0) }, { x: 0, y: 0, c1: point(0, 0) }];
  expect(nearestSegment(retracted, point(1e-7, 0)).t).toBeCloseTo(0.999, 10);
  const dense = Array.from({ length: 10000 }, (_, i) => point(32, i / 100));
  expect(nearestSegment(dense, point(32, 90.123), 0.1).i).toBe(9012);
});

test('insertion at any interior parameter reproduces the exact cubic and both neighbours', () => {
  const t = 0.38175;
  const next = splitSegment(bend, 1, t, 'added');
  expect(next.map(p => p.id)).toEqual(['a0', 'a1', 'added', 'a2', 'a3']);
  expect(next[0]).toBe(bend[0]);
  expect(next[1].behavior).toBe('smooth');
  expect(next[1].c1).toBe(bend[1].c1);
  expect(next[2].behavior).toBe('smooth');
  expect(next[3].c2).toBe(bend[2].c2);
  expect(next[4]).toBe(bend[3]);
  for (let j = 0; j <= 32; j++) {
    const u = j / 32;
    expectPoint(at(next, 1, u), at(bend, 1, t * u));
    expectPoint(at(next, 2, u), at(bend, 1, t + u * (1 - t)));
  }
});

test('line insertion stays straight and refuses to duplicate an endpoint', () => {
  expect(splitSegment(cup, 1, 0.25, 'new')[2]).toEqual({ id: 'new', x: 40, y: 75 });
  expect(splitSegment(cup, 1, 0, 'other')).toBe(cup);
  expect(splitSegment(bend, 1, 1, 'other')).toBe(bend);
});

test.each([0.09, 0.5, 0.733])('both straight and curved segments follow an off-centre drag at t=%f', t => {
  for (const source of [cup, bend]) {
    const p = at(source, 1, t);
    const moved = bendSegment(source, 1, t, point(6, -3));
    expectPoint(at(moved, 1, t), point(p.x + 6, p.y - 3));
    expect(moved.map(({ x, y, id }) => ({ x, y, id }))).toEqual(cup);
    expect(moved[0]).toBe(source[0]);
    expect(moved[3]).toBe(source[3]);
    expect(moved[2].c2).toBe(source[2].c2);
    expect(bendSegment(source, 1, t, point(0, 0))).toBe(source);
  }
  const moved = bendSegment(bend, 1, t, point(6, -3));
  expectPoint(moved[1].c1, point(80 - moved[1].c2.x, 200 - moved[1].c2.y));
  expect(bendSegment(cup, 1, t, point(6, -3))[1].c1).toBeUndefined();
});

test('bending a wall leaves the foot and returned lip in order and creates an editable valid exterior', () => {
  const moved = bendSegment(cup, 1, 0.5, point(6, 0));
  expect(moved[1].c2.x).toBe(48);
  expect(moved[2].c1.x).toBe(48);
  expect(inspectExteriorEditor(moved).validation).toMatchObject({ valid: true, diameter: 92, height: 100 });
  const edited = moveHandle(moved, 2, 'c1', point(44, 34));
  expectPoint(edited[2].c1, point(44, 34));
  expect(edited[1]).toBe(moved[1]);
});

test('explicit line and curve edits are local and preserve already-curved segments', () => {
  expect(setSegmentType(bend, 1, 'curve')).toBe(bend);
  const straight = setSegmentType(bend, 1, 'line');
  expect(straight[1].c1).toBe(bend[1].c1);
  expect(straight[2].c2).toBe(bend[2].c2);
  expect(anchorsToPath(straight)).toContain(' L40,0 C38,0');
  const curve = setSegmentType(cup, 1, 'curve');
  expect(curve[1].c2).toBeDefined();
  expect(curve[2].c1).toBeDefined();
  expectPoint(at(curve, 1, 0.29), at(cup, 1, 0.29));
});

test('corner, smooth and symmetrical linkage and Option break', () => {
  const smooth = setBehavior(cup, 1, 'smooth');
  const adjusted = moveHandle(smooth, 1, 'c2', point(46, 92));
  expectPoint(adjusted[1].c1, point(32, 100 + 32 / 3));
  const symmetric = setBehavior(adjusted, 1, 'symmetrical');
  expectPoint(symmetric[1].c1, point(34, 108));
  const mirrored = moveHandle(symmetric, 1, 'c1', point(39, 106));
  expectPoint(mirrored[1].c2, point(41, 94));
  const broken = moveHandle(mirrored, 1, 'c1', point(30, 100), true);
  expect(broken[1].behavior).toBe('corner');
  expect(broken[1].c2).toBe(mirrored[1].c2);
  expect(moveHandle(broken, 1, 'c2', point(52, 90))[1].c1).toBe(broken[1].c1);
  const corner = setBehavior(mirrored, 1, 'corner');
  expect(anchorsToPath(corner)).toBe(anchorsToPath(mirrored));
});

test('retracting a single handle keeps the opposite cubic control active, unlike retracting both', () => {
  const next = retractHandle(bend, 1, 'c2');
  expect(next[1].c2).toEqual(point(40, 100));
  expect(next[1].c1).toBe(bend[1].c1);
  expect(next[1].behavior).toBe('corner');
  expect(next[2]).toBe(bend[2]);
  expect(anchorsToPath(next)).toContain(' C40,100,51,12,40,0');
  const straight = retractHandle(next, 2, 'c1');
  expect(anchorsToPath(straight)).toContain(' L40,0');
  const collapsed = moveHandle(bend, 1, 'c1', bend[1]);
  expect(collapsed[1].c1).toEqual(point(40, 100));
  expect(collapsed[1].c2).toEqual(point(40, 100));
});

test('Pen extends an open path, reusing the last tangent and completing only the new pair', () => {
  const start = appendAnchor([], cup[0]);
  const straight = appendAnchor(start, cup[1]);
  expect(anchorsToPath(straight)).toBe('M0,100 L40,100');
  const dragged = placeHandles(straight, 1, point(4, -3));
  expect(dragged[1]).toMatchObject({ c1: point(36, 103), c2: point(44, 97), behavior: 'symmetrical' });
  expect(dragged[0].c2).toBeDefined();
  const more = appendAnchor(dragged, cup[2]);
  expect(more[1]).toBe(dragged[1]);
  expect(more[2].c1).toBeDefined();
  expect(anchorsToPath(appendAnchor(more, cup[3]))).toMatch(/ C44,97,.* L36,4$/);
  const first = placeHandles(start, 0, point(8, 2));
  expect(first[0].c1).toBeUndefined();
  expect(appendAnchor(first, cup[1])[1].c1).toBeDefined();
});

test('smoothing a contiguous run interpolates unequal chord lengths and leaves both boundaries intact', () => {
  const anchors = outline([[0, 30], [8, 30], [12, 30], [12, 14], [11, 0]]);
  anchors[0].c2 = point(2, 30);
  anchors[1].c1 = point(5, 30);
  anchors[3].c2 = point(15, 10);
  anchors[4].c1 = point(14, 5);
  const smooth = smoothSelection(anchors, [3, 1, 2]);
  expect(smooth[0]).toBe(anchors[0]);
  expect(smooth[1].c1).toBe(anchors[1].c1);
  expect(smooth[3].c2).toBe(anchors[3].c2);
  expect(smooth[4]).toBe(anchors[4]);
  expect(smooth.map(({ id, x, y }) => ({ id, x, y }))).toEqual(anchors.map(({ id, x, y }) => ({ id, x, y })));
  expect(smooth[2].behavior).toBe('smooth');
  expectPoint(smooth[2].c1, point(12 - 8 / 9, 30 + 8 / 9));
  expectPoint(smooth[2].c2, point(12 + 16 / 9, 30 - 16 / 9));
  expect(smoothSelection(anchors, [1, 3])).toBe(anchors);
  expect(smoothSelection(anchors, [2])).toBe(anchors);
});

test('two-point smoothing respects an explicit linked outside tangent without moving the other control', () => {
  const smooth = smoothSelection(bend, [1, 2]);
  expect(smooth[1].c1).toBe(bend[1].c1);
  expectPoint(smooth[1].c2, bend[1].c2);
  expect(smooth[2].c2).toBe(bend[2].c2);
  expect(smooth[2].c1).not.toEqual(bend[2].c1);
});

test('deletion bridges gaps with lines and retains order and control points on surviving segments', () => {
  const removed = deleteAnchors(bend, [1]);
  expect(removed.map(a => a.id)).toEqual(['a0', 'a2', 'a3']);
  expect(anchorsToPath(removed)).toBe('M0,100 L40,0 C38,0,36,1,36,4');
  expect(removed[2]).toBe(bend[3]);
  expect(anchorsToPath(deleteAnchors(bend, [2, 1]))).toBe('M0,100 L36,4');
  expect(deleteAnchors(cup, [0, 1, 2, 3])).toEqual([]);
});
