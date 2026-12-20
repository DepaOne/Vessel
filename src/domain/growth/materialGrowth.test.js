/** @jest-environment node */
import { installTestGrowth } from '../../testFixtures/installTestGrowth';
import { examples, growthDesign } from '../../testFixtures/ordered/growthProfiles';
import { editableDesign, inward, sampleDesign, signedVolumeMl, underside } from '../../testFixtures/ordered/integrationProfiles';
import { deriveDesignGeometry } from '../deriveDesignGeometry';
import { createGeometryOwner, immutableGeometrySnapshot } from '../geometryOwnership';
import { sourceToConstruction } from '../physicalMeasurements';
import { classifyGrowth } from './growthCapacity';
import { validateGrowthSection } from './growthContract';
import { growSection } from './growthKernel';
import { growthRuntime } from './runtime';

beforeAll(async () => { await installTestGrowth(); });
const grow = (id, patch = {}, options = {}) => {
  const d = growthDesign(id);
  return deriveDesignGeometry({ ...d, dimensions: { ...d.dimensions, ...patch } }, options);
};
const normal = { rimMode: 'normal' };
const horizontal = { rimMode: 'horizontal' };
const custom = rimAngle => ({ rimMode: 'custom', rimAngle });
const modes = [normal, horizontal, ...[0, -30, 30, -70, 70].map(custom)];

const original = [
  ...[0, 6, -6].flatMap(z => [false, true].map(waist => underside(z, waist))),
  ...[0, 3].flatMap(z => [8, 0, -8].map(q => inward(z, q)))
];
// Stage 3a.9a changes the three waist interiors to circular joins.
const brims = [
  150.5985270351339, 131.32603758938708, 144.18546350380265, 124.91297405805581,
  156.73534075673047, 137.46285131098364, 161.96254758776337, 146.4421999544346,
  146.55617721455903, 158.79032237365985, 143.2699747403311, 143.3839520004555
];

test.each(original.map((points, i) => [i, points]))('sampled and editable original fixture %i', (i, points) => {
  for (const source of [sampleDesign, editableDesign]) {
    const result = deriveDesignGeometry(immutableGeometrySnapshot(source(points)));
    const { exterior, material, diagnostics, physicalMeasurements: m } = result;
    expect(diagnostics.growth).toMatchObject({ engine: 'manifold-3d@4.0.0', exteriorCovered: true });
    expect(exterior.profile).toEqual(points);
    expect(material.boundary.vertices.slice(0, points.length)).toEqual(points);
    expect(material.boundary.edges.slice(0, points.length - 1).map(e => e.authoredSource))
      .toEqual(exterior.sourceEdgeProvenance);
    expect(material.boundary.edges.filter(e => e.role === 'rim-closure')).toHaveLength(1);
    expect(material.boundary.edges.at(-1).role).toBe('axis-closure');
    expect(diagnostics.contract.clearance.complete).toBe(true);
    expect(m.material.available).toBe(true);
    expect(m.capacity.brimMl).toBeCloseTo(brims[i], 8);
    expect(m.capacity.brimMl).toBeCloseTo(signedVolumeMl(result.cavity.boundary), 8);
  }
});

test.each(examples.map(example => [example.id]))('%s supports the expected terminations and exact cavity integration', id => {
  const actual = modes.map(mode => {
    const g = grow(id, mode);
    const m = g.physicalMeasurements;
    expect(m.capacity.brimMl).toEqual(m.capacity.available ? expect.any(Number) : null);
    if (!m.capacity.available) return '-';
    expect(m.capacity.brimMl).toBeCloseTo(signedVolumeMl(g.cavity.boundary), 8);
    expect(g.cavity.capacityAvailable).toBe(true);
    return '+';
  }).join('');
  const expected = {
    'rim-collision': '-------', 'deep-crown': '-----+-', 'growth-neck': '-------', 'growth-collapse': '-------',
    bowl: '++++++-', horizontal: '+-+++++', return: '+-+++++'
  };
  expect(actual).toBe(expected[id] ?? '+++++++');
});

test('rectangular foot closes, loses exposed strips and retains a single independently traced ring', () => {
  const states = [2.9, 3, 3.1].map(thickness => grow('plate-rect', { thickness }));
  const { profile } = growthDesign('plate-rect');
  states.forEach(({ material, diagnostics, physicalMeasurements: m }, i) => {
    const { topology, clearance } = diagnostics.contract;
    expect(topology.solidified).toEqual(i ? [1, 2, 3] : []);
    expect(clearance.minimumDistance).toBeGreaterThanOrEqual([2.9, 3, 3.1][i] - clearance.tolerance);
    expect(diagnostics.growth.maxArcSagittaMm).toBeLessThanOrEqual(0.0001);
    expect(m.capacity.brimMl).toBeCloseTo([193.35, 192.69, 192.30][i], 2);
    const { edges, vertices } = material.boundary;
    expect(sourceToConstruction(m, profile.editor.anchors[1])).toEqual(vertices[1]);
    expect(edges[1].authoredSource.sourceSegmentId).toBe('s1');
    expect(edges.some(e => e.cornerIndex === 1 && e.sources.length === 2)).toBe(true);
    expect(Math.max(...vertices.map(p => p.y))).toBe(m.material.bounds.maxY);
    expect(m.material.height).toBeCloseTo(18 + m.construction.thickness * 15 / Math.hypot(15, 7), 8);
  });
  expect(states[0].branch).not.toBe(states[1].branch);
  expect(states[1].branch).toBe(states[2].branch);
});

