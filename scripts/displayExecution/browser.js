import { createWorkerTransport } from '../../src/execution/workerTransport';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { volumeBranchVessel } from '../../src/testFixtures/ordered/integrationProfiles';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { cafeCheck, drawingCheck, handleCheck, lockedCheck } from './editor';
import { drawingToolsCheck } from './drawingTools';
import { solidCheck } from './solid';
import {
  mount, open, save, project, button, check, number, scrub, setControl, select, view, ready, send, waitFor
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
  setControl(id, value);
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

async function initialRim() {
  step = 'Rim on initial design';
  const mode = find('#rim-mode');
  check(mode?.value === 'normal' && [...mode.options].map(o => o.value).join() === 'normal,horizontal,custom',
    'Missing termination choices on startup');
  const original = await save(), start = state();
  check(active(original).profile.kind === 'default', 'Startup changed the default profile');
  await rim('horizontal');
  check(number('height') === start.height && number('volume') === start.volume, 'Horizontal changed the upright wall');
  await rim('custom');
  await change('rim-angle', -30);
  check(number('height') > start.height && number('volume') > start.volume, 'Custom termination was not constructed');
  const saved = await roundTrip();
  check(equalSnapshot(saved.profile, active(original).profile) && saved.dimensions.rimMode === 'custom' &&
    saved.dimensions.rimAngle === -30, 'Default source or termination lost on reopen');
  report.steps.push({ id: step, ...state() });
  await rim('normal');
  check(number('height') === start.height && number('volume') === start.volume, 'Normal rim not restored');
  await open(original);
}

async function numberFields() {
  report.fields = {};
  for (const [id, target] of Object.entries({
    height: 123.45, diameter: 82.35, thickness: 2.01, volume: 925.25,
    fillLevel: 85, rimRoundness: 37.5, 'rim-angle': -23.5
  })) {
    step = 'Numerical field ' + id;
    if (id === 'rim-angle') {
      const cylinder = growthDesign('cylinder');
      Object.assign(cylinder.dimensions, { rimMode: 'custom', rimAngle: 0 });
      await open(project(cylinder));
    }
    const original = active(await save());
    const input = find('#' + id);
    const revision = view().dataset.revision;
    const cancelled = scrub(input);
    cancelled.move(target);
    await waitFor(() => view().dataset.revision && view().dataset.revision !== revision, step + ' live preview');
    check(number(id) === target, 'Incorrect active value');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    cancelled.end();
    await ready();
    check(historyButton('Undo').disabled && equalSnapshot(active(await save()), original), 'Escape changed design');

    const before = report.physical;
    setControl(id, target, true);
    await ready();
    check(number(id) === target && report.physical === before + 1, 'Expected one typed confirmation');
    const typed = active(await save());
    historyButton('Undo').click();
    await ready();
    check(historyButton('Undo').disabled && equalSnapshot(active(await save()), original), 'Typed entry Undo');

    const drag = scrub(input);
    drag.move(target);
    drag.end();
    await ready();
    check(number(id) === target && equalSnapshot(active(await save()), typed), 'Scrub and text entry disagree');
    historyButton('Undo').click();
    await ready();
    check(historyButton('Undo').disabled && equalSnapshot(active(await save()), original), 'Scrub Undo');
    report.fields[id] = target;
  }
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
  for (const label of ['Wireframe', 'Solid', 'Technical']) {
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
      s.volume === null && find('#volume').value === ''), 'Physical fixture ' + id);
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
  const adjusted = active(await save());
  await choose('Preserve profile proportions');
  const captured = active(await save());
  check(captured.preferences.preserveProfileProportions && equalSnapshot(captured.dimensions, adjusted.dimensions) &&
    equalSnapshot(captured.profile, adjusted.profile), 'Enabling proportions changed the adjusted vessel');
  check(readout().includes('Locked Volume') && number('volume') === 200, 'Lost Volume lock');
  const before = state();
  await change('height', 130);
  check(equalSnapshot(state(), before) && find('.controls [role=alert]')?.textContent.includes('conflict'),
    'Expected explicit lock conflict');
  report.steps.push({ id: step, conflict: find('.controls [role=alert]').textContent, ...state() });
  await choose('Lock Volume');
  await change('height', 120);
  const d = adjusted.dimensions;
  check(number('height') === 120 && Math.abs(number('diameter') - 120 * d.diameter / d.height) < .00001,
    'Lost adjusted profile proportions');

  step = 'Release and recapture proportions';
  const scaled = state();
  await choose('Preserve profile proportions');
  check(equalSnapshot(state(), scaled), 'Releasing proportions changed the vessel');
  await change('height', 90);
  await change('diameter', 84);
  await choose('Preserve profile proportions');
  check(number('height') === 90 && number('diameter') === 84, 'Recapture changed the vessel');
  await roundTrip();
  await change('height', 99);
  check(number('height') === 99 && number('diameter') === 92.4, 'Recaptured proportions lost on reopen');
  report.steps.push({ id: step, ...state() });
}

