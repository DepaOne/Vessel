import { validateEditorModel } from './editableProfile';

export const FILE_VERSION = 6;
export const FILE_TYPE = 'vessel-project';

export function serializeProject(state) {
  const {
    // profile
    editableProfile = null,
    customProfile, // e.g. { type:'svg-path', d: 'M...' }
    mirror = true,
    lockRight = true,
    preserveProfileProportions = true,

    // dimensions
    volume, height, diameter, thickness, fillLevel = 90, rimRadius = 0,

    // view
    activeView, zoom, renderMode, showFillLine, showDimensions = false, viewport,

    // material
    opacity, metalness, materialRoughness, flatShading,

    // theme-ish
    strokeColor, pathStrokeColor,
  } = state;

  return {
    type: FILE_TYPE,
    version: FILE_VERSION,
    savedAt: new Date().toISOString(),
    profile: {
      representation: customProfile?.type || 'svg-path',
      editor: validateEditorModel(editableProfile),
      data: customProfile || null, // keep object so we can extend later
      mirror, lockRight, preserveProfileProportions,
    },
    dimensions: { volume, height, diameter, thickness, fillLevel, rimRadius, volumeMode: 'usable' },
    view: { activeView, zoom, renderMode, showFillLine, showDimensions, viewport },
    material: {
      opacity,
      metalness,
      roughness: materialRoughness,
      flatShading,
    },
    theme: { strokeColor, pathStrokeColor },
  };
}

export function isVesselProject(json) {
  return json && json.type === FILE_TYPE && typeof json.version === 'number';
}

export function deserializeProject(json) {
  if (!isVesselProject(json)) throw new Error('Not a Vessel project file');

  const prof = json.profile || {};
  const dims = json.dimensions || {};
  const view = json.view || {};
  const mat = json.material || {};
  const theme = json.theme || {};
  const fillLevel = Math.min(100, Math.max(1, numOr(dims.fillLevel, 90)));
  const storedVolume = numOr(dims.volume, 1000);

  return {
    projectName: typeof json.name === 'string' ? json.name : '',
    // profile
    customProfile: prof.data || null,
    editableProfile: validateEditorModel(prof.editor),
    mirror: !!prof.mirror,
    lockRight: prof.lockRight !== false,
    preserveProfileProportions: prof.preserveProfileProportions !== false,

    // dimensions
    volume: dims.volumeMode === 'usable' ? storedVolume : storedVolume * fillLevel / 100,
    height: numOr(dims.height, 100),
    diameter: numOr(dims.diameter, 110),
    thickness: numOr(dims.thickness, 1),
    fillLevel,
    rimRadius: Math.min(10, Math.max(0, numOr(dims.rimRadius, 0))),

    // view
    activeView: view.activeView === '2D' ? '2D' : '3D',
    zoom: numOr(view.zoom, 1),
    renderMode: ['surface', 'wireframe', 'technical'].includes(view.renderMode)
      ? view.renderMode
      : view.showMesh ? 'surface' : 'wireframe',
    showFillLine: !!view.showFillLine,
    showDimensions: !!view.showDimensions,
    viewport: view.viewport || null,

    // material
    opacity: numOr(mat.opacity, 0.8),
    metalness: numOr(mat.metalness, 0.1),
    materialRoughness: numOr(mat.roughness, 0.8),
    flatShading: !!mat.flatShading,

    // theme
    strokeColor: theme.strokeColor || '#363636',
    pathStrokeColor: theme.pathStrokeColor || '#363636',
  };
}

function numOr(v, d) { const n = Number(v); return Number.isFinite(n) ? n : d; }