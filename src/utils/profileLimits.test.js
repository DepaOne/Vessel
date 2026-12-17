import fixture from '../testFixtures/step0/default.json';
import { denseProfile } from '../testFixtures/denseProfile';
import { createEditorModel, sampleEditorProfile, validateEditorModel } from './editableProfile';
import { readProject, updateDocument, documentToState, identifyEditor } from './wareDocument';
import { editorLimitError, MAX_PROFILE_SOURCE_POINTS, MAX_EDITOR_SAMPLE_WORK, MAX_CURVE_SAMPLES } from './profileLimits';

const legacy = points => ({ ...fixture, profile: { ...fixture.profile, data: points } });

test.each([999, 1000, 1001, 9999, 10000])('%i sampled points remain saveable as editable anchors without simplification', count => {
  const points=denseProfile(count), original=JSON.stringify(points);
  const loaded=readProject(legacy(points));
  const editor=createEditorModel(loaded.customProfile,null,100,80);
  expect(editor.anchors).toHaveLength(count);
  const sampled=sampleEditorProfile(editor.anchors);
  expect(sampled).toHaveLength(count);
  sampled.forEach((point,i)=>{
    expect(point.x).toBe(points[i].x);
    expect(point.y).toBeCloseTo(points[i].y,10);
  });
  const saved=updateDocument(loaded.document,{...loaded,customProfile:sampled,editableProfile:editor});
  const reopened=documentToState(JSON.parse(JSON.stringify(saved)));
  expect(reopened.editableProfile.anchors).toHaveLength(count);
  expect(reopened.customProfile).toEqual(sampled);
  expect(updateDocument(saved,reopened)).toEqual(saved);
  expect(JSON.stringify(points)).toBe(original);
  expect(documentToState(loaded.document).customProfile).toEqual(points);
});

test('10,001 points are rejected consistently, without modifying the source',()=>{
  const points=denseProfile(MAX_PROFILE_SOURCE_POINTS+1), snapshot=JSON.stringify(points);
  const anchors=points.map(p=>({x:p.x,y:100-p.y}));
  expect(()=>readProject(legacy(points))).toThrow('sampled profile');
  expect(editorLimitError(anchors)).toMatch(/10,000 anchors/);
  expect(sampleEditorProfile(anchors)).toBeNull();
  expect(validateEditorModel({anchors})).toBeNull();
  const state=readProject(fixture);
  expect(()=>updateDocument(state.document,{...state,customProfile:points,editableProfile:{anchors,mirror:true,lockRight:true}})).toThrow('Bezier profile');
  expect(JSON.stringify(points)).toBe(snapshot);
});

test('sampling budget permits the boundary and rejects the next curve before sampling or saving',()=>{
  const anchors=denseProfile(MAX_PROFILE_SOURCE_POINTS).map(p=>({x:p.x,y:100-p.y}));
  const curves=Math.floor((MAX_EDITOR_SAMPLE_WORK-anchors.length)/(MAX_CURVE_SAMPLES-1));
  const curve = i => {
    const a=anchors[i], b=anchors[i+1];
    a.c2={x:a.x+(b.x-a.x)/3,y:a.y+(b.y-a.y)/3};
    b.c1={x:a.x+2*(b.x-a.x)/3,y:a.y+2*(b.y-a.y)/3};
  };
  for(let i=0;i<curves;i++) curve(i);
  expect(editorLimitError(anchors)).toBeNull();
  const state=readProject(fixture);
  const editor=identifyEditor({anchors,mirror:true,lockRight:true});
  const sampled=sampleEditorProfile(anchors);
  expect(sampled).not.toBeNull();
  expect(()=>updateDocument(null,{...state,editableProfile:editor,customProfile:sampled})).not.toThrow();
  curve(curves);
  const original=JSON.stringify(anchors);
  expect(editorLimitError(anchors)).toMatch(/sampling budget/);
  expect(sampleEditorProfile(anchors)).toBeNull();
  expect(validateEditorModel({anchors})).toBeNull();
  expect(()=>updateDocument(null,{...state,editableProfile:{anchors,mirror:true,lockRight:true},customProfile:sampled})).toThrow('Bezier profile');
  expect(JSON.stringify(anchors)).toBe(original);
});

test('the exact sampling-work boundary is inclusive',()=>{
  const curves=925;
  const count=MAX_EDITOR_SAMPLE_WORK-curves*(MAX_CURVE_SAMPLES-1);
  const anchors=denseProfile(count).map(p=>({...p}));
  for(let i=0;i<curves;i++) {
    anchors[i].c2={x:40,y:0};
    anchors[i+1].c1={x:40,y:1};
  }
  expect(editorLimitError(anchors)).toBeNull();
  anchors.push({x:40,y:101});
  expect(anchors.length).toBeLessThan(MAX_PROFILE_SOURCE_POINTS);
  expect(editorLimitError(anchors)).toMatch(/sampling budget/);
});
