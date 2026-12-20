import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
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

test('shows technical stipple controls only in Technical mode', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('radio', { name: 'Technical' }));
  expect(screen.getAllByLabelText('Stipple contrast').length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText('Stipple dot size').length).toBeGreaterThan(0);
  expect(screen.getAllByLabelText('Stipple density').length).toBeGreaterThan(0);

  fireEvent.click(screen.getByRole('radio', { name: 'Surface' }));
  expect(screen.queryAllByLabelText('Stipple contrast')).toHaveLength(0);
  expect(screen.queryAllByLabelText('Stipple dot size')).toHaveLength(0);
  expect(screen.queryAllByLabelText('Stipple density')).toHaveLength(0);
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

  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '200' } });
  fireEvent.blur(getNumberInput('Overall height (mm)'));
  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);

  fireEvent.click(screen.getByLabelText('Preserve profile proportions'));
  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '250' } });
  fireEvent.blur(getNumberInput('Overall height (mm)'));
  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);
  fireEvent.change(getNumberInput('Overall diameter (mm)'), { target: { value: '100' } });
  fireEvent.blur(getNumberInput('Overall diameter (mm)'));
  expect(getNumberInput('Overall height (mm)')).toHaveValue(250);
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
  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '200' } });
  fireEvent.blur(getNumberInput('Overall height (mm)'));

  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);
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
  fireEvent.blur(height);

  expect(height).toHaveValue(200);
  expect(undo).not.toBeDisabled();

  fireEvent.click(undo);
  expect(height).not.toHaveValue(200);
  expect(redo).not.toBeDisabled();

  fireEvent.keyDown(window, { key: 'z', metaKey: true, shiftKey: true });
  expect(height).toHaveValue(200);

  fireEvent.keyDown(window, { key: 'y', ctrlKey: true });
  expect(height).toHaveValue(200);

  fireEvent.keyDown(window, { key: 'z', metaKey: true });
  expect(height).not.toHaveValue(200);

  fireEvent.change(height, { target: { value: '180' } });
  fireEvent.blur(height);
  expect(redo).toBeDisabled();
});

test('sizes custom profiles for usable volume and preserves it when thickness changes', () => {
  render(<App />);

  fireEvent.click(screen.getByText('Import test profile'));
  fireEvent.change(getNumberInput('Volume (mL)'), { target: { value: '400' } });
  fireEvent.blur(getNumberInput('Volume (mL)'));
  expect(getNumberInput('Volume (mL)')).toHaveValue(400);

  fireEvent.change(getNumberInput('Thickness (mm)'), { target: { value: '2' } });
  fireEvent.blur(getNumberInput('Thickness (mm)'));
  expect(getNumberInput('Volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  fireEvent.change(getNumberInput('Rim roundness (mm)'), { target: { value: '4' } });
  fireEvent.blur(getNumberInput('Rim roundness (mm)'));
  expect(getNumberInput('Volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  fireEvent.change(getNumberInput('Fill level (%)'), { target: { value: '80' } });
  fireEvent.blur(getNumberInput('Fill level (%)'));
  expect(getNumberInput('Volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 80% fill:/).textContent).toMatch(/400\./);
});
