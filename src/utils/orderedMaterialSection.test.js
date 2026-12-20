import { constructOrderedMaterialSection as construct } from './orderedMaterialSection';

const pts = pairs => pairs.map(([x, y]) => ({ x, y }));
const cylinder = pts([[0, 0], [32, 0], [32, 60]]);
const foot = pts([[0, 5], [15, 5], [15, 0], [30, 0], [35, 10], [35, 60]]);
const returning = pts([[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]]);
const closePoint = (p, q) => { expect(p.x).toBeCloseTo(q.x, 10); expect(p.y).toBeCloseTo(q.y, 10); };

function assertSupported(result, source) {
  expect(result.status).toBe('supported');
  const { exterior, material, cavity, opening, spill } = result.section;
  expect(exterior.state).toBe('valid');
  expect(exterior.profile).toEqual(source);
  expect(material.state).toBe('supported');
  expect(material.profile.slice(0, source.length)).toEqual(source);
  const boundary = material.boundary;
  expect(boundary.closed).toBe(true); expect(boundary.orientation).toBe('counterclockwise');
  expect(boundary.units).toBe('mm'); expect(boundary.signedArea).toBeGreaterThan(0);
  expect(boundary.edges).toHaveLength(boundary.vertices.length);
  boundary.edges.forEach((edge, i) => {
    expect(edge.from).toBe(i); expect(edge.to).toBe((i + 1) % boundary.vertices.length);
  });
  expect(boundary.edges.filter(e => e.role === 'rim-closure')).toHaveLength(1);
  expect(boundary.edges.filter(e => e.role === 'axis-closure')).toHaveLength(1);
  expect(cavity.state).toBe('unavailable'); expect(cavity.capacityAvailable).toBe(false);
  expect(opening.height).toBeNull(); expect(spill.height).toBeNull();
  expect(result.section.capacity.state).toBe('unavailable');
  expect(result.section.capacity.brimMl).toBeNull();
  expect(result.clearance.complete).toBe(true);
  expect(result.clearance.violatingCandidateSegments).toEqual([]);
}

it('constructs an analytically exact cylinder with explicit axis/rim connectivity', () => {
  const result = construct(cylinder, 3);
  assertSupported(result, cylinder);
  expect(result.interiorProfile).toEqual(pts([[0, 3], [29, 3], [29, 60]]));
  expect(result.section.material.profile).toEqual(pts([[0, 0], [32, 0], [32, 60], [29, 60], [29, 3], [0, 3]]));
  expect(result.section.material.boundary.signedArea).toBe(32 * 60 - 29 * 57);
  expect(result.section.material.boundary.edges.map(e => e.role)).toEqual(['exterior', 'exterior', 'rim-closure', 'interior', 'interior', 'axis-closure']);
  expect(result.section.material.boundary.edges.map(e => e.sourceSegmentIndex)).toEqual([0, 1, null, 1, 0, null]);
  expect(result.clearance.minimumDistance).toBe(3);
});

it.each([-3, -1, -0.1, -0.01, 0, 0.01, 0.1, 1, 3])('connects a sloping underside to the axis continuously at elevation %s', h => {
  const source = pts([[0, h], [32, 0], [32, 60]]), result = construct(source, 3);
  assertSupported(result, source);
  closePoint(result.interiorProfile[0], { x: 0, y: h + 3 * Math.hypot(32, h) / 32 });
  expect(result.axisConnection.operation).toBe(h < 0 ? 'trim' : h > 0 ? 'extend' : 'unchanged');
  closePoint(result.rawOffset.points[0], { x: 3 * h / Math.hypot(32, h), y: h + 96 / Math.hypot(32, h) });
  expect(result.section.exterior.measurements.relative.absoluteHeight).toBe(60 - Math.min(h, 0));
});

it.each([
  ['taper', pts([[0, 0], [22, 0], [40, 70]]), 2],
  ['plate', pts([[0, 0], [55, 0], [68, 5], [78, 8]]), 2],
  ['recessed foot ring', foot, 2],
  ['angular shoulder', pts([[0, 0], [30, 0], [40, 20], [40, 50], [22, 65], [22, 80]]), 2],
  ['returning rim with lower terminal', returning, 1]
])('supports the %s without modifying or sorting exterior points', (_, source, thickness) => {
  assertSupported(construct(source, thickness), source);
});