test('rolled return spills at the shoulder and the central crown keeps the whole 65.4 mm', () => {
  const a = grow('rolled-lip').physicalMeasurements;
  expect(a.terminal.z).toBeCloseTo(75.83, 8);
  expect(a.spill.z).toBeCloseTo(85.140606, 6);
  expect(a.capacity.brimMl).toBeCloseTo(190.988732, 6);
  const b = grow('deep-crown');
  expect(b.physicalMeasurements).toMatchObject({
    material: { height: 65.4, diameter: 92 }, spill: { available: false }, capacity: { brimMl: null }
  });
  expect(b.diagnostics.classification.annulus).toMatchObject({ axisZ: 65.4, spillZ: 59, outerRadius: 36 });
  expect(b.diagnostics.classification.annulus.innerRadius).toBeCloseTo(12.5773, 4);
  const raised = grow('deep-crown', custom(-70)).physicalMeasurements;
  expect(raised.spill.z).toBeCloseTo(59 + 10 * Math.tan(70 * Math.PI / 180), 8);
  expect(raised.opening.radius).toBe(36);
  expect(raised.capacity.brimMl).toBeCloseTo(208.870, 3);
});

test.each(['growth-neck', 'growth-collapse'])('%s retains the material and withholds enclosed liquid', id => {
  const { growth, material, physicalMeasurements: m } = grow(id);
  expect(material.contours.length).toBeGreaterThan(0);
  expect(growth.enclosedContours).toHaveLength(1);
  expect(m.contourBounds).toEqual(material.bounds);
  expect(m.material.available).toBe(false);
  expect(m.capacity.brimMl).toBeNull();
  expect(m.spill.branch).toBeNull();
  expect(m.diagnostics.enclosedCount).toBe(1);
});

test('invalid rim, upstream failures and downstream work limits remain distinct', () => {
  const collision = grow('rim-collision');
  expect(collision.material).toMatchObject({ status: 'unsupported', reason: 'Face touches another material region' });
  expect(collision.exterior.status).toBe('valid');
  expect(grow('horizontal', horizontal).material.reason).toMatch(/parallel/);
  expect(grow('cylinder', custom(71)).material.status).toBe('unsupported');
  const invalid = { mode: 'custom' };
  for (const settings of [{ rimMode: null }, { rimMode: invalid }, custom(null), custom(invalid)]) {
    const result = grow('cylinder', settings);
    expect(result.exterior.status).toBe('valid');
    expect(result.material.reason).toBe('invalid-rim-termination');
  }
  expect(Object.isFrozen(invalid)).toBe(false);
  expect(grow('cylinder', { rimRadius: 1 }).material.reason).toBe('rounded-complete-exterior-rim-not-supported');
  const limited = grow('cylinder', {}, { capacity: { maxSliceVisits: 1 } });
  expect(limited.physicalMeasurements.material.available).toBe(true);
  expect(limited.physicalMeasurements.capacity.available).toBe(false);
  expect(grow('cylinder', {}, { material: { maxNodeVisits: 1 } }).material.status).toBe('unsupported');
});

test('sampled outlines use only their points for the terminal tangent', () => {
  const sampled = sampleDesign(underside(0));
  const editor = growthDesign('rolled-lip').profile.editor;
  const withOtherHandles = { ...sampled, profile: { ...sampled.profile, editor } };
  expect(deriveDesignGeometry(withOtherHandles)).toEqual(deriveDesignGeometry(sampled));
});

test('the canonical ring and branch survive seam changes, but modified or untraced edges are rejected', () => {
  const result = grow('cylinder');
  const section = growSection(growthRuntime().CrossSection, [[0, 0], [32, 0], [32, 60]], 3);
  const ring = result.material.contours[0];
  const validate = (...contours) => validateGrowthSection({ ...result,
    material: { ...result.material, contours } }, section, 3);
  const divided = ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length];
    return [a, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }];
  });
  const { boundary } = validate([...divided.slice(5), ...divided.slice(0, 5)]);
  const rebuilt = classifyGrowth({ ...result, material: { ...result.material, boundary } });
  expect(rebuilt.branch).toBe(result.branch);
  expect(rebuilt.capacity.brimMl).toBeCloseTo(result.capacity.brimMl, 8);
  expect(validate([...ring].reverse()).reason).toBe('invalid-material-orientation');
  const alter = (x, y, dx, dy) => ring.map(p => p.x === x && p.y === y ? { x: x + dx, y: y + dy } : p);
  expect(validate(alter(32, 3, -.01, 0)).reason).toBe('exterior-or-rim-mismatch');
  expect(validate(alter(29, 60, .00001, 0)).reason).toBe('ambiguous-or-missing-rim-end');
  expect(validate(alter(29, 3, -.1, .1)).reason).toBe('untraced-return-edge');
  expect(validate(alter(29, 3, .1, 0)).reason).toBe('interior-clearance-violation');
});

test('termination changes invalidate the geometry owner without touching source or radius', () => {
  const owner = createGeometryOwner('current');
  const d = growthDesign('beaker');
  const before = owner.publish(d);
  const a = owner.evaluate().physicalMeasurements;
  const next = { ...d, dimensions: { ...d.dimensions, ...horizontal } };
  expect(owner.publish(next).geometryRevision).toBe(before.geometryRevision + 1);
  const b = owner.evaluate().physicalMeasurements;
  expect(b.material.height).toBeLessThan(a.material.height);
  expect(b.construction.rimRadius).toBe(0);
  expect(b.source).toEqual(a.source);
});
