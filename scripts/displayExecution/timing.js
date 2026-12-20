// Instrument the real Studio and worker. No timing observer in the ordinary
// viewport. A visible frame here is the RAF after draw submission, not scanout.
import { createWorkerTransport } from '../../src/execution/workerTransport';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { bowlDesign } from '../../src/testFixtures/ordered/integrationProfiles';
import { mount, open, project, frame, button, check, range, view, ready, send, waitFor } from './studio';
import { now, summary } from '../workerExecution/timing';

const report = { browser: navigator.userAgent, solves: {}, refusals: [], preview: {}, camera: {} };
const smoke = window.location.hash.includes('smoke');
let active, physical = 0, displays = 0, workers = 0;
const pane = () => document.querySelector('.preview-stage') || view();
function transport() {
  workers++;
  return createWorkerTransport({
    sent(data) {
      if (active && data.type === 'execute') {
        if (data.ticket.operation !== 'display') active.post = now();
        else if (!active.received) active.preparationPost = now();
      }
    },
    observe(data) {
      if (data.type !== 'reply') return;
      const display = data.ticket.operation === 'display';
      if (display) displays++;
      else physical++;
      const a = active;
      if (!a || a.received) return;
      if (!data.result.ok) { a.error = data.result.reason; return; }
      if (display) {
        a.received = now();
        a.id = String(data.ticket.requestId);
        a.stats = data.result.stats;
        a.quality = data.ticket.intent.spec.quality;
        a.transfer = a.received + performance.timeOrigin - data.metrics.postedAt;
        a.bytes = Object.values(data.result.payload).reduce((n, x) =>
          n + (ArrayBuffer.isView(x) ? x.byteLength : 0), 0);
      } else {
        a.calculation = data.metrics.workerMs;
        a.verified = now();
      }
    }
  });
}

// Observe the actual drawing context, including the technical composer.
// Keep the first draw of the newly installed revision, not a pending frame.
function noteDraw(canvas) {
  const a = active;
  if (!a?.id || a.draw || !pane().contains(canvas) || pane().dataset.revision !== a.id) return;
  a.draw = now();
  requestAnimationFrame(() => { lastFrame = a.frame = now(); });
}
function trackDraw(name) {
  const original = WebGL2RenderingContext.prototype[name];
  WebGL2RenderingContext.prototype[name] = function(...args) {
    original.apply(this, args);
    if (active?.id && !active.draw) noteDraw(this.canvas);
  };
}

['drawArrays', 'drawElements'].forEach(trackDraw);

const request = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = callback => request(timestamp => {
  const a = active;
  const before = now();
  callback(timestamp);
  if (a && a.draw >= before && !a.render) a.render = now() - before;
});

const observer = new MutationObserver(() => {
  const a = active;
  if (!a?.id || a.commit || pane()?.dataset.revision !== a.id) return;
  a.commit = now();
  a.validation = Number(pane().dataset.validationMs);
  if (pane().querySelector('#container path')) requestAnimationFrame(() => noteDraw(pane()));
});

async function sample(action) {
  const a = active = { start: now() };
  action();
  a.input = now() - a.start;
  await waitFor(() => a.error || a.frame, 'frame ' + JSON.stringify(a));
  active = null;
  if (a.error) return { error: a.error, elapsed: now() - a.start };
  check(a.stats.derivations === 0, 'Repeated physical evaluation for display');
  const installation = a.commit - a.received;
  return {
    main: a.input + (a.preparationPost - a.verified) + installation + a.render,
    render: a.render, acceptance: a.preparationPost - a.verified,
    input: a.input, queue: a.post - a.start, calculation: a.calculation,
    physicalReply: a.verified - a.start, prep: a.stats.displayMs, transfer: Math.max(0, a.transfer),
    validation: a.validation, replyThroughCommit: installation, bytes: a.bytes,
    draw: a.draw - a.start, frame: a.frame - a.start
  };
}

const mouse = (target, name, clientX, clientY) => target.dispatchEvent(new MouseEvent(name,
  { clientX, clientY, bubbles: true, button: 0, buttons: name === 'mouseup' ? 0 : 1 }));