it('follows a recessed underside instead of imposing a horizontal interior floor', () => {
  const result = construct(foot, 2);
  assertSupported(result, foot);
  closePoint(result.interiorProfile[0], { x: 0, y: 7 });
  closePoint(result.interiorProfile[1], { x: 17, y: 7 });
  closePoint(result.interiorProfile[2], { x: 17, y: 2 });
  expect(result.interiorProfile[1].y).toBeGreaterThan(result.interiorProfile[2].y);
});

it('keeps terminal elevation, maximum height, opening and spill distinct', () => {
  const result = construct(returning, 1);
  assertSupported(result, returning);
  expect(result.section.exterior.measurements.relative.absoluteHeight).toBe(60);
  expect(result.section.exterior.measurements.relative.terminalEndpointElevation).toBe(55);
  const rim = result.section.material.boundary.edges.find(e => e.role === 'rim-closure');
  expect(result.section.material.profile[rim.from]).toEqual({ x: 16, y: 55 });
  expect(result.section.opening.geometry).toBeNull(); expect(result.section.spill.height).toBeNull();
});

it.each([32, 64, 128])('accepts a smooth sampled bowl at caller-controlled density %s', count => {
  const source = Array.from({ length: count + 1 }, (_, i) => ({ x: 40 * i / count, y: 40 * (i / count) ** 2 }));
  const result = construct(source, 2);
  assertSupported(result, source);
  expect(result.interiorProfile).toHaveLength(source.length);
  expect(result.section.material.profile).toHaveLength(source.length * 2);
});

it('supports a mixed straight/curved foot and rounded shoulder with direction reversals', () => {
  const source = pts([[0, 4], [12, 4], [12, 0], [25, 0]]);
  for (let i = 1; i <= 32; i++) {
    const angle = -Math.PI / 2 + (Math.PI / 2) * i / 32;
    source.push({ x: 25 + 10 * Math.cos(angle), y: 10 + 10 * Math.sin(angle) });
  }
  source.push({ x: 35, y: 40 });
  for (let i = 1; i <= 32; i++) {
    const angle = (Math.PI / 2) * i / 32;
    source.push({ x: 25 + 10 * Math.cos(angle), y: 40 + 10 * Math.sin(angle) });
  }
  source.push({ x: 18, y: 50 }, { x: 18, y: 58 });
  assertSupported(construct(source, 1), source);
});

it('preserves valid exteriors when narrow neck offsets cross the axis', () => {
  const source = pts([[0, 0], [20, 0], [20, 40], [2, 60], [2, 80]]);
  const result = construct(source, 3);
  expect(result.status).toBe('unsupported'); expect(result.section.exterior.state).toBe('valid');
  expect(result.section.diagnostics.reason).toBe('interior-axis-crossing-or-contact');
  expect(result.rawOffset.points.at(-1).x).toBeLessThan(0);
  expect(result.section.material.profile).toEqual([]);
});

it('rejects an unintended terminal closure at the axis', () => {
  const result = construct(pts([[0, 0], [3, 0], [3, 40]]), 3);
  expect(result.status).toBe('unsupported');
  expect(result.section.material.profile).toEqual([]);
});

it('does not repair offset loops or acute corners', () => {
  const loop = construct(pts([[0, 6], [10, 6], [10, 0], [20, 0], [20, 40]]), 6);
  expect(loop.status).toBe('unsupported'); expect(loop.section.exterior.state).toBe('valid');
  expect(loop.section.diagnostics.reason).toBe('raw-offset-topology-unresolved');
  const acute = construct(pts([[0, 0], [30, 0], [0.1, 0.1], [1, 30]]), 1);
  expect(acute.status).toBe('unsupported');
  expect(acute.section.diagnostics.reason).toBe('raw-offset-unresolved');
  expect(acute.rawOffset.diagnostics.some(d => d.code === 'miter-limit-exceeded')).toBe(true);
});

