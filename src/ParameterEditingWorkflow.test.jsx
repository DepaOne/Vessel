import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { enterNumber } from './testFixtures/numberField';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import { getInternalCapacityMl } from './utils/vesselCapacity';
import { getCustomProfileCapacityMl, getDimensionsForCustomProfileCapacity } from './utils/customProfileCapacity';
import baseline from './testFixtures/step2a/parameter-baseline.json';
import defaultProject from './testFixtures/step0/default.json';
import editableProject from './testFixtures/step0/editable.json';
import legacyProject from './testFixtures/step0/legacy.json';
import { readProject, documentToState } from './utils/wareDocument';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => function Preview({ display, ...props }) {
  props.section = display?.payload && {
    mode: display.spec.mode, profile: Array.from(display.payload.profile), measurements: display.payload.measurements
  };
  return <output data-testid="parameter-preview">{JSON.stringify(props)}</output>;
});
const labels = {
  height:'Overall height (mm)', diameter:'Overall diameter (mm)', volume:'Volume (mL)',
  thickness:'Thickness (mm)', rimRadius:'Rim roundness (%)', fillLevel:'Fill level (%)'
};
const fixtures={default:defaultProject,editable:editableProject,legacy:legacyProject};
beforeEach(()=>jest.spyOn(console,'log').mockImplementation(()=>{}));
afterEach(()=>{delete window.showSaveFilePicker;delete window.showOpenFilePicker;jest.restoreAllMocks();});

function checkDefault(i, parameter, value) {
  const read = key => Number(screen.getByRole('spinbutton', { name: labels[key] }).value);
  const h = read('height'), d = read('diameter');
  expect(read('volume')).toBeCloseTo(getInternalCapacityMl(h, d, read('thickness'), read('thickness') * read('rimRadius') / 200) *
    read('fillLevel') / 100, 3);
  const held = { 0: ['diameter', 80], 2: ['height', 120] }[i];
  const checks = [...(held ? [held] : []), ...(labels[parameter] ? [[parameter, value]] : [])];
  checks.forEach(([key, expected]) => expect(read(key)).toBe(expected));
}

// Keep Step 2A inputs intact. The numeric entry "4" now means 4%.
// Check the changed custom sizes with the independent legacy integral.
function customExpectations({ fixture, expected }) {
  const { profile, dimensions } = fixtures[fixture];
  const scaled = (from, change) => {
    const { height, thickness, rimRadius, fillLevel } = change;
    const diameter = from.diameter * (height / from.height);
    const volume = getCustomProfileCapacityMl(profile.data, height, diameter, thickness, thickness * rimRadius / 200) * fillLevel / 100;
    return { ...change, diameter, volume };
  };
  const first = scaled(dimensions, expected[0]);
  const resize = (from, d) => ({ ...d, ...getDimensionsForCustomProfileCapacity(
    d.volume * 100 / d.fillLevel, profile.data, from.height, from.diameter, d.thickness, d.thickness * d.rimRadius / 200
  ) });
  const rounded = resize(expected[4], expected[5]), filled = resize(rounded, expected[6]);
  return [first, { ...first, preserveProfileProportions: false }, ...expected.slice(2, 5), rounded, filled,
    { ...filled, preserveProfileProportions: true }, scaled(filled, expected[8])];
}

test.each(Object.keys(fixtures))('%s mixed edits preserve the correct parameter contract and save inactive designs unchanged',async name=>{
  const reference=baseline.find(c=>c.fixture===name && c.lock && c.edits.length===9);
  const expected = name === 'default' ? reference.expected : customExpectations(reference);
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
    } else enterNumber(screen.getByRole('spinbutton', { name: labels[parameter] }), value);
    if (name === 'default') return checkDefault(i, parameter, value);
    expect(screen.getByLabelText('Preserve profile proportions').checked).toBe(expected[i].preserveProfileProportions);
    for(const [key,label] of Object.entries(labels)) {
      const shown = Number(screen.getByRole('spinbutton', { name: label }).value);
      const expectedValue = expected[i][key];
      expect(shown).toBe(Number(expectedValue.toFixed(5)));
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
  expect(documentToState(disk).volume).toBe(expected[8].volume);
  enterNumber(screen.getByRole('spinbutton', { name: labels.height }), 150);
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));
  await screen.findByText('Opened comparison.json');
  expect(JSON.parse(screen.getByTestId('parameter-preview').textContent)).toEqual(preview);
});
