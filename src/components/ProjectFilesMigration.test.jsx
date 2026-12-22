import React from 'react';
import {fireEvent,render,screen,waitFor} from '@testing-library/react';
import ProjectFiles from './ProjectFiles';
import legacy from '../testFixtures/step0/editable.json';
import {readProject} from '../utils/wareDocument';
const handle = (name, data=legacy) => ({name,
  getFile:jest.fn(async()=>({name,text:async()=>JSON.stringify(data)})),
  createWritable:jest.fn(async()=>({write:jest.fn(async()=>{}),close:jest.fn(async()=>{}),abort:jest.fn(async()=>{})}))});
const click = name => fireEvent.click(screen.getByRole('button',{name,exact:true}));

test('saving a percentage copy protects an opened v2 radius file', async () => {
  const doc = readProject(legacy).document;
  doc.version = 2;
  const original = handle('Absolute.json', doc);
  const copy = handle('Percentage.json');
  window.showOpenFilePicker = jest.fn(async () => [original]);
  window.showSaveFilePicker = jest.fn().mockResolvedValueOnce(original).mockResolvedValueOnce(copy);
  render(<ProjectFiles getProject={() => doc} onLoad={jest.fn()} />);
  click('Open…');
  await screen.findByText('Opened Absolute.json');
  const d = doc.designs[doc.placements[0].designId].dimensions;
  delete d.rimRadius;
  d.rimRoundness = 50;
  doc.version = 3;
  click('Save');
  expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(original.createWritable).not.toHaveBeenCalled();
  click('Save');
  await screen.findByText('Saved Percentage.json');
  expect(copy.createWritable).toHaveBeenCalledTimes(1);
});
const setup = async () => {
  const original=handle('Original.json'), onLoad=jest.fn();
  window.showOpenFilePicker=jest.fn(async()=>[original]);
  window.showSaveFilePicker=jest.fn();
  render(<ProjectFiles getProject={()=>readProject(legacy).document} onLoad={onLoad}/>);
  click('Open…'); await screen.findByText('Opened Original.json');
  return {original,onLoad};
};
afterEach(()=>{delete window.showOpenFilePicker;delete window.showSaveFilePicker;jest.restoreAllMocks();});

test('migration forces Save As; original aliases are blocked before writing even after successful save',async()=>{
  const {original}=await setup(), alias=handle('Renamed original.json'), destination=handle('Ware.json');
  alias.isSameEntry=jest.fn(async()=>true);
  destination.isSameEntry=jest.fn(async()=>false);
  window.showSaveFilePicker.mockResolvedValueOnce(alias).mockResolvedValueOnce(destination).mockResolvedValueOnce(alias);
  click('Save'); expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(alias.createWritable).not.toHaveBeenCalled();expect(original.createWritable).not.toHaveBeenCalled();
  click('Save'); await screen.findByText('Saved Ware.json');
  expect(window.showSaveFilePicker).toHaveBeenCalledWith(expect.objectContaining({suggestedName:'Original-ware.json'}));
  click('Save'); await screen.findByText('Saved Ware.json');
  expect(window.showSaveFilePicker).toHaveBeenCalledTimes(2);
  click('Save as…'); await screen.findByRole('alert');
  expect(alias.createWritable).not.toHaveBeenCalled();
});

test('cancel and write/close failures retain original name, work and migration requirement',async()=>{
  const {original,onLoad}=await setup(), destination=handle('Ware.json');
  const stream={write:jest.fn(async()=>{}),close:jest.fn(async()=>{throw new Error('Close failed');}),abort:jest.fn(async()=>{})};
  destination.createWritable.mockResolvedValue(stream);
  window.showSaveFilePicker.mockRejectedValueOnce(new DOMException('Cancelled','AbortError')).mockResolvedValueOnce(destination).mockResolvedValueOnce(original);
  click('Save'); await waitFor(()=>expect(screen.getByRole('button',{name:'Save',exact:true})).toBeEnabled());
  expect(screen.getByRole('status')).toHaveTextContent('Opened Original.json');
  click('Save'); expect(await screen.findByRole('alert')).toHaveTextContent('Close failed');
  expect(stream.abort).toHaveBeenCalled();expect(onLoad).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Project name')).toHaveValue('Original');
  click('Save'); expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(original.createWritable).not.toHaveBeenCalled();
});

