/* eslint-disable testing-library/no-node-access -- These assertions inspect SVG geometry and canvas ownership, which have no semantic query equivalent. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ProfileEditor from './ProfileEditor';

const model = { sectionKind: 'complete-exterior', mirror: true, lockRight: true,
  anchors: [{ x: 0, y: 60 }, { x: 32, y: 60 }, { x: 32, y: 0 }] };
beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('toggles diagnostics inside the editable SVG without changing the model or framing', () => {
  const onApply = jest.fn(), onChange = jest.fn();
  render(<ProfileEditor initialModel={model} diagnosticThickness={3} onApply={onApply} onChange={onChange}
    preview={<aside data-testid="separate-preview">Preview</aside>} />);
  const canvas = screen.getByLabelText('Editable vessel profile'), frame = canvas.getAttribute('viewBox');
  const calls = onChange.mock.calls.length;
  expect(screen.queryByLabelText('Geometry diagnostic overlay')).not.toBeInTheDocument();
  const toggle = screen.getByRole('button', { name: 'Geometry diagnostics' });
  expect(toggle.closest('.toolbar')).toBeInTheDocument();
  fireEvent.click(toggle);
  act(() => jest.advanceTimersByTime(160));
  const overlay = screen.getByLabelText('Geometry diagnostic overlay');
  expect(canvas).toContainElement(overlay);
  expect(screen.getByTestId('separate-preview')).not.toContainElement(overlay);
  expect(overlay).toHaveAttribute('pointer-events', 'none');
  expect(overlay.querySelector('.diagnostic-offset')).toHaveAttribute('d', 'M0,-57 L29,-57 L29,0');
  expect(screen.getByText(/minimum clearance 3.0000 mm/)).toBeInTheDocument();
  expect(canvas).toHaveAttribute('viewBox', frame);
  expect(onChange).toHaveBeenCalledTimes(calls);
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }));
  expect(onApply.mock.calls[0][1]).toEqual(model);
  fireEvent.click(toggle);
  expect(screen.queryByLabelText('Geometry diagnostic overlay')).not.toBeInTheDocument();
});

it('hides stale diagnostics during draft changes and does not override Apply validation', () => {
  render(<ProfileEditor initialModel={model} diagnosticThickness={3} />);
  fireEvent.click(screen.getByRole('button', { name: 'Geometry diagnostics' }));
  act(() => jest.advanceTimersByTime(160));
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(document.querySelector('.diagnostic-offset')).not.toBeInTheDocument();
  expect(screen.getByText('Updating diagnostics…')).toBeInTheDocument();
  act(() => jest.advanceTimersByTime(160));
  expect(screen.getByText(/Unavailable: fewer than two/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Apply profile' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  act(() => jest.advanceTimersByTime(160));
  expect(screen.getByText(/minimum clearance 3.0000 mm/)).toBeInTheDocument();
});

it('shows clearance violations independently of self-intersections', () => {
  const returning = { ...model, anchors: [{ x: 0, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 0 }, { x: 0, y: 0 }] };
  render(<ProfileEditor initialModel={returning} diagnosticThickness={6} />);
  fireEvent.click(screen.getByRole('button', { name: 'Geometry diagnostics' }));
  act(() => jest.advanceTimersByTime(160));
  expect(screen.getByText(/0 intersections · minimum clearance 4.0000 mm \(violation\)/)).toBeInTheDocument();
  expect(document.querySelectorAll('.diagnostic-violation').length).toBeGreaterThan(0);
});
