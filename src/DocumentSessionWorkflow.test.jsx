import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import * as history from './domain/designHistory';
import legacy from './testFixtures/step0/editable.json';
import { underside, sampleDesign } from './testFixtures/ordered/integrationProfiles';
import defaultProject from './testFixtures/step0/default.json';
import { readProject, updateDocument } from './utils/wareDocument';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => function Preview({ display, ...props }) {
  props.section = display?.payload && {
    mode: display.spec.mode, profile: Array.from(display.payload.profile), measurements: display.payload.measurements
  };
  return <output data-testid="preview">{JSON.stringify(props)}</output>;
});

const preview = () => JSON.parse(screen.getByTestId('preview').textContent);
const button = name => screen.getByRole('button', { name });
const click = name => fireEvent.click(button(name));
const change = (input, value) => fireEvent.change(input, { target: { value: String(value) } });
const height = () => screen.getByLabelText('Overall height (mm)', { selector: 'input[type=number]' });
const volume = () => screen.getByLabelText('Volume (mL)', { selector: 'input[type=number]' });
const activeId = doc => doc.placements.find(p => p.id === doc.workspace.activePlacementId).designId;
const active = doc => doc.designs[activeId(doc)];

function vessel(z = 6, previous = null, ordered = true) {
  const points = underside(z, true);
  return updateDocument(previous, {
    ...readProject(defaultProject), ...sampleDesign(points).dimensions,
    customProfile: points, sectionKind: ordered ? 'complete-exterior' : undefined
  });
}

function fileHandle(name, data) {
  return {
    name, data,
    async getFile() { return { name, text: async () => JSON.stringify(this.data) }; },
    createWritable: jest.fn(async function () {
      return { write: async text => { this.data = JSON.parse(text); }, close: async () => {} };
    })
  };
}

async function open(handle) {
  window.showOpenFilePicker.mockResolvedValueOnce([handle]);
  await act(async () => { click('Open…'); });
  expect(screen.getByText('Opened ' + handle.name)).toBeInTheDocument();
}

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  window.showOpenFilePicker = jest.fn();
  window.showSaveFilePicker = jest.fn();
});
afterEach(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
  jest.restoreAllMocks();
});

test.each(['Undo', 'Redo'])('%s cannot restore A over B with identical IDs and dimensions', async direction => {
  const a = vessel();
  const b = vessel(0, a);
  expect(activeId(b)).toBe(activeId(a));
  expect(b.id).toBe(a.id);
  expect(active(b).dimensions).toEqual(active(a).dimensions);
  render(<App />);
  await open(fileHandle('A.json', a));
  change(height(), 75);
  if (direction === 'Redo') click('Undo');
  expect(button(direction)).toBeEnabled();
  await open(fileHandle('B.json', b));
  fireEvent.keyDown(window, { key: 'z', ctrlKey: true, shiftKey: direction === 'Redo' });
  expect(preview().customProfile).toEqual(underside(0, true));
  expect(height()).toHaveValue(60);
  expect(button('Undo')).toBeDisabled();
  expect(button('Redo')).toBeDisabled();
});

test('audit replay clears rejected input and errors when the replacement retains the 100 mL target', async () => {
  const a = vessel();
  render(<App />);
  await open(fileHandle('recess.json', a));
  click('Edit profile');
  const svg = screen.getByLabelText('Editable vessel profile');
  svg.createSVGPoint = () => ({ matrixTransform() { return { x: this.x, y: this.y }; } });
  svg.getScreenCTM = () => ({ inverse: () => ({}) });
  // The SVG anchor is a circle without an accessible role.
  // eslint-disable-next-line testing-library/no-node-access
  fireEvent.mouseDown(svg.querySelector('.anchor'), { button: 0, clientX: 0, clientY: 54 });
  fireEvent.mouseMove(window, { clientX: 0, clientY: 66 });
  fireEvent.mouseUp(window);
  click('Apply profile');
  expect(preview().customProfile).toEqual(underside(-6, true));
  expect(screen.getByText(/Geometric brim/)).toBeInTheDocument();
  // Projection now works. Ask for an incompatible height with both locks held.
  fireEvent.click(screen.getByLabelText('Lock Volume'));
  change(height(), 120);
  fireEvent.blur(volume());
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(height()).toHaveValue(66);
  await open(fileHandle('legacy-wall.json', vessel(-6, a, false)));
  expect(screen.getByText(/Calculated capacity: 138.5 mL/)).toBeInTheDocument();
  expect(volume()).toHaveValue(100);
  expect(screen.getByRole('slider', { name: 'Volume (mL)' })).toHaveValue('100');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(button('Undo')).toBeDisabled();
});

