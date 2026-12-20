import * as THREE from 'three';

// Dimension values remain in millimetres; only their placement is projected to screen pixels.
export function getDimensionLayout(camera, bounds, height, diameter, widestY, width, viewportHeight, centerY = 0) {
  if (!width || !viewportHeight || !bounds) return null;
  const project = point => {
    const p = point.clone().project(camera);
    return { x: (p.x + 1) * width / 2, y: (1 - p.y) * viewportHeight / 2, z: p.z };
  };
  const corners = [];
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) corners.push(project(new THREE.Vector3(x, y, z)));
    }
  }
  if (corners.some(p => !Number.isFinite(p.x + p.y) || p.z < -1 || p.z > 1)) return null;
  const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
  right.y = 0;
  right.normalize().multiplyScalar(diameter / 2);
  const top = project(new THREE.Vector3(right.x, centerY + height / 2, right.z));
  const bottom = project(new THREE.Vector3(right.x, centerY - height / 2, right.z));
  const leftEdge = project(new THREE.Vector3(-right.x, widestY, -right.z));
  const rightEdge = project(new THREE.Vector3(right.x, widestY, right.z));
  const heightX = Math.max(...corners.map(p => p.x)) + 26;
  const diameterY = Math.max(...corners.map(p => p.y)) + 28;
  const midY = (top.y + bottom.y) / 2;
  const midX = (leftEdge.x + rightEdge.x) / 2;
  return {
    height: Math.abs(top.y - bottom.y) >= 32 && heightX < width - 28 && top.y > 12 && bottom.y < viewportHeight - 12 ? {
      path: `M${top.x + 7},${top.y} H${heightX + 5} M${bottom.x + 7},${bottom.y} H${heightX + 5} M${heightX},${top.y} V${bottom.y} M${heightX - 3},${top.y + 3} l6,-6 M${heightX - 3},${bottom.y + 3} l6,-6`,
      x: heightX + 12, y: midY
    } : null,
    diameter: rightEdge.x - leftEdge.x >= 48 && leftEdge.x > 12 && rightEdge.x < width - 12 && diameterY < viewportHeight - 60 ? {
      path: `M${leftEdge.x},${leftEdge.y + 7} V${diameterY + 5} M${rightEdge.x},${rightEdge.y + 7} V${diameterY + 5} M${leftEdge.x},${diameterY} H${rightEdge.x} M${leftEdge.x - 3},${diameterY + 3} l6,-6 M${rightEdge.x - 3},${diameterY + 3} l6,-6`,
      x: midX, y: diameterY + 16
    } : null
  };
}