const roundness = () => number('rimRoundness');
const section = () => find('#container path').getAttribute('d');
const noError = () => !find('.controls [role=alert]');
const axisButton = axis => find('button[aria-label="Lock ' + axis + '"]');

async function toggleAxis(axis, locked) {
  const id = axis.toLowerCase(), before = number(id);
  check(axisButton(axis)?.getAttribute('aria-pressed') === String(!locked), 'Unexpected lock state ' + axis);
  axisButton(axis).click();
  await ready();
  check(axisButton(axis)?.getAttribute('aria-pressed') === String(locked) &&
    find('#' + id).disabled === locked && number(id) === before, 'Lock value or editability mismatch for ' + axis);
}

async function dimensionLocks() {
  // The five-decimal inspector must never become the physical reference.
  const h = 80.123456789, brim = 220000 / .9;
  const diameterAt = t => 2 * (t + Math.sqrt(brim / (Math.PI * (h - t))));
  for (const kind of ['cylinder', 'default']) {
    step = 'Dimensional locks · ' + kind;
    const design = growthDesign('cylinder');
    if (kind === 'default') design.profile = { kind };
    design.dimensions.height = h;
    await open(project(design, 'section'));
    const original = section(), height = number('height');
    await toggleAxis('Height', true);
    const file = await save();
    check(section() === original && active(file).dimensionLocks.height === h &&
      equalSnapshot(active(file).dimensions, design.dimensions), 'Height lock rounded or moved the vessel');
    await change('volume', 220);
    check(number('volume') === 220 && readout().includes('244.4 mL') && number('height') === height &&
      Math.abs(number('diameter') - diameterAt(3)) < .00001, 'Height and working Volume solve');
    await choose('Lock Volume');
    const before = state();
    const drag = scrub(find('#thickness'));
    drag.move(4);
    await waitFor(() => Math.abs(number('diameter') - diameterAt(4)) < .00001, 'held Diameter compensation');
    check(number('height') === height && number('volume') === 220 && view().dataset.quality === 'full',
      'Lost locked measurements during preview');
    drag.end();
    await ready();
    const compensated = state();
    historyButton('Undo').click();
    await ready();
    check(equalSnapshot(state(), before) && number('thickness') === 3, 'Height and Volume scrub Undo');
    historyButton('Redo').click();
    await ready();
    check(equalSnapshot(state(), compensated) && number('thickness') === 4, 'Height and Volume scrub Redo');

    await toggleAxis('Diameter', true);
    const saved = await save('Save'), { dimensionLocks } = active(saved);
    check(file.name === saved.name && dimensionLocks.height === h &&
      Math.abs(dimensionLocks.diameter - diameterAt(4)) < 1e-8, 'Save lost the full-precision lock references');
    await change('volume', 230);
    const refusal = find('.controls [role=alert]')?.textContent;
    check(refusal?.includes('Unlock Height or Diameter') && !readout().includes('Requested Volume') &&
      equalSnapshot(state(), compensated) && equalSnapshot(active(await save()), active(saved)),
      'Rejected Volume target changed the accepted design or readout');
    await toggleAxis('Height', false);
    await change('volume', 230);
    check(noError() && number('volume') === 230 && number('height') > height &&
      number('diameter') === compensated.diameter, 'Unlocking Height did not allow a Volume retry');
    await open(saved);
    check(find('#height').disabled && find('#diameter').disabled && !readout().includes('Locked Volume') &&
      historyButton('Undo').disabled, 'Reopen lost axis locks or leaked session state');
    await toggleAxis('Height', false);
    await choose('Lock Volume');
    await change('thickness', 5);
    const expected = 5 + brim / (Math.PI * (dimensionLocks.diameter / 2 - 5) ** 2);
    check(noError() && number('volume') === 220 && number('diameter') === compensated.diameter &&
      Math.abs(number('height') - expected) < .00001, 'Diameter and Volume did not compensate through Height');
    report.steps.push({ id: step, dimensionLocks, refusal, ...state() });
  }

  for (const id of ['recess', 'beaker', 'rolled-lip']) {
    step = 'Both axes · ' + id;
    const design = growthDesign(id);
    await open(project(design, 'section'));
    const initial = state(), sharp = section();
    await toggleAxis('Height', true);
    await toggleAxis('Diameter', true);
    const wall = Number((design.dimensions.thickness + .1).toFixed(1));
    await change('thickness', wall);
    await change('rimRoundness', 50);
    check(noError() && number('thickness') === wall && roundness() === 50 && section() !== sharp &&
      number('height') === initial.height && number('diameter') === initial.diameter &&
      equalSnapshot(active(await save()).profile, design.profile), 'Thickness or rounding moved the locked exterior');
    report.steps.push({ id: step, ...state() });
  }

  step = 'Finished proportions · rounded returning lip';
  const { height, diameter } = active(await save()).dimensionLocks;
  await toggleAxis('Height', false);
  await toggleAxis('Diameter', false);
  await choose('Preserve profile proportions');
  await change('height', 90);
  check(number('height') === 90 && Math.abs(number('diameter') - 90 * diameter / height) < .00001,
    'Proportions lost the physical allowances on the returning rim');
  report.steps.push({ id: step, ...state() });
}

