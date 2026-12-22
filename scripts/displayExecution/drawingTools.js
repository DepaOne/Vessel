import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { button, check, frame, open, project, ready, save, select, setControl, waitFor } from './studio';
import { checkGrid, checkGridControls, checkInitialGrid, customDivisions } from './drawingGrid';

const find = selector => document.querySelector(selector);
const drawing = () => find('.editor-canvas');
const preview = () => find('.preview-stage');
const readout = () => find('.preview-readout')?.textContent;
const revision = () => preview()?.dataset.revision;
const history = label => button(label, find('.history-controls'));
const anchors = () => [...drawing().querySelectorAll('.anchor')];
const field = label => find('.profile-precision input[aria-label="' + label + ' (mm)"]');
const datum = growthDesign('cylinder').dimensions.height;
const positions = () => anchors().map(a => [+a.getAttribute('cx'), datum - a.getAttribute('cy')]);
const guideHeight = () => find('.construction-baseline').getAttribute('y1') -
  find('.construction-guide').getAttribute('y1');

async function settled(previous) {
  await frame();
  await waitFor(() => revision() && revision() !== previous && preview().dataset.quality === 'full' &&
    readout()?.includes('mL at 90% fill'), 'complete drawing and full-quality material');
  check(!find('.profile-live-preview [role=alert]'), 'Live preview error');
  return readout();
}

async function click(label) {
  button(label, find('.profile-editor')).click();
  await frame();
}

async function key(key, modifiers = {}, count = 1) {
  drawing().focus();
  for (let i = 0; i < count; i++) {
    drawing().dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, cancelable: true,
      key, ...modifiers, repeat: i > 0 }));
    await frame();
  }
  drawing().dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key, ...modifiers }));
  await frame();
}

// Test inputs are [radius, height] above the original drawing baseline.
// Offset Pen clicks in screen pixels so exact coordinates require snapping.
async function gesture(start, end, { target = drawing(), modifiers, offset = 0, held } = {}) {
  const transform = drawing().getScreenCTM();
  function send(node, type, [x, height]) {
    const point = new DOMPoint(x, datum - height).matrixTransform(transform);
    node.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true,
      clientX: point.x + offset, clientY: point.y + offset, button: 0,
      buttons: type === 'mouseup' ? 0 : 1, ...modifiers }));
  }
  send(target, 'mousedown', start);
  await frame();
  if (held) await held(point => send(window, 'mousemove', point));
  // The last sample must survive release in the same browser task.
  if (end) send(window, 'mousemove', end);
  send(window, 'mouseup', end || start);
  await frame();
}

async function fitUnsavedGrid(kind, diameter, height) {
  const design = growthDesign('cylinder');
  if (kind === 'default') design.profile = { kind };
  Object.assign(design.dimensions, { diameter, height });
  await open(project(design));
  button('Edit profile').click();
  await settled();
  await click('Grid & snap');
  checkInitialGrid(diameter, height);
  await click('Fit grid to drawing');
  checkGrid(diameter, height);
  await click('Grid & snap');
}

async function gridPlacement(state, roundTrip) {
  // A generated design and an old editable source resized since authoring.
  await fitUnsavedGrid('default', 50, 112);
  await click('Cancel');
  await ready();
  await fitUnsavedGrid('bezier', 118, 56);
  await key('v');
  await key('a', { metaKey: true });
  await key('ArrowUp', { shiftKey: true }, 3);
  await settled();
  checkGrid(118, 56);
  await click('Grid & snap');
  await click('Fit grid to drawing');
  checkGrid(118, 56, 3);
  await customDivisions();
  await click('Apply profile');
  await ready();
  select('Lock Volume');
  await ready();
  const locked = state();
  setControl('height', 68, true);
  await ready();
  const resized = state();
  check(resized.height === 68 && resized.diameter < 118 && resized.volume === locked.volume,
    'Expected a compensated resize of the wide drawing');
  // The Volume lock is session-only. Compare the same readout on both sides
  // of the file boundary after verifying the compensated dimensions.
  select('Lock Volume');
  await ready();
  const saved = await roundTrip();
  check(saved.preferences.construction.baseline === 3, 'Lost the fitted grid elevation on Save As');
  button('Edit profile').click();
  await settled();
  checkGrid(118, 56, 3);
  await click('Grid & snap');
  await customDivisions(true);
  await click('Cancel');
  await ready();
}