const upload = file => fireEvent.change(screen.getByLabelText('Open Vessel project'), { target: { files: [file] } });
const save = async (destination, as = false) => {
  if (as) window.showSaveFilePicker.mockResolvedValueOnce(destination);
  await act(async () => { click(as ? 'Save as…' : 'Save'); });
  expect(screen.getByText('Saved ' + destination.name)).toBeInTheDocument();
};
function deferred() {
  let resolve, reject;
  const promise = new Promise((ok, fail) => { resolve = ok; reject = fail; });
  return { promise, resolve, reject };
}

test('different IDs and reopening the same saved file start empty, with independent new edits', async () => {
  const first = fileHandle('first.json', vessel());
  const second = fileHandle('second.json', vessel(0));
  expect(activeId(second.data)).not.toBe(activeId(first.data));
  render(<App />);
  await open(first);
  change(height(), 72);
  await open(second);
  expect(button('Undo')).toBeDisabled();
  change(height(), 85);
  await save(second);
  expect(button('Undo')).toBeEnabled();
  await open(second);
  expect(height()).toHaveValue(85);
  expect(button('Undo')).toBeDisabled();
  expect(button('Redo')).toBeDisabled();
  change(height(), 94);
  click('Undo');
  expect(height()).toHaveValue(85);
  expect(button('Undo')).toBeDisabled();
  await open(first);
  expect(height()).toHaveValue(60);
  expect(button('Undo')).toBeDisabled();
  expect(button('Redo')).toBeDisabled();
});

test('failed validation, cancelled picker, Save and Save As preserve both branches, selection and destination', async () => {
  const doc = vessel();
  doc.designs.other = { ...active(doc), id: 'other' };
  doc.placements.unshift({ id: 'other-placement', designId: 'other', x: 20, y: 0 });
  const first = fileHandle('selected.json', doc);
  const copy = fileHandle('copy.json');
  render(<App />);
  await open(first);
  change(height(), 70);
  change(height(), 80);
  click('Undo');
  const input = height();
  const before = preview();
  change(input, '');
  const invalid = { ...doc, workspace: { ...doc.workspace, activePlacementId: 'missing' } };
  window.showOpenFilePicker.mockResolvedValueOnce([fileHandle('broken.json', invalid)])
    .mockRejectedValueOnce(new DOMException('Cancelled', 'AbortError'));
  await act(async () => { click('Open…'); });
  expect(screen.getByRole('alert')).toHaveTextContent('workspace');
  await act(async () => { click('Open…'); });
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByLabelText('Project name')).toHaveValue('selected');
  expect(height()).toBe(input);
  expect(input).toHaveValue(null);
  expect(preview()).toEqual(before);
  fireEvent.blur(input);
  await save(first);
  await save(copy, true);
  await save(copy);
  expect(first.createWritable).toHaveBeenCalledTimes(1);
  expect(copy.createWritable).toHaveBeenCalledTimes(2);
  expect(copy.data.workspace.activePlacementId).toBe(doc.workspace.activePlacementId);
  expect(copy.data.designs.other).toEqual(doc.designs.other);
  expect(active(copy.data).profile).toEqual(active(doc).profile);
  expect(active(copy.data).dimensions.height).toBe(70);
  expect(copy.data.id).toBe(doc.id);
  expect(height()).toBe(input);
  expect(button('Redo')).toBeEnabled();
  click('Undo');
  expect(height()).toHaveValue(60);
  click('Redo');
  click('Redo');
  expect(height()).toHaveValue(80);
});