async function volumeRecovery() {
  step = '192-point Volume recovery';
  await open(project(volumeBranchVessel({ rimRadius: 4.90547 }), 'section'));
  await choose('Lock Volume');
  const before = state(), original = section();
  check(before.height === 276.53571 && before.diameter === 193.69124 && before.volume === 3635.1426 &&
    Math.abs(roundness() - 98.1094) < .00001 && readout().includes('4039.0 mL') &&
    !readout().includes('1000 mL'), 'Old requested Volume obscures the current working Volume');
  await change('volume', 1000);
  const refusal = find('.controls [role=alert]')?.textContent;
  check(refusal?.includes('Volume') && !/wetted|spill point/i.test(refusal) && historyButton('Undo').disabled &&
    equalSnapshot(state(), before) && section() === original, 'Rejected target was retained or created an undo step');
  for (const fill of [89, 91]) {
    await change('fillLevel', fill);
    check(noError() && number('fillLevel') === fill && number('volume') === before.volume &&
      section() !== original && readout().includes('Locked Volume'), 'Nearby Fill compensation failed');
  }
  await change('volume', 3650);
  check(noError() && number('volume') === 3650 && readout().includes('Locked Volume'),
    'A feasible Volume edit failed after a rejected target');
  report.steps.push({ id: step, before, refusal, ...state() });
}

