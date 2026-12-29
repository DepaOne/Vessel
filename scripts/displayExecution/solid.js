import { Scene } from 'three';
import { equalSnapshot } from '../../src/domain/geometryOwnership';
import { growthDesign } from '../../src/testFixtures/ordered/growthProfiles';
import { button, check, frame, number, open, project, ready, save, scrub, select, setControl, view } from './studio';

const find = selector => document.querySelector(selector);
const active = doc => doc.designs[doc.placements[0].designId];
const choose = async finish => {
  find('[name=solidFinish][value="' + finish + '"]').click();
  await frame();
};
const history = async name => {
  button(name, find('.history-controls')).click();
  await ready();
};
const pressed = id => find('#' + id).getAttribute('aria-pressed') === 'true';
const recall = async id => {
  find('#' + id).click();
  await ready();
  check(pressed(id) && !find('.preview-stale'), 'Failed to recall ' + id);
};
const checkPresetFields = expected => {
  const shared = { 'light-direction': -12, 'solid-grain': 3, 'solid-particle-size': .8,
    'solid-particle-density': 0, 'solid-blur': .25 };
  for (const [id, value] of Object.entries({ ...shared, ...expected })) {
    const input = find('#' + id);
    input.focus();
    check(number(id) === value, 'Preset field ' + id);
    input.blur();
  }
};

async function porcelainCheck(canvas, pixels, u) {
  await recall('porcelain-01');
  checkPresetFields({ 'solid-contrast': 197, 'solid-shadow-lift': -100, 'solid-haze': 10,
    'solid-light-softness': 31, 'solid-highlight-roll-off': -89, 'solid-saturation': 119,
    'light-exposure': -.1, 'solid-wheel-marks': 44 });
  check(u.grain.value === 3 && u.wheelAmount.value === .44 && u.exposure.value === -.1 &&
    equalSnapshot(u.particleParams.value.toArray(), [.8, 0]) &&
    u.lighting.value === 0 && u.finish.value === 0 && Math.abs(u.lightRotation.value.y - Math.sin(-Math.PI / 15)) < 1e-9 &&
    equalSnapshot(u.tone.value.toArray(), [1.97, -1, .1, .31]) && equalSnapshot(u.grade.value.toArray(), [-.89, 1.19]),
  'Porcelain 01 shader values');
  const filtered = (await pixels(canvas)).luminance;
  setControl('solid-blur', 0, true);
  await ready();
  const sharp = (await pixels(canvas)).luminance;
  check(!pressed('porcelain-01') && filtered !== sharp, 'Solid lens did not change the framebuffer');
  await recall('porcelain-01');
  check(filtered === (await pixels(canvas)).luminance, 'Recipe recall changed the original frame');
  await recall('porcelain-01');
  await history('Undo');
  check(u.finish.value === 4 && u.grain.value === 1.55 && u.wheelAmount.value === 0 &&
    number('solid-blur') === .25 && !pressed('porcelain-01'), 'Expected a single piece edit with separate scene preferences');
  await history('Redo');
  check(pressed('porcelain-01'), 'Porcelain redo lost settings');
  return { filtered, sharp };
}