it('rejects reversed raw segments even without raw self-intersections', () => {
  const source = pts([[0, 0], [10, 0], [10, 10], [1, 10]]);
  const result = construct(source, 6);
  expect(result.status).toBe('unsupported');
  expect(result.section.diagnostics.reason).toBe('offset-segment-collapsed-or-reversed');
});

it.each([
  [pts([[0, 0], [10, 10], [1, 10], [10, 0]])],
  [pts([[0, 0], [10, 0], [10, 0], [10, 40]])],
  [pts([[0, 0], [-10, 0], [-10, 40]])],
  [pts([[1, 0], [10, 0], [10, 40]])]
])('keeps invalid exterior separate from unsupported construction %#', source => {
  const result = construct(source, 2);
  expect(result.status).toBe('invalid-exterior'); expect(result.section.exterior.state).toBe('invalid');
  expect(result.rawOffset).toBeNull(); expect(result.section.material.boundary).toBeNull();
});

it('rejects zero thickness and numerically unresolved thin material', () => {
  expect(construct(cylinder, 0).status).toBe('invalid-input');
  expect(construct(cylinder, 1e-10).status).not.toBe('supported');
});

it('reports bounded analyses as incomplete instead of emitting a partial section', () => {
  const result = construct(foot, 2, { maxPairVisits: 1 });
  expect(result.status).toBe('incomplete'); expect(result.section.material.boundary).toBeNull();
  expect(construct(new Array(5001), 2).section.diagnostics.reason).toBe('section-point-budget-exceeded');
  const clearance = construct(cylinder, 3, { maxPairTests: 1 });
  expect(clearance.status).toBe('incomplete'); expect(clearance.section.material.profile).toEqual([]);
});

it('is translation invariant in height and never mutates or aliases source', () => {
  const source = foot.map(p => Object.freeze({ ...p })); Object.freeze(source);
  const snapshot = JSON.stringify(source);
  const result = construct(source, 2);
  const shifted = construct(source.map(p => ({ x: p.x, y: p.y + 500 })), 2);
  assertSupported(result, source);
  expect(shifted.status).toBe('supported');
  expect(shifted.section.material.boundary.signedArea).toBeCloseTo(result.section.material.boundary.signedArea, 9);
  shifted.section.material.profile.forEach((p, i) => closePoint(p, { x: result.section.material.profile[i].x, y: result.section.material.profile[i].y + 500 }));
  expect(construct(source, 2)).toEqual(result);
  result.section.exterior.profile[0].y = 999; result.section.material.profile[0].y = 999;
  expect(JSON.stringify(source)).toBe(snapshot);
});

it('rejects non-local clearance loss even when raw topology and segment directions are resolved', () => {
  const source = pts([[0, 0], [10, 0], [10, 20], [2, 20], [2, 5]]);
  const result = construct(source, 3);
  expect(result.status).toBe('unsupported');
  expect(result.section.exterior.state).toBe('valid');
  expect(result.section.diagnostics.reason).toBe('interior-clearance-violation');
  expect(result.clearance.minimumDistance).toBe(2);
  expect(result.section.material.boundary).toBeNull();
});

it('places a taper interior at the analytical normal distance and caps at its terminal normal', () => {
  const source = pts([[0, 0], [22, 0], [40, 70]]), result = construct(source, 2);
  assertSupported(result, source);
  const length = Math.hypot(18, 70);
  closePoint(result.interiorProfile[1], { x: 22 + (36 - 2 * length) / 70, y: 2 });
  closePoint(result.interiorProfile[2], { x: 40 - 140 / length, y: 70 + 36 / length });
  expect(result.section.exterior.measurements.relative.absoluteHeight).toBe(70);
  // Normal caps do not invent a horizontal opening/spill plane.
  expect(result.section.opening.height).toBeNull();
});

