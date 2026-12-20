import { deriveDesignGeometry as derive, createTrialDerivation } from './deriveDesignGeometry';
import { selectPhysicalMeasurements, selectWorkingVolume } from './geometrySelectors';
import {
  sourceToConstruction, constructionToSource, toPhysicalElevation, toConstructionElevation, measurePhysicalGeometry
} from './physicalMeasurements';
import { measureExtrema, profileBounds } from './measurementExtrema';
import { measurementDesign, sampleDesign, smoothWaist, underside, inward } from '../testFixtures/ordered/integrationProfiles';
import { invalidProfiles } from '../testFixtures/ordered/profiles';
import { readProject } from '../utils/wareDocument';
import defaultFile from '../testFixtures/step0/default.json';

test('the lower return has one physical datum for all elevations, separate from the exterior plane', () => {
  const design = measurementDesign('lowerReturn');
  const result = derive(design);
  const m = selectPhysicalMeasurements(result);
  expect(m).toBe(result.physicalMeasurements);
  expect(m).toMatchObject({
    measurementVersion: 1, units: { length: 'mm', volume: 'mL' },
    construction: { height: 60, diameter: 80, thickness: 3, rimRadius: 0 },
    exterior: { height: 60, diameter: 80, standingY: 0 },
    material: { height: 66, diameter: 86, standingY: -3, bounds: { minY: -3, maxY: 63, maxX: 43 } },
    terminal: { radius: 30, y: 0, z: 3 },
    opening: { radius: 17, y: 63, z: 66, closureEdgeIndices: [5],
      radialSegment: [{ radius: 0, y: 63, z: 66 }, { radius: 17, y: 63, z: 66 }] },
    spill: { y: 63, z: 66, crestVertexIndices: [8, 9] }
  });
  expect(result.spill.heightAboveStanding).toBe(63);
  for (const p of result.material.boundary.vertices) {
    expect(toPhysicalElevation(m, p.y)).toBe(p.y + 3);
    expect(toConstructionElevation(m, toPhysicalElevation(m, p.y))).toBe(p.y);
  }
  expect(m.material.extrema.widest[0]).toMatchObject({ minY: -3, maxY: 63, minZ: 0, maxZ: 66 });
  expect(m.material.widestZ).toBe(33);
  expect(m.first.z).toBe(3);
  expect(m.opening.crestPoint).toEqual(m.spill.crest);
});

test.each([false, true])('shifted source coordinates survive two-axis scaling and inversion, editor %s', editable => {
  const d = measurementDesign('lowerReturn', { height: 100, diameter: 72 }, editable);
  const points = editable ? d.profile.editor.anchors : d.profile.points;
  for (const p of points) p.y += 12.5;
  const original = JSON.stringify(d);
  const result = derive(d), m = result.physicalMeasurements;
  expect(m.source).toMatchObject({ minYUp: editable ? -72.5 : 12.5, height: 60, radius: 40,
    originX: 0, scaleX: 0.9, scaleY: (editable ? -100 : 100) / 60 });
  points.forEach((p, i) => {
    const converted = sourceToConstruction(m, p);
    expect(converted).toEqual(result.exterior.profile[i]);
    const restored = constructionToSource(m, converted);
    expect(restored.x).toBeCloseTo(p.x, 12);
    expect(restored.y).toBeCloseTo(p.y, 12);
  });
  expect(m.material).toMatchObject({ height: 106, diameter: 78 });
  expect(JSON.stringify(d)).toBe(original);
});

test('disjoint radius ties keep distinct physical runs and identify the interior miter', () => {
  const { material, exterior } = derive(measurementDesign('wideFoot')).physicalMeasurements;
  expect(exterior.extrema.widest).toHaveLength(1);
  const [foot, inner] = material.extrema.widest;
  expect(material.extrema.widest).toHaveLength(2);
  expect(foot).toMatchObject({ kind: 'run', start: 1, end: 2, minY: 0, maxY: 10 });
  expect(inner).toMatchObject({ kind: 'run', start: 7, end: 8, minY: 25, maxY: 63 });
  expect(inner.last.incoming).toMatchObject({ role: 'interior', authoredSource: { sourcePointIndices: [5, 6] } });
  expect(inner.last.outgoing).toMatchObject({ role: 'interior', authoredSource: { sourcePointIndices: [4, 5] } });
  expect(material.widestY).toBe(5);
  expect(material.widestZ).toBe(5);
  expect(derive(measurementDesign('shelf')).physicalMeasurements.material.extrema.lowest).toHaveLength(2);
});