async function configureGrid(canvas) {
  await click('Grid & snap');
  checkInitialGrid(64, 60);
  await click('Fit grid to drawing');
  await checkGridControls(canvas);
  check(find('.construction-panel').textContent.includes('10 × 20 mm per cell'), 'Grid cell dimensions');
  find('input[aria-label="Snap to grid"]').click();
  await frame();
  await click('Fit grid');
  checkGrid(80, 100);
  const ruler = find('.construction-rulers [data-guide-axis="y"]');
  const box = ruler.getBoundingClientRect();
  const p = new DOMPoint(box.x + 30, box.y + 8).matrixTransform(drawing().getScreenCTM().inverse());
  await gesture([p.x, datum - p.y], [-15, 60], { target: ruler });
  await gesture([-15, 60], [-15, 70], { target: find('[data-guide-id]') });
  check(guideHeight() === 70, 'Ruler guide did not move and snap');
}

async function beaker(canvas) {
  await click('Clear');
  await key('p');
  const straight = [[0, 0], [40, 0], [40, 100]];
  for (const point of straight.slice(0, 2)) await gesture(point, null, { offset: 3 });
  const scale = drawing().getScreenCTM().a;
  await key('z');
  await gesture([30, 80]);
  check(drawing().getScreenCTM().a > scale, 'Zoom shortcut');
  await key('p');
  await gesture(straight[2], null, { offset: 3 });
  const size = await settled();
  check(equalSnapshot(positions(), straight) && size.includes('100.0 mm high × 80.0 mm wide'),
    'Zoom changed snap coordinates or the 80 × 100 beaker');
  await click('Grid & snap');
  await click('Fit grid');
  await key('a');
  await gesture([40, 50], [35, 50], { modifiers: { altKey: true, shiftKey: true } });
  check(equalSnapshot(positions(), [[0, 0], [35, 0], [35, 100]]), 'Option-drag did not move the segment');
  await key('z', { metaKey: true });
  await settled();
  check(equalSnapshot(positions(), straight), 'Segment translation Undo');
  let before = revision();
  await gesture([40, 50], [44, 50], { held: async move => {
    move([42, 50]);
    await settled(before);
    check(preview().querySelector('canvas') === canvas && equalSnapshot(positions(), straight),
      'Bending moved endpoints or replaced the live canvas');
    before = revision();
  } });
  const curved = await settled(before);
  const width = parseFloat(curved.match(/[\d.]+ mm wide/)?.[0]);
  check(Math.abs(width - 88) < 0.6 && equalSnapshot(positions(), straight) &&
    drawing().querySelectorAll('.handle').length === 2, 'Wall pull did not follow the grab or expose controls');
  checkGrid(80, 100);
  // Compare to the browser's cubic bounds, independent of the editor's extrema calculation.
  const bounds = drawing().querySelector('.path-preview').getBBox();
  await click('Grid & snap');
  await click('Fit grid to drawing');
  checkGrid(2 * bounds.width, bounds.height);
  await click('Grid & snap');
  await key('z', { metaKey: true });
  checkGrid(80, 100);
  return { beakerWidth: 80, bentWidth: width };
}

