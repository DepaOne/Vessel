import { createGeometryOwner, createSolverCandidateEvaluator } from './geometryOwnership';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { selectDrawableGeometry, selectGeometryMeasurements, selectGeometryAvailability,
  selectPhysicalMeasurements, selectWorkingVolume, selectVisualFillGeometry } from './geometrySelectors';
import { validProfiles, invalidProfiles } from '../testFixtures/ordered/profiles';
import { inward, measurementDesign, sampleDesign, smoothWaist } from '../testFixtures/ordered/integrationProfiles';

const design = () => ({ id: 'one', profile: { id: 'profile', kind: 'sampled', sectionKind: 'complete-exterior', points: validProfiles.cylinder },
  dimensions: { height: 59, diameter: 92, thickness: 2, rimRadius: 0, fillLevel: 90, volume: 100 }, preferences: {}, material: {} });
const change = (d, dimensions) => ({ ...d, dimensions: { ...d.dimensions, ...dimensions } });

test('lazy immutable publication shares one result for a geometry revision', () => {
  const derive = jest.fn(deriveDesignGeometry), owner = createGeometryOwner('current', derive), source = design();
  const snapshot = owner.publish(source);
  expect(derive).not.toHaveBeenCalled();
  expect(Object.isFrozen(snapshot.design.profile.points)).toBe(true);
  expect(Object.isFrozen(source)).toBe(false);
  const first = owner.evaluate();
  expect(owner.evaluate()).toBe(first);
  expect(Object.isFrozen(first.geometry.material.boundary.vertices)).toBe(true);
  expect(owner.publish(JSON.parse(JSON.stringify(source)))).toBe(snapshot);
  expect(owner.evaluate()).toBe(first);
  expect(derive).toHaveBeenCalledTimes(1);
  source.dimensions.height = 80;
  expect(snapshot.design.dimensions.height).toBe(59);
  owner.publish(source);
  expect(owner.evaluate().geometry).not.toBe(first.geometry);
  expect(derive).toHaveBeenCalledTimes(2);
});

test('appearance/preferences/target updates publish without geometry recalculation; options and geometry invalidate', () => {
  const derive = jest.fn(deriveDesignGeometry), owner = createGeometryOwner('current', derive), d = design();
  owner.publish(d); const first = owner.evaluate();
  owner.publish({ ...change(d, { volume: 999 }), preferences: { mirror: false }, material: { opacity: .5 } });
  expect(owner.evaluate().geometry).toBe(first.geometry);
  expect(owner.getSnapshot().revision).toBe(2);
  expect(owner.getSnapshot().geometryRevision).toBe(1);
  for (const key of ['height', 'diameter', 'thickness', 'rimRadius', 'fillLevel']) {
    owner.publish(change(d, { [key]: d.dimensions[key] + 1 })); owner.evaluate();
  }
  expect(derive).toHaveBeenCalledTimes(6);
  owner.publish(d, { options: { capacity: { fillHeight: 20 } } }); owner.evaluate();
  expect(derive).toHaveBeenCalledTimes(7);
});

test('undo/redo, load sessions and design switching invalidate without cross-design retention', () => {
  const owner = createGeometryOwner('draft'), d = design();
  owner.publish(d); owner.evaluate();
  owner.publish(change(d, { height: 70 })); expect(owner.evaluate().measurements.height).toBe(70);
  owner.publish(d); expect(owner.evaluate().measurements.height).toBe(59);
  owner.publish(change(d, { height: 70 })); expect(owner.evaluate().measurements.height).toBe(70);
  const invalid = { ...d, profile: { ...d.profile, points: [] } };
  owner.publish(invalid, { sessionId: 'loaded' });
  expect(owner.evaluate().preview.freshness).toBe('unavailable');
  owner.publish(d); owner.evaluate();
  owner.publish({ ...invalid, id: 'two' }); expect(owner.evaluate().preview.freshness).toBe('unavailable');
  owner.reset(); expect(owner.getSnapshot()).toBeNull(); expect(owner.evaluate()).toBeNull();
});

