/* global WeakRef */
// Isolated production bundle in a temporary Chrome profile. No timing probe
// uses this instrumentation. Only scalar counts survive the end of a cycle.
// Run from the repository root with
// node -e "require('./scripts/workerExecution/run').main(require.resolve('./scripts/displayExecution/lifetime'),{timeoutMs:600000,args:['--window-size=1024,768']})"
import { BufferGeometry, Material, Scene } from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { createWorkerTransport } from '../../src/execution/workerTransport';
import { displayTransfers } from '../../src/rendering/displayValidation';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { button, check, frame, mount, number, open, project, setControl, ready, select, send, view, waitFor } from './studio';

const live = { workers: 0, observers: 0, contexts: 0, geometries: 0, materials: 0, composers: 0 };
const total = { ...live, displays: 0, transferBytes: 0 };
const peak = { ...live, geometryCount: 0, textureCount: 0, transferBytes: 0 };
const frames = new Set();
const counts = new Map();
const refs = {};
const snapshots = [];
let webgl, cycle = 0;

function weak(kind, value) {
  if (value) (refs[kind] ??= []).push(new WeakRef(value));
}

function retain(name) {
  total[name]++;
  peak[name] = Math.max(peak[name], ++live[name]);
}

function trackBrowser() {
  const request = window.requestAnimationFrame.bind(window);
  const cancel = window.cancelAnimationFrame.bind(window);
  window.requestAnimationFrame = callback => {
    const id = request(time => { frames.delete(id); callback(time); });
    frames.add(id);
    return id;
  };
  window.cancelAnimationFrame = id => { frames.delete(id); cancel(id); };

  const observing = new WeakSet();
  window.ResizeObserver = class extends window.ResizeObserver {
    observe(...args) {
      if (!observing.has(this)) {
        retain('observers');
        observing.add(this);
      }
      return super.observe(...args);
    }
    disconnect() {
      if (observing.delete(this)) live.observers--;
      return super.disconnect();
    }
  };

  // Track the persistent global targets and per-canvas listener pairs.
  // Ignore one-shot browser cleanup callbacks. Match by capture flag.
  const targets = new WeakMap();
  for (const method of ['addEventListener', 'removeEventListener']) {
    const original = EventTarget.prototype[method];
    EventTarget.prototype[method] = function (type, handler, options) {
      const target = this === window ? 'window' : this === document ? 'document' :
        this instanceof HTMLCanvasElement ? 'canvas' : null;
      if (target && handler && !options?.once) {
        const key = [target, type, options === true || !!options?.capture].join('/');
        if (!targets.has(this)) targets.set(this, new Map());
        const events = targets.get(this);
        if (!events.has(key)) events.set(key, new WeakSet());
        const handlers = events.get(key);
        if (method === 'addEventListener' && !handlers.has(handler)) {
          handlers.add(handler);
          counts.set(key, (counts.get(key) || 0) + 1);
        } else if (method === 'removeEventListener' && handlers.delete(handler)) {
          counts.set(key, counts.get(key) - 1);
        }
      }
      return original.call(this, type, handler, options);
    };
  }
}

function trackThree() {
  const renderers = new WeakSet();
  const before = Scene.prototype.onBeforeRender;
  Scene.prototype.onBeforeRender = function (renderer, ...args) {
    if (!renderers.has(renderer)) {
      renderers.add(renderer);
      weak('renderer', renderer);
      weak('canvas', renderer.domElement);
      retain('contexts');
      renderer.domElement.addEventListener('webglcontextlost', () => { live.contexts--; }, { once: true });
      if (!webgl) {
        const gl = renderer.getContext();
        const debug = gl.getExtension('WEBGL_debug_renderer_info');
        webgl = gl.getParameter(debug?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER);
      }
    }
    const { geometries, textures } = renderer.info.memory;
    peak.geometryCount = Math.max(peak.geometryCount, geometries);
    peak.textureCount = Math.max(peak.textureCount, textures);
    return before.call(this, renderer, ...args);
  };
  // Count objects actually used, including postprocessing materials and the
  // shared full-screen geometry on each fresh upload. No strong references.
  function trackUsed(Type, name) {
    const used = new WeakSet();
    const dispose = Type.prototype.dispose;
    Type.prototype.dispose = function () {
      if (used.delete(this)) live[name]--;
      return dispose.call(this);
    };
    return object => {
      if (!used.has(object)) {
        used.add(object);
        retain(name);
      }
    };
  }
  const geometry = trackUsed(BufferGeometry, 'geometries');
  const material = trackUsed(Material, 'materials');
  const composer = trackUsed(EffectComposer, 'composers');
  const render = EffectComposer.prototype.render;
  EffectComposer.prototype.render = function (...args) {
    composer(this);
    return render.call(this, ...args);
  };
  const draw = Material.prototype.onBeforeRender;
  Material.prototype.onBeforeRender = function (...args) {
    material(this);
    geometry(args[3]);
    return draw.call(this, ...args);
  };
}

