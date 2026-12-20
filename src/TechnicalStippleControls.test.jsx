import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';

beforeAll(async () => { await installTestGrowth(); });

jest.mock('./components/Cylinder', () => function Preview(props) {
  return <output data-testid="stipple-settings">{JSON.stringify({
    contrast: props.technicalGrainIntensity, size: props.technicalGrainScale,
    density: props.technicalStippleDensity, shading: props.technicalShadingStrength,
    mode: props.renderMode
  })}</output>;
});
const settings = () => JSON.parse(screen.getByTestId('stipple-settings').textContent);
const change = (name, value) => fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value: String(value) } });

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