test('a pending slider survives failed Open but cannot finish in a replacement session', async () => {
  const a = vessel();
  render(<App />);
  await open(fileHandle('drag.json', a));
  const old = screen.getByRole('slider', { name: 'Overall height (mm)' });
  fireEvent.pointerDown(old);
  change(old, 72);
  await act(async () => { upload({ name: 'invalid.json', text: async () => '{' }); });
  expect(screen.getByRole('alert')).toHaveTextContent('Could not open');
  change(old, 78);
  fireEvent.pointerUp(old);
  click('Undo');
  expect(height()).toHaveValue(60);
  expect(button('Undo')).toBeDisabled();
  fireEvent.pointerDown(old);
  change(old, 86);
  await open(fileHandle('new.json', vessel(0, a)));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(button('Redo')).toBeDisabled();
  const next = screen.getByRole('slider', { name: 'Overall height (mm)' });
  expect(next).not.toBe(old);
  fireEvent.pointerDown(next);
  change(next, 90);
  fireEvent.pointerUp(old);
  change(next, 91);
  fireEvent.pointerUp(next);
  click('Undo');
  expect(height()).toHaveValue(60);
  expect(preview().customProfile).toEqual(underside(0, true));
  expect(button('Undo')).toBeDisabled();
});

test.each(['success', 'error'])('a late native read (%s) cannot replace a newer fallback Open or its destination', async outcome => {
  const pending = deferred();
  const a = vessel();
  const old = fileHandle('slow.json', a);
  old.getFile = async () => ({ name: old.name, text: () => pending.promise });
  window.showOpenFilePicker.mockResolvedValueOnce([old]);
  render(<App />);
  await act(async () => { click('Open…'); });
  expect(button('Save')).toBeDisabled();
  await act(async () => { upload({ name: 'fast.json', text: async () => JSON.stringify(vessel(0, a)) }); });
  change(height(), 92);
  await act(async () => {
    if (outcome === 'success') pending.resolve(JSON.stringify(a));
    else pending.reject(new Error('late failure'));
  });
  expect(screen.getByText('Opened fast.json')).toBeInTheDocument();
  expect(height()).toHaveValue(92);
  click('Undo');
  expect(preview().customProfile).toEqual(underside(0, true));
  const destination = fileHandle('chosen.json');
  window.showSaveFilePicker.mockResolvedValueOnce(destination);
  await save(destination);
  expect(old.createWritable).not.toHaveBeenCalled();
  expect(active(destination.data).profile.points).toEqual(underside(0, true));
});

test('replacement drops retained preview and local undo while a failed read leaves the draft intact', async () => {
  const a = vessel();
  render(<App />);
  await open(fileHandle('A.json', a));
  const pending = deferred();
  upload({ name: 'bad.json', text: () => pending.promise });
  click('Edit profile');
  click('Clear');
  await act(async () => { pending.resolve('{}'); });
  expect(screen.getByText(/Preview paused/)).toBeInTheDocument();
  click('Undo');
  expect(button('Apply profile')).toBeEnabled();
  click('Clear');
  await act(async () => { upload({ name: 'B.json', text: async () => JSON.stringify(vessel(0, a)) }); });
  expect(screen.queryByText(/Preview paused/)).toBeNull();
  expect(screen.queryByText('Apply profile')).toBeNull();
  expect(preview().customProfile).toEqual(underside(0, true));
  click('Edit profile');
  expect(button('Undo')).toBeDisabled();
  expect(button('Apply profile')).toBeEnabled();
  click('Cancel');
  expect(button('Undo')).toBeDisabled();
});

function svgReads() {
  const readers = [];
  jest.spyOn(window, 'FileReader').mockImplementation(() => {
    const reader = { readAsText: jest.fn(), abort: jest.fn() };
    readers.push(reader);
    return reader;
  });
  return () => {
    const input = screen.getByLabelText('Select SVG profile');
    fireEvent.change(input, { target: { files: [{ type: 'image/svg+xml' }] } });
    const reader = readers[readers.length - 1];
    const complete = (radius = 30) => act(() => {
      reader.onload({ target: { result: `<svg><path d="M0 60 L${radius} 60 L${radius} 0"/></svg>` } });
    });
    complete.abort = reader.abort;
    return complete;
  };
}

test('obsolete SVG completions cannot overwrite a replacement, newer import or intervening edit', async () => {
  const select = svgReads();
  const a = vessel();
  render(<App />);
  await open(fileHandle('A.json', a));
  const stale = select();
  await open(fileHandle('B.json', vessel(0, a)));
  expect(stale.abort).toHaveBeenCalledTimes(1);
  stale();
  expect(screen.queryByText(/SVG imported/)).toBeNull();
  expect(preview().customProfile).toEqual(underside(0, true));
  expect(button('Undo')).toBeDisabled();
  const superseded = select();
  const latest = select();
  latest(25);
  superseded(35);
  expect(preview().customProfile[1].x).toBe(25);
  click('Reset to Default Shape');
  expect(preview().customProfile).toBeNull();
  click('Undo');
  expect(preview().customProfile[1].x).toBe(25);
  click('Undo');
  expect(preview().customProfile).toEqual(underside(0, true));
  expect(button('Undo')).toBeDisabled();
  const old = select();
  change(height(), 72);
  old();
  expect(height()).toHaveValue(72);
  expect(preview().customProfile).toEqual(underside(0, true));
  expect(button('Redo')).toBeDisabled();
});

