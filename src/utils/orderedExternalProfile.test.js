import { validProfiles, invalidProfiles, curvedRecessEditor } from '../testFixtures/ordered/profiles';
import { validateExterior, normalizeExterior, scaleExterior, exteriorBounds, exteriorMeasurements, sampleExteriorEditor } from './orderedExternalProfile';
import { deriveOrderedVessel } from './orderedVesselGeometry';
import { getCustomProfileCapacityMl, getCustomProfileFillLine } from './customProfileCapacity';
import { createOrderedLatheGeometry } from './orderedLatheGeometry';
import { sampleOrderedSvgPath } from './orderedSvgProfile';
import { createEditorModel } from './editableProfile';
import { readProject, updateDocument, documentToState } from './wareDocument';
import { editDocumentDesign } from '../domain/parameterEditing';
import defaultProject from '../testFixtures/step0/default.json';
const kind = 'complete-exterior';

test.each(Object.entries(validProfiles))('%s preserves the complete ordered exterior', (_, points) => {
  expect(validateExterior(points).valid).toBe(true);
  const b = exteriorBounds(points), snapshot = JSON.stringify(points);
  expect(scaleExterior(points, b.height, b.diameter)).toEqual(points);
  const vessel = deriveOrderedVessel(points, b.height, b.diameter, 2, 0);
  expect(vessel.outerProfile).toEqual(points);
  expect(JSON.stringify(points)).toBe(snapshot);
});
test.each(Object.entries(invalidProfiles))('%s is rejected with a structured reason', (_, points) => {
  expect(validateExterior(points)).toEqual(expect.objectContaining({ valid: false, reason: expect.any(String), segmentIndices: expect.any(Array) }));
});
test('standing plane is global, not an endpoint; scaling is axis relative', () => {
  const points = validProfiles.recessed;
  expect(exteriorBounds(points)).toEqual({ height: 59, diameter: 92, standingY: 0, undersideElevation: 3 });
  expect(scaleExterior(points, 118, 184)[0]).toEqual({ x: 0, y: 6 });
  expect(normalizeExterior(points.map(p => ({ x: p.x, y: 100 - p.y })), 'svg')).toEqual(points);
  expect(exteriorMeasurements(points)).toEqual({
    absolute: { standingY: 0, maximumExteriorY: 59, terminalEndpointY: 59 },
    relative: { absoluteHeight: 59, maximumExteriorElevation: 59, terminalEndpointElevation: 59, undersideEndpointElevation: 3 },
    diameter: 92
  });
  const lifted = points.map(p => ({ x: p.x, y: p.y + 100 }));
  expect(exteriorMeasurements(lifted)).toEqual({
    absolute: { standingY: 100, maximumExteriorY: 159, terminalEndpointY: 159 },
    relative: { absoluteHeight: 59, maximumExteriorElevation: 59, terminalEndpointElevation: 59, undersideEndpointElevation: 3 },
    diameter: 92
  });
});
test('actual cubic extrema are included and axis-crossing handles are rejected', () => {
  const anchors = [{ x: 0, y: 56, c2: { x: 10, y: 70 } }, { x: 30, y: 59, c1: { x: 20, y: 70 } }, { x: 36, y: 59 }, { x: 46, y: 0 }];
  const points = sampleExteriorEditor(anchors), b = exteriorBounds(points);
  expect(points).not.toBeNull();
  expect(b.height).toBeGreaterThan(65); // Foot extrema between the anchors.
  expect(b.undersideElevation).toBeGreaterThan(9);
  const bad = [{ x: 0, y: 59, c2: { x: -20, y: 50 } }, { x: 46, y: 0, c1: { x: 46, y: 20 } }];
  expect(sampleExteriorEditor(bad)).toBeNull();
});
test('ordinary, repeated-height and returning terminal profiles expose separate exterior measurements', () => {
  const cylinder = exteriorMeasurements(validProfiles.cylinder);
  expect(cylinder.relative.absoluteHeight).toBe(59);
  expect(cylinder.relative.terminalEndpointElevation).toBe(59);
  expect(exteriorMeasurements(validProfiles.equalHeights).relative.maximumExteriorElevation).toBe(59);
  const rim = exteriorMeasurements(validProfiles.rimBelowHighest);
  expect(rim.relative.absoluteHeight).toBe(59);
  expect(rim.relative.maximumExteriorElevation).toBe(59);
  expect(rim.relative.terminalEndpointElevation).toBe(45);
  expect(rim.absolute.maximumExteriorY).toBe(59);
  expect(rim.absolute.terminalEndpointY).toBe(45);
});
test('section-level contract distinguishes valid, unsupported and invalid construction states', () => {
  const recessed = deriveOrderedVessel(validProfiles.recessed, 59, 92, 2, 0);
  expect(recessed.section.exterior.state).toBe('valid');
  expect(recessed.section.material.state).toBe('supported');
  expect(recessed.section.cavity.state).toBe('supported');
  expect(recessed.section.opening).toEqual(expect.objectContaining({ state: 'unavailable', height: null, geometry: null }));
  expect(recessed.section.spill).toEqual(expect.objectContaining({ state: 'unavailable', height: null }));
  expect(recessed.section.diagnostics.classification).toBe('resolved');

  const unsupported = deriveOrderedVessel(validProfiles.reversal, 59, 92, 2, 0);
  expect(unsupported.section.exterior.state).toBe('valid');
  expect(unsupported.section.material.state).toBe('unavailable');
  expect(unsupported.section.cavity.state).toBe('unsupported');
  expect(unsupported.section.diagnostics.classification).toBe('unsupported-construction');

  const invalid = deriveOrderedVessel(validProfiles.selfIntersection, 59, 92, 2, 0);
  expect(invalid.section.exterior.state).toBe('invalid');
  expect(invalid.section.material.state).toBe('unavailable');
  expect(invalid.section.cavity.state).toBe('invalid');
  expect(invalid.section.diagnostics.classification).toBe('invalid');
});
test('SVG explicitly inverts y and retains equal heights and reversals', () => {
  const raw = sampleOrderedSvgPath('M 10 56 L 25 56 L 40 59 H46 L56 51 V0');
  expect(normalizeExterior(raw, 'svg', 10)).toEqual(validProfiles.recessed);
  expect(() => sampleOrderedSvgPath('M0 0 A10 10 0 0 0 20 20')).toThrow('Unsupported');
  expect(() => sampleOrderedSvgPath('M0 0 L10')).toThrow('Malformed');
  expect(() => sampleOrderedSvgPath('M0 0 L10 10 M20 20 L30 30')).toThrow('continuous');
});
test('safe recessed cavity clears the underside and excludes the recess from capacity', () => {
  const p = validProfiles.recessed, g = deriveOrderedVessel(p, 59, 92, 2, 0);
  expect(g.status).toBe('valid');
  expect(g.innerProfile[0]).toEqual({ x: 0, y: 5 });
  expect(g.latheProfile.slice(0, p.length)).toEqual(p);
  const capacity = getCustomProfileCapacityMl(p, 59, 92, 2, 0, kind);
  expect(capacity).toBeGreaterThan(250);
  expect(capacity).toBeLessThan(Math.PI * 44 * 44 * 54 / 1000);
  expect(getCustomProfileFillLine(p, 59, 92, 2, 90, 0, kind).y).toBeGreaterThan(5);
});
test('unsupported interior keeps the exterior and reports unavailable measurements', () => {
  const p = validProfiles.reversal, g = deriveOrderedVessel(p, 59, 92, 2, 0);
  expect(g.status).toBe('unsupported-interior');
  expect(g.latheProfile).toEqual(p);
  expect(g.innerProfile).toEqual([]);
  expect(getCustomProfileCapacityMl(p, 59, 92, 2, 0, kind)).toBeNull();
  expect(getCustomProfileFillLine(p, 59, 92, 2, 90, 0, kind)).toBeNull();
  expect(deriveOrderedVessel(validProfiles.recessed, 59, 92, 60, 0).status).toBe('unsupported-interior');
});
test('revolution retains the recess and omits degenerate triangles', () => {
  const p = validProfiles.recessed, g = createOrderedLatheGeometry(p, 16);
  const pos = g.attributes.position, index = g.index.array;
  expect(pos.getY(0)).toBe(3);
  expect(g.boundingBox).toBeNull(); g.computeBoundingBox();
  expect(g.boundingBox.min.y).toBe(0); expect(g.boundingBox.max.y).toBe(59);
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    const u = [pos.getX(b) - pos.getX(a), pos.getY(b) - pos.getY(a), pos.getZ(b) - pos.getZ(a)];
    const v = [pos.getX(c) - pos.getX(a), pos.getY(c) - pos.getY(a), pos.getZ(c) - pos.getZ(a)];
    expect(Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])).toBeGreaterThan(0);
  }
  // Three's existing exterior winding faces radially out and underside down.
  const n = g.attributes.normal;
  expect(n.getY(0)).toBeLessThan(0);
  expect(n.getZ(p.length - 1)).toBeGreaterThan(0);
  g.dispose();
});
test('source identities, handles, dimensions and inactive designs survive edit/save/reopen', () => {
  const points = validProfiles.recessed;
  const editor = createEditorModel(points, null, 59, 92, true, true, kind);
  let state = { ...readProject(defaultProject), height: 59, diameter: 92, rimRadius: 0, thickness: 2, sectionKind: kind, customProfile: points, editableProfile: editor };
  const doc = updateDocument(null, state), id = doc.placements[0].designId;
  doc.designs.other = { ...doc.designs[id], id: 'other' };
  const next = editDocumentDesign(doc, { type: 'set-parameter', designId: id, parameter: 'height', value: 118 });
  expect(next.designs.other).toBe(doc.designs.other);
  expect(next.designs[id].profile).toBe(doc.designs[id].profile);
  state = documentToState(readProject(JSON.parse(JSON.stringify(next))).document);
  const reopened = createEditorModel(state.customProfile, state.editableProfile, state.height, state.diameter, true, true, state.sectionKind);
  expect(reopened.anchors.map(a => a.id)).toEqual(state.editableProfile.anchors.map(a => a.id));
  expect(sampleExteriorEditor(reopened.anchors)[0].y).toBeCloseTo(6, 8);
  expect(reopened.segments).toEqual(state.editableProfile.segments);
});
test('unsupported capacity operations fail without changing the design', () => {
  const state = { ...readProject(defaultProject), height: 59, diameter: 92, rimRadius: 0, sectionKind: kind, customProfile: validProfiles.reversal, editableProfile: null };
  const doc = updateDocument(null, state), id = doc.placements[0].designId, snapshot = JSON.stringify(doc);
  expect(() => editDocumentDesign(doc, { type: 'set-parameter', designId: id, parameter: 'targetUsableVolume', value: 300 })).toThrow('Capacity unavailable');
  expect(JSON.stringify(doc)).toBe(snapshot);
});
test('10,000-point exterior validation and mesh generation retain all points within a practical budget', () => {
  const p = [{ x: 0, y: 3 }, { x: 30, y: 0 }, ...Array.from({ length: 9998 }, (_, i) => ({ x: 46, y: 1 + 58 * i / 9997 }))];
  const start = performance.now();
  expect(validateExterior(p).valid).toBe(true);
  const g = createOrderedLatheGeometry(p, 12);
  expect(g.attributes.position.count).toBe(13 * p.length);
  const elapsed = performance.now() - start;
  console.info(`Ordered 10k validation + revolution: ${elapsed.toFixed(1)} ms`);
  expect(elapsed).toBeLessThan(2000);
  g.dispose();
});