async function terracottaCheck(canvas, pixels, mesh) {
  const u = mesh.material.uniforms;
  const shadow = mesh.parent.children.find(child => child.material?.name === 'Ware contact shadow');
  const matches = (uniform, expected) => expected.every((n, i) => Math.abs(uniform.value.getComponent(i) - n) < 1e-12);
  const sample = async () => (await pixels(canvas)).luminance;
  const edit = async (id, value) => {
    setControl(id, value, true);
    await ready();
    check(number(id) === value && !pressed('terracotta-01'), 'Surface entry ' + id);
  };
  await recall('terracotta-01');
  checkPresetFields({ 'solid-contrast': 94.08594, 'solid-shadow-lift': -76.25781, 'solid-haze': 14.79726,
    'solid-light-softness': -100, 'solid-highlight-roll-off': -6.12109, 'solid-saturation': 144.01953,
    'light-exposure': -.49664, 'solid-wheel-marks': 46.17578 });
  check(!pressed('porcelain-01') && find('#solid-color')?.value === '#873521' &&
    find('#ground-shadows').checked && shadow?.visible && u.finish.value === 5 && u.lighting.value === 0 &&
    matches(u.tint, [135 / 255, 53 / 255, 33 / 255]) && matches(u.tone, [.9408594, -.7625781, .1479726, -1]) &&
    matches(u.grade, [-.0612109, 1.4401953]) && matches(u.particleParams, [.8, 0]) &&
    matches(u.lightRotation, [Math.cos(-Math.PI / 15), Math.sin(-Math.PI / 15)]) &&
    u.exposure.value === -.49664 && u.grain.value === 3 && Math.abs(u.wheelAmount.value - .4617578) < 1e-12,
  'Terracotta 01 shader values');
  const plain = await sample();
  await recall('terracotta-01');
  await history('Undo');
  check(u.finish.value === 0 && u.wheelAmount.value === .44 && u.exposure.value === -.49664 &&
    !pressed('terracotta-01'), 'Terracotta undo crossed the scene boundary or left a partial edit');
  await history('Redo');
  check(pressed('terracotta-01') && plain === await sample(), 'Terracotta redo lost settings');

  await edit('solid-particle-size', .05);
  check(matches(u.particleParams, [.05, 0]) && plain === await sample(), 'Size altered grain at density zero');
  await history('Undo');
  const density = scrub(find('#solid-particle-density'));
  density.move(4);
  await frame();
  check(matches(u.particleParams, [.8, 4]), 'No live density preview');
  density.move(14);
  density.end();
  await ready();
  const marked = await sample();
  check(matches(u.particleParams, [.8, 14]) && marked !== plain, 'Particles missing from actual framebuffer');
  await history('Undo');
  check(pressed('terracotta-01'), 'Particle scrub was not one edit');
  await history('Redo');
  await edit('solid-particle-size', 4);
  await edit('solid-particle-density', 30);
  await edit('solid-grain', 10);
  check(matches(u.particleParams, [4, 30]) && u.grain.value === 10, 'Surface limits clipped');
  await edit('solid-grain', 0);
  const smooth = await sample();
  await edit('solid-particle-density', 0);
  check(smooth === await sample() && Math.abs(u.wheelAmount.value - .4617578) < 1e-12,
    'Zero strength left particles or suppressed wheel marks');
  // Restore the 10× session override and its underlying 155% saved grain.
  await history('Undo');
  await history('Undo');
  check(u.grain.value === 10 && matches(u.particleParams, [4, 30]), 'Undo lost extreme surface settings');
  find('#ground-shadows').click();
  setControl('solid-color', '#112233');
  await frame();
  find('#solid-color').dispatchEvent(new Event('change', { bubbles: true }));
  await ready();
  check(!shadow.visible && find('#solid-color').value === '#112233', 'Shadow or custom edit failed');
  await recall('terracotta-01');
  check(shadow.visible && find('#solid-color').value === '#873521' && plain === await sample(),
    'Recall lost colour, shadows or surface settings');
  return { plain, marked, smooth };
}