test('failed and cancelled loads retain the active document and protected destination',async()=>{
  const {original,onLoad}=await setup();
  original.getFile.mockResolvedValue({name:'Broken.json',text:async()=>'{broken'});
  click('Open…'); await screen.findByRole('alert');
  window.showOpenFilePicker.mockRejectedValueOnce(new DOMException('Cancelled','AbortError'));
  click('Open…'); await waitFor(()=>expect(screen.getByRole('button',{name:'Open…'})).toBeEnabled());
  expect(onLoad).toHaveBeenCalledTimes(1);expect(screen.getByLabelText('Project name')).toHaveValue('Original');
  window.showSaveFilePicker.mockResolvedValue(original);
  click('Save'); expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(original.createWritable).not.toHaveBeenCalled();
});

test('conflict warning is visible without replacing the stored outline',async()=>{
  const project=JSON.parse(JSON.stringify(legacy)); project.profile.data[5].x+=10;
  const onLoad=jest.fn(); window.showOpenFilePicker=jest.fn(async()=>[handle('Conflict.json',project)]);
  render(<ProjectFiles getProject={()=>null} onLoad={onLoad}/>);
  click('Open…'); await screen.findByText(/curves and samples differ/);
  expect(onLoad.mock.calls[0][0].customProfile).toEqual(project.profile.data);
});

test('fallback migration download uses a distinct name',async()=>{
  URL.createObjectURL=jest.fn(()=> 'blob:test');
  const anchor=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
  window.showOpenFilePicker=jest.fn(async()=>[handle('Original.json')]);
  render(<ProjectFiles getProject={()=>readProject(legacy).document} onLoad={jest.fn()}/>);
  click('Open…'); await screen.findByText('Opened Original.json');
  click('Download'); await screen.findByText('Download started: Original-ware.json');
  expect(anchor.mock.instances[0].download).toBe('Original-ware.json');
});

test('malformed Ware load cannot replace the active project or its save destination',async()=>{
  const {original,onLoad}=await setup();
  const malformed=readProject(legacy).document;
  malformed.placements[0].designId='absent';
  original.getFile.mockResolvedValue({name:'Malformed.json',text:async()=>JSON.stringify(malformed)});
  click('Open…'); expect(await screen.findByRole('alert')).toHaveTextContent('placement');
  expect(onLoad).toHaveBeenCalledTimes(1);
  expect(screen.getByLabelText('Project name')).toHaveValue('Original');
  window.showSaveFilePicker.mockResolvedValue(original);
  click('Save'); expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(original.createWritable).not.toHaveBeenCalled();
});

test('adding termination forces a copy and protects both earlier formats through later saves', async () => {
  const original = handle('Original.json');
  const v1 = handle('First.json');
  const v2 = handle('Rim.json');
  const doc = readProject(legacy).document;
  window.showOpenFilePicker = jest.fn(async () => [original]);
  window.showSaveFilePicker = jest.fn().mockResolvedValueOnce(v1).mockResolvedValueOnce(v1)
    .mockResolvedValueOnce(v2).mockResolvedValueOnce(original);
  render(<ProjectFiles getProject={() => doc} onLoad={jest.fn()} />);
  click('Open…');
  await screen.findByText('Opened Original.json');
  click('Save');
  await screen.findByText('Saved First.json');
  doc.version = 2;
  click('Save');
  expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(v1.createWritable).toHaveBeenCalledTimes(1);
  click('Save');
  await screen.findByText('Saved Rim.json');
  click('Save as…');
  expect(await screen.findByRole('alert')).toHaveTextContent('different destination');
  expect(original.createWritable).not.toHaveBeenCalled();
  expect(v2.createWritable).toHaveBeenCalledTimes(1);
});
