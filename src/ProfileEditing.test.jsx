/* eslint-disable testing-library/no-node-access, testing-library/no-container -- Tests inspect SVG path and control point coordinates without ARIA roles. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => function Preview({ display }) {
  return <output data-testid="rendered-profile">{JSON.stringify(display?.payload?.profile)}</output>;
});
jest.mock('./components/ContainerSVG', () => () => null);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('live draft is isolated, cancel restores the vessel, and applied curves can be reopened', () => {
  const { container } = render(<App />);
  const original = screen.getByTestId('rendered-profile').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(screen.getByLabelText('Live vessel preview')).toBeInTheDocument();
  const lastValidPreview = screen.getByTestId('rendered-profile').textContent;
  expect(lastValidPreview).not.toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  act(() => jest.advanceTimersByTime(120));
  // Intentional correction: invalid drafts retain the last valid mesh/camera.
  expect(screen.getByTestId('rendered-profile').textContent).toBe(lastValidPreview);
  expect(screen.getByText(/Preview paused/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByTestId('rendered-profile').textContent).toBe(original);

  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.mouseDown(container.querySelectorAll('.anchor')[1], { button: 0 });
  fireEvent.mouseUp(window);
  fireEvent.click(screen.getByRole('button', { name: 'Curve', exact: true }));
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }));
  const applied = screen.getByTestId('rendered-profile').textContent;
  expect(applied).not.toBe(original);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByTestId('rendered-profile').textContent).toBe(applied);
});