// Run in the real production browser harness. No instrumentation is shipped
// in the app. The save and open handles here contain synthetic data only.
export async function solidCheck(report, pixels) {
  const original = project(growthDesign('beaker'), 'surface');
  original.workspace.theme.strokeColor = '#456789';
  await open(original);
  check(find('#solid-color')?.value === '#456789' && !find('.solid-advanced').open, 'Legacy finish or disclosure');
  const clean = await save();
  check(clean.version === original.version && !active(clean).material.solid, 'Open silently migrated an old file');
  select('Wireframe');
  await ready();
  setControl('strokeColor', '#112233');
  await ready();
  const changedStroke = await save();
  check(active(changedStroke).material.solid?.customColor === '#456789', 'Stroke overwrote the old Solid colour');
  await open(original);

  const initial = Scene.prototype.onAfterRender;
  const canvas = view().querySelector('canvas');
  let current;
  Scene.prototype.onAfterRender = function(renderer, scene, camera, ...rest) {
    if (renderer.domElement === canvas) {
      scene.traverse(object => {
        if (object.material?.name === 'Ware matte ceramic') {
          current = { mesh: object, geometry: object.geometry, material: object.material,
            camera: camera.matrixWorld.toArray() };
        }
      });
    }
    return initial.call(this, renderer, scene, camera, ...rest);
  };
  const jobs = report.physical + report.displays;
  try {
    button('Top', view()).click();
    await ready();
    const before = current;
    check(before && !find('.preview-stale'), 'Ceramic shader unavailable');
    const uniforms = before.material.uniforms;
    const lights = [];
    for (const light of ['Studio', 'Daylight', 'Gallery']) {
      select(light);
      await ready();
      lights.push((await pixels(canvas)).luminance);
    }
    check(new Set(lights).size === 3, 'Lighting did not change the actual scene');
    const toggle = () => find('.solid-advanced summary').click();
    toggle();
    await frame();
    setControl('light-direction', -65, true);
    setControl('light-exposure', .7, true);
    find('#ground-shadows').click();
    await ready();
    check(uniforms.exposure.value === .7 && uniforms.lightRotation.value.y < 0, 'Light updates missing');
    const cancel = scrub(find('#solid-grain'));
    cancel.move(1.7);
    await frame();
    check(uniforms.grain.value === 1.7, 'No live grain preview');
    find('#solid-grain').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    cancel.end();
    await ready();
    check(uniforms.grain.value === 1 && button('Undo').disabled, 'Escape or lighting entered design history');
    const drag = scrub(find('#solid-grain'));
    drag.move(1.4);
    await frame();
    drag.move(1.55);
    drag.end();
    await ready();
    await history('Undo');
    check(number('solid-grain') === 1 && button('Undo').disabled && uniforms.exposure.value === .7,
      'Grain undo crossed a scene boundary');
    await history('Redo');
    check(number('solid-grain') === 1.55, 'Grain redo failed');
    setControl('solid-color', '#771122');
    await frame();
    setControl('solid-color', '#859681');
    await frame();
    find('#solid-color').dispatchEvent(new Event('change', { bubbles: true }));
    await ready();
    await history('Undo');
    check(find('#solid-color').value === '#456789', 'Picker was not one edit');
    await history('Redo');
    await choose('red-oxide');
    await choose('custom');
    check(find('#solid-color').value === '#859681', 'Lost custom colour');
    await choose('terracotta');
    toggle();
    toggle();
    button('Reset lighting').click();
    await ready();
    check(uniforms.exposure.value === 0 && uniforms.lighting.value === 0 && find('#ground-shadows').checked &&
      uniforms.finish.value === 4 && uniforms.grain.value === 1.55, 'Reset affected design or left light overrides');
    const porcelain = await porcelainCheck(canvas, pixels, uniforms);
    const saved = await save('Save');
    const material = { ...active(original).material, solid: { finish: 'porcelain', customColor: '#859681', grain: 155 } };
    check(saved.version === 5 && equalSnapshot(active(saved), { ...active(original), material }), 'Unexpected Solid save');
    const terracotta = await terracottaCheck(canvas, pixels, before.mesh);
    check(before.mesh === current.mesh && before.geometry === current.geometry && before.material === current.material &&
      equalSnapshot(before.camera, current.camera) && canvas === view().querySelector('canvas'), 'Solid replaced mesh or moved camera');
    check(jobs === report.physical + report.displays, 'Solid controls triggered physical or display jobs');
    await recall('porcelain-01');
    for (const label of ['Technical', 'Wireframe', 'Solid']) {
      select(label);
      await ready();
    }
    check(pressed('porcelain-01'), 'Preset lost across view switches');
    await recall('terracotta-01');
    if (!find('.solid-advanced').open) toggle();
    setControl('solid-particle-density', 4, true);
    await ready();
    check(number('solid-particle-density') === 4 && !pressed('terracotta-01'), 'Missing pre-save particle override');
    const custom = await save();
    check(custom.version === 5 && equalSnapshot(active(custom).material.solid,
      { finish: 'custom', customColor: '#873521', grain: 155 }), 'Terracotta session settings leaked into v5');
    await open(custom);
    check(find('#solid-color')?.value === '#873521' && number('solid-grain') === 1.55 &&
      number('solid-particle-size') === .8 && number('solid-particle-density') === 0 &&
      number('solid-wheel-marks') === 0 && number('solid-blur') === 0 && !pressed('terracotta-01'),
    'Terracotta reopen lost saved settings or kept session settings');
    await open(saved);
    check(find('[name=solidFinish]:checked').value === 'porcelain' && number('solid-grain') === 1.55 &&
      number('solid-wheel-marks') === 0 && number('solid-blur') === 0 &&
      equalSnapshot(active(await save()), active(saved)), 'Solid save/reopen mismatch');
    return { lights, porcelain, terracotta, jobsDuringEdits: 0, version: saved.version };
  } finally {
    Scene.prototype.onAfterRender = initial;
  }
}
