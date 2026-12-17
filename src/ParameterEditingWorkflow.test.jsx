import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import baseline from './testFixtures/step2a/parameter-baseline.json';
import defaultProject from './testFixtures/step0/default.json';
import editableProject from './testFixtures/step0/editable.json';
import legacyProject from './testFixtures/step0/legacy.json';
import { readProject, documentToState } from './utils/wareDocument';

jest.mock('./components/Cylinder', () => function Preview(props) {
  return <output data-testid="parameter-preview">{JSON.stringify(props)}</output>;
});
const labels = {
  height:'Overall height (mm)', diameter:'Overall diameter (mm)', volume:'Usable volume (mL)',
  thickness:'Thickness (mm)', rimRadius:'Rim roundness (mm)', fillLevel:'Fill level (%)'
};
const fixtures={default:defaultProject,editable:editableProject,legacy:legacyProject};
beforeEach(()=>jest.spyOn(console,'log').mockImplementation(()=>{}));
afterEach(()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker;jest.restoreAllMocks();});

test.each(Object.keys(fixtures))('%s controls retain original mixed-edit results and save inactive designs unchanged',async name=>{
  const reference=baseline.find(c=>c.fixture===name && c.lock && c.edits.length===9);
  let disk=readProject(fixtures[name]).document;
  const activeId=disk.placements[0].designId;
  disk.designs.inactive={...JSON.parse(JSON.stringify(disk.designs[activeId])),id:'inactive'};
  disk.placements.push({id:'inactive-placement',designId:'inactive',x:200,y:0});
  const inactive=JSON.stringify(disk.designs.inactive), originalSource=JSON.stringify(disk.designs[activeId].profile);
  const placements=JSON.stringify(disk.placements), migration=JSON.stringify(disk.migration);
  window.showOpenFilePicker=jest.fn(async()=>[{name:'comparison.json',getFile:async()=>({name:'comparison.json',text:async()=>JSON.stringify(disk)})}]);
  window.showSaveFilePicker=jest.fn(async()=>({name:'edited.json',createWritable:async()=>({write:async text=>{disk=JSON.parse(text);},close:async()=>{}})}));
  render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));
  await screen.findByText('Opened comparison.json');
  reference.edits.forEach(([parameter,value],i)=>{
    if(parameter==='preserveProfileProportions') {
      const checkbox=screen.queryByLabelText('Preserve profile proportions');
      if(checkbox && checkbox.checked!==value) fireEvent.click(checkbox);
    } else fireEvent.change(screen.getByRole('spinbutton',{name:labels[parameter]}),{target:{value:String(value)}});
    for(const [key,label] of Object.entries(labels)) {
      expect(screen.getByRole('spinbutton',{name:label}).valueAsNumber).toBe(reference.expected[i][key]);
    }
  });
  const preview=JSON.parse(screen.getByTestId('parameter-preview').textContent);
  fireEvent.click(screen.getByRole('button',{name:'Save as…'}));
  await screen.findByText('Saved edited.json');
  expect(JSON.stringify(disk.designs.inactive)).toBe(inactive);
  expect(JSON.stringify(disk.designs[activeId].profile)).toBe(originalSource);
  expect(JSON.stringify(disk.placements)).toBe(placements);
  expect(JSON.stringify(disk.migration)).toBe(migration);
  expect(disk.workspace.activePlacementId).toBe(disk.placements[0].id);
  expect(documentToState(disk).volume).toBe(reference.expected[8].volume);
  fireEvent.change(screen.getByRole('spinbutton',{name:labels.height}),{target:{value:'150'}});
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));
  await screen.findByText('Opened comparison.json');
  expect(JSON.parse(screen.getByTestId('parameter-preview').textContent)).toEqual(preview);
});
