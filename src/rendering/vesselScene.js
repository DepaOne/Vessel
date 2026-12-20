import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { configureVesselCamera, setVesselCameraView } from '../utils/cameraView';

// One scene/camera/control/observer/animation lifetime per mounted viewport.
// Presentations own their meshes/materials/composers, not the camera or controls.
export function createVesselScene(mount, onFrame, onDrawError) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, Math.max(1, mount.clientWidth) / Math.max(1, mount.clientHeight), .1, 1000);
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(mount.clientWidth, mount.clientHeight);
  mount.appendChild(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = .25;
  controls.enablePan = false;
  controls.minPolarAngle = .001;
  controls.touches.TWO = THREE.TOUCH.DOLLY_ROTATE;
  scene.add(new THREE.AmbientLight(0xffffff, .5));
  const light = new THREE.DirectionalLight(0xffffff, 1);
  scene.add(light);
  let framing = null, configuration = null, presentation = null, raf = 0, disposed = false;
  const savedView = () => framing && ({ offset: camera.position.clone().sub(controls.target).toArray(),
    fitDistance: framing.distance, zoom: configuration.zoom, dimensions: { height: configuration.height, diameter: configuration.diameter } });
  const runtime = {
    scene, camera, renderer, controls,
    setFraming(next) {
      if (configuration && Object.keys(next).every(key => next[key] === configuration[key])) return;
      const saved = savedView();
      configuration = next;
      controls.maxPolarAngle = next.ordered ? Math.PI - .001 : Math.PI / 2;
      framing = configureVesselCamera(camera, controls, { ...next, savedView: saved, preserveVisualScale: true });
      light.position.set(0, next.height, Math.max(next.height, next.diameter));
    },
    setPresentation(next) {
      if (presentation === next) return;
      if (presentation) { scene.remove(presentation.group); presentation.dispose(); }
      presentation = next;
      if (next) scene.add(next.group);
    },
    clearPresentation(previous) { if (presentation === previous) runtime.setPresentation(null); },
    setView(view) { if (framing) setVesselCameraView(camera, controls, framing, view); },
    dispose() {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      runtime.setPresentation(null);
      controls.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    }
  };
  const resize = () => {
    if (disposed) return;
    const width = mount.clientWidth, height = mount.clientHeight;
    if (!width || !height) return;
    const saved = savedView();
    camera.aspect = width / height;
    if (configuration) framing = configureVesselCamera(camera, controls, { ...configuration, savedView: saved });
    else camera.updateProjectionMatrix();
    renderer.setSize(width, height);
    presentation?.composer?.setSize(width, height);
  };
  const observer = new ResizeObserver(resize);
  observer.observe(mount);
  const animate = () => {
    if (disposed) return;
    raf = requestAnimationFrame(animate);
    controls.update();
    onFrame(camera, presentation);
    try {
      if (presentation?.composer) presentation.composer.render();
      else renderer.render(scene, camera);
    } catch (error) {
      if (!onDrawError) throw error;
      scene.overrideMaterial = null;
      renderer.setRenderTarget?.(null);
      runtime.setPresentation(null);
      onDrawError(error);
    }
  };
  animate();
  return runtime;
}

export function disposePresentation(group, geometries, composer) {
  const disposedGeometries = new Set(geometries), materials = new Set();
  group.traverse(object => {
    if (object.geometry) disposedGeometries.add(object.geometry);
    (Array.isArray(object.material) ? object.material : [object.material]).forEach(material => { if (material) materials.add(material); });
  });
  disposedGeometries.forEach(geometry => geometry.dispose());
  materials.forEach(material => material.dispose());
  composer?.passes.forEach(pass => pass.dispose?.());
  composer?.dispose();
}