test('dense complete source document validation/reopen timing', () => {
  const points = [{ x: 0, y: 0 }, ...Array.from({ length: 9999 }, (_, i) => ({ x: 40, y: 100 * i / 9998 }))];
  const state = {
    ...readProject(defaultProject), height: 100, diameter: 80, rimRadius: 0, sectionKind: kind, customProfile: points,
    editableProfile: createEditorModel(points, null, 100, 80, true, true, kind)
  };
  const doc = updateDocument(null, state);
  const start = performance.now();
  const reopened = readProject(JSON.parse(JSON.stringify(doc)));
  const elapsed = performance.now() - start;
  expect(reopened.customProfile).toHaveLength(10000);
  console.info(`Ordered 10k document reopen: ${elapsed.toFixed(1)} ms`);
  expect(elapsed).toBeLessThan(1000);
});

test('curved recessed source retains handles; conservative floor is explicitly not a contour offset', () => {
  const original = JSON.stringify(curvedRecessEditor);
  const points = sampleExteriorEditor(curvedRecessEditor.anchors);
  const geometry = deriveOrderedVessel(points, 59, 92, 2, 0);
  expect(geometry.outerProfile[0].y).toBeCloseTo(3, 8);
  expect(geometry.status).toBe('valid');
  expect(geometry.innerProfile[0].y).toBeCloseTo(5, 8);
  expect(geometry.innerProfile[1].y).toBeCloseTo(5, 8);
  const state = { ...readProject(defaultProject), height: 59, diameter: 92, rimRadius: 0, sectionKind: kind, customProfile: points, editableProfile: curvedRecessEditor };
  const loaded = readProject(JSON.parse(JSON.stringify(updateDocument(null, state))));
  expect(loaded.editableProfile.anchors.map(({ id, ...a }) => a)).toEqual(curvedRecessEditor.anchors);
  expect(JSON.stringify(curvedRecessEditor)).toBe(original);
});
test('a rim below the highest point is a valid exterior with an explicitly unsupported cavity', () => {
  const p = validProfiles.rimBelowHighest, b = exteriorBounds(p), g = deriveOrderedVessel(p, b.height, b.diameter, 2, 0);
  expect(g.validation.valid).toBe(true); expect(g.status).toBe('unsupported-interior');
  expect(g.outerProfile).toEqual(p);
  expect(g.outerProfile.at(-1).y).toBeLessThan(b.height);
});

test.each([
  source => { source.sectionKind = 'unknown-exterior'; },
  source => { source.editor.anchors[0].c2.x = -50; },
  source => { delete source.editor.sectionKind; }
])('malformed complete source is rejected before replacing a document %#', mutate => {
  const points = sampleExteriorEditor(curvedRecessEditor.anchors);
  const doc = updateDocument(null, { ...readProject(defaultProject), height: 59, diameter: 92, rimRadius: 0, sectionKind: kind, customProfile: points, editableProfile: curvedRecessEditor });
  mutate(doc.designs[doc.placements[0].designId].profile);
  const snapshot = JSON.stringify(doc);
  expect(() => readProject(doc)).toThrow();
  expect(JSON.stringify(doc)).toBe(snapshot);
});
