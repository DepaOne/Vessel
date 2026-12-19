import * as THREE from 'three';

// Match the reference: a shallow view into the rim with generous surrounding space.
const defaultElevation = THREE.MathUtils.degToRad(12);
const naturalViewDirection = () => new THREE.Vector3(0, Math.sin(defaultElevation), Math.cos(defaultElevation));

// The lathed vessel is translated so its centre is the world origin.
// Fit its bounding sphere using the narrower field of view, including split panes.
export function getMinimumFitDistance(height, diameter, aspect, fov = 50) {
  const radius = Math.max(0.1, Math.hypot(height / 2, diameter / 2));
  const verticalHalfAngle = THREE.MathUtils.degToRad(fov / 2);
  const horizontalHalfAngle = Math.atan(Math.tan(verticalHalfAngle) * Math.max(0.01, aspect));
  return radius / Math.sin(Math.min(verticalHalfAngle, horizontalHalfAngle)) * 1.15;
}

export function getCameraFraming(height, diameter, aspect, fov = 50) {
  const radius = Math.max(0.1, Math.hypot(height / 2, diameter / 2));
  const minimumFitDistance = getMinimumFitDistance(height, diameter, aspect, fov);
  // Retain Vessel's original stand-off distance, widening it only for narrow panes.
  const distance = Math.max(Math.max(height, diameter) * 4, minimumFitDistance);
  return { radius, distance };
}

export function configureVesselCamera(camera, controls, { height, diameter, zoom = 1, savedView = null, preserveVisualScale = false, preserveDraftView = false }) {
  const framing = getCameraFraming(height, diameter, camera.aspect, camera.fov);
  const safeZoom = Math.max(0.1, zoom);
  let offset;

  if (savedView && preserveDraftView && savedView.zoom === zoom) {
    offset = new THREE.Vector3(...savedView.offset);
  } else if (savedView && preserveVisualScale && savedView.dimensions && savedView.zoom === zoom) {
    const oldHeight = savedView.dimensions.height;
    const oldDiameter = savedView.dimensions.diameter;
    const oldRadius = Math.max(0.1, Math.hypot(oldHeight / 2, oldDiameter / 2));
    const newRadius = framing.radius;
    const savedOffset = new THREE.Vector3(...savedView.offset);

    if (newRadius > oldRadius) {
      const minimumFitDistance = getMinimumFitDistance(height, diameter, camera.aspect, camera.fov) / safeZoom;
      offset = savedOffset.length() >= minimumFitDistance
        ? savedOffset
        : savedOffset.normalize().multiplyScalar(minimumFitDistance);
    } else {
      offset = savedOffset;
    }
  } else {
    offset = savedView
      ? new THREE.Vector3(...savedView.offset).multiplyScalar(framing.distance / savedView.fitDistance * savedView.zoom / safeZoom)
      : naturalViewDirection().multiplyScalar(framing.distance / safeZoom);
  }
  if (offset.lengthSq() === 0) offset.set(0, 0, framing.distance);
  controls.target.set(0, 0, 0);
  camera.up.set(0, 1, 0);
  controls.minDistance = preserveDraftView && savedView ? Math.min(offset.length(), framing.radius * 1.05) : framing.radius * 1.05;
  controls.maxDistance = preserveDraftView && savedView ? Math.max(offset.length(), framing.distance * 10) : framing.distance * 10;
  offset.setLength(THREE.MathUtils.clamp(offset.length(), controls.minDistance, controls.maxDistance));
  camera.position.copy(offset);
  camera.near = Math.max(0.01, framing.radius / 1000);
  camera.far = Math.max(1000, controls.maxDistance + framing.radius * 2);
  camera.lookAt(controls.target);
  camera.updateProjectionMatrix();
  return framing;
}

export function setVesselCameraView(camera, controls, framing, view) {
  const direction = view === 'front' ? new THREE.Vector3(0, 0, 1)
    : view === 'top' ? new THREE.Vector3(0, 1, 0.001)
      : view === 'default' ? naturalViewDirection()
        : camera.position.clone().sub(controls.target).normalize();
  if (direction.lengthSq() === 0) direction.set(0, 0, 1);
  // Flush pending orbit damping before applying an exact view.
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.target.set(0, 0, 0);
  camera.up.set(0, 1, 0);
  camera.position.copy(direction.normalize().multiplyScalar(framing.distance));
  camera.lookAt(controls.target);
  controls.update();
  controls.enableDamping = damping;
}
