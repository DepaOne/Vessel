import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { enterNumber } from './testFixtures/numberField';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import { growthDesign } from './testFixtures/ordered/growthProfiles';
import { readProject } from './utils/wareDocument';
import defaultFile from './testFixtures/step0/default.json';

jest.mock('./components/Cylinder', () => () => null);
beforeAll(installTestGrowth);
beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  delete window.showOpenFilePicker;
  jest.useRealTimers();
});

const number = name => screen.getByRole('spinbutton', { name });
const button = name => screen.getByRole('button', { name });
const roundness = () => number('Rim roundness (%)');
const pause = () => act(() => { jest.advanceTimersByTime(100); });
function drag() {
  const input = roundness();
  fireEvent.pointerDown(input, { button: 0, clientX: 0 });
  return (clientX, altKey = false) => fireEvent.pointerMove(input, { buttons: 1, clientX, altKey });
}

test('termination is immediately editable on the generated cup and keeps its profile through history', () => {
  render(<App />);
  const mode = screen.getByLabelText('Rim termination');
  expect(mode).toHaveValue('normal');
  expect(button('Undo')).toBeDisabled();
  const height = number('Overall height (mm)'), start = height.value;
  fireEvent.change(mode, { target: { value: 'horizontal' } });
  expect(height).toHaveValue(start);
  fireEvent.change(mode, { target: { value: 'custom' } });
  enterNumber(number('Termination angle (°)'), -30);
  expect(Number(height.value)).toBeGreaterThan(Number(start));
  fireEvent.click(button('Undo'));
  expect(height).toHaveValue(start);
  fireEvent.click(button('Redo'));
  expect(number('Termination angle (°)')).toHaveValue('-30');
  expect(screen.getByRole('button', { name: 'Edit profile' })).toBeEnabled();
});

test.each([3, 10])('a %i mm straight wall discards overdrag at both stops and keeps typed validation', thickness => {
  render(<App />);
  enterNumber(number('Thickness (mm)'), thickness);
  const move = drag(), limit = 100;
  move(50);
  expect(roundness()).toHaveValue('25');
  move(200);
  expect(roundness()).toHaveValue(String(limit));
  move(830);
  move(829, true);
  expect(roundness()).toHaveValue(String(limit - 0.05));
  move(-100);
  expect(roundness()).toHaveValue('0');
  move(-99);
  expect(roundness()).toHaveValue('0.5');
  move(1000);
  fireEvent.pointerUp(roundness());
  expect(roundness()).toHaveValue(String(limit));
  enterNumber(roundness(), limit + 0.1);
  expect(screen.getByText(/Enter a rim roundness from 0 to 100%/)).toBeInTheDocument();
  expect(roundness()).toHaveValue(String(limit));
  fireEvent.click(button('Undo'));
  expect(roundness()).toHaveValue('0');
  fireEvent.click(button('Redo'));
  expect(roundness()).toHaveValue(String(limit));
});

test.each(['default', 'ordered'])('a locked shallow %s wall stops at the compensated percentage', async kind => {
  const doc = readProject(defaultFile).document;
  const design = doc.designs[doc.placements[0].designId];
  const { dimensions, profile } = growthDesign('cylinder', 8);
  design.dimensions = { ...dimensions, height: 10 };
  if (kind === 'ordered') design.profile = profile;
  window.showOpenFilePicker = async () => [{ getFile: async () => ({
    name: 'short.json', text: async () => JSON.stringify(doc)
  }) }];
  render(<App />);
  fireEvent.click(button('Open…'));
  await screen.findByText('Opened short.json');
  fireEvent.click(screen.getByLabelText('Lock Volume'));
  const volume = number('Volume (mL)'), original = volume.value;
  const move = drag();
  move(550);
  pause();
  const limit = Number(roundness().value);
  const lower = kind === 'ordered' ? 48.86 : 46.46;
  expect(limit).toBeGreaterThanOrEqual(lower);
  expect(limit).toBeLessThan(lower + 0.01);
  expect(volume).toHaveValue(original);
  move(700);
  move(699);
  expect(Number(roundness().value)).toBeCloseTo(limit - 0.5, 7);
  pause();
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.keyDown(roundness(), { key: 'Escape' });
  expect(roundness()).toHaveValue('0');
  expect(number('Overall height (mm)')).toHaveValue('10');
  expect(button('Undo')).toBeDisabled();
  drag()(550);
  fireEvent.pointerUp(roundness());
  expect(roundness()).toHaveValue(String(limit));
  expect(volume).toHaveValue(original);
  expect(Number(number('Overall height (mm)').value)).toBeLessThan(10);
  fireEvent.click(button('Undo'));
  expect(roundness()).toHaveValue('0');
  expect(button('Undo')).toBeDisabled();
  fireEvent.click(button('Redo'));
  expect(roundness()).toHaveValue(String(limit));
  expect(volume).toHaveValue(original);
  // Undo remeasures the unrounded wall. Reverse before the first preview
  // has returned and release immediately, while the tighter stop is unknown.
  fireEvent.click(button('Undo'));
  const fast = drag();
  fast(550);
  fast(549);
  fireEvent.pointerUp(roundness());
  expect(Number(roundness().value)).toBeCloseTo(limit - 0.5, 7);
  expect(volume).toHaveValue(original);
});
