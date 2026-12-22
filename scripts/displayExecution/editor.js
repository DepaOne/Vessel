import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { frame, waitFor, ready, check, button, project, open, save, number, select, setControl } from './studio';

const find = selector => document.querySelector(selector);
const drawing = () => find('.editor-canvas');
const preview = () => find('.preview-stage');
const readout = () => find('.preview-readout')?.textContent;
const previewNumber = suffix => parseFloat([...find('.preview-readout').querySelectorAll('span')]
  .find(node => node.textContent.includes(suffix))?.textContent);
const points = () => [...drawing().querySelectorAll('.anchor')];
const history = label => button(label, find('.history-controls'));

async function settled() {
  await frame();
  await waitFor(() => preview()?.dataset.revision && preview().dataset.quality === 'full' &&
    readout()?.includes('mm high'), 'full draft');
  check(!find('.preview-stage [role=alert]'), 'Draft WebGL error');
}

async function edit() {
  button('Edit profile').click();
  await settled();
  return preview().querySelector('canvas');
}

// Send mouse positions through the actual SVG transform and window listeners.
// The last move deliberately has no intervening React tick before release.
async function draw(target, x, y, moveTo, whileHeld) {
  const transform = drawing().getScreenCTM();
  function at(node, type, x, y) {
    const p = new DOMPoint(x, y).matrixTransform(transform);
    node.dispatchEvent(new MouseEvent(type, { clientX: p.x, clientY: p.y, button: 0, bubbles: true }));
  }
  at(target, 'mousedown', x, y);
  await frame();
  await frame();
  if (moveTo) at(window, 'mousemove', ...moveTo);
  if (whileHeld) await whileHeld();
  at(window, 'mouseup', ...(moveTo || [x, y]));
  await frame();
}

async function drag(node, dx, dy) {
  const x = +node.getAttribute('cx'), y = +node.getAttribute('cy');
  await draw(node, x, y, [x + dx, y + dy]);
  await settled();
}

export async function drawingCheck({ roundTrip, state }) {
  await open(project(growthDesign('cylinder')));
  const original = state();
  const canvas = await edit();
  button('Clear').click();
  await waitFor(() => find('.editor-validation') && find('.preview-stale'), 'invalid drawing');
  check(find('.apply-profile').disabled && !readout().includes('mL'), 'Invalid preview remained current');
  button('Undo', find('.toolbar')).click();
  await settled();
  check(points().length === 3 && !find('.preview-stale'), 'Local recovery failed');
  button('Clear').click();
  await frame();
  button('Draw').click();
  await frame();
  for (const [x, y] of [[0, 70], [32, 70], [32, 10]]) await draw(drawing(), x, y);
  await settled();
  check(points().length === 3, 'New drawing did not replace the original');
  await drag(points()[0], 0, -6);
  // Browser mouse coordinates round to screen pixels before SVG conversion.
  check(Math.abs(previewNumber('mL') - 129.77) < 3, 'Recess');
  await drag(points()[0], 0, 12);
  check(Math.abs(previewNumber('mm high') - 66) < .5 && Math.abs(previewNumber('mL') - 141) < 3, 'Projection');
  for (const label of ['Solid', 'Technical', 'Wireframe']) {
    button(label, find('.preview-mode-options')).click();
    await settled();
    check(preview().querySelector('canvas') === canvas, 'Lost preview canvas');
  }
  button('Apply profile').click();
  await ready();
  const projection = state();
  check(Math.abs(projection.height - 66) < .5 && Math.abs(projection.volume - 141) < 3, 'Stale Apply');
  history('Undo').click();
  await ready();
  check(history('Undo').disabled && equalSnapshot(state(), original), 'New drawing history');
  history('Redo').click();
  await ready();
  check(equalSnapshot(state(), projection), 'New drawing redo');
  const { profile } = await roundTrip();
  const { anchors, segments } = profile.editor;
  check(profile.sectionKind === 'complete-exterior' && anchors.length === 3 && anchors[0].x === 0 &&
    anchors[0].y > anchors[1].y && segments.length === 2 && new Set(anchors.map(a => a.id)).size === 3,
  'New source loss');
  return projection;
}

