import { createWorkerTransport } from '../../src/execution/workerTransport';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { drawingCheck, handleCheck, lockedCheck } from './editor';
import {
  mount, open, save, project, button, check, number, range, select, view, ready, send, waitFor
} from './studio';

const report = { browser: navigator.userAgent, workers: 0, physical: 0, displays: 0, steps: [], errors: [] };
let step = 'Initial load';
window.addEventListener('error', e => report.errors.push(e.message));
window.addEventListener('unhandledrejection', e => report.errors.push(String(e.reason)));
function observe({ type, ticket }) {
  if (type !== 'reply') return;
  if (ticket.operation === 'display') report.displays++;
  else report.physical++;
}
const find = selector => document.querySelector(selector);
const active = doc => doc.designs[doc.placements[0].designId];
const readout = () => find('.capacity-readout').textContent;
const state = () => ({ height: number('height'), diameter: number('diameter'),
  volume: find('#volume').disabled ? null : number('volume'), readout: readout() });
const historyButton = name => button(name, find('.history-controls'));

async function change(id, value) {
  range(id, value);
  await ready();
}
async function choose(label) {
  select(label);
  await ready();
}
async function rim(value) {
  const dropdown = find('#rim-mode');
  dropdown.value = value;
  dropdown.dispatchEvent(new Event('change', { bubbles: true }));
  await ready();
  check(find('#rim-mode').value === value, 'Rejected ' + value + ' rim');
}

async function roundTrip() {
  const before = state(), file = await save();
  await open(file);
  check(equalSnapshot(before, state()), 'Measurements changed on reopen');
  const saved = active(file), reopened = active(await save());
  check(equalSnapshot(saved.profile, reopened.profile) && equalSnapshot(saved.dimensions, reopened.dimensions),
    'Authored geometry changed on reopen');
  check(historyButton('Undo').disabled, 'Cross-document history leak');
  return saved;
}

function checkDimensions() {
  const label = view().querySelector('.dimension-overlay').getAttribute('aria-label');
  for (const field of ['height', 'diameter']) {
    check(label.toLowerCase().includes(field + ' ' + number(field).toFixed(1)), 'Overlay mismatch ' + label);
  }
}

// Read the actual framebuffer immediately after a render to the screen.
// The browser can clear its default framebuffer before the next callback.
let capture;
function observeDraw(method) {
  const render = WebGL2RenderingContext.prototype[method];
  WebGL2RenderingContext.prototype[method] = function(...args) {
    render.apply(this, args);
    if (capture?.canvas === this.canvas && this.getParameter(this.DRAW_FRAMEBUFFER_BINDING) === null) {
      capture.drawn = true;
    }
  };
}
observeDraw('drawArrays');
observeDraw('drawElements');
const request = window.requestAnimationFrame.bind(window);
window.requestAnimationFrame = callback => request(time => {
  callback(time);
  if (capture?.drawn && !capture.result) capture.result = readBuffer(capture.canvas);
});
function readBuffer(canvas) {
  const gl = canvas.getContext('webgl2');
  const data = new Uint8Array(canvas.width * canvas.height * 4);
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
  check(gl.getError() === gl.NO_ERROR, 'WebGL failure');
  let visible = 0, luminance = 0;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i]) visible++;
    luminance += data[i - 3] + data[i - 2] + data[i - 1];
  }
  return { visible, luminance };
}
async function pixels(canvas) {
  capture = { canvas };
  await waitFor(() => capture.result, 'screen render');
  const { result } = capture;
  capture = null;
  check(result.visible > 100, 'Blank canvas');
  return result;
}

