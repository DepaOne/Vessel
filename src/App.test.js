import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { enterNumber } from './testFixtures/numberField';
import { installTestGrowth } from './testFixtures/installTestGrowth';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => () => null);
jest.mock('./components/ContainerSVG', () => () => null);
jest.mock('./components/SVGImporter', () => {
  const React = require('react');
  const profile = [{ x: 0, y: 0 }, { x: 20, y: 50 }, { x: 10, y: 100 }];
  return function MockSVGImporter({ onProfileImported }) {
    return React.createElement('button', {
      onClick: () => onProfileImported(profile)
    }, 'Import test profile');
  };
});
jest.mock('./components/ProfileEditor', () => {
  const React = require('react');
  return function MockProfileEditor({ onApply, onChange }) {
    return React.createElement('button', {
      onClick: () => {
        const anchors = [{ x: 0, y: 100 }, { x: 20, y: 50 }, { x: 10, y: 0 }];
        const model = { anchors, mirror: true, lockRight: true, sectionKind: 'complete-exterior' };
        onChange(model, anchors.map(({ x, y }) => ({ x, y: 100 - y })), true);
        onApply('M0 100 L20 50 L10 0', model);
      }
    }, 'Apply test profile');
  };
});

const getNumberInput = label => screen.getByRole('spinbutton', { name: label });

test('Solid replaces the surface controls and keeps Technical stipple separate', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('radio', { name: 'Technical' }));
  expect(screen.queryByRole('radiogroup', { name: 'Finish' })).toBeNull();
  expect(screen.queryByRole('radiogroup', { name: 'Lighting' })).toBeNull();
  expect(screen.getAllByLabelText('Stipple contrast').length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText('Stipple dot size').length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText('Stipple density').length).toBeGreaterThan(0);

  fireEvent.click(screen.getByRole('radio', { name: 'Solid' }));
  expect(screen.getByRole('radio', { name: 'Porcelain' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Studio' })).toBeChecked();
  fireEvent.click(screen.getByText('Advanced'));
  expect(getNumberInput('Grain strength (×)')).toHaveValue('1');
  expect(getNumberInput('Particle size')).toHaveValue('0.8');
  expect(getNumberInput('Particle density')).toHaveValue('0');
  for (const label of ['Stipple contrast', 'Stipple dot size', 'Stipple density', 'Surface Roughness',
    'Material Roughness', 'Opacity', 'Metalness', 'Flat Shading', 'Stroke Color']) {
    expect(screen.queryAllByLabelText(label)).toHaveLength(0);
  }
});

test('links imported profile dimensions while preserving proportions by default', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('radio', { name: '2D' }));
  const dimensionsButton = screen.getByRole('button', { name: 'Show dimensions' });
  fireEvent.click(dimensionsButton);
  expect(screen.getByRole('button', { name: 'Hide dimensions' })).toHaveAttribute('aria-pressed', 'true');

  const fillLineToggle = screen.getByLabelText('Show fill line');
  expect(fillLineToggle).not.toBeChecked();
  fireEvent.click(fillLineToggle);
  expect(fillLineToggle).toBeChecked();

  fireEvent.click(screen.getByText('Import test profile'));
  expect(getNumberInput('Overall height (mm)')).not.toBeDisabled();
  expect(getNumberInput('Volume (mL)')).not.toBeDisabled();
  expect(getNumberInput('Thickness (mm)')).not.toBeDisabled();

  // The historical importer rounds its nominal diameter to two places.
  const aspect = Number(getNumberInput('Overall diameter (mm)').value) /
    Number(getNumberInput('Overall height (mm)').value);
  enterNumber(getNumberInput('Overall height (mm)'), 200);
  expect(Number(getNumberInput('Overall diameter (mm)').value)).toBeCloseTo(200 * aspect, 5);

  fireEvent.click(screen.getByLabelText('Preserve profile proportions'));
  enterNumber(getNumberInput('Overall height (mm)'), 250);
  expect(Number(getNumberInput('Overall diameter (mm)').value)).toBeCloseTo(200 * aspect, 5);
  enterNumber(getNumberInput('Overall diameter (mm)'), 100);
  expect(getNumberInput('Overall height (mm)')).toHaveValue('250');
});

test('profile Apply is undoable as one design edit and Cancel is not', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByText('Apply test profile'));
  expect(screen.getByRole('button', { name: 'Undo' })).not.toBeDisabled();

  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.queryByRole('button', { name: 'Reset to Default Shape' })).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
  expect(screen.getByRole('button', { name: 'Reset to Default Shape' })).toBeInTheDocument();
});