test('single vertices, near ties and ties across the traversal seam remain distinct', () => {
  const m = derive(measurementDesign('flare', {}, true)).physicalMeasurements;
  const highest = m.material.extrema.highest[0];
  expect(highest).toMatchObject({ kind: 'point', start: 3, end: 3, first: {
    incoming: { role: 'rim-closure', sourceSegmentIndex: null, authoredSource: null },
    outgoing: { role: 'interior', authoredSource: { sourceSegmentId: 's1', fromAnchorId: 'a1', toAnchorId: 'a2' } }
  } });
  expect(m.material.extrema.widest[0]).toMatchObject({ kind: 'point', start: 2, end: 2 });
  // A rotated closed contour exercises the seam independently of 1c's fixed axis start.
  const points = [{ x: 3, y: 1 }, { x: 3, y: 3 }, { x: 3 - 1e-12, y: 4 },
    { x: 1, y: 4 }, { x: 1, y: 0 }, { x: 3, y: 0 }];
  const shape = measureExtrema({ points, standingY: 0, closed: true }, profileBounds(points), false);
  expect(shape.extrema.widest).toHaveLength(1);
  expect(shape.extrema.widest[0]).toMatchObject({ wraps: true, start: 5, end: 1, minY: 0, maxY: 3 });
  expect(shape.widestY).toBe(1.5);
});

test('adjacent curved segments keep their parameter intervals and detached supporting records', () => {
  const d = smoothWaist(6), before = JSON.stringify(d);
  const options = { classification: { maxBoundaryEdges: 1000 }, capacity: { fillHeight: 20 } };
  const g = derive(d, options), m = g.physicalMeasurements;
  const witness = m.material.extrema.widest[0].last;
  expect(witness.outgoing.authoredSource).toMatchObject({ kind: 'bezier-edge',
    sourceSegmentId: 's2', fromAnchorId: 'a2', toAnchorId: 'a3', t0: 0 });
  expect(witness.outgoing.authoredSource.t1).toBeGreaterThan(0);
  expect(witness.outgoing.authoredSource.t1).toBeLessThan(1);
  expect(witness.outgoing.authoredSource).not.toBe(g.exterior.sourceEdgeProvenance[2]);
  const checkFrozen = o => {
    if (!o || typeof o !== 'object') return;
    expect(Object.isFrozen(o)).toBe(true);
    Object.values(o).forEach(checkFrozen);
  };
  checkFrozen(m);
  expect(JSON.stringify(d)).toBe(before);
  expect(Object.isFrozen(d.profile.editor.anchors[2].c2)).toBe(false);
  options.capacity.fillHeight = 50;
  expect(m.options.capacity.fillHeight).toBe(20);
  expect(g.fill.volumeMl).not.toBe(m.capacity.workingMl);
  expect(m.capacity.workingMl).toBe(g.capacity.brimMl * 0.9);
});

test.each(Object.entries(invalidProfiles))('invalid %s has no verified sizes or physical projections', (_, points) => {
  const d = sampleDesign(underside(0));
  d.profile.points = points;
  const m = derive(d).physicalMeasurements;
  expect(m.exterior).toMatchObject({ available: false, height: null, diameter: null });
  expect(m.material).toMatchObject({ available: false, standingY: null, bounds: null });
  expect(m.terminal).toMatchObject({ available: false, y: null, z: null });
  expect(m.source).toBeNull();
  expect(toPhysicalElevation(m, 100)).toBeNull();
  expect(toConstructionElevation(m, 0)).toBeNull();
  expect(sourceToConstruction(m, points[0])).toBeNull();
  expect(m.capacity.workingMl).toBeNull();
});

test('an exterior analysis limit is distinct from a subsequent construction limit', () => {
  const design = measurementDesign('wideFoot');
  const missing = derive(design, { material: { maxPairVisits: 1 } }).physicalMeasurements;
  expect(missing.diagnostics.exterior).toBe('incomplete');
  expect(missing.material).toMatchObject({ available: false, stage: 'exterior', reason: 'exterior-analysis-unavailable' });
  expect(missing.exterior.height).toBeNull();
  const partial = derive(design, { material: { maxNodeVisits: 1 } }).physicalMeasurements;
  expect(partial.exterior).toMatchObject({ available: true, height: 60, diameter: 86 });
  expect(partial.material).toMatchObject({ available: false, stage: 'material', reason: 'interior-clearance-unavailable' });
  expect(partial.terminal).toMatchObject({ available: true, y: 25, z: null });
  expect(partial.spill.z).toBeNull();
  expect(toPhysicalElevation(partial, 20)).toBeNull();
});

test.each([
  ['near-level-crest', sampleDesign(inward(0, 1e-9)), {}, 'cavity'],
  ['boundary-budget-exceeded', measurementDesign('wideFoot'), { classification: { maxBoundaryEdges: 4 } }, 'cavity'],
  ['capacity-slice-work-budget-exceeded', measurementDesign('flare'), { capacity: { maxSliceVisits: 1 } }, 'capacity']
])('%s limits only the affected stage and its dependents', (reason, d, options, stage) => {
  const m = derive(d, options).physicalMeasurements;
  expect(m.material.available).toBe(true);
  expect(m.opening.available).toBe(stage === 'capacity');
  expect(m.spill.available).toBe(stage === 'capacity');
  expect(m.capacity).toMatchObject({ available: false, reason, stage, brimMl: null, workingMl: null });
});

