import { createGeometryOwner, createSolverCandidateEvaluator } from './geometryOwnership';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { selectDrawableGeometry, selectGeometryMeasurements, selectGeometryAvailability, selectWorkingVolume, selectVisualFillGeometry } from './geometrySelectors';
import { validProfiles, invalidProfiles } from '../testFixtures/ordered/profiles';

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
    expect(invalid.preview.freshness).toBe(context === 'draft' ? 'retained' : 'unavailable');
    expect(invalid.preview.geometry).toBe(context === 'draft' ? first.geometry : null);
    expect(invalid.preview.sourceRevision).toBe(context === 'draft' ? first.snapshot.revision : null);
    owner.publish(change(d, { rimRadius: 1 }));
    const exterior = owner.evaluate();
    expect(exterior.preview.freshness).toBe('current');
    expect(exterior.preview.drawable.kind).toBe('exterior');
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
  expect(next.workingVolume.targetWorkingMl).toBeNull();
  expect(selectGeometryAvailability(next.geometry).exterior.available).toBe(false);
});
