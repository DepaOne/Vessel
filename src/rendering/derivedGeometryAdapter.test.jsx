import React from 'react';
import { render, screen } from '@testing-library/react';
import * as THREE from 'three';
import { boundaryTraversal, prepareDerivedGeometry } from './derivedGeometryAdapter';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { immutableGeometrySnapshot } from '../domain/geometryOwnership';
import ContainerSVG, { buildSideProfilePath } from '../components/ContainerSVG';
import * as defaultProfile from '../utils/defaultCupProfile';
import * as customProfile from '../utils/customProfileCapacity';

const design = { id: 'cylinder', profile: { kind: 'sampled', sectionKind: 'complete-exterior', points: [{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 60 }] },
  dimensions: { height: 60, diameter: 64, thickness: 3, rimRadius: 0, fillLevel: 90 } };
const result = () => immutableGeometrySnapshot(deriveDesignGeometry(design));
const exteriorOnly = () => immutableGeometrySnapshot(deriveDesignGeometry({ ...design, dimensions: { ...design.dimensions, rimRadius: 1 } }));

test('material traversal follows explicit indices, not vertex array order; preserves closure and input', () => {
  const material = result();
  const b = material.material.boundary, before = JSON.stringify(material);
  const permuted = { ...b, vertices: b.vertices.slice().reverse(), edges: b.edges.map(e => ({ ...e, from: b.vertices.length - 1 - e.from, to: b.vertices.length - 1 - e.to })) };
  expect(boundaryTraversal(permuted)).toEqual([...b.vertices, b.vertices[0]]);
  expect(prepareDerivedGeometry(material)).toMatchObject({ available: true, closed: true, ordered: true, measurements: { height: 60, diameter: 64 }, fillLine: null });
  expect(JSON.stringify(material)).toBe(before);
});

test('open traversal never invents a closure; reversed traversal remains reversed', () => {
  const vertices = [{ x: 10, y: 0 }, { x: 12, y: 20 }, { x: 9, y: 15 }];
  const b = { closed: false, vertices, edges: [{ from: 2, to: 1 }, { from: 1, to: 0 }] };
  expect(boundaryTraversal(b)).toEqual(vertices.slice().reverse());
  const mesh = createOrderedLatheGeometry(b, 12);
  expect(mesh.parameters.points).toHaveLength(3);
  expect(buildSideProfilePath(vertices, 0, 0, 1, false)).not.toMatch(/Z$/);
  mesh.dispose();
});

test.each([
  { closed: true, vertices: [{ x: 1, y: 0 }, { x: 2, y: 1 }], edges: [{ from: 0, to: 1 }] },
  { closed: false, vertices: [{ x: 1, y: 0 }, { x: 2, y: 1 }], edges: [{ from: 0, to: 1 }, { from: 0, to: 1 }] },
  { closed: false, vertices: [{ x: 1, y: 0 }, { x: 2, y: 1 }], edges: [{ from: 0, to: 5 }] },
  { closed: false, vertices: [{ x: -1, y: 0 }, { x: 2, y: 1 }], edges: [{ from: 0, to: 1 }] }
])('rejects malformed connectivity rather than repairing it: %p', boundary => {
  expect(() => boundaryTraversal(boundary)).toThrow();
});

test('lathe respects rim annulus and axis closure without filling the opening or emitting collapsed pole triangles', () => {
  const b = result().material.boundary, mesh = createOrderedLatheGeometry(b, 16);
  const positions = mesh.attributes.position, indices = mesh.index.array;
  expect(mesh.parameters.points).toHaveLength(b.vertices.length + 1);
  expect(indices.length / 3).toBe(16 * 8);
  const a = new THREE.Vector3(), c = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < indices.length; i += 3) {
    a.fromBufferAttribute(positions, indices[i]); c.fromBufferAttribute(positions, indices[i + 1]); d.fromBufferAttribute(positions, indices[i + 2]);
    expect(c.clone().sub(a).cross(d.clone().sub(a)).lengthSq()).toBeGreaterThan(0);
  }
  const rimPoints = mesh.parameters.points.filter(p => p.y === 60);
  expect(rimPoints.map(p => p.x)).toEqual([32, 29]);
  mesh.dispose();
});

