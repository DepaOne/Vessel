import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { enterNumber } from './testFixtures/numberField';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import defaultProject from './testFixtures/step0/default.json';
import { readProject } from './utils/wareDocument';
import { createSyncTransport } from './execution/syncTransport';
import { sampleEditorProfile } from './utils/editableProfile';

let mockEditor, mockDisplay;
jest.mock('./components/Cylinder', () => props => {
  mockDisplay = props.display;
  return <div />;
});
jest.mock('./components/ProfileEditor', () => props => {
  mockEditor = props;
  return <div>{props.preview}<button onClick={props.onCancel}>Cancel draft</button></div>;
});

beforeAll(async () => { await installTestGrowth(); });
function studio() {
  const jobs = [];
  render(<App createTransport={() => {
    const transport = createSyncTransport();
    return { ...transport, run(job, reply, fail) {
      jobs.push(job);
      transport.run(job, reply, fail);
    } };
  }} />);
  return () => jobs.filter(j => j.ticket.operation !== 'display').at(-1);
}
const click = name => fireEvent.click(screen.getByRole('button', { name }));
function publishDraft(editor, model) {
  act(() => {
    editor.onChange(model, sampleEditorProfile(model.anchors, model.sectionKind), true);
    editor.onFlush();
  });
}

test('physical edits publish immutable designs and a matching display. View changes only prepare buffers', () => {
  const latest = studio();
  const initial = latest();
  expect(initial.design.id).toBeTruthy();
  expect(Object.isFrozen(initial.design)).toBe(true);
  expect(mockDisplay.ticket.intent.physicalRequestId).toBe(initial.ticket.requestId);
  fireEvent(window, new Event('resize'));
  fireEvent.click(screen.getByRole('radio', { name: 'Technical' }));
  expect(latest()).toBe(initial);
  expect(mockDisplay.stats.derivations).toBe(0);
  expect(mockDisplay.payload.mode).toBe('technical');
  const input = screen.getByRole('spinbutton', { name: 'Overall height (mm)' });
  enterNumber(input, 150);
  expect(mockDisplay.measurements.material.height).toBe(150);
  expect(mockDisplay.ticket.geometryRevision).toBeGreaterThan(initial.ticket.geometryRevision);
  expect(mockDisplay.stats.derivations).toBe(0);
  click('Undo');
  expect(latest().design.dimensions.height).toBe(initial.design.dimensions.height);
  click('Redo');
  expect(latest().design.dimensions.height).toBe(150);
  expect(mockDisplay.ticket.epoch).toBe(latest().ticket.epoch);
});

test('draft mode changes only prepare buffers and Cancel restores the original view', () => {
  const latest = studio();
  click('Edit profile');
  publishDraft(mockEditor, mockEditor.initialModel);
  const draft = latest();
  click('Technical');
  expect(latest()).toBe(draft);
  expect(mockDisplay.stats.derivations).toBe(0);
  expect(mockDisplay.payload.mode).toBe('technical');
  click('Cancel draft');
  expect(latest()).toBe(draft);
  expect(mockDisplay.payload.mode).toBe('wireframe');
  expect(screen.getByRole('radio', { name: 'Wireframe' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
});

test('draft publications use their own source and restore committed ownership on cancellation', () => {
  studio();
  const committed = mockDisplay;
  click('Edit profile');
  const model = mockEditor.initialModel;
  publishDraft(mockEditor, model);
  const first = mockDisplay.ticket;
  publishDraft(mockEditor, { ...model,
    anchors: model.anchors.map((a, i) => i === 1 ? { ...a, x: a.x + 2 } : a) });
  expect(mockDisplay.ticket.context).toBe('draft');
  expect(mockDisplay.ticket.sourceRevision).toBeGreaterThan(first.sourceRevision);
  expect(mockDisplay.measurements.diagnostics.engine).toBe('manifold-3d@4.0.0');
  click('Cancel draft');
  expect(mockDisplay).toBe(committed);
  click('Edit profile');
  publishDraft(mockEditor, mockEditor.initialModel);
  expect(mockDisplay.ticket.transactionId).toBeGreaterThan(first.transactionId);
});

test('only accepted opens advance session identity and retired draft callbacks cannot touch a new draft', async () => {
  const doc = readProject(defaultProject).document;
  const upload = async data => {
    const file = { name: 'same.json', text: async () => JSON.stringify(data) };
    fireEvent.change(screen.getByLabelText('Open Vessel project'), { target: { files: [file] } });
    if (data === doc) await screen.findByText('Opened same.json');
    else await screen.findByText(/Could not open/);
  };
  const latest = studio();
  await upload(doc);
  click('Edit profile');
  const old = mockEditor;
  const first = latest();
  await upload({});
  expect(latest()).toBe(first);
  expect(screen.getByText('Cancel draft')).toBeInTheDocument();
  await upload(doc);
  expect(screen.queryByText('Cancel draft')).toBeNull();
  click('Edit profile');
  const second = latest();
  expect(second.ticket.session).not.toBe(first.ticket.session);
  expect(second.design).toEqual(first.design);
  publishDraft(mockEditor, mockEditor.initialModel);
  const published = mockDisplay;
  expect(published.ticket.session).toBe(second.ticket.session);
  act(() => {
    old.onChange({ ...old.initialModel, anchors: [] }, null, true);
    old.onApply();
    old.onCancel();
  });
  expect(mockDisplay).toBe(published);
  fireEvent.click(screen.getByText('Cancel draft'));
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
});
