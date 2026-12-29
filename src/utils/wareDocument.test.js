import defaultProject from '../testFixtures/step0/default.json';
import editableProject from '../testFixtures/step0/editable.json';
import legacyProject from '../testFixtures/step0/legacy.json';
import { readProject, updateDocument, documentToState, validateDocument, versionDocument, WARE_VERSION } from './wareDocument';
import { deserializeProject } from './saveLoad';
import { sampleEditorProfile } from './editableProfile';
import { createConstruction } from '../domain/profileConstruction';
import { defaultSolidAppearance, getSolidAppearance, solidFinishes } from '../domain/solidAppearance';
const copy = x => JSON.parse(JSON.stringify(x));
const design = doc => doc.designs[doc.placements[0].designId];

test('Ware v3 stores exact percentage intent with no derived radius and protects older codecs', () => {
  const prior = readProject(defaultProject).document;
  const rimRoundness = 31.456789123;
  const saved = updateDocument(prior, { ...documentToState(prior), rimRoundness });
  expect(saved.version).toBe(3);
  expect(design(saved).dimensions).not.toHaveProperty('rimRadius');
  const reopened = readProject(copy(saved));
  expect(reopened.rimRoundness).toBe(rimRoundness);
  expect(reopened).not.toHaveProperty('rimRadius');
  expect(updateDocument(saved, reopened)).toEqual(saved);
  expect(design(prior).dimensions.rimRadius).toBe(0);
  for (const version of [1, 2]) expect(() => readProject({ ...saved, version })).toThrow('Ware v3');
  for (const patch of [{ rimRadius: 0 }, { rimRoundness: -1 }, { rimRoundness: 100.01 },
    { rimRoundness: '50' }, { rimRoundness: null }]) {
    const bad = copy(saved);
    Object.assign(design(bad).dimensions, patch);
    expect(() => readProject(bad)).toThrow('rim roundness');
  }
});

test.each([defaultProject, editableProject, legacyProject])('$name migrates without changing dimensions, outline or handles', project => {
  const expected = deserializeProject(project), loaded = readProject(project);
  expect(loaded.requiresSaveAs).toBe(true);
  expect(loaded.document.type).toBe('ware-project');
  expect(loaded.customProfile).toEqual(expected.customProfile);
  for (const key of ['height','diameter','thickness','rimRadius','volume','fillLevel']) expect(loaded[key]).toBe(expected[key]);
  const anchors = expected.editableProfile?.anchors ?? [];
  anchors.forEach((a,i) => expect(loaded.editableProfile.anchors[i]).toEqual(expect.objectContaining(a)));
  const reopened = readProject(copy(loaded.document));
  expect(reopened.requiresSaveAs).toBe(false);
  expect(reopened.document).toEqual(loaded.document);
  expect(updateDocument(reopened.document,reopened)).toEqual(reopened.document);
  expect(() => deserializeProject(loaded.document)).toThrow();
});

test.each([1,2,3,4,5,6])('known legacy version %s uses documented missing-field defaults', version => {
  const loaded=readProject({type:'vessel-project',version});
  expect(loaded.height).toBe(100); expect(loaded.diameter).toBe(110);
  expect(loaded.volume).toBe(900); expect(loaded.fillLevel).toBe(90);
  expect(loaded.document.placements).toHaveLength(1);
});

test('mismatching sources are retained and displayed exactly through edits and repeated saves', () => {
  const project=copy(editableProject); project.profile.data[5].x += 10;
  const loaded=readProject(project), source=design(loaded.document).profile;
  expect(source.conflict).toBe(true);
  expect(source.legacySamples).toEqual(project.profile.data);
  expect(loaded.customProfile).toEqual(project.profile.data);
  const updated=updateDocument(loaded.document,{...loaded,height:120,thickness:3});
  expect(design(updated).profile).toEqual(source);
  expect(documentToState(updated).customProfile).toEqual(project.profile.data);
  expect(design(readProject(editableProject).document).profile.conflict).toBe(false);
});

