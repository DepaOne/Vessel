import { deserializeProject, FILE_TYPE, serializeProject } from './saveLoad';

test('round-trips usable volume, profile proportion lock, rim radius, and render mode', () => {
  const saved = serializeProject({
    volume: 220,
    fillLevel: 90,
    rimRadius: 2,
    renderMode: 'technical',
    showFillLine: true,
    preserveProfileProportions: false
  });
  const loaded = deserializeProject(saved);

  expect(saved.version).toBe(5);
  expect(loaded.volume).toBe(220);
  expect(loaded.fillLevel).toBe(90);
  expect(loaded.rimRadius).toBe(2);
  expect(loaded.renderMode).toBe('technical');
  expect(loaded.showFillLine).toBe(true);
  expect(loaded.preserveProfileProportions).toBe(false);
});

test('converts legacy full-capacity volume to usable volume on load', () => {
  const loaded = deserializeProject({
    type: FILE_TYPE,
    version: 1,
    dimensions: { volume: 1000 }
  });

  expect(loaded.fillLevel).toBe(90);
  expect(loaded.volume).toBe(900);
  expect(loaded.rimRadius).toBe(0);
  expect(loaded.renderMode).toBe('wireframe');
  expect(loaded.showFillLine).toBe(false);
  expect(loaded.preserveProfileProportions).toBe(true);
});

test('maps older mesh visibility settings to a render mode', () => {
  const loaded = deserializeProject({
    type: FILE_TYPE,
    version: 2,
    view: { showMesh: true }
  });

  expect(loaded.renderMode).toBe('surface');
});