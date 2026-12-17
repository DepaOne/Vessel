import { deserializeProject, FILE_TYPE, serializeProject } from './saveLoad';

test('round-trips usable volume, profile proportion lock, rim radius, and render mode', () => {
    const saved = serializeProject({
        volume: 220,
        fillLevel: 90,
        rimRadius: 2,
        renderMode: 'technical',
        showFillLine: true,
        showDimensions: true,
        preserveProfileProportions: false
    });
    const loaded = deserializeProject(saved);

    expect(saved.version).toBe(6);
    expect(loaded.volume).toBe(220);
    expect(loaded.fillLevel).toBe(90);
    expect(loaded.rimRadius).toBe(2);
    expect(loaded.renderMode).toBe('technical');
    expect(loaded.showFillLine).toBe(true);
    expect(loaded.showDimensions).toBe(true);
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
    expect(loaded.showDimensions).toBe(false);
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

test('round-trips editable anchors, handles and editor preferences', () => {
    const editableProfile = { anchors: [{ x: 0, y: 100, c2: { x: 20, y: 80 } }, { x: 40, y: 0, c1: { x: 30, y: 30 } }], mirror: false, lockRight: true };
    const loaded = deserializeProject(serializeProject({ editableProfile }));
    expect(loaded.editableProfile).toEqual(editableProfile);
});

test('loads legacy profiles without an editor model and rejects invalid handles', () => {
    const base = { type: FILE_TYPE, version: 5, profile: { data: [{ x: 0, y: 0 }, { x: 10, y: 20 }] } };
    expect(deserializeProject(base).editableProfile).toBeNull();
    expect(deserializeProject(base).customProfile).toEqual(base.profile.data);
    base.profile.editor = { anchors: [{ x: 0, y: 0 }, { x: 10, y: 20, c1: { x: 'bad', y: 2 } }] };
    expect(deserializeProject(base).editableProfile).toBeNull();
});