test('fresh Bezier source persists curves, not derived samples, with stable IDs', () => {
  const state=readProject(editableProject);
  state.customProfile=sampleEditorProfile(state.editableProfile.anchors);
  const doc=updateDocument(null,state), source=design(doc).profile;
  expect(source.kind).toBe('bezier');
  expect(source.legacySamples).toBeUndefined();
  expect(source.points).toBeUndefined();
  expect(documentToState(doc).customProfile).toEqual(state.customProfile);
  const updated=updateDocument(doc,{...documentToState(doc),height:130});
  expect(design(updated).profile).toEqual(source);
});

test('multiple designs and placements survive editing the active design', () => {
  const doc=readProject(defaultProject).document;
  doc.designs.second={...copy(design(doc)),id:'second'};
  doc.placements.push({id:'second-placement',designId:'second',x:200,y:0});
  const before=copy(doc), changed=updateDocument(doc,{...documentToState(doc),height:123});
  expect(changed.designs.second).toEqual(before.designs.second);
  expect(changed.placements).toEqual(before.placements);
  expect(doc).toEqual(before);
  expect(readProject(copy(changed)).document).toEqual(changed);
});

test.each([
  ['future version', d => { d.version=WARE_VERSION + 1; }],
  ['unknown field', d => { d.mesh={}; }],
  ['units', d => { d.units.length='in'; }],
  ['negative height', d => { design(d).dimensions.height=-1; }],
  ['numeric string', d => { design(d).dimensions.height='100'; }],
  ['nonfinite value', d => { design(d).dimensions.height=Infinity; }],
  ['missing target', d => { delete design(d).dimensions.volume; }],
  ['bad fill', d => { design(d).dimensions.fillLevel=0; }],
  ['unknown design', d => { d.placements[0].designId='missing'; }],
  ['duplicate placement', d => { d.placements.push(copy(d.placements[0])); }],
  ['bad selection', d => { d.workspace.activePlacementId='missing'; }],
  ['invalid handle', d => { design(d).profile.editor.anchors[1].c2.x=null; }],
  ['duplicate anchors', d => { const a=design(d).profile.editor.anchors; a[1].id=a[0].id; }],
  ['invalid segment', d => { design(d).profile.editor.segments[0].type='arc'; }],
  ['invalid samples', d => { design(d).profile.legacySamples[0].x=null; }],
  ['missing conflict flag', d => { delete design(d).profile.conflict; }]
])('rejects %s without mutating input', (label, mutate) => {
  const doc=copy(readProject(editableProject).document); mutate(doc);
  const snapshot=JSON.stringify(doc);
  expect(() => validateDocument(doc)).toThrow();
  expect(() => readProject(doc)).toThrow();
  expect(JSON.stringify(doc)).toBe(snapshot);
});

test.each([
  {type:'vessel-project',version:7}, {type:'vessel-project',version:0},
  {type:'vessel-project',version:1.5}, {type:'vessel-project',version:'6'},
  {...defaultProject,dimensions:{height:null}},
  {...defaultProject,profile:{data:[{x:0,y:0}]}},
  {...editableProject,profile:{...editableProject.profile,editor:{anchors:[{x:0,y:0},{x:1,y:1,c1:{x:'bad',y:2}}]}}}
])('rejects malformed/unsupported legacy input %#', project => {
  expect(() => readProject(project)).toThrow();
});

test('surviving anchors keep identity through editor fitting and insertion', () => {
  const {createEditorModel}=require('./editableProfile');
  const {identifyEditor}=require('./wareDocument');
  const loaded=readProject(editableProject);
  const model=createEditorModel(loaded.customProfile,loaded.editableProfile,150,100);
  expect(model.anchors.map(a=>a.id)).toEqual(loaded.editableProfile.anchors.map(a=>a.id));
  const oldIds=model.anchors.map(a=>a.id);
  model.anchors.splice(1,0,{x:10,y:150});
  const edited=identifyEditor(model,loaded.editableProfile);
  expect(edited.anchors.filter(a=>oldIds.includes(a.id)).map(a=>a.id)).toEqual(oldIds);
  expect(oldIds).not.toContain(edited.anchors[1].id);
  expect(edited.segments[2].id).toBe(loaded.editableProfile.segments[1].id);
});

test.each([
  {view:{zoom:'wrong'}}, {view:{showFillLine:'yes'}},
  {material:{roughness:'wrong'}}, {theme:{strokeColor:null}}
])('legacy defaults do not hide supplied malformed values %#', fields => {
  expect(()=>readProject({...defaultProject,...fields})).toThrow();
});