test('applies the same dimension controls to a profile drawn in the editor', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByText('Apply test profile'));
  enterNumber(getNumberInput('Overall height (mm)'), 200);

  expect(getNumberInput('Overall diameter (mm)')).toHaveValue('80');
});

test('groups a numeric height edit and supports undo, redo and redo invalidation', () => {
  render(<App />);

  const height = getNumberInput('Overall height (mm)');
  const undo = screen.getByRole('button', { name: 'Undo' });
  const redo = screen.getByRole('button', { name: 'Redo' });

  expect(undo).toBeDisabled();
  expect(redo).toBeDisabled();

  fireEvent.focus(height);
  fireEvent.change(height, { target: { value: '200' } });
  expect(undo).toBeDisabled();
  fireEvent.blur(height);

  expect(height).toHaveValue('200');
  expect(undo).not.toBeDisabled();

  fireEvent.click(undo);
  expect(height).not.toHaveValue('200');
  expect(redo).not.toBeDisabled();

  fireEvent.keyDown(window, { key: 'z', metaKey: true, shiftKey: true });
  expect(height).toHaveValue('200');

  fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
  expect(height).toHaveValue('200');

  fireEvent.keyDown(window, { key: 'z', metaKey: true });
  expect(height).not.toHaveValue('200');

  enterNumber(height, 180);
  expect(redo).toBeDisabled();
});

test('sizes custom profiles for usable volume and preserves it when thickness changes', () => {
  render(<App />);

  fireEvent.click(screen.getByText('Import test profile'));
  enterNumber(getNumberInput('Volume (mL)'), 400);
  expect(getNumberInput('Volume (mL)')).toHaveValue('400');

  enterNumber(getNumberInput('Thickness (mm)'), 2);
  expect(getNumberInput('Volume (mL)')).toHaveValue('400');
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  enterNumber(getNumberInput('Rim roundness (%)'), 4);
  expect(getNumberInput('Volume (mL)')).toHaveValue('400');
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  enterNumber(getNumberInput('Fill level (%)'), 80);
  expect(getNumberInput('Volume (mL)')).toHaveValue('400');
  expect(screen.getByText(/At 80% fill:/).textContent).toMatch(/400\./);
});

test.each([
  ['Overall height (mm)', 10, 1000, 1, 1],
  ['Overall diameter (mm)', 10, 1000, 1, 1],
  ['Thickness (mm)', 0.1, 10, 0.1, 0.1],
  ['Volume (mL)', 1, 10000, 1, 10],
  ['Fill level (%)', 1, 100, 1, 2],
  ['Rim roundness (%)', 0, 100, 1, 0.5],
  ['Termination angle (°)', -70, 70, 1, 1]
])('%s uses independent scrub and keyboard rates, clamps and cancels', (name, min, max, step, rate) => {
  render(<App />);
  if (min < 0) {
    fireEvent.change(screen.getByLabelText('Rim termination'), { target: { value: 'custom' } });
  }
  const input = getNumberInput(name);
  const original = input.value;
  const undo = screen.getByRole('button', { name: 'Undo' });
  const initiallyDisabled = undo.disabled;
  expect(screen.queryByRole('slider', { name })).toBeNull();
  expect(input).toHaveAttribute('aria-valuemin', String(min));
  expect(input).toHaveAttribute('aria-valuemax', String(max));
  fireEvent.pointerDown(input, { clientX: 0 });
  fireEvent.pointerMove(input, { clientX: 4 });
  expect(Number(input.value)).toBeCloseTo(Number(original) + 4 * rate, 8);
  fireEvent.pointerMove(input, { clientX: 3, shiftKey: true });
  expect(Number(input.value)).toBeCloseTo(Number(original) + 3 * rate, 8);
  fireEvent.pointerMove(input, { clientX: 4, altKey: true });
  expect(Number(input.value)).toBeCloseTo(Number(original) + 3.1 * rate, 8);
  fireEvent.pointerMove(input, { clientX: 100000 });
  expect(input).toHaveValue(String(max));
  fireEvent.pointerMove(input, { clientX: -100000 });
  expect(input).toHaveValue(String(min));
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.pointerUp(input);
  expect(input).toHaveValue(original);
  for (const [factor, modifier] of [[1, {}], [0.1, { altKey: true }], [10, { shiftKey: true }]]) {
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowUp', ...modifier });
    expect(Number(input.value)).toBeCloseTo(Number(original) + step * factor, 9);
    fireEvent.keyDown(input, { key: 'Escape' });
    fireEvent.keyUp(input, { key: 'ArrowUp' });
    expect(input).toHaveValue(original);
  }
  expect(undo.disabled).toBe(initiallyDisabled);
});