async function dragPreview(hold, n) {
  const rows = [];
  for (let i = 0; i < n + 1; i++) {
    const handle = document.querySelector('circle.handle');
    const bounds = handle.getBoundingClientRect();
    const x = Math.round(bounds.left + bounds.width / 2), y = Math.round(bounds.top + bounds.height / 2);
    mouse(handle, 'mousedown', x, y);
    await frame();
    await frame();
    const times = await sample(() => {
      mouse(window, 'mousemove', x, y + (i % 2 ? -5 : 5));
      if (!hold) mouse(window, 'mouseup', x, y);
    });
    if (hold) mouse(window, 'mouseup', x, y);
    await waitFor(() => pane().dataset.quality === 'full' && pane().dataset.revision, 'restored');
    await frame();
    if (i) rows.push({ ...times, restored: times.frame + (now() - lastFrame) });
  }
  return summary(rows);
}

let lastFrame;
async function camera() {
  const canvas = view().querySelector('canvas');
  const start = { physical, displays };
  const event = (name, x) => canvas.dispatchEvent(new PointerEvent(name, {
    bubbles: true, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', clientX: x, clientY: 220
  }));
  // Synthetic pointers have no native capture token.
  canvas.setPointerCapture = canvas.releasePointerCapture = () => {};
  event('pointerdown', 150);
  const intervals = [];
  let previous = await frame();
  for (let i = 1; i <= 121; i++) {
    event('pointermove', 150 + i * 2);
    const time = await frame();
    intervals.push({ interval: time - previous });
    previous = time;
  }
  event('pointerup', 392);
  delete canvas.setPointerCapture;
  delete canvas.releasePointerCapture;
  check(physical === start.physical && displays === start.displays, 'Camera triggered work');
  report.camera = { ...summary(intervals), above20: intervals.filter(t => t.interval > 20).length };
}

async function run() {
  observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['data-revision'] });
  const start = now();
  const root = await mount(transport);
  report.coldToReady = now() - start;
  try {
    const gl = view().querySelector('canvas').getContext('webgl2');
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    report.renderer = gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
    for (const id of smoke ? ['waist'] : ['cylinder', 'waist', 'recess', 'descending', 'rolled-lip', 257, 1025, 4999]) {
      const design = typeof id === 'number' ? bowlDesign(id) : growthDesign(id);
      const n = smoke ? 2 : id > 257 ? 3 : 30;
      for (const mode of ['surface', 'wireframe', 'technical', 'section']) {
        await open(project(design, mode));
        const rows = [];
        let parameter = 'volume';
        for (let i = 0; i <= n; i++) {
          const target = parameter === 'volume' ? 224 + i : 90 + i / 2;
          const key = parameter;
          const times = await sample(() => range(key, target));
          if (times.error) {
            report.refusals.push({ id, parameter, mode, target, ...times });
            await ready();
            if (parameter === 'height') break;
            parameter = 'height';
            i = -1;
            rows.length = 0;
            continue;
          }
          check(Math.abs(Number(document.querySelector('#' + parameter + ' + input').value) - target) < 0.0001,
            id + ' ' + parameter + ' target ' + target);
          if (i) rows.push(times);
        }
        if (rows.length) report.solves[id + '-' + mode] = { parameter, ...summary(rows) };
        if (id === 'waist' && mode === 'wireframe') await camera();
      }
    }
    await open(project(growthDesign('waist')));
    button('Edit profile').click();
    await waitFor(() => document.querySelector('.preview-stage')?.dataset.quality === 'full' &&
      pane().dataset.revision, 'draft');
    for (const mode of ['Wireframe', 'Solid', 'Technical']) {
      button(mode, document.querySelector('.preview-heading')).click();
      await frame();
      await waitFor(() => pane().dataset.quality === 'full' && pane().dataset.revision, 'draft mode');
      report.preview[mode] = await dragPreview(false, smoke ? 2 : 30);
      if (mode === 'Wireframe') report.preview.held = await dragPreview(true, smoke ? 2 : 30);
    }
    button('Cancel').click();
    await ready();
    return { ...report, workers, physical, displays };
  } finally { observer.disconnect(); root.unmount(); }
}

run().then(send, error => send({ error: String(error.stack || error) + ' ' + JSON.stringify(active) }));