export async function handleCheck({ roundTrip, state }) {
  const design = growthDesign('waist');
  await open(project(design));
  const original = state();
  await edit();
  await drag(find('.editor-canvas .handle'), 2, 1);
  button('Cancel').click();
  await ready();
  check(history('Undo').disabled && equalSnapshot(state(), original), 'Cancel left a draft edit');
  await edit();
  await drag(find('.editor-canvas .handle'), 2, 1);
  const x = +find('.editor-canvas .handle').getAttribute('cx');
  button('Apply profile').click();
  await ready();
  check(number('volume') !== original.volume, 'Handle did not change material');
  const { profile } = await roundTrip();
  check(Math.abs(profile.editor.anchors[2].c2.x - x) < 1e-6 &&
    equalSnapshot(profile.editor.segments, design.profile.editor.segments), 'Edited handle or segment IDs lost');
  return state();
}

export async function lockedCheck({ state }) {
  await open(project(growthDesign('cylinder')));
  select('Lock Volume');
  await ready();
  const original = state();
  await edit();
  await drag(points().at(-1), 0, -4);
  button('Apply profile').click();
  await waitFor(() => !find('.apply-profile')?.disabled && find('.preview-stale')?.textContent.includes('Resize'),
    'locked compensation');
  const proposal = find('.preview-stale').textContent;
  button('Confirm resized profile').click();
  await ready();
  const applied = state();
  check(applied.volume === original.volume && applied.height > original.height && applied.height < 64 &&
    applied.diameter < original.diameter, 'Incorrect locked compensation');
  history('Undo').click();
  await ready();
  check(equalSnapshot(state(), original), 'Compensation undo');
  return { proposal, ...applied };
}

export async function cafeCheck({ state, toggleAxis }) {
  const cup = growthDesign('waist');
  await open(project(cup));
  setControl('volume', 220);
  await ready();
  await toggleAxis('Height', true);
  select('Lock Volume');
  await ready();
  const original = state();
  check(original.volume === 220 && original.readout.includes('244.4 mL'), 'Expected a 220 mL cup at 90%');
  await edit();
  await drag(find('.editor-canvas .handle'), 2, 1);
  button('Cancel').click();
  await ready();
  check(equalSnapshot(state(), original), 'Cancelled shoulder edit moved the cup');

  const canvas = await edit();
  const anchors = () => points().map(p => [p.getAttribute('cx'), p.getAttribute('cy')]);
  const start = anchors(), revision = preview().dataset.revision;
  const handle = find('.editor-canvas .handle');
  const x = +handle.getAttribute('cx'), y = +handle.getAttribute('cy');
  let live;
  await draw(handle, x, y, [x + 4, y + 1], async () => {
    await waitFor(() => preview().dataset.revision && preview().dataset.revision !== revision, 'live locked draft');
    await settled();
    live = readout();
    check(preview().querySelector('canvas') === canvas && equalSnapshot(anchors(), start) &&
      Math.abs(+handle.getAttribute('cx') - x - 4) < .5, 'Resized the drawing under the cursor');
    check(previewNumber('mL') === 220 && live.includes(original.height.toFixed(1) + ' mm high') &&
      !live.includes(original.diameter.toFixed(1) + ' mm wide'), 'No live Diameter compensation');
  });
  await settled();
  const editedX = +handle.getAttribute('cx');
  button('Apply profile').click();
  await waitFor(() => !find('.apply-profile')?.disabled && find('.preview-stale')?.textContent.includes('Resize'),
    'compensated cup proposal');
  button('Confirm resized profile').click();
  await ready();
  const applied = state();
  check(applied.height === original.height && applied.volume === 220 && applied.diameter !== original.diameter &&
    live.includes(applied.diameter.toFixed(1) + ' mm wide'), 'Applied cup differs from the live preview');
  const file = await save(), saved = file.designs[file.placements[0].designId];
  check(saved.profile.editor.anchors[2].c2.x === editedX &&
    equalSnapshot(saved.profile.editor.segments, cup.profile.editor.segments), 'Compensation changed the drawn source');
  history('Undo').click();
  await ready();
  check(equalSnapshot(state(), original) && find('#height').disabled, 'Cup Undo lost the locks or dimensions');
  history('Redo').click();
  await ready();
  check(equalSnapshot(state(), applied), 'Cup Redo lost compensation');
  return { initialDiameter: original.diameter, live, ...applied };
}
