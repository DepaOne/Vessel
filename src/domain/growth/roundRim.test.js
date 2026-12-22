/** @jest-environment node */
import { installTestGrowth } from '../../testFixtures/installTestGrowth';
import { growthDesign } from '../../testFixtures/ordered/growthProfiles';
import { sampleDesign, signedVolumeMl } from '../../testFixtures/ordered/integrationProfiles';
import { deriveDesignGeometry } from '../deriveDesignGeometry';
import { immutableGeometrySnapshot } from '../geometryOwnership';
import { displayPoints, prepareDisplay, validateDisplay } from '../../rendering/displayPreparation';
import { orderedRimLimit, percentageLimit, rimLimit, roundByPercentage, roundRim } from './roundRim';

beforeAll(async () => { await installTestGrowth(); });
const grow = (source, rimRadius, changes = {}) => {
  const design = typeof source === 'string' ? growthDesign(source) : source;
  return deriveDesignGeometry(immutableGeometrySnapshot({ ...design,
    dimensions: { ...design.dimensions, rimRadius, ...changes } }));
};
const taper = sampleDesign([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 24, y: 60 }]);
const modes = [{ rimMode: 'normal' }, { rimMode: 'horizontal' },
  { rimMode: 'custom', rimAngle: 30 }, { rimMode: 'custom', rimAngle: -30 }];

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function checkContacts(result, sharp, radius) {
  const { vertices: v, edges, rounding: f } = result.material.boundary;
  const { first, last, outerTangent, innerTangent, outerCap, innerCap, outerCenter, innerCenter } = f;
  expect(result.exterior).toEqual(sharp.exterior);
  expect(v.slice(0, first)).toEqual(sharp.exterior.profile.slice(0, first));
  expect(result.material.contours).toEqual([v]);
  expect(edges.slice(first, last).every(e => e.role === 'rim-closure')).toBe(true);
  expect(edges[first - 1].authoredSource).toEqual(sharp.exterior.sourceEdgeProvenance[first - 1]);
  expect(edges[last].role).toBe('interior');
  expect(edges.every(({ from, to }, i) => from === i && to === (i + 1) % v.length &&
    distance(v[from], v[to]) > 1e-9)).toBe(true);
  const [a, b] = sharp.diagnostics.growth.capEndpoints.map(([x, y]) => ({ x, y }));
  function tangent(center, p, start, end) {
    const dx = end.x - start.x, dy = end.y - start.y;
    expect(((p.x - center.x) * dx + (p.y - center.y) * dy) / distance(start, end)).toBeCloseTo(0, 8);
    expect(((p.x - start.x) * dy - (p.y - start.y) * dx) / distance(start, end)).toBeCloseTo(0, 8);
  }
  tangent(outerCenter, v[outerTangent], v[first - 1], v[first]);
  tangent(outerCenter, v[outerCap], a, b);
  tangent(innerCenter, v[innerCap], a, b);
  tangent(innerCenter, v[innerTangent], v[last], v[last + 1]);
  const onCircle = center => p => Math.abs(distance(center, p) - radius) < 1e-9;
  expect(v.slice(outerTangent, outerCap + 1).every(onCircle(outerCenter))).toBe(true);
  expect(v.slice(innerCap, innerTangent + 1).every(onCircle(innerCenter))).toBe(true);
  const m = result.physicalMeasurements;
  expect(m.material.bounds).toEqual(result.material.bounds);
  expect(m.opening.closureEdgeIndices).toHaveLength(last - first);
  expect(m.spill.y).toBe(m.material.bounds.maxY);
  expect(m.capacity.brimMl).toBeCloseTo(signedVolumeMl(result.cavity.boundary), 8);
  expect(m.capacity.workingMl).toBe(m.capacity.brimMl * 0.9);
  expect(m.spill.branch).toBe(sharp.branch);
}

test('zero preserves the exact sharp ring, including provenance and the original single cap', () => {
  const g = grow('cylinder', 0);
  const { vertices, edges, rounding } = g.material.boundary;
  expect(rounding).toBeUndefined();
  expect(vertices.map(p => [p.x, p.y])).toEqual([[0, 0], [32, 0], [32, 60], [29, 60], [29, 3], [0, 3]]);
  expect(edges.filter(e => e.role === 'rim-closure')).toHaveLength(1);
  expect(g.capacity.brimMl).toBeCloseTo(Math.PI * 29 ** 2 * 57 / 1000, 10);
});