async function returnedCup() {
  await click('Clear');
  await key('p');
  const outline = [[0, 10], [10, 10], [10, 0], [20, 0], [20, 10], [35, 10], [35, 80], [40, 100], [30, 90]];
  for (const point of outline) await gesture(point, null, { offset: 3 });
  await settled();
  check(equalSnapshot(positions(), outline), 'Recessed base or returning lip changed');
  await key('a');
  const before = revision();
  await gesture([5, 16], [24, -3]);
  check(field('Radial offset') && revision() === before, 'Marquee launched a physical edit');
  await key('ArrowRight', { shiftKey: true }, 3);
  const moved = outline.map(([x, y], i) => [i >= 1 && i <= 4 ? x + 3 : x, y]);
  check(equalSnapshot(positions(), moved), 'Foot ring shape or 3 mm nudge');
  await key('z', { metaKey: true });
  check(equalSnapshot(positions(), outline), 'Held nudge took multiple Undo actions');
  await key('z', { metaKey: true, shiftKey: true });
  check(equalSnapshot(positions(), moved), 'Nudge Redo');
  await gesture(moved[6], null, { target: anchors()[6] });
  for (const [label, value] of [['Height', 76.25], ['Diameter', 72.5]]) {
    setControl(field(label).id, value, true);
    await frame();
  }
  moved[6] = [36.25, 76.25];
  check(equalSnapshot(positions(), moved) && +field('Radius').value === 36.25, 'Shoulder coordinates');
  await gesture([35.625, 43.125], [40, 43.125]);
  await settled();
  check(equalSnapshot(positions(), moved), 'Bending disturbed the foot, shoulder or lip');
  await key('p');
  await gesture([40, 43.125]);
  await settled();
  const divided = positions();
  check(divided.length === 10 && equalSnapshot(divided.filter((_, i) => i !== 6), moved) &&
    Math.abs(divided[6][0] - 40) < .5, 'Pen did not subdivide the curved wall');
  return divided;
}

export async function drawingToolsCheck({ state, roundTrip, physical }) {
  await gridPlacement(state, roundTrip);
  await open(project(growthDesign('cylinder')));
  const original = state();
  button('Edit profile').click();
  await settled();
  const canvas = preview().querySelector('canvas'), start = revision(), replies = physical();
  await configureGrid(canvas);
  await key('a');
  await gesture([32, 0], null, { target: anchors()[1] });
  await key('Escape');
  check(canvas && canvas === preview().querySelector('canvas') && revision() === start && physical() === replies,
    'Grid, guide or selection changes rebuilt the preview');
  const result = await beaker(canvas);
  const expected = await returnedCup();
  check(canvas === preview().querySelector('canvas') && guideHeight() === 70, 'Canvas or datum moved');
  await click('Apply profile');
  await ready();
  const applied = state();
  check(applied.volume > 0 && applied.height === 100, 'Missing material or capacity after Apply');
  history('Undo').click();
  await ready();
  check(history('Undo').disabled && equalSnapshot(state(), original), 'Drawing must apply as one edit');
  history('Redo').click();
  await ready();
  check(equalSnapshot(state(), applied), 'Global drawing Redo');
  const saved = await roundTrip();
  const { anchors: source, segments } = saved.profile.editor;
  check(equalSnapshot(source.map(a => [a.x, datum - a.y]), expected) &&
    source[6].behavior === 'smooth' && segments[5].type === 'cubic' && segments[6].type === 'cubic',
  'Lost traversal, subdivision or controls on Save As');
  button('Edit profile').click();
  await settled();
  checkGrid(80, 100);
  check(guideHeight() === 70, 'Guide elevation lost on reopen');
  await click('Grid & snap');
  check(find('input[aria-label="Snap to grid"]').checked, 'Grid snapping lost on reopen');
  await click('Remove guides');
  await click('Grid & snap');
  await click('Clear');
  await click('Cancel');
  await ready();
  const file = await save('Save');
  check(file.version === 4 && equalSnapshot(file.designs[file.placements[0].designId], saved) &&
    equalSnapshot(state(), applied), 'Cancel or Save changed persisted drawing data');
  return { ...result, footShift: 3, shoulder: expected[7], guideHeight: 70, anchors: source.length, ...applied };
}
