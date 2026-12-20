/** @jest-environment node */
import { BufferGeometry, EdgesGeometry, Float32BufferAttribute, LatheGeometry } from 'three';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import { applyRoughness } from './displayTreatments';
import { indexedEdges } from './latheEdges';

function parity(mesh) {
  for (const threshold of [1, 18]) {
    const reference = new EdgesGeometry(mesh, threshold);
    const compact = indexedEdges(mesh, threshold);
    const exact = reference.attributes.position.array;
    expect(Buffer.from(compact.buffer).equals(Buffer.from(exact.buffer))).toBe(true);
    reference.dispose();
  }
  mesh.dispose();
}

function triangles(positions, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions.flat(), 3));
  geometry.setIndex(indices);
  return geometry;
}

test.each([1, 18])('threshold %s degrees preserves the same comparison around a near tie', degrees => {
  for (const delta of [-1e-5, -1e-10, 0, 1e-10, 1e-5]) {
    const angle = Math.PI * (degrees + delta) / 180;
    parity(triangles([[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, -Math.cos(angle), Math.sin(angle)]],
      [0, 1, 2, 1, 0, 3]));
  }
});

test('coincidence, repeats, reversed winding and matched slots preserve stock output order', () => {
  const positions = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 0, 1], [1, 0, 1], [2, 0, 0]];
  parity(triangles(positions, [0,1,2, 0,1,2, 1,0,3, 1,0,4, 0,1,2, 0,1,4, 2,1,0, 0,0,0, 0,1,5, 0,5,3]));
});

test('float triplets weld exactly on either side of decimal rounding boundaries', () => {
  for (const v of [-1.00005, -.00005, 0, .00005, 1.00005]) {
    for (const delta of [-1e-7, -1e-11, 0, 1e-11, 1e-7]) {
      parity(triangles([[v, 0, 0], [1, 2, 3], [1, -2, 3], [v + delta, 0, -0], [2, 2, 1]],
        [0, 1, 2, 1, 3, 4, 3, 0, 1]));
    }
  }
});

const points = [[0, 3], [15, 0], [15, 0], [15, 9], [10, 7], [11, 6], [13, 6], [13, 2], [0, 5], [0, 3]];
test.each([1e-10, .001, 1, 1e9, 1e28])('lathe seams, creases, poles and noise agree at scale %s', scale => {
  for (const sectors of [12, 17, 64]) {
    for (const displacement of [0, .1]) {
      const path = points.map(([x, y]) => ({ x: scale * x, y: scale * y }));
      const mesh = displacement ? createOrderedLatheGeometry(path, sectors) : new LatheGeometry(path, sectors);
      mesh.translate(0, -4.5 * scale, 0);
      applyRoughness(mesh, displacement);
      parity(mesh);
    }
  }
});