// For an upright cylinder read the outer tangent directly from the
// rendered Section. Its vertical travel from the sharp tip equals R.
function cylinderRadius() {
  const [cx, base, outer, , , shoulder] = section().match(/[-+\d.e]+/g).map(Number);
  return 60 - (base - shoulder) * 32 / (outer - cx);
}
async function roundedRims() {
  step = 'Ordered rim roundness';
  await open(project(growthDesign('cylinder'), 'section'));
  const original = active(await save());
  const paths = new Set();
  let working = 0;
  for (const percent of [0, 15, 50, 100]) {
    if (percent) await change('rimRoundness', percent);
    const path = section();
    check(roundness() === percent && path.endsWith('Z') && !paths.has(path),
      'No distinct closed section for ' + percent + '%');
    paths.add(path);
    check(number('height') === 60 && number('diameter') === 64 && number('volume') > working,
      'Cylinder bounds or rounded capacity');
    working = number('volume');
    report.steps.push({ id: 'Roundness ' + percent + '%', ...state() });
  }
  for (const [id, target, expected] of [['thickness', 10, 5], ['thickness', 6, 3], ['rimRoundness', 50, 1.5]]) {
    await change(id, target);
    const percent = id === 'thickness' ? 100 : 50;
    check(roundness() === percent && Math.abs(cylinderRadius() - expected) < 1e-6 && noError(),
      'Percentage lost after ' + id + ' or wrong tangent ' + cylinderRadius());
    report.steps.push({ id: 'Wall ' + number('thickness'), percent, radius: cylinderRadius(), ...state() });
  }
  const saved = await roundTrip();
  check(equalSnapshot(saved.profile, original.profile) && saved.dimensions.rimRoundness === 50 &&
    !('rimRadius' in saved.dimensions), 'Save did not preserve profile and percentage intent');
  await change('thickness', 4);
  check(roundness() === 50 && Math.abs(cylinderRadius() - 1) < 1e-6, 'Reopen lost proportional intent');

  step = 'Read absolute radius';
  const legacy = growthDesign('cylinder');
  legacy.dimensions.rimRadius = .75;
  await open(project(legacy, 'section'));
  check(roundness() === 50 && Math.abs(cylinderRadius() - .75) < 1e-6, 'Legacy appearance changed');
  await change('thickness', 6);
  check(roundness() === 50 && Math.abs(cylinderRadius() - 1.5) < 1e-6, 'Legacy intent lost');

  step = 'Preserve legacy angle on Open';
  const inclined = growthDesign('cylinder', 6);
  Object.assign(inclined.dimensions, { rimMode: 'custom', rimAngle: 60, rimRadius: 3 });
  await open(project(inclined, 'section'));
  const prior = section();
  check(roundness() === 100 && number('height') === 51.80385, 'Legacy inclined cap moved on Open');
  await roundTrip();
  check(section() === prior, 'Legacy inclined cap moved on Save As');
  await change('rim-angle', 40);
  check(roundness() === 100 && number('height') === 60 && noError(), 'Rim edit lost the full crown');
  historyButton('Undo').click();
  await ready();
  check(section() === prior && number('rim-angle') === 60, 'Undo failed to restore legacy angle');
  report.steps.push({ id: step, ...state() });

  step = 'Repair saved roundness';
  const invalid = growthDesign('cylinder');
  invalid.dimensions.rimRadius = 2;
  await open(project(invalid, 'section'));
  check(find('#height').disabled && find('#volume').disabled &&
    section().endsWith('Z') && document.body.textContent.includes('Showing the sharp rim'),
  'Unlabelled sharp preview of infeasible saved radius');
  await change('rimRoundness', 50);
  check(!find('#height').disabled && number('volume') > 0 && section().endsWith('Z'), 'Radius repair');

  step = 'Rounded terminations';
  await open(project(growthDesign('beaker'), 'section'));
  await change('rimRoundness', 50);
  const profiles = [section()];
  await rim('horizontal');
  profiles.push(section());
  await rim('custom');
  for (const angle of [30, -30]) {
    await change('rim-angle', angle);
    profiles.push(section());
    check(number('rim-angle') === angle && roundness() === 50 && number('volume') > 0,
      'Custom rounded termination ' + angle);
  }
  check(new Set(profiles).size === 4 && profiles.every(path => path.endsWith('Z')), 'Rounded sections');
  const { dimensions } = await roundTrip();
  check(dimensions.rimRoundness === 50 && dimensions.rimMode === 'custom' && dimensions.rimAngle === -30 &&
    section() === profiles.at(-1), 'Lost rounded termination on reopen');
  report.steps.push({ id: step, ...state() });

  step = 'Locked rounded rim';
  await open(project(growthDesign('cylinder'), 'section'));
  await choose('Lock Volume');
  const locked = state();
  await change('rimRoundness', 50);
  const compensated = state();
  check(roundness() === 50 && compensated.volume === locked.volume &&
    (compensated.height !== locked.height || compensated.diameter !== locked.diameter), 'No rim compensation');
  historyButton('Undo').click();
  await ready();
  check(roundness() === 0 && equalSnapshot(state(), locked), 'Rounded lock Undo');
  historyButton('Redo').click();
  await ready();
  check(roundness() === 50 && equalSnapshot(state(), compensated), 'Rounded lock Redo');
  report.steps.push({ id: step, ...compensated });
  await change('thickness', 6);
  check(roundness() === 50 && number('thickness') === 6 && number('volume') === locked.volume,
    'Thickness lost percentage or locked Volume');
}

async function angleSweep() {
  for (const kind of ['default', 'cylinder']) {
    const design = growthDesign('cylinder', 6);
    if (kind === 'default') design.profile = { kind: 'default' };
    design.dimensions.rimMode = 'custom';
    await open(project(design, 'section'));
    for (const percent of [0, 50, 100]) {
      step = 'Custom ' + kind + ' ' + percent + '%';
      if (percent) await change('rimRoundness', percent);
      const measurements = new Map(), sections = new Map();
      for (const angle of [0, 40, 60, 40, 0, -40, -60, -40, 0]) {
        if (number('rim-angle') !== angle) await change('rim-angle', angle);
        const s = state(), path = section();
        check(number('rim-angle') === angle && roundness() === percent && noError() && path.endsWith('Z') &&
          s.volume > 0 && (percent !== 100 || s.height === 60), 'Lost position or invalid ' + step + ' ' + angle);
        if (measurements.has(angle)) check(equalSnapshot(measurements.get(angle), s) &&
          sections.get(angle) === path, 'Angle reversal changed ' + step);
        measurements.set(angle, s);
        sections.set(angle, path);
      }
      if (percent < 100) check(new Set(sections.values()).size === 5, 'Missing inclination ' + step);
      else check(new Set([...measurements.values()].map(s => s.volume)).size === 1, 'Crown drift ' + step);
      report.steps.push({ id: step, sweep: Object.fromEntries(measurements) });
    }
  }
}