function transport() {
  const worker = createWorkerTransport({
    sent(message) { weak('profile', message.design?.profile); },
    observe({ type, result }) {
      if (type !== 'reply') return;
      weak('measurements', result.measurements);
      if (!result.payload) return;
      const buffers = displayTransfers(result.payload);
      const size = buffers.reduce((n, buffer) => n + buffer.byteLength, 0);
      buffers.forEach(buffer => weak('buffer', buffer));
      total.displays++;
      total.transferBytes += size;
      peak.transferBytes = Math.max(peak.transferBytes, size);
    }
  });
  retain('workers');
  const dispose = worker.dispose;
  let disposed = false;
  worker.dispose = () => {
    if (!disposed) live.workers--;
    disposed = true;
    dispose();
  };
  return worker;
}
async function exercise() {
  const root = await mount(transport);
  try {
    await open(project(growthDesign(cycle % 2 ? 'recess' : 'waist')));
    const canvas = view().querySelector('canvas');
    check(canvas, 'No first canvas');
    setControl('height', 95);
    await ready();
    check(number('height') === 95, 'Height edit failed');
    select('Solid');
    await ready();
    button('Porcelain 01').click();
    await ready();
    check(!view().querySelector('.preview-stale') &&
      document.querySelector('#porcelain-01').getAttribute('aria-pressed') === 'true', 'Solid lens unavailable');
    select('Technical');
    await ready();
    check(live.composers === 1, 'Expected one technical composer');
    setControl('height', 96);
    await ready();
    check(number('height') === 96 && live.composers === 1, 'Technical replacement failed');
    select('Wireframe');
    await ready();
    check(live.composers === 0 && view().querySelector('canvas') === canvas, 'Mode lifetime changed');

    button('Edit profile').click();
    await waitFor(() => {
      const preview = document.querySelector('.preview-stage');
      return preview?.dataset.revision && preview.dataset.quality === 'full';
    }, 'editor');
    await frame();
    check(document.querySelectorAll('canvas').length === 1, 'Expected one draft canvas');
    button('Cancel').click();
    await ready();
    check(number('height') === 96 && document.querySelectorAll('canvas').length === 1, 'Cancel lost the accepted result');
  } finally {
    root.unmount();
  }
}

async function run() {
  check(window.gc, 'Use the isolated runner with exposed garbage collection');
  trackBrowser();
  trackThree();
  const cycles = window.location.hash === '#smoke' ? 2 : 20;
  for (cycle = 1; cycle <= cycles; cycle++) {
    await exercise();
    await waitFor(() => live.contexts === 0, 'context loss');
    for (let n = 0; n < 2; n++) {
      await frame();
      window.gc();
    }
    await frame();
    const listeners = Object.fromEntries([...counts].filter(([, value]) => value));
    const retained = {};
    for (const key of Object.keys(refs)) {
      refs[key] = refs[key].filter(ref => ref.deref());
      retained[key] = refs[key].length;
    }
    const sample = { cycle, ...live, raf: frames.size, canvases: document.querySelectorAll('canvas').length,
      heap: performance.memory?.usedJSHeapSize, listeners, retained };
    snapshots.push(sample);
  }
  return { webgl, userAgent: navigator.userAgent, total, peak, snapshots };
}

run().then(send, error => send({ error: 'Cycle ' + cycle + ' ' + error.stack + ' ' +
  JSON.stringify({ webgl, total, live, last: snapshots.at(-1) }) }));