test('invalid transient drafts retain explicitly stale geometry without current measurements; current never retains', () => {
  for (const context of ['draft', 'current']) {
    const owner = createGeometryOwner(context), d = design();
    owner.publish(d); const first = owner.evaluate();
    owner.publish({ ...d, profile: { ...d.profile, points: invalidProfiles.selfIntersection } });
    const invalid = owner.evaluate();
    expect(invalid.measurements).toBeNull(); expect(invalid.preview.measurements).toBeNull();
    expect(invalid.preview.physicalMeasurements).toBeNull();
    expect(selectPhysicalMeasurements(invalid.preview)).toBeNull();
    expect(invalid.physicalMeasurements.exterior.available).toBe(false);
    expect(invalid.physicalMeasurements.material.height).toBeNull();
    expect(invalid.workingVolume.achievedWorkingMl).toBeNull();
    expect(invalid.preview.freshness).toBe(context === 'draft' ? 'retained' : 'unavailable');
    expect(invalid.preview.geometry).toBe(context === 'draft' ? first.geometry : null);
    expect(invalid.preview.sourceRevision).toBe(context === 'draft' ? first.snapshot.revision : null);
    owner.publish(change(d, { rimRadius: 1 }));
    const exterior = owner.evaluate();
    expect(exterior.preview.freshness).toBe('current');
    expect(exterior.preview.drawable.kind).toBe('exterior');
    expect(exterior.preview.physicalMeasurements).toBe(exterior.physicalMeasurements);
    expect(Object.isFrozen(exterior.preview.drawable.bounds)).toBe(true);
    expect(exterior.physicalMeasurements.exterior.height).toBe(59);
    expect(exterior.physicalMeasurements.material.standingY).toBeNull();
    expect(exterior.workingVolume.brimMl).toBeNull();
    owner.publish(d); expect(owner.evaluate().preview.drawable.kind).toBe('material');
  }
});

test('current, draft and solver candidates are isolated and never modify authored source', () => {
  const d = design(), before = JSON.stringify(d), current = createGeometryOwner('current'), draft = createGeometryOwner('draft');
  current.publish(d); const first = current.evaluate();
  draft.publish(change(d, { height: 80 })); draft.evaluate();
  const candidate = createSolverCandidateEvaluator(d);
  expect(candidate({ height: 90 }).measurements.height).toBe(90);
  expect(candidate({ diameter: 100 }).measurements.height).toBe(59);
  expect(current.evaluate()).toBe(first); expect(JSON.stringify(d)).toBe(before);
});

test('selectors separate physical exterior dimensions, drawable bounds, working convention and physical fill', () => {
  const result = deriveDesignGeometry(design(), { capacity: { fillHeight: 20 } });
  expect(selectGeometryMeasurements(result)).toMatchObject({ height: 59, diameter: 92, basis: 'authored-exterior' });
  expect(selectDrawableGeometry(result).bounds).toEqual(result.material.bounds);
  const working = selectWorkingVolume(result, 90);
  expect(working.targetWorkingMl).toBeCloseTo(result.capacity.brimMl * .9, 10);
  expect(working.usableMl).toBeNull(); expect(selectVisualFillGeometry(result)).toBeNull();
  expect(selectGeometryAvailability(result).capacity.available).toBe(true);
  const failed = deriveDesignGeometry(change(design(), { rimRadius: 1 }));
  expect(selectGeometryAvailability(failed).capacity.available).toBe(false);
  expect(selectWorkingVolume(failed, 90)).toMatchObject({ brimMl: null, targetWorkingMl: null, usableMl: null });
  expect(selectDrawableGeometry(deriveDesignGeometry({}))).toBeNull();
});