it('rejects sparse/nonfinite inputs and invalid options safely', () => {
  expect(construct(new Array(3), 2).status).toBe('invalid-exterior');
  expect(construct([undefined, ...cylinder], 2).status).toBe('invalid-exterior');
  expect(construct(null, 2).status).toBe('invalid-input');
  expect(construct(cylinder, 2, null).status).toBe('invalid-input');
  expect(construct(cylinder, 2, { maxPairVisits: -1 }).status).toBe('invalid-input');
  expect(construct(cylinder, 2, { miterLimit: NaN }).status).toBe('invalid-input');
  expect(construct(cylinder, 2, { absoluteTolerance: -1 }).status).toBe('invalid-input');
});

it.each([1, 3, 3 - 1e-9])('trims a wall split at y=%s against the actual offset corner', y => {
  const source = pts([[0, 0], [32, 0], [32, y], [32, 60]]);
  const section = construct(source, 3);
  assertSupported(section, source);
  expect(section.interiorProfile).toEqual(pts([[0, 3], [29, 3], [29, 60]]));
  expect(section.rawOffset.points).toEqual(pts([[0, 3], [29, 3], [29, y], [29, 60]]));
  expect(section.section.material.boundary.edges.map(e => e.sourceSegmentIndex))
    .toEqual([0, 1, 2, null, 2, 0, null]);
});

it('keeps a forward split and distinguishes an unresolved tiny edge from a true overrun', () => {
  const source = pts([[0, 0], [32, 0], [32, 1], [32, 60]]);
  const thin = construct(source, 0.5);
  assertSupported(thin, source);
  expect(thin.interiorProfile).toEqual(thin.rawOffset.points);
  const small = construct(source, 1 - 1e-9);
  expect(small.status).toBe('unsupported');
  expect(small.section.exterior.state).toBe('valid');
  expect(small.section.material.boundary).toBeNull();
});

it('assigns a corner landing exactly on a later split to the surviving wall edge', () => {
  const source = pts([[0, 0], [32, 0], [32, 1], [32, 2], [32, 3], [32, 4], [32, 60]]);
  const result = construct(source, 3);
  assertSupported(result, source);
  expect(result.interiorProfile).toEqual(pts([[0, 3], [29, 3], [29, 4], [29, 60]]));
  expect(result.section.material.boundary.edges.filter(e => e.role === 'interior')
    .map(e => e.sourceSegmentIndex)).toEqual([5, 4, 0]);
});

it.each([22, 12])('preserves a straight taper to radius %s despite a rounded raw crossing', x => {
  const source = pts([[0, 0], [32, 0], [32 + (x - 32) / 20, 3], [x, 60]]);
  const split = construct(source, 3);
  const whole = construct([source[0], source[1], source[3]], 3);
  assertSupported(split, source);
  expect(split.section.diagnostics.initialOffsetTrim).toMatchObject({ collinear: true, firstWallSegment: 2 });
  expect(split.interiorProfile).toHaveLength(whole.interiorProfile.length);
  split.interiorProfile.forEach((p, i) => closePoint(p, whole.interiorProfile[i]));
  expect(split.clearance.minimumDistance).toBeCloseTo(3, 10);
});

it.each([31, 32 - 1e-9])('does not cut through a second converging corner on a wall to radius %s', x => {
  const source = pts([[0, 0], [32, 0], [32, 1], [x, 60]]);
  const result = construct(source, 3);
  expect(result.status).toBe('unsupported');
  expect(result.section.diagnostics.reason).toBe('raw-offset-topology-unresolved');
  expect(result.section.exterior.profile).toEqual(source);
  expect(result.section.material.boundary).toBeNull();
});

it('retains budget and non-local clearance failures after a short first wall edge', () => {
  const source = pts([[0, 0], [10, 0], [10, 1], [10, 20], [2, 20], [2, 5]]);
  const budget = construct(source, 3, { maxPairTests: 1 });
  expect(budget.status).toBe('incomplete');
  const result = construct(source, 3);
  expect(result.section.diagnostics.reason).toBe('interior-clearance-violation');
  expect(result.clearance.minimumDistance).toBe(2);
  expect(result.section.material.boundary).toBeNull();
});