test('a Ware file cannot conceal disagreeing source representations', () => {
  const doc=readProject(editableProject).document;
  design(doc).profile.legacySamples[5].x += 10;
  expect(()=>readProject(doc)).toThrow('conflict diagnostic');
});

test.each([
  { rimMode: 'normal' }, { rimMode: 'horizontal', rimAngle: 35.1234567890123 },
  { rimMode: 'custom', rimAngle: -70 }, { rimAngle: 70 }
])('explicit termination upgrades only the copy and round-trips %o', fields => {
  const state = { ...readProject(defaultProject), customProfile: [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 90 }],
    sectionKind: 'complete-exterior', rimRadius: 1.5 };
  const old = updateDocument(null, state);
  const untouched = copy(old);
  expect(old.version).toBe(1);
  expect(versionDocument(old)).toBe(old);
  expect(updateDocument(old, state)).toEqual(old);
  const doc = updateDocument(old, { ...state, ...fields });
  expect(doc.version).toBe(2);
  expect(old).toEqual(untouched);
  expect(design(doc)).toEqual({ ...design(old), dimensions: { ...design(old).dimensions, ...fields } });
  const opened = readProject(copy(doc));
  expect(opened).toMatchObject({ requiresSaveAs: false, rimRadius: 1.5, ...fields });
  expect(updateDocument(doc, opened)).toEqual(doc);
  expect(design(updateDocument(doc, { ...state, height: 110 })).dimensions).toMatchObject(fields);
  const wrong = { ...doc, version: 1 };
  expect(() => readProject(wrong)).toThrow('Ware v2');
  expect(versionDocument(wrong)).toEqual(doc);
  expect(wrong.version).toBe(1);
});

test.each([
  { rimMode: 'cap' }, { rimMode: null }, { rimAngle: '15' }, { rimAngle: null },
  { rimAngle: -70.001 }, { rimAngle: 70.001 }, { rimAngle: Infinity }
])('Ware v2 rejects malformed termination %o', fields => {
  const doc = { ...readProject(defaultProject).document, version: 2 };
  Object.assign(design(doc).dimensions, fields);
  expect(() => readProject(doc)).toThrow('rim termination');
});

test('v2 termination on an inactive design survives an unrelated edit and legacy migration remains explicit', () => {
  const loaded = readProject(editableProject);
  const doc = copy(loaded.document);
  const second = { ...copy(design(doc)), id: 'inactive' };
  Object.assign(second.dimensions, { rimMode: 'custom', rimAngle: -47.15 });
  doc.designs.inactive = second;
  const upgraded = versionDocument(doc);
  const saved = updateDocument(upgraded, { ...documentToState(upgraded), thickness: 3 });
  expect(saved.version).toBe(2);
  expect(readProject(copy(saved)).document.designs.inactive).toEqual(second);
  expect(design(saved).profile).toEqual(design(loaded.document).profile);
  expect(saved.migration).toEqual(loaded.document.migration);
  expect(design(saved).dimensions).not.toHaveProperty('rimMode');
});

test('Ware v4 keeps guide heights and anchor behaviour through Save, Reopen and subsequent edits', () => {
  const { document } = readProject(editableProject);
  const construction = { ...createConstruction(), baseline: -7.625, rows: 9, width: 203.45 };
  construction.guides.push({ id: 'guide-2', axis: 'y', value: -2.125 });
  construction.snap.horizontal = true;
  const updated = updateDocument(document, { ...documentToState(document), construction });
  expect(updated.version).toBe(4);
  expect(design(updated).profile).toEqual(design(document).profile);
  const active = design(updated);
  active.profile.editor.anchors[1].behavior = 'corner';
  const loaded = readProject(copy(updated));
  expect(loaded.editableProfile.anchors[1].behavior).toBe('corner');
  expect(loaded.construction).toEqual(construction);
  expect(loaded.document.migration).toEqual(document.migration);
  expect(updateDocument(loaded.document, loaded)).toEqual(updated);
  expect(() => readProject({ ...updated, version: 3 })).toThrow('Ware v4');
  delete active.preferences.construction;
  expect(versionDocument({ ...updated, version: 3 }).version).toBe(4);
  active.profile.editor.anchors[1].behavior = 'unknown';
  expect(() => readProject(updated)).toThrow('anchor behavior');
  expect(design(document).preferences).not.toHaveProperty('construction');
});

