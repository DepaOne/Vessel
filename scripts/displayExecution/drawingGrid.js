import { Scene } from 'three';
import { button, check, frame } from './studio';

const find = selector => document.querySelector(selector);
const field = label => find('.construction-fields input[aria-label="' + label + '"]');
const viewBox = () => find('.editor-canvas').getAttribute('viewBox');
const widthField = 'Width (mm)', heightField = 'Height (mm)';

export function checkInitialGrid(width, height) {
  check(!find('.construction-grid') && +field(widthField).value === width && +field(heightField).value === height,
    'Expected a hidden grid initialised at ' + width + ' × ' + height);
}

export function checkGrid(width, height, elevation = 0) {
  const rect = find('.construction-grid rect');
  const bottom = +find('.construction-baseline').getAttribute('y1') - elevation;
  check(rect && Math.abs(+rect.getAttribute('x') + width / 2) < .001 &&
    Math.abs(+rect.getAttribute('y') - bottom + height) < .001 &&
    Math.abs(+rect.getAttribute('width') - width) < .001 && Math.abs(+rect.getAttribute('height') - height) < .001,
    'Expected centred grid ' + width + ' × ' + height + ' at ' + elevation + ' mm');
}

const press = (input, key) => input.dispatchEvent(new KeyboardEvent('keydown', {
  key, bubbles: true, cancelable: true
}));

async function typeGrid(label, value) {
  const input = field(label);
  input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value));
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await frame();
  return input;
}

export async function customDivisions(restore = false) {
  for (const [label, value] of [['Columns', 7], ['Rows', 6], ['Subdivisions', 3]]) {
    if (!restore) {
      press(await typeGrid(label, value), 'Enter');
      await frame();
    }
    check(+field(label).value === value, label + ' setting did not persist');
  }
}

async function scrubGrid(label, pixels, cancel) {
  const input = field(label);
  const start = +input.value;
  const scale = [widthField, heightField].includes(label) ? 1 : .25;
  const box = input.getBoundingClientRect();
  const pointer = (type, dx) => input.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, isPrimary: true,
    button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: box.x + dx, clientY: box.y + 4
  }));
  const strokes = () => find('.construction-grid').innerHTML;
  const original = strokes(), view = viewBox();
  pointer('pointerdown', 0);
  for (const dx of [pixels / 2, pixels]) {
    const before = strokes();
    pointer('pointermove', dx);
    await frame();
    await frame();
    check(+input.value === start + dx * scale && strokes() !== before && viewBox() === view,
      label + ' did not redraw the grid in place during scrub');
  }
  if (cancel) press(input, 'Escape');
  pointer('pointerup', pixels);
  await frame();
  if (cancel) check(+input.value === start && strokes() === original, label + ' Escape failed');
}

async function adjustGrid() {
  const view = viewBox();
  await scrubGrid(widthField, 16, false);
  checkGrid(80, 60);
  for (const label of [heightField, 'Columns', 'Rows', 'Subdivisions']) await scrubGrid(label, 8, true);
  // The two Width samples are one edit. Cancelled scrubs contribute none.
  button('Undo', find('.toolbar')).click();
  await frame();
  checkGrid(64, 60);
  button('Redo', find('.toolbar')).click();
  await frame();
  checkGrid(80, 60);

  for (const key of ['Escape', 'Enter']) {
    const input = await typeGrid(heightField, 100);
    checkGrid(80, 100);
    press(input, key);
    await frame();
    checkGrid(80, key === 'Escape' ? 60 : 100);
  }
  check(viewBox() === view, 'Numerical grid edits reframed the drawing');
}

// A retained canvas can still have its camera reset. Watch actual preview
// renders from a non-default angle for the duration of the field checks.
export async function checkGridControls(canvas) {
  button('Top', find('.preview-stage')).click();
  await frame();
  const after = Scene.prototype.onAfterRender;
  let initial, travel = 0;
  Scene.prototype.onAfterRender = function(renderer, scene, camera, ...rest) {
    if (renderer.domElement === canvas) {
      initial ??= camera.position.clone();
      travel = Math.max(travel, initial.distanceTo(camera.position));
    }
    return after.call(this, renderer, scene, camera, ...rest);
  };
  try {
    await frame();
    await adjustGrid();
    check(initial && travel < 1e-6, 'Grid settings moved the preview camera');
  } finally {
    Scene.prototype.onAfterRender = after;
  }
}
