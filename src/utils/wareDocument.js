import { validateExterior } from './orderedExternalProfile';
/* global globalThis */
import { deserializeProject, serializeProject } from './saveLoad';
import { sampleEditorProfile, validateEditorModel } from './editableProfile';
import { MAX_PROFILE_SOURCE_POINTS } from './profileLimits';
import { profilesAgree, getDesignProfilePoints } from '../domain/designProfile';
import { validConstruction } from '../domain/profileConstruction';
import { validSolidAppearance } from '../domain/solidAppearance';
export { profilesAgree } from '../domain/designProfile';

export const WARE_TYPE = 'ware-project';
export const WARE_VERSION = 5;
const usesDrawingTools = design => design.preferences?.construction !== undefined ||
  design.profile?.editor?.datum !== undefined ||
  design.profile?.editor?.anchors.some(anchor => anchor.behavior !== undefined);
const ORIGINAL_VERSION = 1;
const rimKeys = ['rimMode', 'rimAngle'];
const hasTermination = dimensions => rimKeys.some(key => key in dimensions);

// Preserve the original codec until a design uses a newer feature.
// Other designs can keep their original radius and source records.
export function versionDocument(doc) {
  if (doc.version === WARE_VERSION) return doc;
  let version = doc.version;
  for (const design of Object.values(doc.designs)) {
    const { dimensions, dimensionLocks } = design;
    if (design.material?.solid !== undefined) version = WARE_VERSION;
    else if (usesDrawingTools(design)) version = Math.max(version, 4);
    else if ('rimRoundness' in dimensions || dimensionLocks) version = Math.max(version, 3);
    else if (hasTermination(dimensions)) version = Math.max(version, 2);
  }
  return version === doc.version ? doc : { ...doc, version };
}