test('default and legacy interpretation remain explicit and source provenance invalidates correctly', () => {
  const d = design(), owner = createGeometryOwner('current');
  const legacy = { ...d, profile: { kind: 'sampled', points: validProfiles.cylinder } };
  owner.publish(legacy); expect(owner.evaluate().geometry.interpretation).toBe('legacy-custom');
  owner.publish({ ...d, profile: { kind: 'default' } });
  expect(owner.evaluate().geometry.interpretation).toBe('default');
  owner.publish(d); expect(owner.evaluate().geometry.interpretation).toBe('complete-exterior');
  const anchors = [{id:'a',x:0,y:59},{id:'b',x:46,y:59},{id:'c',x:46,y:0}];
  const curve = { ...d, profile: { kind: 'bezier', sectionKind: 'complete-exterior', editor: { anchors } } };
  owner.publish(curve); const before = owner.getSnapshot().geometryRevision;
  owner.publish({ ...curve, profile: { ...curve.profile, editor: { anchors: anchors.map(a => ({ ...a, id: a.id + '2' })) } } });
  expect(owner.getSnapshot().geometryRevision).toBe(before + 1);
});

test('incomplete analysis does not borrow an older preview or imply capacity availability', () => {
  const derive = jest.fn(deriveDesignGeometry), owner = createGeometryOwner('draft', derive), d = design();
  owner.publish(d); owner.evaluate();
  derive.mockReturnValueOnce({ exterior: { status: 'incomplete' }, capacity: { status: 'incomplete', brimMl: null } });
  owner.publish(change(d, { height: 80 }));
  const next = owner.evaluate();
  expect(next.preview.freshness).toBe('unavailable');
  expect(selectPhysicalMeasurements(next.geometry)).toBeNull();
  expect(next.preview.physicalMeasurements).toBeNull();
  expect(next.workingVolume.targetWorkingMl).toBeNull();
  expect(selectGeometryAvailability(next.geometry).exterior.available).toBe(false);
});

test('a target-only publication reuses physical evidence while reading the latest requested Volume', () => {
  const source = measurementDesign('lowerReturn'), derive = jest.fn(deriveDesignGeometry);
  const owner = createGeometryOwner('current', derive);
  owner.publish(source);
  const first = owner.evaluate(), m = first.physicalMeasurements;
  expect(selectPhysicalMeasurements(first.geometry)).toBe(m);
  expect(first.preview.physicalMeasurements).toBe(m);
  expect(m).toMatchObject({
    measurementVersion: 1, interpretation: 'complete-exterior',
    construction: { height: 60, diameter: 80, thickness: 3, rimRadius: 0 },
    exterior: { height: 60, diameter: 80 }, material: { height: 66, diameter: 86, standingY: -3 }
  });
  const achieved = first.geometry.capacity.brimMl * 0.9;
  expect(m.capacity.workingMl).toBe(achieved);
  owner.publish(change(source, { volume: 222 }));
  const next = owner.evaluate();
  expect(next.physicalMeasurements).toBe(m);
  for (const item of [next, next.preview, next.preview.drawable, next.measurements, next.workingVolume,
    next.snapshot.design.dimensions, next.geometry.material.boundary.edges, m.material.extrema.highest]) {
    expect(Object.isFrozen(item)).toBe(true);
  }
  expect(first.workingVolume).toMatchObject({ requestedWorkingMl: 100, achievedWorkingMl: achieved });
  expect(next.workingVolume).toMatchObject({ requestedWorkingMl: 222, achievedWorkingMl: achieved });
  expect(derive).toHaveBeenCalledTimes(1);
});

test('measurement evidence follows segment identities, analysis options and the publication session', () => {
  const source = measurementDesign('flare', {}, true), owner = createGeometryOwner('current');
  owner.publish(source);
  const first = owner.evaluate().physicalMeasurements;
  expect(first.material.extrema.widest).toHaveLength(1);
  expect(Object.isFrozen(first.material.extrema.widest)).toBe(true);
  const segment = source.profile.editor.segments[1];
  expect(Object.isFrozen(segment)).toBe(false);
  segment.id = 'new-wall';
  owner.publish(source);
  const renamed = owner.evaluate().physicalMeasurements;
  expect(renamed).not.toBe(first);
  expect(renamed.material.bounds).toEqual(first.material.bounds);
  expect(first.material.extrema.widest[0].first.incoming.authoredSource.sourceSegmentId).toBe('s1');
  expect(renamed.material.extrema.widest[0].first.incoming.authoredSource.sourceSegmentId).toBe('new-wall');
  owner.publish(source, { options: { capacity: { maxSliceVisits: 1 } } });
  const limited = owner.evaluate().physicalMeasurements;
  expect(limited.capacity.workingMl).toBeNull();
  expect(limited.material.bounds).toEqual(renamed.material.bounds);
  expect(limited.spill.z).toBe(renamed.spill.z);
  owner.publish(source, { sessionId: 'reopened', options: { capacity: { maxSliceVisits: 1 } } });
  expect(owner.evaluate().physicalMeasurements).not.toBe(limited);
  expect(first.capacity.workingMl).toBeGreaterThan(0);
});