test('the exact applied construction survives Ware round-trip without measurement or presentation fields', () => {
  const { document } = readProject(defaultFile);
  const d = document.designs[document.placements[0].designId];
  const precise = measurementDesign('flare', { height: 99.76019292023437 });
  Object.assign(d, { dimensions: precise.dimensions, profile: precise.profile });
  const json = JSON.stringify(document);
  const first = derive(d).physicalMeasurements;
  expect(first.material.height).toBe(100);
  expect(JSON.stringify(document)).toBe(json);
  expect(json).not.toContain('physicalMeasurements');
  const reopened = readProject(JSON.parse(json)).document.designs[d.id];
  expect(reopened).toEqual(d);
  expect(derive(reopened).physicalMeasurements).toEqual(first);
});

test('percentage availability and requested target are independent of the achieved brim', () => {
  const d = sampleDesign(underside(0));
  d.dimensions.height = 3 + 250000 / (Math.PI * 29 ** 2);
  const trial = createTrialDerivation(d);
  const start = trial({}), changed = trial({ fillLevel: 80 }), missing = trial({ fillLevel: NaN });
  expect(start.physicalMeasurements.capacity.workingMl).toBeCloseTo(225, 10);
  expect(changed.physicalMeasurements.material).toEqual(start.physicalMeasurements.material);
  expect(changed.physicalMeasurements.capacity.workingMl).toBeCloseTo(200, 10);
  expect(selectWorkingVolume(changed, 80, 225)).toMatchObject({
    requestedWorkingMl: 225, achievedWorkingMl: expect.closeTo(200, 10)
  });
  expect(missing.physicalMeasurements.capacity).toMatchObject({
    available: true, brimMl: expect.closeTo(250, 10), workingAvailable: false, workingMl: null
  });
});

test('wall changes move both material bounds without altering construction inputs or the next trial', () => {
  const base = measurementDesign('lowerReturn', { height: 94, diameter: 74 });
  const trial = createTrialDerivation(base);
  const original = trial({}).physicalMeasurements;
  const thicker = trial({ thickness: 4 }).physicalMeasurements;
  expect(original.material).toMatchObject({ height: 100, diameter: 80, standingY: -3 });
  expect(thicker.material).toMatchObject({ height: 102, diameter: 82, standingY: -4 });
  expect(thicker.exterior).toMatchObject({ height: 94, diameter: 74 });
  expect(trial({ height: Infinity }).physicalMeasurements.source).toBeNull();
  expect(trial({}).physicalMeasurements).toEqual(original);
});

test('the sloping return preserves independent signed errors after two-decimal input rounding', () => {
  const d = measurementDesign('slopingReturn', { height: 96.72, diameter: 73.40 });
  const m = derive(d).physicalMeasurements;
  expect(m.material.height - 100).toBeCloseTo(0.0033125006, 9);
  expect(m.material.diameter - 80).toBeCloseTo(-0.0038956388, 9);
  expect(m.material.extrema.widest[0].first.incoming.role).toBe('interior');
  expect(m.material.extrema.widest[0].first.outgoing.role).toBe('interior');
});

test.each(['open', 'broken', 'orphan', 'nonfinite', 'negative', 'extra-ring', 'missing-closure'])(
  'rejects %s material evidence even when a stale bounding box and capacity survive', damage => {
    const d = measurementDesign('flare'), result = derive(d);
    const b = result.material.boundary;
    if (damage === 'open') b.closed = false;
    if (damage === 'broken') b.edges[1].to = 0;
    if (damage === 'orphan') b.vertices.push({ x: 500, y: 500 });
    if (damage === 'nonfinite') b.vertices[3].y = NaN;
    if (damage === 'negative') b.vertices[3].x = -1;
    if (damage === 'extra-ring') b.rings = [{}, {}];
    if (damage === 'missing-closure') b.edges[2].role = 'interior';
    const m = measurePhysicalGeometry(result, d);
    expect(m.exterior.available).toBe(true);
    expect(m.material).toMatchObject({ available: false, reason: 'invalid-material-coverage' });
    expect(m.capacity.brimMl).toBeNull();
  });

test('missing classifier evidence cannot borrow an apparent spill from the material top', () => {
  const d = measurementDesign('lowerReturn'), result = derive(d);
  result.spill.crest = null;
  const m = measurePhysicalGeometry(result, d);
  expect(m.material.height).toBe(66);
  expect(m.spill.z).toBeNull();
  expect(m.opening.available).toBe(false);
  expect(m.capacity.available).toBe(false);
});
