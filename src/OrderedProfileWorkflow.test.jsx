/* eslint-disable testing-library/no-node-access, testing-library/no-container -- Tests inspect SVG path and control point coordinates without ARIA roles. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import ContainerSVG, { buildSideProfilePath } from './components/ContainerSVG';
import SVGImporter from './components/SVGImporter';
import { validProfiles } from './testFixtures/ordered/profiles';
import defaultProject from './testFixtures/step0/default.json';
import editableProject from './testFixtures/step0/editable.json';
import { readProject, updateDocument, documentToState } from './utils/wareDocument';
import { createEditorModel } from './utils/editableProfile';
import { deriveOrderedVessel } from './utils/orderedVesselGeometry';
import { growthDesign } from './testFixtures/ordered/growthProfiles';
beforeAll(async () => { await installTestGrowth(); });

const kind='complete-exterior';
jest.mock('./components/Cylinder',()=>function Preview({display, customProfile}){
  const payload=display?.payload;
  return <output data-testid="ordered-preview">{JSON.stringify({customProfile, ...payload?.measurements,
    profile:payload?.profile, closed:payload?.closed, capacity:display?.measurements?.capacity})}</output>;
});
beforeEach(()=>jest.spyOn(console,'log').mockImplementation(()=>{}));
afterEach(()=>{jest.restoreAllMocks();delete window.showOpenFilePicker;delete window.showSaveFilePicker;});
const preview=()=>JSON.parse(screen.getByTestId('ordered-preview').textContent);
function fixture(points=validProfiles.recessed) {
  const editor=createEditorModel(points,null,59,92,true,true,kind);
  const state={...readProject(defaultProject),customProfile:points,editableProfile:editor,sectionKind:kind,height:59,diameter:92,thickness:2,rimRadius:0};
  return updateDocument(null,state);
}
test('a new grid stays at startup size, an older file starts at its first drawing size, and Open resets both', async () => {
  const disk = readProject(defaultProject).document;
  const design = disk.designs[disk.placements[0].designId];
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const resize = height => {
    const field = screen.getByRole('spinbutton', { name: 'Overall height (mm)' });
    fireEvent.change(field, { target: { value: String(height) } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(preview().height).toBeCloseTo(height, 4);
  };
  let index = 0;
  window.showOpenFilePicker = async () => [{ getFile: async () =>
    ({ name: 'drawing' + ++index + '.json', text: async () => JSON.stringify(disk) }) }];
  function checkGrid(height) {
    click('Edit profile');
    click('Grid & snap');
    expect(+screen.getByLabelText('Height (mm)').value).toBeCloseTo(height, 8);
    click('Cancel');
  }
  render(<App />);
  resize(101);
  checkGrid(105.11);
  click('Open…');
  await screen.findByText('Opened drawing1.json');
  resize(93);
  checkGrid(93);
  resize(107);
  checkGrid(93);
  click('Open…');
  await screen.findByText('Opened drawing2.json');
  checkGrid(design.dimensions.height);
});

test('recess edit/Apply is atomic, Cancel isolated, undo/redo exact, file/editor round trips preserve geometry',async()=>{
  let disk=fixture();const id=disk.placements[0].designId;
  disk.designs.other={...disk.designs[id],id:'other'};
  const inactive=JSON.stringify(disk.designs.other);
  window.showOpenFilePicker=jest.fn(async()=>[{name:'synthetic.json',getFile:async()=>({name:'synthetic.json',text:async()=>JSON.stringify(disk)})}]);
  window.showSaveFilePicker=jest.fn(async()=>({name:'edited.json',createWritable:async()=>({write:async text=>{disk=JSON.parse(text);},close:async()=>{}})}));
  const {container}=render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));await screen.findByText('Opened synthetic.json');
  const original=preview();
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  expect(container.querySelector('.anchor').getAttribute('cx')).toBe('0');
  expect(Number(container.querySelector('.anchor').getAttribute('cy'))).toBe(56);
  fireEvent.click(screen.getByRole('button',{name:'Clear'}));
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
  expect(preview()).toEqual(original);
  expect(screen.getByRole('button',{name:'Undo'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  const svg=container.querySelector('.profile-editor svg');
  // Editor uses the SVG point transform when available. Supply a deterministic
  // identity transform so this integration test moves the actual first anchor.
  svg.createSVGPoint=()=>({x:0,y:0,matrixTransform(){return {x:this.x,y:this.y};}});
  svg.getScreenCTM=()=>({inverse:()=>({})});
  fireEvent.mouseDown(container.querySelector('.anchor'),{button:0,clientX:0,clientY:56});
  fireEvent.mouseMove(window,{clientX:0,clientY:54});
  fireEvent.mouseUp(window);
  fireEvent.click(screen.getByRole('button',{name:'Apply profile'}));
  const edited=preview();
  expect(edited.customProfile[0].y).toBe(5);
  expect(edited.height).toBe(59);expect(edited.diameter).toBe(92);
  fireEvent.click(screen.getByRole('button',{name:'Undo'}));expect(preview()).toEqual(original);
  expect(screen.getByRole('button',{name:'Undo'})).toBeDisabled();
  fireEvent.click(screen.getByRole('button',{name:'Redo'}));expect(preview()).toEqual(edited);
  fireEvent.click(screen.getByRole('button',{name:'Save as…'}));await screen.findByText('Saved edited.json');
  expect(JSON.stringify(disk.designs.other)).toBe(inactive);
  const source=JSON.stringify(disk.designs[id].profile);
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));await screen.findByText('Opened synthetic.json');
  expect(preview()).toEqual(edited);
  expect(JSON.stringify(disk.designs[id].profile)).toBe(source);
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  expect(Number(container.querySelector('.anchor').getAttribute('cy'))).toBe(54);
  expect(documentToState(disk).customProfile[0].y).toBe(5);
});
test('unsupported cavity is explicitly unavailable and cannot drive a target-volume edit',async()=>{
  const disk=fixture();
  const {profile,dimensions}=growthDesign('deep-crown');
  Object.assign(disk.designs[disk.placements[0].designId],{profile,dimensions});
  window.showOpenFilePicker=jest.fn(async()=>[{name:'returning.json',getFile:async()=>({name:'returning.json',text:async()=>JSON.stringify(disk)})}]);
  render(<App/>);fireEvent.click(screen.getByRole('button',{name:'Open…'}));await screen.findByText('Opened returning.json');
  expect(screen.getByText(/Capacity unavailable/)).toBeInTheDocument();
  const before=preview();
  expect(before).toMatchObject({closed:true, diameter:92, capacity:{available:false,workingMl:null}});
  expect(before.height).toBeCloseTo(65.4,10);
  const input=screen.getByRole('spinbutton',{name:'Volume (mL)'});
  expect(input).toBeDisabled();
  userEvent.type(input, '400{enter}');
  expect(input).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect(preview()).toEqual(before);
});

test('a locally undone conflict stays exact; splitting a segment requires confirmation and changes only new adjacency IDs', async () => {
  const imported = JSON.parse(JSON.stringify(editableProject));
  imported.profile.data[2].x -= 2;
  const disk = readProject(imported).document;
  const id = disk.placements[0].designId;
  const original = disk.designs[id].profile;
  expect(original.conflict).toBe(true);
  let saved;
  window.showOpenFilePicker = jest.fn(async () => [{ name: 'conflict.json',
    getFile: async () => ({ name: 'conflict.json', text: async () => JSON.stringify(disk) }) }]);
  window.showSaveFilePicker = jest.fn(async () => ({ name: saved ? 'edited.json' : 'copy.json', createWritable: async () => ({
    write: async text => { saved = JSON.parse(text); }, close: async () => {}
  }) }));
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  render(<App />);
  click('Open…');
  await screen.findByText(/Opened conflict.json.*original outline retained/);
  click('Edit profile');
  click('Clear');
  click('Undo');
  click('Apply profile');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  click('Save as…');
  await screen.findByText('Saved copy.json');
  expect(saved.designs[id].profile).toEqual(original);
  click('Edit profile');
  click('Insert point');
  const svg = screen.getByLabelText('Editable vessel profile');
  svg.createSVGPoint = () => ({ x: 0, y: 0, matrixTransform() { return this; } });
  svg.getScreenCTM = () => ({ inverse: () => ({}) });
  fireEvent.mouseDown(svg, { button: 0, clientX: 16, clientY: 100 });
  click('Apply profile');
  expect(screen.getByText(/conflicting samples/)).toHaveTextContent('complete exterior');
  click('Confirm profile replacement');
  expect(preview().customProfile[1]).toEqual({ x: 16, y: 0 });
  click('Save as…');
  await screen.findByText('Saved edited.json');
  const { anchors, segments } = saved.designs[id].profile.editor;
  expect(anchors).toHaveLength(4);
  expect([anchors[0].id, anchors[2].id, anchors[3].id]).toEqual(original.editor.anchors.map(a => a.id));
  expect(segments[2].id).toBe(original.editor.segments[1].id);
  expect(segments.map(s => s.id)).not.toContain(original.editor.segments[0].id);
  click('Undo');
  expect(preview().customProfile).toEqual(original.legacySamples);
});
test('2D uses the identical material section as 3D, and an unsupported exterior stays open',()=>{
  const points=validProfiles.recessed,geometry=deriveOrderedVessel(points,59,92,2,0);
  const {container,rerender}=render(<ContainerSVG height={59} diameter={92} strokeWidth={2} strokeColor="#333" customProfile={points} sectionKind={kind}/>);
  expect(container.querySelector('path').getAttribute('d')).toContain(' Z');
  expect(geometry.latheProfile.slice(0,points.length)).toEqual(points);
  expect(buildSideProfilePath(geometry.outerProfile,0,0,1)).toContain('M 0 -3 L 15 -3 L 30 0 L 36 0');
  rerender(<ContainerSVG height={59} diameter={92} strokeWidth={2} strokeColor="#333" customProfile={validProfiles.reversal} sectionKind={kind}/>);
  expect(container.querySelector('path').getAttribute('d')).not.toContain(' Z');
  expect(container.querySelector('g')).toHaveAttribute('fill','none');
});
test('SVG import preserves a recessed profile and rejects invalid input without replacing it',async()=>{
  const onProfileImported=jest.fn();const {container}=render(<SVGImporter onProfileImported={onProfileImported}/>);
  const input=container.querySelector('input[type=file]');
  const file=new File(['<svg><path d="M0 56 L15 56 L30 59 L36 59 L46 51 L46 0"/></svg>'],'recess.svg',{type:'image/svg+xml'});
  fireEvent.change(input,{target:{files:[file]}});
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,30));});
  expect(onProfileImported).toHaveBeenCalledWith(validProfiles.recessed,{sectionKind:kind});
  const invalid=new File(['<svg><path d="M0 0 L-10 10 L40 50"/></svg>'],'invalid.svg',{type:'image/svg+xml'});
  fireEvent.change(input,{target:{files:[invalid]}});
  expect(await screen.findByRole('alert')).toHaveTextContent('axis_crossing');
  expect(onProfileImported).toHaveBeenCalledTimes(1);
});

test('an ordered roundness repair stays mounted through a valid preview and can be cancelled or accepted', async () => {
  const disk = fixture();
  const design = disk.designs[disk.placements[0].designId];
  design.dimensions.rimRadius = 2;
  window.showOpenFilePicker = async () => [{ getFile: async () => ({
    name: 'radius.json', text: async () => JSON.stringify(disk)
  }) }];
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
  await screen.findByText('Opened radius.json');
  const radius = () => screen.queryByRole('spinbutton', { name: 'Rim roundness (%)' });
  const input = radius();
  const height = screen.getByRole('spinbutton', { name: 'Overall height (mm)' });
  const undo = screen.getByRole('button', { name: 'Undo' });
  expect(height).toBeDisabled();
  expect(preview().closed).toBe(true);
  expect(screen.getByText(/Showing the sharp rim/)).toBeInTheDocument();
  fireEvent.pointerDown(input, { clientX: 120 });
  fireEvent.pointerMove(input, { clientX: -80 });
  await screen.findByText(/Geometric brim/);
  expect(height).toBeEnabled();
  expect(radius()).toBe(input);
  expect(input).toHaveValue('0');
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input).toHaveValue('');
  expect(screen.getByText(/no equivalent percentage/)).toBeInTheDocument();
  expect(height).toBeDisabled();
  expect(undo).toBeDisabled();
  fireEvent.doubleClick(screen.getByText('Rim roundness'));
  expect(radius()).toHaveValue('0');
  expect(height).toBeEnabled();
  fireEvent.click(undo);
  expect(radius()).toHaveValue('');
  expect(screen.getByText(/Saved 2 mm rim has no equivalent percentage/)).toBeInTheDocument();
});
