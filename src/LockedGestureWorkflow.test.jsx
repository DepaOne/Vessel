import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { enterNumber, scrubHeight } from './testFixtures/numberField';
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
const number = id => screen.getByRole('spinbutton', { name: label[id] });
const value = id => Number(number(id).value);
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
  const h = number('height');
  const move = scrubHeight(h);
  for (const mm of [90, 100, 110]) {
    move(mm);
    pause();
    expect(value('height')).toBe(mm);
    expect(value('diameter')).toBeCloseTo(diameter(mm), 4);
    expect(value('volume')).toBe(220);
  }
  const lastVerified = value('diameter');
  for (const mm of [111, 112, 111, 110]) {
    move(mm);
    expect(value('diameter')).toBe(lastVerified);
  }
  fireEvent.pointerUp(h);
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
  enterNumber(number('height'), 110);
  settle();
  expect(value('diameter')).toBe(result);
});

test('a second key gesture retains its diameter across the preceding reply, with one Undo each', async () => {
  const { settle } = await locked();
  const d = number('diameter');
  act(() => d.focus());
  const initial = value('diameter');
  for (const millimetres of [initial + 2, initial + 4]) {
    fireEvent.keyDown(d, { key: 'ArrowUp' });
    fireEvent.keyDown(d, { key: 'ArrowUp', repeat: true });
    fireEvent.keyUp(d, { key: 'ArrowUp' });
    expect(value('diameter')).toBeCloseTo(millimetres, 5);
  }
  settle();
  expect(value('diameter')).toBeCloseTo(initial + 4, 5);
  settle();
  const radius = (initial + 4) / 2 - 3;
  expect(value('height')).toBeCloseTo(3 + 220000 / (Math.PI * 0.9 * radius ** 2), 4);
  expect(value('volume')).toBe(220);
  fireEvent.click(undo());
  expect(value('diameter')).toBeCloseTo(initial + 2, 5);
  fireEvent.click(undo());
  expect(undo()).toBeDisabled();
});

test.each(['Escape', 'return to start', 'pointer cancel'])('%s restores both locked dimensions without a final or history', async end => {
  const { requests } = await locked();
  const h = number('height');
  const move = scrubHeight(h);
  move(90);
  pause();
  expect(value('diameter')).toBeCloseTo(diameter(90), 4);
  move(105);
  if (end === 'Escape') fireEvent.keyDown(h, { key: 'Escape' });
  else if (end === 'return to start') move(100);
  else fireEvent.pointerCancel(h);
  fireEvent.pointerUp(h);
  pause();
  expect(value('height')).toBe(100);
  expect(value('diameter')).toBeCloseTo(diameter(100), 4);
  expect(value('volume')).toBe(220);
  expect(requests.map(t => t.phase)).toEqual(['preview']);
  expect(undo()).toBeDisabled();
});

test('Escape during a second scrub leaves a preceding locked confirmation intact', async () => {
  const { requests, settle } = await locked();
  const h = number('height');
  scrubHeight(h)(105);
  pause();
  fireEvent.pointerUp(h);
  scrubHeight(h)(111);
  expect(value('height')).toBe(111);
  fireEvent.keyDown(h, { key: 'Escape' });
  fireEvent.pointerUp(h);
  expect(value('height')).toBe(105);
  expect(value('diameter')).toBeCloseTo(diameter(105), 4);
  settle();
  expect(requests.filter(t => t.phase === 'final')).toHaveLength(1);
  expect(value('height')).toBe(105);
  expect(value('diameter')).toBeCloseTo(diameter(105), 4);
  fireEvent.click(undo());
  expect(value('height')).toBe(100);
  expect(undo()).toBeDisabled();
});

test('a queued release takes compensation from the preceding verified final, never its obsolete preview', async () => {
  const { settle } = await locked();
  const h = number('height');
  const first = scrubHeight(h);
  first(103);
  pause();
  first(105);
  fireEvent.pointerUp(h);
  scrubHeight(h)(111);
  fireEvent.pointerUp(h);
  expect(value('height')).toBe(111);
  expect(value('diameter')).toBeCloseTo(diameter(103), 4);
  settle();
  expect(value('height')).toBe(111);
  expect(value('diameter')).toBeCloseTo(diameter(105), 4);
  settle();
  expect(value('diameter')).toBeCloseTo(diameter(111), 4);
});

test('incompatible locks keep the active input until a single rejected release and preserve history', async () => {
  const { settle } = await locked('cylinder', true);
  const h = number('height');
  const original = value('volume');
  const move = scrubHeight(h);
  for (const mm of [70, 80, 75]) {
    move(mm);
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
  const h = number('height'), original = value('volume');
  // The beaker's measured height includes the tilted rim. Add a whole
  // number of pointer pixels to the displayed height for both gestures.
  const start = value('height');
  const target = Number((start + 2).toFixed(5));
  const move = scrubHeight(h);
  move(start + 5);
  pause();
  move(target);
  fireEvent.pointerUp(h);
  settle();
  const result = value('diameter');
  expect(value('height')).toBe(target);
  expect(value('volume')).toBe(original);
  fireEvent.click(undo());
  enterNumber(number('height'), target);
  settle();
  expect(value('diameter')).toBe(result);
});