test.each([0.25, 0.75, 1.5])('3 mm cylinder with radius %f matches the analytical arc and volume', r => {
  const sharp = grow('cylinder', 0), g = grow('cylinder', r);
  checkContacts(g, sharp, r);
  const { vertices, rounding, signedArea } = g.material.boundary;
  const { outerCenter, innerCenter, outerCap, innerCap } = rounding;
  expect(outerCenter).toEqual({ x: 32 - r, y: 60 - r });
  expect(innerCenter).toEqual({ x: 29 + r, y: 60 - r });
  expect(distance(vertices[outerCap], vertices[innerCap])).toBe(3 - 2 * r);
  expect(innerCap === outerCap).toBe(r === 1.5);
  expect(g.physicalMeasurements.material).toMatchObject({ height: 60, diameter: 64 });
  expect(g.physicalMeasurements.opening.radius).toBe(29 + r);
  const removed = 2 * (1 - Math.PI / 4) * r ** 2;
  expect(Math.abs(sharp.material.boundary.signedArea - signedArea - removed)).toBeLessThan(0.00025);
  // Integral of pi * (29 + r - sqrt(r² - z²))² over the final r mm.
  const top = (29 + r) ** 2 * r - (29 + r) * Math.PI * r ** 2 / 2 + 2 * r ** 3 / 3;
  const exact = Math.PI * (29 ** 2 * (57 - r) + top) / 1000;
  expect(Math.abs(g.capacity.brimMl - exact)).toBeLessThan(0.00003);
});

test.each(modes)('$rimMode $rimAngle° treatments use the selected face across flares, tapers and returns', mode => {
  const compare = source => {
    const sharp = grow(source, 0, mode);
    const g = grow(source, 0.75, mode);
    checkContacts(g, sharp, 0.75);
    return { g, sharp };
  };
  compare('cylinder');
  compare(taper);
  const { g: flare } = compare('beaker');
  const f = flare.material.boundary.rounding;
  expect(flare.physicalMeasurements.material.diameter).toBeLessThan(80);
  expect(flare.material.bounds.maxX).toBeCloseTo(f.outerCenter.x + 0.75, 10);
  expect(flare.material.bounds.maxY).toBeCloseTo(Math.max(f.outerCenter.y, f.innerCenter.y) + 0.75, 10);
  const { g: lip, sharp } = compare('rolled-lip');
  expect(lip.spill.height).toBe(sharp.spill.height);
  expect(lip.capacity.brimMl).toBeCloseTo(sharp.capacity.brimMl, 9);
});

test('a tangent can cross collinear splits including the extension at −30°', () => {
  const split = sampleDesign([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 59 }, { x: 32, y: 60 }]);
  for (const r of [0.99, 1, 1.01]) {
    const sharp = grow(split, 0, modes[3]);
    const g = grow(split, r, modes[3]);
    checkContacts(g, sharp, r);
    expect(g.capacity.brimMl).toBeCloseTo(grow('cylinder', r, modes[3]).capacity.brimMl, 10);
  }
  const g = grow(split, 1);
  checkContacts(g, grow(split, 0), 1);
  expect(g.material.boundary.vertices.filter(p => p.x === 32 && p.y === 59)).toHaveLength(1);
});

test.each([['bowl', 0.4], ['bowl', 0.8], ['rolled-lip', 1.5], ['rolled-lip', 1.9],
  ['outward-return', 1.1], ['outward-return', 1.8]])('%s supports tangent transitions at %f', (source, r) => {
  checkContacts(grow(source, r), grow(source, 0), r);
});

test.each([0.1, 0.5, 3, 10])('maximum and excessive requests on a %f mm parallel wall', thickness => {
  const r = thickness / 2;
  const g = grow('cylinder', r, { thickness });
  expect(orderedRimLimit(g)).toBe(r);
  checkContacts(g, grow('cylinder', 0, { thickness }), r);
  const refused = grow('cylinder', r + 0.00001, { thickness });
  expect(orderedRimLimit(refused)).toBe(r);
  expect(refused.material.reason).toBe('rim-radius-cap-limit');
  expect(refused.material.boundary).toBeUndefined();
  expect(refused.physicalMeasurements.capacity.available).toBe(false);
  expect(refused.physicalMeasurements.contourBounds).toEqual(refused.material.bounds);
  expect(refused.exterior).toEqual(g.exterior);
});

test('local wall run can limit fillets before half thickness', () => {
  const short = sampleDesign([{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 4 }]);
  expect(orderedRimLimit(grow(short, 0))).toBe(0.99999);
  expect(grow(short, 0.9).capacity.status).toBe('resolved');
  expect(grow(short, 1.1).material.reason).toBe('rim-radius-wall-limit');
});

