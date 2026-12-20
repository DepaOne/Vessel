/* eslint-disable testing-library/no-node-access, testing-library/no-container -- Tests inspect SVG path and control point coordinates without ARIA roles. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import ProfileEditor from './components/ProfileEditor';
import fixture from './testFixtures/step0/default.json';
import { denseProfile } from './testFixtures/denseProfile';
import { documentToState } from './utils/wareDocument';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder',()=>function Preview({customProfile}) {
  return <output data-testid="profile">{JSON.stringify(customProfile)}</output>;
});
beforeEach(()=>jest.spyOn(console,'log').mockImplementation(()=>{}));
afterEach(()=>{delete window.showOpenFilePicker;delete window.showSaveFilePicker;jest.restoreAllMocks();});

test.each([1001,10000])('%i-point profile: open, edit, Apply, save and reopen keeps every anchor and handle',async count=>{
  const original=denseProfile(count);
  let disk={...fixture,profile:{...fixture.profile,data:original}};
  window.showOpenFilePicker=jest.fn(async()=>[{name:'dense.json',getFile:async()=>({name:'dense.json',text:async()=>JSON.stringify(disk)})}]);
  window.showSaveFilePicker=jest.fn(async()=>({name:'dense-ware.json',createWritable:async()=>({write:async text=>{disk=JSON.parse(text);},close:async()=>{}})}));
  const {container}=render(<App/>);
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));
  await screen.findByText('Opened dense.json');
  expect(JSON.parse(screen.getByTestId('profile').textContent)).toEqual(original);
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  expect(container.querySelectorAll('.anchor')).toHaveLength(count);
  fireEvent.mouseDown(container.querySelectorAll('.anchor')[Math.floor(count/2)],{button:0});
  fireEvent.mouseUp(window);
  fireEvent.click(screen.getByRole('button',{name:'Curve',exact:true}));
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  expect(screen.getByRole('button',{name:'Apply profile'})).toBeEnabled();
  fireEvent.click(screen.getByRole('button',{name:'Apply profile'}));
  expect(screen.getByText(/replaces the historical profile/)).toHaveTextContent('complete exterior');
  fireEvent.click(screen.getByRole('button',{name:'Confirm profile replacement'}));
  const applied=JSON.parse(screen.getByTestId('profile').textContent);
  fireEvent.click(screen.getByRole('button',{name:'Save',exact:true}));
  await screen.findByText('Saved dense-ware.json');
  const saved=documentToState(disk);
  expect(saved.editableProfile.anchors).toHaveLength(count);
  expect(saved.editableProfile.anchors.map(a=>a.x)).toEqual(original.map(p=>p.x));
  expect(saved.editableProfile.anchors.every((a,i)=>Math.abs(a.y-(100-original[i].y))<5e-11)).toBe(true);
  const handles=saved.editableProfile.anchors.map(a=>({c1:a.c1,c2:a.c2}));
  fireEvent.click(screen.getByRole('button',{name:'Open…'}));
  await screen.findByText('Opened dense.json');
  expect(JSON.parse(screen.getByTestId('profile').textContent)).toEqual(applied);
  expect(documentToState(disk).editableProfile.anchors.map(a=>({c1:a.c1,c2:a.c2}))).toEqual(handles);
  fireEvent.click(screen.getByRole('button',{name:'Edit profile'}));
  expect(container.querySelectorAll('.anchor')).toHaveLength(count);
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button',{name:'Cancel'}));
});

test('oversized draft explains the limit and disables Apply without removing anchors',()=>{
  const anchors=denseProfile(10001).map(p=>({x:p.x,y:100-p.y}));
  const {container}=render(<ProfileEditor initialModel={{anchors,mirror:true,lockRight:true}}/>);
  expect(screen.getByRole('status')).toHaveTextContent('10,000 anchors');
  expect(screen.getByRole('button',{name:'Apply profile'})).toBeDisabled();
  expect(container.querySelectorAll('.anchor')).toHaveLength(10001);
});
