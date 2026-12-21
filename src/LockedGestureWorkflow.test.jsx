import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { createSyncTransport } from './execution/syncTransport';
import { readProject } from './utils/wareDocument';
import defaultFile from './testFixtures/step0/default.json';
import { growthDesign } from './testFixtures/ordered/growthProfiles';
import { installTestGrowth } from './testFixtures/installTestGrowth';

jest.mock('./components/Cylinder', () => () => null);
beforeAll(installTestGrowth);
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  delete window.showOpenFilePicker;
  jest.useRealTimers();
});

const label = { height: 'Overall height (mm)', diameter: 'Overall diameter (mm)', volume: 'Volume (mL)' };
const range = id => screen.getByRole('slider', { name: label[id] });
const number = id => screen.getByRole('spinbutton', { name: label[id] });
const value = id => number(id).valueAsNumber;
const change = (input, n) => fireEvent.change(input, { target: { value: String(n) } });
const pause = () => act(() => { jest.advanceTimersByTime(100); });
const undo = () => screen.getByRole('button', { name: 'Undo' });
const diameter = h => 6 + 2 * Math.sqrt(220000 / (Math.PI * 0.9 * (h - 3)));

// Run the actual Manifold engine, delaying only final replies to expose
// the interval between releasing the control and accepting the edit.
async function locked(id = 'cylinder', proportions = false) {
  const doc = readProject(defaultFile).document;
  const design = doc.designs[doc.placements[0].designId];
  const { dimensions, profile } = growthDesign(id, 3);
  if (id === 'cylinder' && !proportions) Object.assign(dimensions, { height: 100, diameter: diameter(100), volume: 220 });
  Object.assign(design, { profile, dimensions });
  design.preferences.preserveProfileProportions = proportions;
  const replies = [], requests = [];
  function createTransport() {
    const sync = createSyncTransport();
    return { ...sync, run(job, reply, fail) {
      const t = job.ticket;
      if (!['height', 'diameter'].includes(t.intent?.parameter)) return sync.run(job, reply, fail);
      requests.push(t);
      sync.run(job, message => {
        if (t.phase === 'final') replies.push(() => reply(message));
        else reply(message);
      }, fail);
    } };
  }
  window.showOpenFilePicker = async () => [{ getFile: async () => ({ name: 'test.json', text: async () => JSON.stringify(doc) }) }];
  render(<App createTransport={createTransport} />);
  fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
  await screen.findByText('Opened test.json');
  fireEvent.click(screen.getByLabelText('Lock Volume'));
  expect(screen.getByLabelText('Lock Volume')).toBeChecked();
  return { requests, settle: () => act(() => { replies.shift()(); }) };
}

test('a locked drag compensates at each pause, keeps the release visible and matches numeric entry', async () => {
  const { requests, settle } = await locked();
  const h = range('height');
  fireEvent.pointerDown(h);
  for (const mm of [90, 100, 110]) {
    change(h, mm);
    pause();
    expect(value('height')).toBe(mm);
    expect(value('diameter')).toBeCloseTo(diameter(mm), 4);
    expect(value('volume')).toBe(220);
  }
  const lastVerified = value('diameter');
  for (const mm of [111, 112, 111, 110]) {
    change(h, mm);
    expect(value('diameter')).toBe(lastVerified);
  }
  fireEvent.pointerUp(h);
  expect(h.valueAsNumber).toBe(110);
  expect(value('height')).toBe(110);
  expect(value('diameter')).toBe(lastVerified);
  expect(undo()).toBeDisabled();
  settle();
  expect(requests.every(t => t.dimensions.height === 100 && t.lockedWorkingMl === requests[0].lockedWorkingMl)).toBe(true);
  expect(requests.filter(t => t.phase === 'final')).toHaveLength(1);
  const result = value('diameter');
  expect(result).toBeCloseTo(diameter(110), 4);
  fireEvent.click(undo());
  expect(value('height')).toBe(100);
  expect(undo()).toBeDisabled();
  change(number('height'), 110);
  settle();
  expect(value('diameter')).toBe(result);
});

test('a second key gesture retains its diameter across the preceding reply, with one Undo each', async () => {
  const { settle } = await locked();
  const d = range('diameter');
  for (const millimetres of [63, 64]) {
    fireEvent.keyDown(d, { key: 'ArrowUp' });
    change(d, millimetres - 0.1);
    fireEvent.keyDown(d, { key: 'ArrowUp', repeat: true });
    change(d, millimetres);
    fireEvent.keyUp(d, { key: 'ArrowUp' });
    expect(value('diameter')).toBe(millimetres);
  }
  settle();
  expect(value('diameter')).toBe(64);
  settle();
  expect(value('height')).toBeCloseTo(3 + 220000 / (Math.PI * 0.9 * 29 ** 2), 4);
  expect(value('volume')).toBe(220);
  fireEvent.click(undo());
  expect(value('diameter')).toBe(63);
  fireEvent.click(undo());
  expect(undo()).toBeDisabled();
});

test('incompatible locks keep the active input until a single rejected release and preserve history', async () => {
  const { settle } = await locked('cylinder', true);
  const h = range('height');
  const original = value('volume');
  fireEvent.pointerDown(h);
  for (const mm of [70, 80, 75]) {
    change(h, mm);
    pause();
    expect(value('height')).toBe(mm);
  }
  fireEvent.pointerUp(h);
  expect(value('height')).toBe(75);
  settle();
  expect(screen.getByRole('alert')).toHaveTextContent(/conflict/i);
  expect(value('height')).toBe(60);
  expect(value('diameter')).toBe(64);
  expect(value('volume')).toBe(original);
  expect(undo()).toBeDisabled();
});

test.each(['waist', 'beaker'])('locked %s drag and direct height entry agree after reversal', async id => {
  const { settle } = await locked(id);
  const h = range('height'), original = value('volume');
  fireEvent.pointerDown(h);
  change(h, 65);
  pause();
  change(h, 62);
  fireEvent.pointerUp(h);
  settle();
  const result = value('diameter');
  expect(value('height')).toBe(62);
  expect(value('volume')).toBe(original);
  fireEvent.click(undo());
  change(number('height'), 62);
  settle();
  expect(value('diameter')).toBe(result);
});
