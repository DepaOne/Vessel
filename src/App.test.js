import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';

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
  return function MockProfileEditor({ onApply }) {
    return React.createElement('button', {
      onClick: () => onApply('M0 0 L20 50 L10 100')
    }, 'Apply test profile');
  };
});

const getNumberInput = label => screen.getByText(label).parentElement.querySelector('input[type="number"]');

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
  expect(getNumberInput('Usable volume (mL)')).not.toBeDisabled();
  expect(getNumberInput('Thickness (mm)')).not.toBeDisabled();

  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '200' } });
  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);

  fireEvent.click(screen.getByLabelText('Preserve profile proportions'));
  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '250' } });
  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);
  fireEvent.change(getNumberInput('Overall diameter (mm)'), { target: { value: '100' } });
  expect(getNumberInput('Overall height (mm)')).toHaveValue(250);
});

test('applies the same dimension controls to a profile drawn in the editor', () => {
  render(<App />);

  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByText('Apply test profile'));
  fireEvent.change(getNumberInput('Overall height (mm)'), { target: { value: '200' } });

  expect(getNumberInput('Overall diameter (mm)')).toHaveValue(80);
});

test('sizes custom profiles for usable volume and preserves it when thickness changes', () => {
  render(<App />);

  fireEvent.click(screen.getByText('Import test profile'));
  fireEvent.change(getNumberInput('Usable volume (mL)'), { target: { value: '400' } });
  expect(getNumberInput('Usable volume (mL)')).toHaveValue(400);

  fireEvent.change(getNumberInput('Thickness (mm)'), { target: { value: '2' } });
  expect(getNumberInput('Usable volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  fireEvent.change(getNumberInput('Rim roundness (mm)'), { target: { value: '4' } });
  expect(getNumberInput('Usable volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 90% fill:/).textContent).toMatch(/400\./);

  fireEvent.change(getNumberInput('Fill level (%)'), { target: { value: '80' } });
  expect(getNumberInput('Usable volume (mL)')).toHaveValue(400);
  expect(screen.getByText(/At 80% fill:/).textContent).toMatch(/400\./);
});