test('valid current exterior stays open when material is unavailable; invalid input has no default substitute', () => {
  const d = prepareDerivedGeometry(exteriorOnly());
  expect(d).toMatchObject({ available: true, kind: 'exterior', closed: false, fillLine: null });
  expect(d.points).toEqual(design.profile.points);
  expect(prepareDerivedGeometry(null).available).toBe(false);
  const b = result();
  expect(prepareDerivedGeometry({ ...b, material: { ...b.material, boundary: { ...b.material.boundary, closed: false } } }).available).toBe(false);
});

test('drawable framing uses material extent while labels use authored height', () => {
  const flare = deriveDesignGeometry({ ...design, profile: { ...design.profile, points: [{ x: 0, y: 0 }, { x: 20, y: 0 }, { x: 32, y: 60 }] } });
  const adapted = prepareDerivedGeometry(flare);
  expect(adapted.kind).toBe('material');
  expect(adapted.frame.height).toBeGreaterThan(adapted.measurements.height);
  expect(adapted.measurements.height).toBe(60);
});

test('SVG consumes unified data without reconstructing physical geometry or ordered fill', () => {
  const geometry = result(), ext = exteriorOnly();
  const defaults = jest.spyOn(defaultProfile, 'createDefaultCupProfile');
  const custom = jest.spyOn(customProfile, 'getCustomProfileInterior');
  const props = { height: 999, diameter: 999, strokeWidth: 3, strokeColor: '#363636', showDimensions: true, showFillLine: true, fillLine: { y: 30, radius: 29 } };
  const view = render(<ContainerSVG {...props} derivedGeometry={geometry} />);
  expect(screen.getByRole('img', { name: /Overall height 60.0/ })).toBeInTheDocument();
  const svg = screen.getByRole('img', { name: 'Side profile of vessel' });
  // SVG path topology is the adapter's output contract, not a screenshot assertion.
  // eslint-disable-next-line testing-library/no-node-access
  expect(svg.querySelector('path').getAttribute('d')).toMatch(/Z$/);
  // eslint-disable-next-line testing-library/no-node-access
  expect(svg.querySelector('line')).toBeNull();
  view.rerender(<ContainerSVG {...props} derivedGeometry={ext} />);
  // eslint-disable-next-line testing-library/no-node-access
  expect(svg.querySelector('path').getAttribute('d')).not.toMatch(/Z$/);
  view.rerender(<ContainerSVG {...props} derivedGeometry={null} />);
  // eslint-disable-next-line testing-library/no-node-access
  expect(svg.querySelector('path').getAttribute('d')).toBe('');
  expect(defaults).not.toHaveBeenCalled(); expect(custom).not.toHaveBeenCalled();
  defaults.mockRestore(); custom.mockRestore();
});

test('default and legacy derived interpretations remain explicit', () => {
  for (const profile of [{ kind: 'default' }, { ...design.profile, sectionKind: undefined }]) {
    const geometry = deriveDesignGeometry({ ...design, profile });
    const adapted = prepareDerivedGeometry(geometry);
    expect(adapted).toMatchObject({ available: true, ordered: false, kind: 'legacy-material' });
    expect(adapted.points).toBe(geometry.material.profile);
  }
});

test('legacy unified drawing retains an explicitly supplied fill line without deriving it', () => {
  const legacy = deriveDesignGeometry({ ...design, profile: { kind: 'default' } });
  render(<ContainerSVG height={60} diameter={64} strokeWidth={3} derivedGeometry={legacy} showFillLine fillLine={{ y: 30, radius: 29 }} />);
  // eslint-disable-next-line testing-library/no-node-access
  expect(screen.getByRole('img', { name: 'Side profile of vessel' }).querySelector('line')).not.toBeNull();
});
