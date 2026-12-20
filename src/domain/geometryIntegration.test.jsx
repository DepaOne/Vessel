/** @jest-environment node */
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { deriveDesignGeometry as derive } from './deriveDesignGeometry';
import { selectWorkingVolume } from './geometrySelectors';
import { prepareDerivedGeometry } from '../rendering/derivedGeometryAdapter';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import ContainerSVG from '../components/ContainerSVG';
import { underside, inward, sampleDesign, editableDesign, smoothWaist, signedVolumeMl } from '../testFixtures/ordered/integrationProfiles';

// 3a recorded brim to 0.001 mL. Check full precision independently on the classified polygon.
test.each([
  // name, exterior, opening radius, spill, brim, non-degenerate triangles at 64 sectors
  ['straight flat', underside(0), 29, 60, 150.599, 512],
  ['straight recess', underside(6), 29, 60, 144.185, 512],
  ['straight projection', underside(-6), 29, 66, 156.735, 512],
  ['waisted flat', underside(0, true), 29, 60, 131.311, 1280],
  ['waisted recess', underside(6, true), 29, 60, 124.898, 1280],
  ['waisted projection', underside(-6, true), 29, 66, 137.448, 1280],
  ['flat ascent', inward(0, 8), 20, 68, 161.963, 768],
  ['flat horizontal', inward(0, 0), 20, 60, 146.442, 768],
  ['flat descent', inward(0, -8), 32, 60, 146.556, 768],
  ['recess ascent', inward(3, 8), 20, 68, 158.790, 768],
  ['recess horizontal', inward(3, 0), 20, 60, 143.270, 768],
  ['recess descent', inward(3, -8), 32, 60, 143.384, 768]
])('%s preserves the authored contour through material, spill, capacity and display', (_, points, radius, spill, brim, triangles) => {
  const result = derive(sampleDesign(points));
  const { exterior, material, cavity, capacity, diagnostics } = result;
  expect(exterior).toMatchObject({ status: 'valid', profile: points });
  expect(exterior.measurements.absolute.terminalEndpointY).toBe(points.at(-1).y);
  expect(diagnostics.material.rawOffset).toMatchObject({ status: 'generated', diagnostics: [] });
  expect(diagnostics.material.clearance.minimumDistance).toBeCloseTo(3, 10);
  expect(material.status).toBe('supported');
  const { vertices, edges } = material.boundary;
  const n = points.length - 1;
  expect(edges.map(e => e.role)).toEqual([
    ...Array(n).fill('exterior'), 'rim-closure', ...Array(n).fill('interior'), 'axis-closure'
  ]);
  // The cap is normal to the terminal segment, even when it returns below the crest.
  const lip = points[n], innerLip = vertices[edges[n].to];
  const dx = lip.x - points[n - 1].x, dy = lip.y - points[n - 1].y;
  expect(innerLip.x).toBeCloseTo(lip.x - 3 * dy / Math.hypot(dx, dy), 10);
  expect(innerLip.y).toBeCloseTo(lip.y + 3 * dx / Math.hypot(dx, dy), 10);
  const editable = editableDesign(points);
  const fromEditor = derive(editable);
  expect(fromEditor.material.boundary.vertices).toEqual(vertices);
  expect(fromEditor.material.boundary.edges.slice(0, n).map(e => e.authoredSource.sourceSegmentId))
    .toEqual(editable.profile.editor.segments.map(s => s.id));
  expect(cavity.status).toBe('resolved');
  expect(result.opening).toMatchObject({ status: 'resolved', geometry: { radius } });
  expect(result.spill).toMatchObject({ status: 'resolved', height: spill });
  expect(capacity).toMatchObject({ status: 'resolved', usableMl: null });
  expect(capacity.brimMl).toBeCloseTo(brim, 3);
  expect(capacity.brimMl).toBeCloseTo(signedVolumeMl(cavity.boundary), 8);
  expect(fromEditor.capacity).toEqual(capacity);
  expect(selectWorkingVolume(result, 90).targetWorkingMl).toBeCloseTo(capacity.brimMl * 0.9, 10);

  const adapted = prepareDerivedGeometry(result);
  expect(adapted).toMatchObject({ available: true, closed: true, fillLine: null });
  const mesh = createOrderedLatheGeometry(adapted.boundary, 64);
  expect(mesh.attributes.position.array.every(Number.isFinite)).toBe(true);
  expect(mesh.index.count / 3).toBe(triangles);
  mesh.dispose();
  const view = renderToStaticMarkup(<ContainerSVG derivedGeometry={result} />);
  expect(view.match(/<path d="M [^"]+ Z"/g)).toHaveLength(2);
  expect(view).toContain('scale(-1 1)');
});

test.each([[0, 131.305], [6, 124.892], [-6, 137.441]])('smooth waist with a straight lead-in, axis z=%s', (z, brim) => {
  const design = smoothWaist(z), before = JSON.stringify(design);
  const result = derive(design);
  expect(result.capacity.brimMl).toBeCloseTo(brim, 3);
  expect(JSON.stringify(design)).toBe(before);
});

test.each([-1, 1])('near-level crest ambiguity with sign %s preserves the material', sign => {
  const resolved = derive(sampleDesign(inward(0, sign * 1e-6)));
  expect(resolved.opening.geometry.radius).toBe(sign < 0 ? 32 : 20);
  const ambiguous = derive(sampleDesign(inward(0, sign * 1e-9)));
  expect(ambiguous.cavity).toMatchObject({ status: 'ambiguous', reason: 'near-level-crest' });
  expect(ambiguous.spill.height).toBeNull();
  expect(ambiguous.capacity.brimMl).toBeNull();
  expect(prepareDerivedGeometry(ambiguous)).toMatchObject({ kind: 'material', closed: true });
});

test('the shoulder miter limit still gates a steep inward return', () => {
  expect(derive(sampleDesign(inward(0, -21.6887))).capacity.status).toBe('resolved');
  const points = inward(0, -21.6888), failed = derive(sampleDesign(points));
  expect(failed.diagnostics.material.rawOffset.diagnostics[0].code).toBe('miter-limit-exceeded');
  expect(failed.material.status).toBe('unsupported');
  expect(prepareDerivedGeometry(failed)).toMatchObject({ kind: 'exterior', closed: false, points });
  expect(selectWorkingVolume(failed, 90)).toMatchObject({ brimMl: null, targetWorkingMl: null, usableMl: null });
});
