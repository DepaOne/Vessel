/** @jest-environment node */
import baseline from '../testFixtures/step2a/parameter-baseline.json';
import defaultProject from '../testFixtures/step0/default.json';
import editableProject from '../testFixtures/step0/editable.json';
import legacyProject from '../testFixtures/step0/legacy.json';
import { readProject, updateDocument, documentToState } from '../utils/wareDocument';
import { editDocumentDesign, editDesign, resolveParameterEdit } from './parameterEditing';

jest.mock('react', () => { throw new Error('Domain must not import React'); });
jest.mock('three', () => { throw new Error('Domain must not import Three.js'); });

const fixtures = { default: defaultProject, editable: editableProject, legacy: legacyProject };
const parameterNames = { volume: 'targetUsableVolume', thickness: 'wallThickness', fillLevel: 'fillPercentage' };
const freeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value); Object.values(value).forEach(freeze);
  }
  return value;
};
const selected = doc => doc.designs[doc.placements[0].designId];
const fields = design => ({ ...design.dimensions, preserveProfileProportions: design.preferences.preserveProfileProportions });

// Captured from the original App handlers at 4bf9183 before extraction; expected
// values are fixed data, not produced with the new implementation or its helpers.
test.each(baseline)(
  '$fixture lock=$lock edits=$edits preserves original handler results', ({fixture,lock,edits,expected}) => {
    let doc = readProject(fixtures[fixture]).document;
    selected(doc).preferences.preserveProfileProportions = lock;
    const source = selected(doc).profile;
    edits.forEach(([parameter,value],i) => {
      freeze(doc);
      doc = editDocumentDesign(doc, {type:'set-parameter',designId:selected(doc).id,parameter:parameterNames[parameter] || parameter,value});
      expect(fields(selected(doc))).toEqual({...expected[i],volumeMode:'usable'});
      expect(selected(doc).profile).toBe(source);
    });
  }
);

const intention = (design, parameter, value) => ({ type:'set-parameter',designId:design.id,parameter,value });
const sequence = [
  ['height',120], ['preserveProfileProportions',false], ['diameter',88],
  ['targetUsableVolume',350], ['wallThickness',3], ['rimRadius',4],
  ['fillPercentage',65], ['preserveProfileProportions',true], ['height',90]
];

test.each(Object.entries(fixtures))('%s mixed edits round-trip with sources and identities intact', (name, fixture) => {
  let doc=readProject(fixture).document;
  const original=JSON.stringify(doc), source=selected(doc).profile;
  doc.designs.inactive={...selected(readProject(defaultProject).document),id:'inactive'};
  const inactive=doc.designs.inactive;
  const workspace=doc.workspace, placements=doc.placements, migration=doc.migration;
  for(const [parameter,value] of sequence) {
    freeze(doc);
    const before=doc;
    doc=editDocumentDesign(doc,intention(selected(doc),parameter,value));
    expect(doc).not.toBe(before);
    expect(doc.designs.inactive).toBe(inactive);
    expect(selected(doc).profile).toBe(source);
    expect(selected(doc).material).toBe(selected(before).material);
    expect(doc.workspace).toBe(workspace);
    expect(doc.placements).toBe(placements);
    expect(doc.migration).toBe(migration);
    const reopened=readProject(JSON.parse(JSON.stringify(doc))).document;
    expect(reopened).toEqual(doc);
    expect(updateDocument(reopened,documentToState(reopened))).toEqual(doc);
  }
  expect(JSON.stringify(source)).toBe(JSON.stringify(selected(JSON.parse(original)).profile));
});

test('a fresh Bezier source derives temporary samples without persisting geometry',()=>{
  const state=readProject(editableProject);
  let doc=updateDocument(null,state);
  const source=selected(doc).profile;
  expect(source.legacySamples).toBeUndefined();
  for(const [parameter,value] of sequence) doc=editDocumentDesign(freeze(doc),intention(selected(doc),parameter,value));
  expect(selected(doc).profile).toBe(source);
  expect(Object.keys(source).sort()).toEqual(['editor','kind']);
  expect(readProject(JSON.parse(JSON.stringify(doc))).document).toEqual(doc);
});

test('targets stable design identity independently of active selection',()=>{
  const doc=readProject(defaultProject).document;
  const active=selected(doc);
  doc.designs.other={...selected(readProject(legacyProject).document),id:'other'};
  const next=editDocumentDesign(freeze(doc),intention(doc.designs.other,'height',120));
  expect(selected(next)).toBe(active);
  expect(next.designs.other.dimensions.height).toBe(120);
  expect(next.designs.other.profile).toBe(doc.designs.other.profile);
  expect(next.workspace).toBe(doc.workspace);
});

test('never reads or derives the inactive profile during a parameter adjustment',()=>{
  const doc=readProject(defaultProject).document;
  const inactive={id:'inactive'};
  Object.defineProperty(inactive,'profile',{get(){throw new Error('Inactive geometry was accessed');},enumerable:true});
  doc.designs.inactive=inactive;
  const next=editDocumentDesign(doc,intention(selected(doc),'wallThickness',3));
  expect(next.designs.inactive).toBe(inactive);
});

test('dimension-dependent conflict diagnostic updates without replacing either source',()=>{
  const fixture=JSON.parse(JSON.stringify(editableProject));
  fixture.profile.data[5].x += .005;
  const doc=readProject(fixture).document, source=selected(doc).profile;
  expect(source.conflict).toBe(false);
  const next=editDocumentDesign(freeze(doc),intention(selected(doc),'height',1000));
  expect(selected(next).profile.conflict).toBe(true);
  expect(selected(next).profile.legacySamples).toBe(source.legacySamples);
  expect(selected(next).profile.editor).toBe(source.editor);
  expect(source.conflict).toBe(false);
  expect(readProject(JSON.parse(JSON.stringify(next))).document).toEqual(next);
});

test.each([
  {parameter:'height',value:NaN}, {parameter:'height',value:Infinity},
  {parameter:'height',value:'120'}, {parameter:'preserveProfileProportions',value:1},
  {parameter:'newConstraint',value:1}, {type:'solve-constraints',parameter:'height',value:120},
  {designId:'absent',parameter:'height',value:120}
])('invalid intention fails without changing the document %#', patch=>{
  const doc=freeze(readProject(defaultProject).document), original=JSON.stringify(doc);
  expect(()=>editDocumentDesign(doc,{...intention(selected(doc),'height',120),...patch})).toThrow();
  expect(JSON.stringify(doc)).toBe(original);
});

test('low-level adapter requires the same stable target and explicit derived input',()=>{
  const design=selected(readProject(defaultProject).document);
  expect(()=>editDesign(design,{...intention(design,'height',120),designId:'wrong'})).toThrow('target');
  expect(()=>resolveParameterEdit(design,intention(design,'height',120))).toThrow('profile points');
});
