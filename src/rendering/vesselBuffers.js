import * as THREE from 'three';
import { insideWeights, meridianLengths } from './solidMesh';

export function dimensionLabel(basis) {
  if (basis === 'authored-exterior') return 'Exterior';
  if (basis === 'nominal') return 'Nominal';
  return '';
}

function surface(positions, { x, y, z, radius }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, y, z), radius);
  return geometry;
}

// Expand one validated span once per mesh. Appearance changes can then
// reuse every buffer, including the final seam and both sides of creases.
export function bindSolid(shape, stride, span, foot, rings = [stride], sectors) {
  const { geometry, frame } = shape;
  const weights = insideWeights(geometry.attributes.position.count, stride, span);
  geometry.setAttribute('wareInside', new THREE.BufferAttribute(weights, 1));
  const position = geometry.attributes.position;
  const section = meridianLengths(position.array, rings, sectors ?? position.count / stride - 1);
  geometry.setAttribute('wareSectionMM', new THREE.BufferAttribute(section, 1));
  shape.solidMeta = { radius: frame.diameter / 2, height: frame.height,
    bottom: geometry.boundingBox.min.y, foot, cavity: span?.cavity ?? 0 };
  return shape;
}

function contactRadius({ profile, exteriorMinY, solidSpan, roughness }) {
  // The full precision section is in construction mm. Its minimum is the
  // certified material datum here, even if the rim overshoots the exterior.
  if (!solidSpan || roughness) return 0;
  let foot = 0;
  for (let i = 0; i < profile.length; i += 2) {
    if (profile[i + 1] === exteriorMinY) foot = Math.max(foot, profile[i]);
  }
  return foot;
}

export function vesselShape(geometry, edges, p) {
  const { min, max } = geometry.boundingBox;
  const frame = { height: max.y - min.y,
    diameter: 2 * Math.max(Math.abs(min.x), Math.abs(max.x), Math.abs(min.z), Math.abs(max.z)) };
  const centerY = p.frame.centerY;
  let dimensions = null;
  if (p.measurements) {
    const { height, diameter } = p.measurements;
    const r = diameter / 2, b = p.exteriorMinY - centerY;
    const bounds = new THREE.Box3(new THREE.Vector3(-r, b, -r), new THREE.Vector3(r, b + height, r));
    dimensions = { bounds, height, diameter, widestY: p.widestY - centerY, centerY: b + height / 2 };
  }
  return { geometry, edges, frame, ordered: p.ordered, exteriorOnly: p.kind === 'exterior', dimensions, centerY,
    shaderScale: p.shaderScale ?? p.measurements, fillLine: p.ordered ? null : p.fillLine };
}

// The host validated the complete packet and transferred exclusive ownership
// to the display. BufferAttribute binds those arrays without copying them.
// Let the presentation dispose the WebGL resources when superseded.
export function bindDisplay(p) {
  const geometry = surface(p.position, p.sphere);
  geometry.setAttribute('normal', new THREE.BufferAttribute(p.normal, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(p.index, 1));
  const { minX, minY, minZ, maxX, maxY, maxZ } = p.bounds;
  geometry.boundingBox = new THREE.Box3(new THREE.Vector3(minX, minY, minZ), new THREE.Vector3(maxX, maxY, maxZ));
  const edges = p.edges ? surface(p.edges, p.edgeSphere) : null;
  const shape = vesselShape(geometry, edges, p);
  return p.mode === 'surface' ? bindSolid(shape, p.meshRings[0], p.solidSpan, contactRadius(p),
    p.roughness ? null : p.meshRings, p.sectors) : shape;
}
