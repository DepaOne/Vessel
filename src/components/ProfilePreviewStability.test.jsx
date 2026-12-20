import React, { useState } from 'react';
import { act, render, screen } from '@testing-library/react';
import ProfileWorkspace from './ProfileWorkspace';
import { createEditHost } from '../execution/editHost';
import { validProfiles, invalidProfiles } from '../testFixtures/ordered/profiles';
import { sampleEditorProfile } from '../utils/editableProfile';
import { sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';

const mockBuild = jest.fn(), mockUnmount = jest.fn();
let mockEditorProps;
jest.mock('./ProfileEditor', () => props => { mockEditorProps = props; return <div>{props.preview}</div>; });
jest.mock('./Cylinder', () => {
  const React = require('react');
  return function Preview({ display, preserveDraftView }) {
    const payload = display?.payload;
    React.useEffect(() => { if (payload) mockBuild(payload); }, [payload]);
    React.useEffect(() => () => mockUnmount(), []);
    return <output data-testid="retained-preview" data-camera-preserved={preserveDraftView}>
      {JSON.stringify(payload?.profile)}
    </output>;
  };
});

function workspace(design, lock = null) {
  let refresh;
  const host = createEditHost({ design, lockedWorkingMl: lock, presentation: { mode: 'surface' },
    onChange: snapshot => refresh?.(snapshot) });
  const transaction = host.beginDraft();
  function Editor() {
    const [snapshot, setSnapshot] = useState(host.getSnapshot);
    refresh = setSnapshot;
    return snapshot.draft && <ProfileWorkspace {...design.dimensions} transaction={transaction} host={host} snapshot={snapshot}
      geometryDesign={design} renderMode="surface" sectionKind="complete-exterior" customProfile={design.profile.points} />;
  }
  render(<Editor />);
  act(() => { mockEditorProps.onFlush(); });
  return host;
}

function change(model, release = true) {
  act(() => {
    mockEditorProps.onChange(model, sampleEditorProfile(model.anchors, model.sectionKind), true);
    if (release) mockEditorProps.onFlush();
  });
}

test('invalid drag updates retain one mesh and camera; validity resumes without remounting', () => {
  mockBuild.mockClear(); mockUnmount.mockClear();
  const host = workspace(sampleDesign(validProfiles.recessed));
  const initial = screen.getByTestId('retained-preview').textContent;
  const { initialModel } = mockEditorProps;
  expect(mockBuild).toHaveBeenCalledTimes(1);
  expect(screen.getByTestId('retained-preview')).toHaveAttribute('data-camera-preserved', 'true');
  for (let i = 0; i < 10; i++) change({ ...initialModel, anchors: invalidProfiles.selfIntersection
    .map((p, j) => ({ x: p.x + (j === 4 ? i : 0), y: 59 - p.y })) });
  expect(screen.getByText(/Preview paused/)).toBeInTheDocument();
  expect(screen.getByText(/Measurements unavailable/)).toBeInTheDocument();
  expect(screen.getByTestId('retained-preview').textContent).toBe(initial);
  expect(mockBuild).toHaveBeenCalledTimes(1);
  expect(mockUnmount).not.toHaveBeenCalled();
  const next = { ...initialModel, anchors: initialModel.anchors.map((a, i) => i ? a : { ...a, y: 54 }) };
  change(next);
  expect(screen.queryByText(/Preview paused/)).not.toBeInTheDocument();
  expect(JSON.parse(screen.getByTestId('retained-preview').textContent)[1]).toBe(5);
  expect(mockBuild).toHaveBeenCalledTimes(2);
  expect(mockUnmount).not.toHaveBeenCalled();
  host.dispose();
});

test('a locked Apply requires a second confirmation of the exact latest proposal', () => {
  const start = sampleDesign(underside(0));
  const lock = deriveDesignGeometry(start).physicalMeasurements.capacity.workingMl;
  const host = workspace(start, lock);
  const { initialModel } = mockEditorProps;
  const move = offset => ({ ...initialModel, anchors: initialModel.anchors.map((a, i) => i ? a : { ...a, y: a.y - offset }) });
  change(move(4), false);
  act(() => { mockEditorProps.onApply(); });
  expect(host.getSnapshot().undoCount).toBe(0);
  expect(screen.getByText(/Resize to/)).toBeInTheDocument();
  expect(mockEditorProps.applyLabel).toBe('Confirm resized profile');
  change(move(6));
  expect(mockEditorProps.applyLabel).toBe('Apply profile');
  act(() => { mockEditorProps.onApply(); });
  const proposal = host.getSnapshot().preview.proposedSize;
  act(() => { mockEditorProps.onApply(); });
  expect(host.getSnapshot()).toMatchObject({ draft: null, undoCount: 1, design: { dimensions: proposal } });
  expect(host.getSnapshot().measurements.capacity.workingMl).toBeCloseTo(lock, 7);
  host.dispose();
});
