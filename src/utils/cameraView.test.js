import * as THREE from 'three';
import { configureVesselCamera, getCameraFraming, setVesselCameraView } from './cameraView';

function setup(aspect = 1) {
  return {
    camera: new THREE.PerspectiveCamera(50, aspect, 0.1, 1000),
    controls: { target: new THREE.Vector3(), enableDamping: true, update: jest.fn() }
  };
}

test('the centred vessel projects to the middle of the view, including tall vessels', () => {
  for (const height of [100, 1000]) {
    const { camera, controls } = setup(0.6);
    const framing = configureVesselCamera(camera, controls, { height, diameter: 100 });
    setVesselCameraView(camera, controls, framing, 'front');
    camera.updateMatrixWorld();
    const centre = new THREE.Vector3(0, 0, 0).project(camera);
    expect(centre.x).toBeCloseTo(0);
    expect(centre.y).toBeCloseTo(0);
    expect(controls.target.toArray()).toEqual([0, 0, 0]);
    const top = new THREE.Vector3(0, height / 2, 0).project(camera);
    const bottom = new THREE.Vector3(0, -height / 2, 0).project(camera);
    expect(top.y).toBeCloseTo(-bottom.y);
    expect(Math.abs(top.y)).toBeLessThan(1);
    expect(camera.far).toBeGreaterThan(camera.position.length() + height);
  }
});

test('narrow panes fit the vessel width and resizing preserves the orbit and relative zoom', () => {
  expect(getCameraFraming(100, 200, 0.25).distance).toBeGreaterThan(getCameraFraming(100, 200, 2).distance);
  const { camera, controls } = setup(2);
  const framing = configureVesselCamera(camera, controls, { height: 100, diameter: 200 });
  const direction = new THREE.Vector3(1, 0.5, 1).normalize();
  camera.position.copy(direction.clone().multiplyScalar(framing.distance * 0.8));
  const savedView = { offset: camera.position.toArray(), fitDistance: framing.distance, zoom: 1 };
  camera.aspect = 0.25;
  const resized = configureVesselCamera(camera, controls, { height: 200, diameter: 300, savedView });
  expect(camera.position.length() / resized.distance).toBeCloseTo(0.8);
  expect(camera.position.clone().normalize().distanceTo(direction)).toBeLessThan(0.00001);
  expect(controls.target.toArray()).toEqual([0, 0, 0]);
});

test('dimensional growth preserves visual scale inside the fit threshold', () => {
  const { camera, controls } = setup(2);
  const oldFraming = configureVesselCamera(camera, controls, { height: 100, diameter: 100 });
  camera.position.copy(new THREE.Vector3(0, 0, oldFraming.distance).multiplyScalar(0.8));
  const savedView = {
    offset: camera.position.toArray(),
    fitDistance: oldFraming.distance,
    zoom: 1,
    dimensions: { height: 100, diameter: 100 }
  };
  const savedLength = camera.position.length();

  configureVesselCamera(camera, controls, {
    height: 110,
    diameter: 110,
    zoom: 1,
    savedView,
    preserveVisualScale: true
  });

  expect(camera.position.length()).toBeCloseTo(savedLength, 5);
});

test('dimensional growth reframes after crossing the fit threshold', () => {
  const { camera, controls } = setup(2);
  const oldFraming = configureVesselCamera(camera, controls, { height: 100, diameter: 100 });
  camera.position.copy(new THREE.Vector3(0, 0, oldFraming.distance * 0.8));
  const savedView = {
    offset: camera.position.toArray(),
    fitDistance: oldFraming.distance,
    zoom: 1,
    dimensions: { height: 100, diameter: 100 }
  };

  configureVesselCamera(camera, controls, {
    height: 1000,
    diameter: 1000,
    zoom: 1,
    savedView,
    preserveVisualScale: true
  });

  expect(camera.position.length()).toBeGreaterThan(savedView.offset.length);
});

test('manual zoom still changes camera distance when dimensions are unchanged', () => {
  const { camera, controls } = setup(2);
  const framing = configureVesselCamera(camera, controls, { height: 100, diameter: 100 });
  const savedView = {
    offset: camera.position.toArray(),
    fitDistance: framing.distance,
    zoom: 1,
    dimensions: { height: 100, diameter: 100 }
  };

  configureVesselCamera(camera, controls, {
    height: 100,
    diameter: 100,
    zoom: 2,
    savedView,
    preserveVisualScale: true
  });

  expect(camera.position.length()).toBeCloseTo(framing.distance / 2, 5);
});

test('shrinking dimensions preserves the current camera scale', () => {
  const { camera, controls } = setup(2);
  const oldFraming = configureVesselCamera(camera, controls, { height: 100, diameter: 100 });
  camera.position.copy(new THREE.Vector3(1, 0.4, 1).normalize().multiplyScalar(oldFraming.distance * 0.8));
  const savedView = {
    offset: camera.position.toArray(),
    fitDistance: oldFraming.distance,
    zoom: 1,
    dimensions: { height: 100, diameter: 100 }
  };
  const oldOffset = savedView.offset.slice();

  configureVesselCamera(camera, controls, {
    height: 50,
    diameter: 50,
    zoom: 1,
    savedView,
    preserveVisualScale: true
  });

  expect(camera.position.toArray()).toEqual(oldOffset);
});

test('presets and Fit recover a displaced target while preserving upright orientation', () => {
  const { camera, controls } = setup();
  const framing = configureVesselCamera(camera, controls, { height: 100, diameter: 100 });
  for (const view of ['front', 'default', 'top', 'fit']) {
    controls.target.set(20, -100, 40);
    setVesselCameraView(camera, controls, framing, view);
    expect(controls.target.toArray()).toEqual([0, 0, 0]);
    expect(camera.up.toArray()).toEqual([0, 1, 0]);
    expect(camera.position.length()).toBeCloseTo(framing.distance);
    expect(controls.enableDamping).toBe(true);
  }
  setVesselCameraView(camera, controls, framing, 'front');
  expect(camera.position.x).toBe(0);
  expect(camera.position.y).toBe(0);
});

test('draft preview preserves an orbited underside camera through geometry growth', () => {
  const camera = new THREE.PerspectiveCamera(50, 1, .1, 1000);
  const controls = { target: new THREE.Vector3() };
  const savedView = { offset: [40, -80, 150], fitDistance: 300, zoom: 1, dimensions: { height: 59, diameter: 92 } };
  configureVesselCamera(camera, controls, { height: 300, diameter: 500, zoom: 1, savedView, preserveDraftView: true });
  expect(camera.position.toArray()).toEqual(savedView.offset);
  expect(controls.target.toArray()).toEqual([0, 0, 0]);
});
