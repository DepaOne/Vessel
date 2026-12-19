import React from 'react';
import { act, render, screen } from '@testing-library/react';
import ProfileWorkspace from './ProfileWorkspace';
import { validProfiles, invalidProfiles } from '../testFixtures/ordered/profiles';
const mockBuild=jest.fn(), mockUnmount=jest.fn();
let mockEditorProps;
jest.mock('./ProfileEditor',()=>props=>{mockEditorProps=props;return <div>{props.preview}</div>;});
jest.mock('./Cylinder',()=>{
  const React=require('react');
  return function Preview({customProfile,height,diameter,preserveDraftView}) {
    React.useEffect(()=>{mockBuild(customProfile);},[customProfile,height,diameter]);
    React.useEffect(()=>()=>mockUnmount(),[]);
    return <output data-testid="retained-preview" data-camera-preserved={preserveDraftView}>{JSON.stringify(customProfile)}</output>;
  };
});
test('invalid drag updates retain one mesh and camera; validity resumes without remounting',()=>{
  mockBuild.mockClear();mockUnmount.mockClear();
  render(<ProfileWorkspace customProfile={validProfiles.recessed} sectionKind="complete-exterior" height={59} diameter={92} thickness={2} rimRadius={0} fillLevel={90}/>);
  const initial=screen.getByTestId('retained-preview').textContent,initialModel=mockEditorProps.initialModel;
  expect(mockBuild).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('retained-preview')).toHaveAttribute('data-camera-preserved','true');
  for(let i=0;i<10;i++) act(()=>mockEditorProps.onChange({...initialModel,anchors:invalidProfiles.selfIntersection.map((p,j)=>({x:p.x+(j===4?i:0),y:59-p.y}))}));
  expect(screen.getByText(/Preview paused/)).toBeInTheDocument();
  expect(screen.getByText(/Measurements unavailable/)).toBeInTheDocument();
  expect(screen.getByTestId('retained-preview').textContent).toBe(initial);
  expect(mockBuild).toHaveBeenCalledTimes(1);expect(mockUnmount).not.toHaveBeenCalled();
  act(()=>mockEditorProps.onChange({...initialModel,anchors:initialModel.anchors.map((a,i)=>i? a : {...a,y:54})}));
  expect(screen.queryByText(/Preview paused/)).not.toBeInTheDocument();
  expect(JSON.parse(screen.getByTestId('retained-preview').textContent)[0].y).toBe(5);
  expect(mockBuild).toHaveBeenCalledTimes(2);expect(mockUnmount).not.toHaveBeenCalled();
});
