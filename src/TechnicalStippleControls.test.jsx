import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => function Preview(props) {
  return <output data-testid="stipple-settings" data-fill={props.technicalFillColor}
    data-ink={props.technicalStippleColor}>{JSON.stringify({
    contrast: props.technicalGrainIntensity, size: props.technicalGrainScale,
    density: props.technicalStippleDensity, shading: props.technicalShadingStrength,
    mode: props.renderMode
  })}</output>;
});
const settings = () => JSON.parse(screen.getByTestId('stipple-settings').textContent);
const change = (name, value) => fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value: String(value) } });

test('Technical fill can follow stroke while stipple stays independent across views and profile editing', () => {
  render(<App />);
  const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
  const color = (name, value) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
  const expectFill = value => expect(screen.getByTestId('stipple-settings')).toHaveAttribute('data-fill', value);
  const expectInk = value => expect(screen.getByTestId('stipple-settings')).toHaveAttribute('data-ink', value);
  expect(screen.queryByLabelText('Fill Color')).toBeNull();
  expect(screen.queryByLabelText('Stipple Color')).toBeNull();
  choose('Technical');
  const match = screen.getByRole('checkbox', { name: 'Match stroke' });
  expect(match).not.toBeChecked();
  expectFill('#ffffff');
  expectInk('#000000');
  fireEvent.click(match);
  color('Stipple Color', '#e6c133');
  color('Stroke Color', '#134576');
  expectFill('#134576');
  expectInk('#e6c133');
  color('Fill Color', '#974412');
  expect(match).not.toBeChecked();
  color('Stroke Color', '#092725');
  expectFill('#974412');
  fireEvent.click(match);
  expectFill('#092725');
  expectInk('#e6c133');
  fireEvent.click(match);
  choose('Solid');
  choose('Daylight');
  expect(screen.queryByLabelText('Stroke Color')).toBeNull();
  expect(screen.queryByLabelText('Fill Color')).toBeNull();
  expect(screen.queryByLabelText('Stipple Color')).toBeNull();
  choose('Technical');
  expect(screen.getByLabelText('Stroke Color')).toHaveValue('#092725');
  expect(screen.getByLabelText('Fill Color')).toHaveValue('#974412');
  expect(screen.getByLabelText('Stipple Color')).toHaveValue('#e6c133');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expectFill('#974412');
  expectInk('#e6c133');
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expectFill('#974412');
  expectInk('#e6c133');
});

test('uniform and directional controls remain independent and reach the live profile preview', () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    render(<App />);
    fireEvent.click(screen.getByRole('radio', { name: 'Technical' }));
    change('Stipple density', 12);
    change('Directional stipple shading', 0);
    change('Stipple dot size', 2);
    change('Stipple contrast', 0.75);
    expect(settings()).toEqual({ density: 12, shading: 0, size: 2, contrast: 0.75, mode: 'technical' });
    change('Directional stipple shading', 3);
    expect(settings()).toEqual({ density: 12, shading: 3, size: 2, contrast: 0.75, mode: 'technical' });
    change('Stipple density', 0);
    expect(settings().shading).toBe(3);
    fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
    expect(settings()).toEqual({ density: 0, shading: 3, size: 2, contrast: 0.75, mode: 'technical' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(settings().shading).toBe(3);
  } finally { log.mockRestore(); }
});
