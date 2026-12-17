import * as THREE from 'three';
import { getDimensionLayout } from './dimensionLayout';

const bounds = new THREE.Box3(new THREE.Vector3(-40, -50, -40), new THREE.Vector3(40, 50, 40));
function cameraAt(x, y, z, width = 800, height = 600) {
  const camera = new THREE.PerspectiveCamera(50, width / height, 0.1, 5000);
  camera.position.set(x, y, z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  return camera;
}

test('places overall measurements outside the vessel and follows an orbit', () => {
  for (const position of [[0, 60, 400], [300, 100, 300], [-300, 100, -300]]) {
    const camera = cameraAt(...position);
    const layout = getDimensionLayout(camera, bounds, 100, 80, 0, 800, 600);
    expect(layout.height).not.toBeNull();
    expect(layout.diameter).not.toBeNull();
    expect(layout.height.x).toBeGreaterThan(400);
    expect(layout.diameter.y).toBeGreaterThan(300);
    expect(layout.diameter.x).toBeCloseTo(400);
    expect(layout.height.path).not.toMatch(/NaN|Infinity/);
  }
});

test('top view omits the foreshortened height and retains the diameter', () => {
  const layout = getDimensionLayout(cameraAt(0, 400, 0.4), bounds, 100, 80, 0, 800, 600);
  expect(layout.height).toBeNull();
  expect(layout.diameter).not.toBeNull();
});

test('hides annotations instead of drawing offscreen when zoomed too close', () => {
  const layout = getDimensionLayout(cameraAt(0, 0, 70), bounds, 100, 80, 0, 800, 600);
  expect(layout.height).toBeNull();
  expect(layout.diameter).toBeNull();
  expect(getDimensionLayout(cameraAt(0, 0, 400), bounds, 100, 80, 0, 0, 0)).toBeNull();
});