async function rimStops() {
  for (const [kind, mode, wall, locked, short] of [
    ['default', 'normal', 10, false], ['default', 'custom', 3, true],
    ['cylinder', 'normal', 10, true], ['beaker', 'horizontal', 3, false],
    ['cylinder', 'custom', 6, false],
    // A 10 mm tall vessel has only 2 mm of inner wall before Volume compensation.
    // The default generator also reserves 0.1 mm of straight wall.
    ['default', 'normal', 8, true, [46, 47]], ['cylinder', 'normal', 8, true, [48, 49]]
  ]) {
    step = 'Scrub stop ' + kind + ' ' + mode + ' ' + wall;
    const design = growthDesign(kind === 'default' ? 'cylinder' : kind, wall);
    if (kind === 'default') design.profile = { kind: 'default' };
    if (short) design.dimensions.height = 10;
    if (mode !== 'normal') design.dimensions.rimMode = mode;
    if (mode === 'custom') design.dimensions.rimAngle = -30;
    await open(project(design, 'section'));
    if (locked) await choose('Lock Volume');
    const initial = state(), sharp = section(), input = find('#rimRoundness');
    const beyond = 120;
    const drag = scrub(input);
    drag.move(beyond);
    await waitFor(() => section() !== sharp, step + ' live boundary');
    const maximum = section(), limit = roundness();
    check(short ? limit >= short[0] && limit < short[1] : limit === 100, 'Unexpected limit ' + limit);
    drag.move(beyond + 10);
    drag.move(beyond + 9.5);
    await waitFor(() => Math.abs(roundness() - (limit - .5)) < 1e-6 && section() !== maximum, step + ' first pixel back');
    check(view().dataset.quality === 'full' && noError(), 'Reduced quality or spurious rejection');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    drag.end();
    await ready();
    check(roundness() === 0 && section() === sharp && equalSnapshot(state(), initial) && historyButton('Undo').disabled,
      'Escape did not restore the gesture');

    // Release before a preview can return.
    const release = scrub(input);
    release.move(beyond);
    release.end();
    await ready();
    check(roundness() === limit && section() === maximum && noError(), 'Boundary lost on release');
    if (locked) check(number('volume') === initial.volume && number('height') !== initial.height, 'Lost compensation');
    report.steps.push({ id: step, limit, locked, ...state() });
    historyButton('Undo').click();
    await ready();
    check(roundness() === 0 && historyButton('Undo').disabled && equalSnapshot(state(), initial), 'Expected one Undo');
    historyButton('Redo').click();
    await ready();
    check(roundness() === limit && section() === maximum, 'Redo lost boundary');
    await change('rimRoundness', short ? 100 : 101);
    check(roundness() === limit && section() === maximum && !noError(), 'Typed excess was not rejected');
  }
}

async function repairs() {
  step = 'Rim collision';
  await open(project(growthDesign('rim-collision'), 'section'));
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
  check(find('#rim-mode')?.value === 'normal' && find('#rimRoundness'), 'Reset lost default rim controls');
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
    await initialRim();
    const canvas = view().querySelector('canvas');
    const gl = canvas.getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    report.renderer = debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    await numberFields();
    await fixtures(canvas);
    await modes(canvas);
    await sizing();
    await roundedRims();
    await angleSweep();
    await rimStops();
    await dimensionLocks();
    await volumeRecovery();
    step = 'Solid appearance';
    report.steps.push({ id: step, ...await solidCheck(report, pixels) });
    if (window.location.hash !== '#smoke') {
      await repairs();
      for (const [name, exercise] of Object.entries({ drawingCheck, handleCheck, lockedCheck, cafeCheck, drawingToolsCheck })) {
        step = name;
        report.steps.push({ id: name, ...await exercise({ roundTrip, state, toggleAxis, physical: () => report.physical }) });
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