test('a nearby return intruding into a rolling disc prevents a local cut', () => {
  const sharp = grow('cylinder', 0).material.boundary;
  const { vertices: v, edges } = sharp;
  const vertices = [...v.slice(0, 4), { x: 29, y: 58 }, { x: 30.5, y: 58.5 }, ...v.slice(4)];
  const ring = { ...sharp, vertices, edges: [...edges.slice(0, 4), edges[3], edges[3], ...edges.slice(4)]
    .map((e, i) => ({ ...e, from: i, to: (i + 1) % vertices.length })) };
  expect(roundRim(ring, 1, 1).reason).toBe('rim-radius-collision');
  const limit = rimLimit(ring, 1);
  expect(limit).toBeLessThan(1);
  expect(roundRim(ring, 1, limit).boundary).toBeDefined();
  expect(roundRim(ring, 1, limit + 0.00001).reason).toBe('rim-radius-collision');
  const support = { sharpBoundary: ring, terminalStart: 1, fullRimRadius: 1.5, slope: 0, tangent: [0, 1] };
  const percent = percentageLimit(support);
  expect(percent).toBeLessThan(100);
  const edge = roundByPercentage(support, percent).boundary.rounding;
  expect(edge.outerCap).toBeLessThan(edge.innerCap);
  expect(roundByPercentage(support, percent + 0.00001).reason).toBe('rim-radius-collision');
  expect(roundByPercentage(support, 100).reason).toBe('rim-radius-collision');
  expect(orderedRimLimit(grow('rim-collision', 0))).toBeNull();
  expect(grow('rim-collision', 0.5).material.reason).toBe(grow('rim-collision', 0).material.reason);
});

test.each(modes)('radius stop matches verified $rimMode $rimAngle° geometry after trimming', mode => {
  for (const source of ['cylinder', 'beaker', 'bowl', 'rolled-lip']) {
    const sharp = grow(source, 0, mode);
    const limit = orderedRimLimit(sharp);
    expect(limit).toBeGreaterThan(0);
    const atLimit = grow(source, limit, mode);
    expect(atLimit.physicalMeasurements.material.available).toBe(true);
    expect(orderedRimLimit(atLimit)).toBe(limit);
    expect(orderedRimLimit(grow(source, limit / 2, mode))).toBe(limit);
    expect(grow(source, limit + 0.00001, mode).material.reason).toMatch(/^rim-radius-/);
    expect(atLimit.physicalMeasurements).not.toHaveProperty('sharpBoundary');
  }
});

test('a shallow cylinder has different physical stops under opposing inclinations', () => {
  const cap = angle => grow('cylinder', 0, { height: 5, rimMode: 'custom', rimAngle: angle });
  expect(orderedRimLimit(cap(30))).toBe(0.4641);
  expect(orderedRimLimit(cap(-30))).toBe(1.5);
});

test('an accepted direct entry between the final two pointer ticks stays exact', () => {
  const r = 1.5000001;
  const g = grow('cylinder', r, { thickness: 2 * r });
  expect(g.physicalMeasurements.material.available).toBe(true);
  expect(orderedRimLimit(g)).toBe(r);
});

test.each(['section', 'surface', 'wireframe', 'technical'])('%s traverses the same full quality rounded ring', mode => {
  const g = grow('beaker', 0.75, modes[3]);
  const spec = { mode, roughness: 0, quality: 'full' };
  const payload = prepareDisplay(g, spec);
  expect(validateDisplay(payload, spec, g.physicalMeasurements)).toBe(true);
  const { vertices } = g.material.boundary;
  expect(displayPoints(payload)).toEqual([...vertices, vertices[0]]);
  expect(payload.sectors).toBe(mode === 'section' ? 0 : 64);
});

test.each([-70, -0.001, 0.001, 70])('Custom %f° keeps the rounded crest and capacity', rimAngle => {
  const mode = { rimMode: 'custom', rimAngle };
  const g = grow('cylinder', 0.75, mode);
  expect(g.cavity.reason).toBeNull();
  checkContacts(g, grow('cylinder', 0, mode), 0.75);
});

test('the rounded annular spill remains distinct from an axis-accessible opening', () => {
  const g = grow('deep-crown', 0.75);
  expect(g.physicalMeasurements.material.available).toBe(true);
  expect(g.physicalMeasurements.capacity.available).toBe(false);
  expect(g.diagnostics.classification.annulus).toMatchObject({ spillZ: 59, outerRadius: 36.75 });
});