async function technicalColors(canvas, draws) {
  const fill = find('#technicalFillColor'), stroke = find('#strokeColor');
  const displays = report.displays;
  check(fill.value === '#ffffff' && fill.getBoundingClientRect().y === stroke.getBoundingClientRect().y,
    'Expected white Technical fill beside stroke');
  await change('technicalFillColor', '#ed9742');
  draws.independentFill = await pixels(canvas);
  check(draws.independentFill.luminance < draws.Technical.luminance, 'Technical fill did not change');
  await choose('Match stroke');
  draws.matchedFill = await pixels(canvas);
  check(fill.value === stroke.value && draws.matchedFill.luminance !== draws.independentFill.luminance,
    'Technical fill did not match stroke');
  await change('technicalStippleColor', '#ffffff');
  draws.lightDots = await pixels(canvas);
  check(fill.value === stroke.value && draws.lightDots.luminance > draws.matchedFill.luminance,
    'White dots did not lighten the matched surface');
  await change('technicalGrainIntensity', 0);
  draws.noDots = await pixels(canvas);
  await change('technicalStippleColor', '#000000');
  check((await pixels(canvas)).luminance === draws.noDots.luminance, 'Dot colour affected the unmarked surface');
  await choose('Match stroke');
  check(fill.value === '#ed9742' && (await pixels(canvas)).luminance !== draws.noDots.luminance,
    'Unmatched fill did not restore the custom surface');
  await change('technicalFillColor', '#ffffff');
  await change('technicalGrainIntensity', 1);
  check((await pixels(canvas)).luminance === draws.Technical.luminance && report.displays === displays,
    'Technical colour changes did not restore the original drawing in place');
}

async function modes(canvas) {
  step = 'Camera and rendering';
  const physical = report.physical;
  const draws = {};
  for (const label of ['Wireframe', 'Surface', 'Technical']) {
    await choose(label);
    check(view().querySelector('canvas') === canvas, 'Canvas replaced on mode change');
    checkDimensions();
    draws[label] = await pixels(canvas);
  }
  check(new Set(Object.values(draws).map(draw => draw.luminance)).size === 3, 'Unchanged framebuffer across modes');
  await technicalColors(canvas, draws);
  for (const name of ['Top', 'Fit', 'Default']) {
    button(name, view()).click();
    await ready();
    draws[name] = await pixels(canvas);
  }
  check(draws.Top.luminance !== draws.Default.luminance, 'Top and Default match');
  await choose('2D');
  checkDimensions();
  const [first, second] = view().querySelectorAll('#container path');
  check(first.getAttribute('d').endsWith('Z') && first.getAttribute('d') === second.getAttribute('d'),
    'Incomplete mirrored section');
  await choose('3D');
  check(report.physical === physical, 'View changes triggered physical edits');
  report.draws = draws;
}

async function fixtures(canvas) {
  for (const [id, h, brim] of [
    ['recess', 60, '144.2'], ['projection', 66, '156.7'], ['plate-rect', 20.71855, '192.7'],
    ['rolled-lip', 85.14061, '191.0'], ['descending', 60, '146.6'], ['deep-crown', 65.4, null],
    ['cylinder', 60, '150.6']
  ]) {
    step = id;
    await open(project(growthDesign(id)));
    check(view().querySelector('canvas') === canvas, 'Camera lifetime lost');
    checkDimensions();
    const s = state();
    report.steps.push({ id, ...s });
    check(s.height === h && (brim ? readout().includes('brim: ' + brim + ' mL') :
      s.volume === null && find('#volume').nextElementSibling.value === ''), 'Physical fixture ' + id);
    if (id === 'plate-rect') {
      for (const value of [2.9, 3, 3.1]) {
        await change('thickness', value);
        check(number('thickness') === value && state().volume !== null, 'Foot did not merge');
        report.steps.push({ id: 'foot ' + value, ...state() });
      }
    }
    if (id === 'rolled-lip') check(readout().includes('Terminal · 75.83 mm'), 'Wrong rolled terminal');
    if (id === 'deep-crown') {
      await rim('horizontal');
      await rim('custom');
      await change('rim-angle', -70);
      check(readout().includes('brim: 208.9 mL') && number('height') === 86.47477, 'Wrong raised crown');
      const { dimensions: d } = await roundTrip();
      check(d.rimMode === 'custom' && d.rimAngle === -70 && d.height === 59, 'Rim or source loss');
      report.steps.push({ id: 'raised crown', ...state() });
    }
  }
}