function terminationFields(values) {
  return Object.fromEntries(rimKeys.filter(key => values?.[key] !== undefined).map(key => [key, values[key]]));
}
const clone = value => JSON.parse(JSON.stringify(value));
const fail = message => { throw new Error(`Invalid Ware project: ${message}`); };
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const id = () => globalThis.crypto?.randomUUID?.() || `ware-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const number = (value, min, max = Infinity) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
const keys = (value, allowed) => { if (!object(value) || Object.keys(value).some(k => !allowed.includes(k))) fail('unknown field'); };
const identifier = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
export { identifier as isWareIdentifier, id as createWareId };

// Omission means unlocked. Only the two full-precision physical references
// belong to the design, never a measurement packet or a transient Volume lock.
export function validDimensionLocks(locks) {
  return locks === undefined || (object(locks) && Object.keys(locks).length > 0 &&
    Object.entries(locks).every(([axis, mm]) =>
      (axis === 'height' || axis === 'diameter') && Number.isFinite(mm) && mm > 0));
}
const pointsValid = points => Array.isArray(points) && points.length >= 2 && points.length <= MAX_PROFILE_SOURCE_POINTS &&
  points.every(p => object(p) && number(p.x, 0) && number(p.y, 0)) &&
  Math.max(...points.map(p => p.x)) > Math.min(...points.map(p => p.x)) &&
  Math.max(...points.map(p => p.y)) > Math.min(...points.map(p => p.y));

export function validateParameters(p) {
  keys(p, ['height','diameter','thickness','volume','fillLevel','rimRadius','rimRoundness','volumeMode', ...rimKeys]);
  if ('rimRoundness' in p ? 'rimRadius' in p || !number(p.rimRoundness, 0, 100) :
    !number(p.rimRadius, 0, 10)) fail('rim roundness');
  if (('rimMode' in p && !['normal','horizontal','custom'].includes(p.rimMode)) ||
      ('rimAngle' in p && !number(p.rimAngle, -70, 70))) fail('rim termination');
  if (!object(p) || !number(p.height, .001) || !number(p.diameter, .001) ||
      !number(p.thickness, .001) || !number(p.volume, .001) || !number(p.fillLevel, 1, 100) ||
      p.volumeMode !== 'usable') fail('dimensions');
}
export function identifyEditor(editor, previous = editor) {
  const anchors = editor.anchors.map(a => ({ ...clone(a), id: a.id || id() }));
  const oldSegments = new Map((previous?.segments || []).map(segment => [`${segment.from}:${segment.to}`, segment]));
  const segments = anchors.slice(1).map((a, i) => {
    const from = anchors[i].id, to = a.id;
    const old = oldSegments.get(`${from}:${to}`);
    return { id: old?.id || id(), from, to, type: anchors[i].c2 && a.c1 ? 'cubic' : 'line' };
  });
  return { ...clone(editor), anchors, segments };
}
function sourceFromState(state, legacy = false, previous) {
  if (!state.customProfile) return { kind: 'default' };
  const semantics = state.sectionKind === 'complete-exterior' ? { sectionKind: state.sectionKind } : {};
  if (!state.editableProfile) return { kind: 'sampled', ...semantics, points: clone(state.customProfile) };
  const source = { kind: 'bezier', ...semantics, editor: identifyEditor(state.editableProfile, previous?.editor || state.editableProfile) };
  if (legacy) {
    source.legacySamples = clone(state.customProfile);
    source.display = 'legacy-samples';
    source.conflict = !profilesAgree(state.customProfile, state.editableProfile, state.height, state.diameter);
  }
  return source;
}
export function validateSource(s) {
  if (!object(s) || !['default','sampled','bezier'].includes(s.kind)) fail('profile source');
  keys(s, s.kind === 'default' ? ['kind'] : s.kind === 'sampled' ? ['kind','points','sectionKind'] : ['kind','editor','legacySamples','display','conflict','sectionKind']);
  if (s.sectionKind !== undefined && s.sectionKind !== 'complete-exterior') fail('profile interpretation');
  if (s.sectionKind && (s.legacySamples || (s.kind === 'sampled' && !validateExterior(s.points).valid))) fail('complete exterior');
  if (s.kind === 'sampled' && !pointsValid(s.points)) fail('sampled profile');
  if (s.kind === 'sampled') s.points.forEach(p => keys(p,['x','y']));
  if (s.kind === 'bezier') {
    if (!validateEditorModel(s.editor) || !sampleEditorProfile(s.editor.anchors, s.sectionKind)) fail('Bezier profile');
    keys(s.editor, ['anchors','mirror','lockRight','segments','sectionKind','datum']);
    if ('datum' in s.editor && (!s.sectionKind || !Number.isFinite(s.editor.datum))) fail('drawing datum');
    if (s.editor.sectionKind !== s.sectionKind) fail('editor interpretation');
    if (typeof s.editor.mirror !== 'boolean' || typeof s.editor.lockRight !== 'boolean') fail('editor preferences');
    s.editor.anchors.forEach(a => {
      keys(a,['id','x','y','c1','c2','behavior']);
      if ('behavior' in a && !['corner','smooth','symmetrical'].includes(a.behavior)) fail('anchor behavior');
      for (const h of ['c1','c2']) if(a[h]) keys(a[h],['x','y']);
    });
    const ids = s.editor.anchors.map(a => a.id);
    if (!ids.every(identifier) || new Set(ids).size !== ids.length) fail('anchor identity');
    if (!Array.isArray(s.editor.segments) || s.editor.segments.length !== ids.length-1 ||
      s.editor.segments.some((segment,i) => !identifier(segment.id) || segment.from !== ids[i] || segment.to !== ids[i+1] ||
        segment.type !== (s.editor.anchors[i].c2 && s.editor.anchors[i+1].c1 ? 'cubic' : 'line')) ||
      new Set(s.editor.segments.map(s => s.id)).size !== s.editor.segments.length) fail('segments');
    s.editor.segments.forEach(segment => keys(segment,['id','from','to','type']));
    if (s.legacySamples !== undefined && (!pointsValid(s.legacySamples) || s.display !== 'legacy-samples' || typeof s.conflict !== 'boolean')) fail('legacy source conflict');
    if (s.legacySamples) s.legacySamples.forEach(p => keys(p,['x','y']));
    if (s.legacySamples === undefined && (s.display !== undefined || s.conflict !== undefined)) fail('missing legacy source');
  }
}
export function validateDocument(doc) {
  if (!object(doc) || doc.type !== WARE_TYPE || ![ORIGINAL_VERSION, 2, 3, 4, WARE_VERSION].includes(doc.version)) fail('unsupported format or version');
  keys(doc,['type','version','id','name','units','designs','placements','workspace','migration']);
  keys(doc.units,['length','volume']);
  if (doc.migration !== undefined) { keys(doc.migration,['type','version']); if (doc.migration.type !== 'vessel-project' || !Number.isInteger(doc.migration.version) || doc.migration.version < 1 || doc.migration.version > 6) fail('migration provenance'); }
  if (!identifier(doc.id) || doc.units?.length !== 'mm' || doc.units?.volume !== 'mL' || typeof doc.name !== 'string') fail('identity or units');
  if (!object(doc.designs) || !Object.keys(doc.designs).length || !Array.isArray(doc.placements) || !doc.placements.length) fail('designs or placements');
  Object.entries(doc.designs).forEach(([key,d]) => {
    if (!identifier(key) || !object(d) || key !== d.id) fail('design identity');
    keys(d,['id','profile','dimensions','material','preferences','dimensionLocks']);
    if (!validDimensionLocks(d.dimensionLocks) || (d.dimensionLocks &&
        (doc.version < 3 || (d.profile?.kind !== 'default' && d.profile?.sectionKind !== 'complete-exterior')))) {
      fail('dimension locks');
    }
    keys(d.preferences,['mirror','lockRight','preserveProfileProportions','construction']);
    if ('construction' in d.preferences && !validConstruction(d.preferences.construction)) fail('construction references');
    keys(d.material,['opacity','metalness','roughness','flatShading','solid']);
    if ('solid' in d.material) {
      if (doc.version < 5) fail('Solid appearance requires Ware v5');
      if (!validSolidAppearance(d.material.solid)) fail('Solid appearance');
    }
    validateParameters(d.dimensions); validateSource(d.profile);
    if (doc.version < 4 && usesDrawingTools(d)) fail('drawing tools require Ware v4');
    if (doc.version < 3 && 'rimRoundness' in d.dimensions) fail('rim roundness requires Ware v3');
    if (doc.version === ORIGINAL_VERSION && hasTermination(d.dimensions)) fail('rim termination requires Ware v2');
    if (d.profile.legacySamples && d.profile.conflict !== !profilesAgree(d.profile.legacySamples, d.profile.editor, d.dimensions.height, d.dimensions.diameter)) fail('inconsistent conflict diagnostic');
    if (!object(d.preferences) || ['mirror','lockRight','preserveProfileProportions'].some(k => typeof d.preferences[k] !== 'boolean')) fail('profile preferences');
    if (!object(d.material) || ['opacity','metalness','roughness'].some(k => !number(d.material[k],0,1)) || typeof d.material.flatShading !== 'boolean') fail('material');
  });
  const placementIds = new Set();
  doc.placements.forEach(p => {
    if (!object(p) || !identifier(p.id) || placementIds.has(p.id) || !Object.prototype.hasOwnProperty.call(doc.designs,p.designId) ||
        !Number.isFinite(p.x) || !Number.isFinite(p.y)) fail('placement');
    keys(p,['id','designId','x','y']);
    placementIds.add(p.id);
  });
  const w = doc.workspace;
  if (!object(w) || !placementIds.has(w.activePlacementId) || !object(w.view) || !object(w.theme)) fail('workspace');
  keys(w,['activePlacementId','view','theme']);
  keys(w.view,['activeView','zoom','renderMode','showFillLine','showDimensions','viewport']);
  keys(w.theme,['strokeColor','pathStrokeColor']);
  if (!['2D','3D'].includes(w.view.activeView) || !number(w.view.zoom,.001) || !['surface','technical','wireframe'].includes(w.view.renderMode) ||
      ['showFillLine','showDimensions'].some(k => typeof w.view[k] !== 'boolean')) fail('view');
  if (w.view.viewport !== null) keys(w.view.viewport,['width','height']);
  if (w.view.viewport !== null && (!object(w.view.viewport) || !number(w.view.viewport.width,1) || !number(w.view.viewport.height,1))) fail('viewport');
  if (['strokeColor','pathStrokeColor'].some(k => typeof w.theme[k] !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(w.theme[k]))) fail('theme');
  return doc;
}
export function documentToState(document) {
  validateDocument(document);
  return stateFromValidatedDocument(document);
}
function stateFromValidatedDocument(document) {
  const placement = document.placements.find(p => p.id === document.workspace.activePlacementId);
  const d = document.designs[placement.designId], s = d.profile;
  const state = deserializeProject({ type:'vessel-project',version:6, name:document.name,
    dimensions:d.dimensions, material:d.material, ...document.workspace,
    profile:{ ...d.preferences, data:getDesignProfilePoints(s),
      editor:s.kind === 'bezier' ? s.editor : null } });
  if ('rimRoundness' in d.dimensions) {
    delete state.rimRadius;
    state.rimRoundness = d.dimensions.rimRoundness;
  }
  return { ...state, ...terminationFields(d.dimensions), ...(d.dimensionLocks && { dimensionLocks: clone(d.dimensionLocks) }),
    ...(d.preferences.construction && { construction: clone(d.preferences.construction) }),
    ...(d.material.solid && { solid: clone(d.material.solid) }),
    sectionKind:s.sectionKind, document };
}
const editorCoordinates = editor => editor && ({ mirror:editor.mirror, lockRight:editor.lockRight,
  datum: editor.datum, anchors:editor.anchors.map(({id, ...point}) => point) });

export function updateDocument(previous, state) {
  const doc = previous ? clone(previous) : { type:WARE_TYPE,version:ORIGINAL_VERSION,id:id(),name:'Untitled vessel',units:{length:'mm',volume:'mL'},designs:{},placements:[],workspace:{} };
  const designId = previous ? doc.placements.find(p => p.id === doc.workspace.activePlacementId).designId : id();
  if (!previous) { doc.placements.push({id:id(),designId,x:0,y:0}); doc.workspace.activePlacementId=doc.placements[0].id; }
  const persisted = serializeProject(state);
  // Keep the legacy Vessel codec and the old material values independent of
  // optional Ware finish data, including on updates from older state callers.
  const solid = state.solid === undefined ? doc.designs[designId]?.material.solid : state.solid;
  if (solid !== undefined) {
    if (!validSolidAppearance(solid)) fail('Solid appearance');
    persisted.material.solid = clone(solid);
  }
  // The legacy Vessel v6 codec has no termination field. Keep this extension
  // at the Ware boundary without redefining any of the historical formats.
  Object.assign(persisted.dimensions, terminationFields(doc.designs[designId]?.dimensions), terminationFields(state));
  if ('rimRoundness' in state) {
    delete persisted.dimensions.rimRadius;
    persisted.dimensions.rimRoundness = state.rimRoundness;
  }
  let source = sourceFromState(state, false, doc.designs[designId]?.profile);
  if (previous) {
    const before = documentToState(previous);
    if (before.sectionKind === state.sectionKind && JSON.stringify(before.customProfile) === JSON.stringify(state.customProfile) && JSON.stringify(editorCoordinates(before.editableProfile)) === JSON.stringify(editorCoordinates(state.editableProfile))) source=doc.designs[designId].profile;
  }
  if (source.legacySamples) source.conflict = !profilesAgree(source.legacySamples, source.editor, state.height, state.diameter);
  doc.designs[designId] = { ...doc.designs[designId], id:designId, profile:source, dimensions:persisted.dimensions,
    material:persisted.material, preferences:{...doc.designs[designId]?.preferences,
      ...(state.construction && { construction: clone(state.construction) }),
      mirror:state.mirror,lockRight:state.lockRight,preserveProfileProportions:state.preserveProfileProportions} };
  if ('dimensionLocks' in state) {
    if (state.dimensionLocks === undefined) delete doc.designs[designId].dimensionLocks;
    else doc.designs[designId].dimensionLocks = clone(state.dimensionLocks);
  }
  doc.workspace.view=persisted.view; doc.workspace.theme=persisted.theme;
  return validateDocument(versionDocument(doc));
}
export function readProject(json) {
  if (json?.type === WARE_TYPE) { validateDocument(json); return { ...stateFromValidatedDocument(clone(json)), requiresSaveAs:false }; }
  if (json?.type !== 'vessel-project' || !Number.isInteger(json.version) || json.version < 1 || json.version > 6) fail('unsupported legacy format');
  for (const key of ['dimensions','profile','view','material','theme']) if (json[key] !== undefined && !object(json[key])) fail(`legacy ${key}`);
  const p=json.profile || {}, dims=json.dimensions || {};
  const view=json.view || {}, material=json.material || {}, theme=json.theme || {};
  for (const k of ['opacity','metalness','roughness']) if (material[k] !== undefined && !number(material[k],0,1)) fail('legacy material');
  if (material.flatShading !== undefined && typeof material.flatShading !== 'boolean') fail('legacy material');
  for (const k of ['showFillLine','showDimensions','showMesh']) if (view[k] !== undefined && typeof view[k] !== 'boolean') fail('legacy view');
  if (view.activeView !== undefined && !['2D','3D'].includes(view.activeView)) fail('legacy view');
  if (view.renderMode !== undefined && !['surface','wireframe','technical'].includes(view.renderMode)) fail('legacy render mode');
  if (view.zoom !== undefined && !number(view.zoom,.001)) fail('legacy zoom');
  for (const k of ['strokeColor','pathStrokeColor']) if (theme[k] !== undefined && (typeof theme[k] !== 'string' || !/^#[0-9a-f]{3,8}$/i.test(theme[k]))) fail('legacy theme');
  if (p.data != null && !pointsValid(p.data)) fail('legacy sampled profile');
  if (p.editor != null && (!validateEditorModel(p.editor) || !p.data)) fail('legacy editor');
  for (const key of ['volume','height','diameter','thickness','fillLevel','rimRadius']) if (dims[key] !== undefined && (typeof dims[key] !== 'number' || !Number.isFinite(dims[key]))) fail(`legacy ${key}`);
  for (const k of ['mirror','lockRight','preserveProfileProportions']) if (p[k] !== undefined && typeof p[k] !== 'boolean') fail('legacy preferences');
  for (const k of ['height','diameter','thickness','volume']) if (dims[k] !== undefined && dims[k] <= 0) fail('legacy dimensions');
  if (dims.fillLevel !== undefined && !number(dims.fillLevel,1,100)) fail('legacy fill level');
  if (dims.rimRadius !== undefined && !number(dims.rimRadius,0,10)) fail('legacy rim');
  if (dims.volumeMode !== undefined && !['usable','capacity'].includes(dims.volumeMode)) fail('legacy volume mode');
  const state=deserializeProject(json);
  if (state.editableProfile) state.editableProfile = { ...state.editableProfile,
    mirror: state.editableProfile.mirror ?? state.mirror,
    lockRight: state.editableProfile.lockRight ?? state.lockRight };
  const document=updateDocument(null,state);
  const designId=document.placements[0].designId;
  document.designs[designId].profile=sourceFromState(state,true);
  document.name=state.projectName || 'Untitled vessel';
  document.migration={type:'vessel-project',version:json.version};
  validateDocument(document);
  return { ...documentToState(document), requiresSaveAs:true };
}