test('malformed and duplicate drawing references are rejected on load', () => {
  const { document } = readProject(defaultProject);
  document.version = 4;
  const guide = { id: 'guide', axis: 'x', value: 3.25 };
  for (const changes of [{ guides: [guide, guide] }, { guides: [{ ...guide, value: null }] },
    { rows: 1.5 }, { snap: {} }, { width: 0 }, { transientSelection: [] }]) {
    design(document).preferences.construction = { ...createConstruction(), ...changes };
    expect(() => readProject(document)).toThrow('construction references');
  }
});

test('legacy finish interpretation leaves all older Ware and Vessel source values untouched', () => {
  const legacy = { ...editableProject, material: { opacity: .25, metalness: .95, roughness: .04, flatShading: true } };
  for (const [strokeColor, rgb] of [
    ['#363636', null], ['#beF', '#bbeeff'], ['#f004', '#ff0000'], ['#6FA099', '#6fa099'], ['#263841aa', '#263841']
  ]) {
    const { document } = readProject({ ...legacy, theme: { ...legacy.theme, strokeColor } });
    const expected = rgb ? { ...defaultSolidAppearance, finish: 'custom', customColor: rgb } : defaultSolidAppearance;
    for (const version of [1, 2, 3, 4]) {
      const input = { ...document, version };
      const read = readProject(copy(input));
      expect(getSolidAppearance(design(read.document), read.strokeColor)).toEqual(expected);
      expect(read.document).toEqual(input);
      expect(design(input).material).toEqual(legacy.material);
      expect(updateDocument(read.document, read)).toEqual(input);
    }
  }
});

test('Ware v5 keeps finish, the separate custom colour and per-piece grain through ordinary edits', () => {
  const prior = readProject(editableProject).document;
  const second = { ...copy(design(prior)), id: 'second' };
  second.preferences.construction = createConstruction();
  prior.designs.second = second;
  prior.placements.push({ id: 'other', designId: 'second', x: 30, y: -75 });
  prior.version = 4;
  let doc = prior;
  for (const finish of Object.keys(solidFinishes)) {
    const solid = { finish, customColor: '#012abf', grain: 178.625 };
    doc = updateDocument(doc, { ...documentToState(doc), solid });
    expect(doc.version).toBe(5);
    expect(design(doc).material).toEqual({ ...design(prior).material, solid });
    expect(design(doc).profile).toEqual(design(prior).profile);
    expect(doc.designs.second).toEqual(second);
    expect(doc.workspace).toEqual(prior.workspace);
    const reopened = readProject(copy(doc));
    expect(reopened.solid).toEqual(solid);
    expect(getSolidAppearance(design(reopened.document), '#ffffff')).toEqual(solid);
    expect(updateDocument(reopened.document, reopened)).toEqual(doc);
    const downgraded = { ...doc, version: 4 };
    expect(() => readProject(downgraded)).toThrow('Solid appearance requires Ware v5');
  }
  const changed = documentToState(doc);
  delete changed.solid;
  const updated = updateDocument(doc, { ...changed, thickness: 4 });
  expect(design(updated).material).toEqual(design(doc).material);
  expect(design(prior).material).not.toHaveProperty('solid');
});

test('invalid Solid records, accidental scene state and unsupported appearances fail validation', () => {
  const { document } = readProject(defaultProject);
  document.version = 5;
  const solid = defaultSolidAppearance;
  for (const value of [
    null, undefined, [], {}, { ...solid, finish: 'constructor' }, { ...solid, finish: 'clay' },
    { ...solid, grain: -1 }, { ...solid, grain: '1' }, { ...solid, grain: Infinity }, { ...solid, grain: 200.1 },
    { ...solid, customColor: '#fff' }, { ...solid, customColor: '#ffffff00' }, { ...solid, customColor: 'red' },
    { ...solid, lighting: 'gallery' }, { ...solid, disclosure: true }, { ...solid, exposure: 1 }
  ]) {
    design(document).material.solid = value;
    expect(() => readProject(document)).toThrow('Solid appearance');
  }
});