test('replacement clears the entire history including inactive past and future stacks', async () => {
  const a = vessel();
  for (const id of ['cup', 'bowl']) {
    a.designs[id] = { ...active(a), id };
    a.placements.push({ id: id + '-placement', designId: id, x: 100, y: 0 });
  }
  // No design-switch UI yet. Seed both inactive stacks through the domain
  // operations when App records the active edit, then observe its real store.
  const push = history.pushDesignEdit;
  const lookup = jest.spyOn(history, 'canUndoDesign');
  const store = () => lookup.mock.calls[lookup.mock.calls.length - 1][0];
  render(<App />);
  await open(fileHandle('multi.json', a));
  jest.spyOn(history, 'pushDesignEdit').mockImplementationOnce((initial, ...args) => {
    let result = push(initial, ...args);
    for (const id of ['cup', 'bowl']) {
      const before = a.designs[id];
      const after = { ...before, dimensions: { ...before.dimensions, height: 70 } };
      result = push(result, id, before, after, 'Change height');
    }
    return history.undoDesignHistory(result, 'bowl').history;
  });
  change(height(), 77);
  expect(history.canUndoDesign(store(), 'cup')).toBe(true);
  expect(history.canRedoDesign(store(), 'bowl')).toBe(true);
  await open(fileHandle('multi-copy.json', vessel(0, a)));
  expect(store()).toEqual({ capacity: 100, byDesign: {} });
});

test('migrated edits survive a blocked overwrite, Save As and Save with source protection intact', async () => {
  const original = fileHandle('original.json', legacy);
  const copy = fileHandle('ware.json');
  const alias = { ...fileHandle('alias.json'), isSameEntry: async () => true };
  render(<App />);
  await open(original);
  const before = preview();
  change(height(), before.height + 10);
  await act(async () => { upload({ name: 'broken.json', text: async () => '{}' }); });
  window.showSaveFilePicker.mockResolvedValueOnce(alias);
  await act(async () => { click('Save'); });
  expect(screen.getByRole('alert')).toHaveTextContent('different destination');
  window.showSaveFilePicker.mockResolvedValueOnce(copy);
  await save(copy);
  const source = active(copy.data).profile;
  expect(source.legacySamples).toEqual(legacy.profile.data);
  expect(copy.data.migration).toEqual({ type: legacy.type, version: legacy.version });
  click('Undo');
  expect(preview()).toEqual(before);
  await save(copy);
  expect(active(copy.data).profile).toEqual(source);
  expect(button('Redo')).toBeEnabled();
  window.showSaveFilePicker.mockResolvedValueOnce(alias);
  await act(async () => { click('Save as…'); });
  expect(screen.getByRole('alert')).toHaveTextContent('different destination');
  expect(alias.createWritable).not.toHaveBeenCalled();
  expect(original.createWritable).not.toHaveBeenCalled();
  click('Redo');
  expect(height()).toHaveValue(before.height + 10);
});

test('native numeric undo stays local and a held range key creates one entry after replacement', async () => {
  render(<App />);
  await open(fileHandle('keys.json', vessel()));
  const range = screen.getByRole('slider', { name: 'Overall height (mm)' });
  fireEvent.keyDown(range, { key: 'ArrowUp' });
  change(range, 61);
  fireEvent.keyDown(range, { key: 'ArrowUp', repeat: true });
  change(range, 62);
  fireEvent.keyUp(range, { key: 'ArrowUp' });
  expect(fireEvent.keyDown(height(), { key: 'z', ctrlKey: true })).toBe(true);
  expect(height()).toHaveValue(62);
  fireEvent.keyDown(window, { key: 'z', metaKey: true });
  expect(height()).toHaveValue(60);
  expect(button('Undo')).toBeDisabled();
  fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
  expect(height()).toHaveValue(62);
});
