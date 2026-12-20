import { Vector3 } from 'three';

// Shared with Cylinder. The extra meridian at the seam is intentional.
export function finalSectors(pointCount) {
  return Math.max(12, Math.min(64, Math.floor(160000 / pointCount)));
}

// The established display noise depends on the exact order of the translated
// lathe vertices. Only mutate freshly allocated presentation geometry.
export function applyRoughness(geometry, roughness) {
  if (!(roughness > 0)) return;
  const position = geometry.getAttribute('position');
  const vertex = new Vector3();
  for (let i = 0; i < position.count; i++) {
    vertex.fromBufferAttribute(position, i);
    const seed = i * 0.1;
    const noise1 = Math.sin(seed * 12.9898) * 43758.5453;
    const noise2 = Math.sin(seed * 78.233) * 43758.5453;
    const noise3 = Math.sin(seed * 39.346) * 43758.5453;
    vertex.x += vertex.x * ((noise1 - Math.floor(noise1) - 0.5) * roughness);
    vertex.z += vertex.z * ((noise2 - Math.floor(noise2) - 0.5) * roughness);
    vertex.y += (noise3 - Math.floor(noise3) - 0.5) * roughness * 0.5;
    position.setXYZ(i, vertex.x, vertex.y, vertex.z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
}