async function sizing() {
  step = 'Physical edit';
  await change('height', 100);
  check(number('height') === 100 && number('diameter') === 64, 'Height');
  historyButton('Undo').click();
  await ready();
  check(number('height') === 60 && historyButton('Undo').disabled, 'Extra history entries');
  historyButton('Redo').click();
  await ready();
  check(number('height') === 100, 'Redo');
  await change('diameter', 70);
  check(number('height') === 100 && number('diameter') === 70, 'Diameter');
  await roundTrip();

  step = 'Volume and Fill';
  await change('volume', 225);
  check(number('volume') === 225 && readout().includes('brim: 250.0 mL'), 'Target working Volume');
  const size = number('height');
  await change('fillLevel', 80);
  check(number('volume') === 200 && number('height') === size, 'Unlocked Fill');
  await choose('Lock Volume');
  await change('fillLevel', 90);
  check(number('volume') === 200 && number('height') < size, 'Locked Fill');
  report.steps.push({ id: step, ...state() });

  step = 'Independent locks';
  await change('height', 91);
  check(number('height') === 91 && number('volume') === 200, 'Mixed solve');
  await choose('Preserve profile proportions');
  check(readout().includes('Locked Volume') && number('volume') === 200, 'Lost Volume lock');
  const before = state();
  await change('height', 130);
  check(equalSnapshot(state(), before) && find('.controls [role=alert]')?.textContent.includes('conflict'),
    'Expected explicit lock conflict');
  report.steps.push({ id: step, conflict: find('.controls [role=alert]').textContent, ...state() });
  await choose('Lock Volume');
  await change('height', 120);
  check(number('height') === 120 && number('diameter') === 128, 'Restored profile proportions');
}

async function repairs() {
  step = 'Rim collision';
  await open(project(growthDesign('rim-collision'), 'section'));
  const section = () => find('#container path').getAttribute('d');
  check(find('#height').disabled && find('#volume').disabled && !section().endsWith('Z'),
    'Unsupported collision exposed measurements or a fake interior');
  check(section().includes('L'), 'Missing colliding exterior');
  await change('thickness', 2);
  check(number('thickness') === 2 && state().volume > 0 && section().endsWith('Z'), 'Wall repair');
  report.steps.push({ id: step, ...state() });

  step = 'SVG import and reset';
  await open(project(growthDesign('cylinder')));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 60 L32 60 L32 0 L20 8"/></svg>';
  const files = new DataTransfer();
  files.items.add(new File([svg], 'return.svg', { type: 'image/svg+xml' }));
  const picker = find('.svg-importer input');
  picker.files = files.files;
  picker.dispatchEvent(new Event('change', { bubbles: true }));
  await waitFor(() => find('.svg-importer [role=status]'), 'SVG import');
  await ready();
  check(readout().includes('brim: 146.6 mL') && readout().includes('Terminal · 52 mm'), 'Imported return');
  const before = state();
  button('Reset to Default Shape').click();
  await ready();
  check(!find('#rim-mode') && find('#rimRadius'), 'Reset still displays ordered controls');
  historyButton('Undo').click();
  await ready();
  check(equalSnapshot(state(), before), 'Undo reset');
  const { profile } = await roundTrip();
  check(profile.kind === 'sampled' && profile.sectionKind === 'complete-exterior' &&
    profile.points.at(-1).y === 52 && profile.points.at(-2).y === 60, 'Imported traversal changed');
  report.steps.push({ id: step, ...state() });
}

async function run() {
  const root = await mount(() => {
    report.workers++;
    return createWorkerTransport({ observe });
  });
  try {
    const canvas = view().querySelector('canvas');
    const gl = canvas.getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    report.renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    await fixtures(canvas);
    await modes(canvas);
    await sizing();
    if (window.location.hash !== '#smoke') {
      await repairs();
      for (const [name, exercise] of Object.entries({ drawingCheck, handleCheck, lockedCheck })) {
        step = name;
        report.steps.push({ id: name, ...await exercise({ roundTrip, state }) });
      }
    }
  } catch (error) {
    report.screen = document.body.innerText.slice(0, 1500);
    throw error;
  } finally { root.unmount(); }
  check(report.workers === 1 && !report.errors.length, 'Unexpected worker or browser errors');
  return report;
}

run().then(send, e => send({ error: step + ' ' + String(e.stack || e) + ' ' +
  document.body.innerText.slice(0, 1500) + ' ' + JSON.stringify(report) }));