// Compact trials discard traversal and runs. Compare each shared quantity
// against a fresh derivation to catch accidental reuse across patches.
function scalarMeasurements(m) {
  const size = ({ available, reason, height, diameter, bounds, support, widestY, widestZ }) =>
    ({ available, reason, height, diameter, bounds, support, widestY, widestZ });
  const elevation = ({ available, reason, y, z }) => ({ available, reason, y, z });
  return {
    measurementVersion: m.measurementVersion, interpretation: m.interpretation, construction: m.construction,
    exterior: size(m.exterior), material: size(m.material), standingY: m.material.standingY,
    terminal: elevation(m.terminal), terminalRadius: m.terminal.radius,
    opening: elevation(m.opening), openingRadius: m.opening.radius, spill: elevation(m.spill),
    capacity: m.capacity, generated: m.generated
  };
}

test.each([
  ['return', measurementDesign('lowerReturn', {}, true), {}],
  ['precise flare', measurementDesign('flare', { height: 99.76019292023437 }), {}],
  ['curved waist', smoothWaist(6), {}],
  ['disjoint widest runs', measurementDesign('wideFoot'), {}],
  ['default', { ...design(), profile: { kind: 'default' } }, {}],
  ['historical wall', { ...design(), profile: { kind: 'sampled', points: validProfiles.cylinder } }, {}],
  ['ambiguous crest', sampleDesign(inward(0, 1e-9)), {}],
  ['integration limit', measurementDesign('flare'), { capacity: { maxSliceVisits: 1 } }],
  ['invalid source', sampleDesign(invalidProfiles.selfIntersection), {}]
])('%s gives the same measurements for current, draft, full and compact candidates', (_, base, options) => {
  const current = createGeometryOwner('current'), draft = createGeometryOwner('draft');
  current.publish(base, { options });
  const original = current.evaluate();
  const evaluate = createSolverCandidateEvaluator(base, { options });
  const compact = createSolverCandidateEvaluator(base, { options, measurementsOnly: true });
  for (const patch of [{ height: 100, volume: 225 }, { rimRadius: 1 }, { fillLevel: 80 }, {}]) {
    const design = change(base, patch);
    draft.publish(design, { options });
    const full = evaluate(patch), trial = compact(patch);
    const expected = deriveDesignGeometry(design, options).physicalMeasurements;
    expect(draft.evaluate().physicalMeasurements).toEqual(expected);
    expect(full.physicalMeasurements).toEqual(expected);
    expect(trial.physicalMeasurements).toBe(trial.geometry.physicalMeasurements);
    expect(scalarMeasurements(trial.physicalMeasurements)).toEqual(scalarMeasurements(expected));
    expect(Object.isFrozen(trial.physicalMeasurements.material)).toBe(true);
    expect(trial.geometry.material.boundary).toBeUndefined();
    expect(trial.physicalMeasurements.material.extrema).toBeUndefined();
    expect(trial.physicalMeasurements.exterior.extrema).toBeUndefined();
    expect(trial.workingVolume).toEqual(full.workingVolume);
    expect(trial.workingVolume.requestedWorkingMl).toBe(design.dimensions.volume);
  }
  expect(current.evaluate()).toBe(original);
  expect(draft.evaluate().physicalMeasurements).toEqual(original.physicalMeasurements);
});
