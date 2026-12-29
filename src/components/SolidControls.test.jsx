import React, { useState } from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { defaultSolidPiece } from '../domain/solidAppearance';
import { porcelain01, solidLookStatus, terracotta01 } from '../domain/solidLooks';
import SolidControls, { defaultLighting } from './SolidControls';

function Inspector({ onCommit, onPreview, onLightingChange, disabled, initial }) {
  const [solid, setSolid] = useState(initial);
  const [lighting, setLighting] = useState(defaultLighting);
  const [preview, setPreview] = useState(null);
  return <SolidControls solid={preview ?? solid} lighting={lighting}
    onPreview={next => { setPreview(next); onPreview(next); }}
    onCommit={(next, scene) => {
      setSolid(next);
      setPreview(null);
      if (scene) {
        setLighting(scene);
        onCommit(next, scene);
      } else onCommit(next);
    }}
    onLightingChange={next => { setLighting(next); onLightingChange(next); }} disabled={disabled} />;
}

function setup({ disabled = false, initial = defaultSolidPiece } = {}) {
  const onCommit = jest.fn(), onPreview = jest.fn(), onLightingChange = jest.fn();
  render(<React.StrictMode>
    <Inspector {...{ initial, disabled, onCommit, onPreview, onLightingChange }} />
  </React.StrictMode>);
  return { onCommit, onPreview, onLightingChange };
}

const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
const toggle = () => fireEvent.click(screen.getByText('Advanced'));
const field = name => screen.getByRole('spinbutton', { name });
const enter = (input, value, key = 'Enter') => {
  fireEvent.change(input, { target: { value: String(value) } });
  fireEvent.keyDown(input, { key });
};
const down = input => fireEvent.pointerDown(input, { button: 0, clientX: 0 });
const move = (input, clientX, altKey) => fireEvent.pointerMove(input, { clientX, buttons: 1, altKey });

test('the inspector exposes six named finishes, three scene lights and a closed disclosure', () => {
  const { onCommit } = setup();
  const finish = screen.getByRole('radiogroup', { name: 'Finish' });
  expect(within(finish).getAllByRole('radio')).toHaveLength(6);
  expect(screen.getByRole('radio', { name: 'Porcelain' })).toBeChecked();
  expect(screen.getByText('Porcelain')).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Studio' })).toBeChecked();
  expect(screen.getByLabelText('Ground shadows')).not.toBeVisible();
  for (const name of ['Warm white', 'Terracotta', 'Red oxide', 'Charcoal', 'Custom colour']) {
    choose(name);
    expect(screen.getByRole('radio', { name })).toBeChecked();
    expect(screen.getByText(name)).toBeVisible();
  }
  expect(onCommit).toHaveBeenCalledTimes(5);
  choose('Daylight');
  choose('Gallery');
  toggle();
  expect(screen.getByLabelText('Ground shadows')).toBeVisible();
  expect(screen.getByLabelText('Ground shadows')).toBeChecked();
  expect(field('Exposure (EV)')).toHaveValue('0');
  expect(field('Light direction (°)')).toHaveValue('0');
  expect(field('Grain strength (×)')).toHaveValue('1');
  expect(onCommit).toHaveBeenCalledTimes(5);
});

test('custom picker input previews immediately, committing only the final native change', () => {
  const { onPreview, onCommit } = setup({ initial: { ...defaultSolidPiece, finish: 'custom' } });
  const input = screen.getByLabelText('Custom finish colour');
  fireEvent.input(input, { target: { value: '#780028' } });
  fireEvent.input(input, { target: { value: '#ab0029' } });
  expect(onPreview.mock.calls.map(([next]) => next.customColor)).toEqual(['#780028', '#ab0029']);
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '#ab0029' } });
  expect(onCommit).toHaveBeenCalledTimes(1);
  choose('Porcelain');
  choose('Custom colour');
  expect(screen.getByLabelText('Custom finish colour')).toHaveValue('#ab0029');
  expect(onCommit).toHaveBeenLastCalledWith({ ...defaultSolidPiece, finish: 'custom', customColor: '#ab0029' });
});

test('cancelled picker input restores the original custom colour and makes no design edit', () => {
  const { onCommit } = setup({ initial: { ...defaultSolidPiece, finish: 'custom' } });
  const input = screen.getByLabelText('Custom finish colour');
  fireEvent.input(input, { target: { value: '#f4b140' } });
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input).toHaveValue(defaultSolidPiece.customColor);
  fireEvent.input(input, { target: { value: '#564239' } });
  fireEvent.input(input, { target: { value: defaultSolidPiece.customColor } });
  fireEvent.change(input);
  expect(onCommit).not.toHaveBeenCalled();
});

test('lighting, disclosure and reset leave the piece untouched', () => {
  const { onCommit, onPreview } = setup({
    initial: { ...defaultSolidPiece, finish: 'terracotta', grainStrength: .3125, customColor: '#038274' }
  });
  toggle();
  enter(field('Light direction (°)'), -136);
  enter(field('Exposure (EV)'), 1.625);
  fireEvent.click(screen.getByLabelText('Ground shadows'));
  choose('Gallery');
  toggle();
  toggle();
  expect(field('Light direction (°)')).toHaveValue('-136');
  expect(field('Exposure (EV)')).toHaveValue('1.625');
  expect(screen.getByLabelText('Ground shadows')).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: 'Reset lighting' }));
  expect(screen.getByRole('radio', { name: 'Studio' })).toBeChecked();
  expect(screen.getByLabelText('Ground shadows')).toBeChecked();
  expect(field('Light direction (°)')).toHaveValue('0');
  expect(field('Exposure (EV)')).toHaveValue('0');
  expect(field('Grain strength (×)')).toHaveValue('0.3125');
  expect(screen.getByRole('radio', { name: 'Terracotta' })).toBeChecked();
  expect(onCommit).not.toHaveBeenCalled();
  expect(onPreview).not.toHaveBeenCalled();
});

test('light scrubs use fine control and Escape, including while design editing is disabled', () => {
  const { onCommit } = setup({ disabled: true });
  toggle();
  const exposure = field('Exposure (EV)');
  expect(screen.getByRole('radio', { name: 'Red oxide' })).toBeDisabled();
  expect(field('Grain strength (×)')).toBeDisabled();
  expect(field('Particle size')).toBeDisabled();
  expect(field('Particle density')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Terracotta 01' })).toBeDisabled();
  expect(exposure).toBeEnabled();
  down(exposure);
  move(exposure, -20);
  expect(exposure).toHaveValue('-0.4');
  move(exposure, -10, true);
  expect(exposure).toHaveValue('-0.38');
  fireEvent.keyDown(exposure, { key: 'Escape' });
  fireEvent.pointerUp(exposure);
  expect(exposure).toHaveValue('0');
  enter(exposure, 9);
  expect(exposure).toHaveValue('4');
  enter(field('Light direction (°)'), -240);
  expect(field('Light direction (°)')).toHaveValue('-180');
  expect(onCommit).not.toHaveBeenCalled();
});

test('typing a signed decimal previews the light before release and Escape restores it', () => {
  const { onLightingChange, onCommit } = setup();
  toggle();
  const exposure = field('Exposure (EV)');
  act(() => exposure.focus());
  for (const value of ['-', '-1', '-1.', '-1.6', '-1.60']) {
    expect(fireEvent.keyDown(exposure, { key: value.at(-1) })).toBe(true);
    fireEvent.change(exposure, { target: { value } });
  }
  expect(exposure).toHaveValue('-1.60');
  expect(onLightingChange).toHaveBeenLastCalledWith({ ...defaultLighting, exposure: -1.6 });
  fireEvent.keyDown(exposure, { key: 'Escape' });
  expect(onLightingChange).toHaveBeenLastCalledWith(defaultLighting);
  expect(exposure).toHaveValue('0');
  const direction = field('Light direction (°)');
  fireEvent.change(direction, { target: { value: '122' } });
  expect(onLightingChange).toHaveBeenLastCalledWith({ ...defaultLighting, direction: 122 });
  fireEvent.blur(direction);
  expect(direction).toHaveValue('122');
  expect(onCommit).not.toHaveBeenCalled();
});

test('grain previews valid text immediately, cancels incomplete entries and accepts one edit on blur', () => {
  const { onCommit, onPreview } = setup();
  toggle();
  const grain = field('Grain strength (×)');
  const change = value => fireEvent.change(grain, { target: { value } });
  for (const raw of ['39..', '', '-', '26mm', '1e3']) {
    change('0.39');
    expect(onPreview).toHaveBeenLastCalledWith({ ...defaultSolidPiece, grainStrength: .39 });
    change(raw);
    expect(onPreview).toHaveBeenLastCalledWith(defaultSolidPiece);
    fireEvent.blur(grain);
    expect(onPreview).toHaveBeenLastCalledWith(null);
    expect(grain).toHaveValue('1');
    expect(onCommit).not.toHaveBeenCalled();
  }
  change('1');
  change('1.8');
  change('1.825');
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.blur(grain);
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit).toHaveBeenCalledWith({ ...defaultSolidPiece, grainStrength: 1.825 });
});

test('a step from an in-progress text preview finishes as one grain adjustment', () => {
  const { onCommit } = setup();
  toggle();
  const grain = field('Grain strength (×)');
  act(() => grain.focus());
  fireEvent.change(grain, { target: { value: '1.51' } });
  fireEvent.keyDown(grain, { key: 'ArrowDown' });
  expect(grain).toHaveValue('1.5');
  fireEvent.keyUp(grain, { key: 'ArrowDown' });
  fireEvent.blur(grain);
  expect(onCommit.mock.calls).toEqual([[{ ...defaultSolidPiece, grainStrength: 1.5 }]]);
});

test('grain pointer scrubs and held keys create one design edit each and cancel cleanly', () => {
  const { onCommit, onPreview } = setup();
  toggle();
  const grain = field('Grain strength (×)');
  down(grain);
  move(grain, 10);
  move(grain, 18, true);
  expect(onPreview).toHaveBeenLastCalledWith({ ...defaultSolidPiece, grainStrength: 1.432 });
  expect(onCommit).not.toHaveBeenCalled();
  fireEvent.pointerUp(grain);
  expect(onCommit).toHaveBeenCalledTimes(1);
  expect(onCommit).toHaveBeenLastCalledWith({ ...defaultSolidPiece, grainStrength: 1.432 });
  down(grain);
  move(grain, 300);
  expect(grain).toHaveValue('10');
  fireEvent.pointerCancel(grain);
  expect(onPreview).toHaveBeenLastCalledWith(null);
  expect(grain).toHaveValue('1.432');
  enter(grain, .47, 'Escape');
  expect(onCommit).toHaveBeenCalledTimes(1);
  enter(grain, .47);
  act(() => grain.focus());
  fireEvent.keyDown(grain, { key: 'ArrowUp' });
  fireEvent.keyDown(grain, { key: 'ArrowUp', repeat: true });
  expect(grain).toHaveValue('0.49');
  expect(onCommit).toHaveBeenCalledTimes(2);
  fireEvent.keyUp(grain, { key: 'ArrowUp' });
  expect(onCommit).toHaveBeenCalledTimes(3);
  expect(onCommit).toHaveBeenLastCalledWith({ ...defaultSolidPiece, grainStrength: .49 });
});

test('Porcelain 01 applies the entire recipe in one action, preserves custom colour and can be recalled', () => {
  const initial = { finish: 'custom', customColor: '#871d4a', grainStrength: 1.69, wheelMarks: 14,
    particleSize: 2.8, particleDensity: 30 };
  const { onCommit, onLightingChange, onPreview } = setup({ initial });
  const button = screen.getByRole('button', { name: 'Porcelain 01' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(button);
  expect(onCommit.mock.calls).toEqual([[{
    finish: 'porcelain', grainStrength: 3, wheelMarks: 44, customColor: '#871d4a', particleSize: .8, particleDensity: 0
  }, {
    preset: 'studio', direction: -12, exposure: -.1, shadows: true,
    contrast: 197, shadowLift: -100, haze: 10, lightSoftness: 31,
    highlightRollOff: -89, saturation: 119, blurPx: .25
  }]]);
  expect(onLightingChange).not.toHaveBeenCalled();
  expect(onPreview).not.toHaveBeenCalled();
  expect(button).toHaveAttribute('aria-pressed', 'true');
  expect(screen.getByText('Applied')).toBeVisible();
  expect(screen.getByRole('radio', { name: 'Studio' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Porcelain' })).toBeChecked();
  expect(screen.getByText(/this session only/)).toBeVisible();
  fireEvent.click(button);
  expect(onCommit.mock.calls[1]).toEqual(onCommit.mock.calls[0]);
  toggle();
  for (const [label, value] of Object.entries({
    'Contrast (%)': 197, 'Shadow lift (%)': -100, 'Haze (%)': 10, 'Light softness (%)': 31,
    'Highlight roll-off (%)': -89, 'Saturation (%)': 119, 'Light direction (°)': -12,
    'Exposure (EV)': -.1, 'Grain strength (×)': 3, 'Wheel marks (%)': 44, 'Lens blur (px)': .25
  })) expect(field(label)).toHaveValue(String(value));
  const grain = field('Grain strength (×)');
  down(grain);
  move(grain, -17);
  expect(screen.getByText('Modified')).toBeVisible();
  fireEvent.pointerCancel(grain);
  expect(screen.getByText('Applied')).toBeVisible();
  expect(onCommit).toHaveBeenCalledTimes(2);
  enter(field('Haze (%)'), 10.1);
  expect(button).toHaveAttribute('aria-pressed', 'false');
  enter(field('Haze (%)'), 10);
  expect(button).toHaveAttribute('aria-pressed', 'true');
  choose('Gallery');
  choose('Custom colour');
  expect(screen.getByLabelText('Custom finish colour')).toHaveValue('#871d4a');
  enter(field('Wheel marks (%)'), 85);
  enter(field('Lens blur (px)'), 3);
  expect(screen.getByText('Modified')).toBeVisible();
  fireEvent.click(button);
  expect(onCommit.mock.calls.at(-1)).toEqual(onCommit.mock.calls[0]);
  expect(button).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(screen.getByRole('button', { name: 'Reset lighting' }));
  expect(field('Light direction (°)')).toHaveValue('0');
  expect(field('Exposure (EV)')).toHaveValue('0');
  expect(field('Contrast (%)')).toHaveValue('197');
  expect(field('Wheel marks (%)')).toHaveValue('44');
  expect(field('Lens blur (px)')).toHaveValue('0.25');
});

test('Terracotta 01 restores its exact custom colour, scene and surface in one action', () => {
  const { onCommit, onLightingChange } = setup();
  const button = screen.getByRole('button', { name: 'Terracotta 01' });
  const porcelain = screen.getByRole('button', { name: 'Porcelain 01' });
  expect(button).toHaveAttribute('aria-pressed', 'false');
  fireEvent.click(button);
  expect(onCommit.mock.calls).toEqual([[{
    finish: 'custom', customColor: '#873521', grainStrength: 3, particleSize: .8, particleDensity: 0, wheelMarks: 46.17578
  }, {
    preset: 'studio', direction: -12, exposure: -.49664, shadows: true, blurPx: .25,
    contrast: 94.08594, shadowLift: -76.25781, haze: 14.79726,
    lightSoftness: -100, highlightRollOff: -6.12109, saturation: 144.01953
  }]]);
  expect(onLightingChange).not.toHaveBeenCalled();
  expect(screen.getByRole('radio', { name: 'Custom colour' })).toBeChecked();
  expect(screen.getByRole('radio', { name: 'Terracotta' })).not.toBeChecked();
  expect(porcelain).toHaveAttribute('aria-pressed', 'false');
  expect(button).toHaveAttribute('aria-pressed', 'true');
  toggle();
  const colour = screen.getByLabelText('Custom finish colour');
  const shadows = screen.getByLabelText('Ground shadows');
  const exposure = field('Exposure (EV)');
  act(() => exposure.focus());
  expect(exposure).toHaveValue('-0.49664');
  fireEvent.blur(exposure);
  expect(field('Wheel marks (%)')).toHaveValue('46.17578');
  fireEvent.input(colour, { target: { value: '#a04a22' } });
  fireEvent.change(colour);
  expect(button).toHaveAttribute('aria-pressed', 'false');
  enter(field('Particle size'), 1.8);
  enter(field('Particle density'), 14);
  enter(field('Grain strength (×)'), 6);
  fireEvent.click(shadows);
  choose('Gallery');
  fireEvent.click(button);
  expect(onCommit.mock.calls.at(-1)).toEqual(onCommit.mock.calls[0]);
  expect(colour).toHaveValue('#873521');
  expect(shadows).toBeChecked();
  expect(button).toHaveAttribute('aria-pressed', 'true');
  fireEvent.click(porcelain);
  expect(porcelain).toHaveAttribute('aria-pressed', 'true');
  expect(button).toHaveAttribute('aria-pressed', 'false');
});

test.each([porcelain01, terracotta01])('$name matches every field specified by the recipe', look => {
  const piece = { customColor: '#fffafa', ...look.piece };
  const scene = { ...look.lighting };
  expect(solidLookStatus(piece, scene).active).toBe(look);
  for (const key of Object.keys(look.piece)) {
    const value = key === 'finish' ? 'terracotta' : key === 'customColor' ? '#873522' : piece[key] + .001;
    expect(solidLookStatus({ ...piece, [key]: value }, scene).label).toBe('Modified');
  }
  for (const key of Object.keys(scene)) {
    const value = key === 'preset' ? 'daylight' : key === 'shadows' ? false : scene[key] + .001;
    expect(solidLookStatus(piece, { ...scene, [key]: value }).label).toBe('Modified');
  }
});

test.each([
  ['Particle size', 'particleSize', .8, .95, .962, .01],
  ['Particle density', 'particleDensity', 0, 1.2, 1.296, .1]
])('%s allows independent fine scrubbing, cancellation and precise entry', (name, key, start, normal, fine, step) => {
  const { onCommit } = setup();
  toggle();
  const surface = screen.getByRole('group', { name: 'Surface' });
  const input = within(surface).getByRole('spinbutton', { name });
  expect(input).toBeEnabled();
  expect(input).toHaveValue(String(start));
  down(input);
  move(input, 10);
  expect(input).toHaveValue(String(normal));
  move(input, 18, true);
  expect(input).toHaveValue(String(fine));
  fireEvent.pointerUp(input);
  expect(onCommit.mock.calls).toEqual([[{ ...defaultSolidPiece, [key]: fine }]]);
  act(() => input.focus());
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  expect(Number(input.value)).toBeCloseTo(fine + step, 8);
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input).toHaveValue(String(fine));
  expect(onCommit).toHaveBeenCalledTimes(1);
  enter(input, 1.250067);
  expect(onCommit).toHaveBeenLastCalledWith({ ...defaultSolidPiece, [key]: 1.250067 });
});

test('the full adjustment ranges survive entry and fine-grained scrubs and arrow steps can be cancelled', () => {
  const { onCommit } = setup();
  toggle();
  for (const [label, lo, hi] of [
    ['Contrast (%)', 0, 200], ['Shadow lift (%)', -100, 100], ['Haze (%)', 0, 100],
    ['Light softness (%)', -100, 200], ['Highlight roll-off (%)', -100, 100],
    ['Saturation (%)', 0, 200], ['Light direction (°)', -180, 180], ['Exposure (EV)', -4, 4],
    ['Grain strength (×)', 0, 10], ['Particle size', .05, 4], ['Particle density', 0, 30],
    ['Wheel marks (%)', 0, 100], ['Lens blur (px)', 0, 3]
  ]) {
    const input = field(label);
    enter(input, lo);
    expect(input).toHaveValue(String(lo));
    enter(input, hi);
    expect(input).toHaveValue(String(hi));
  }
  const count = onCommit.mock.calls.length;
  const wheel = field('Wheel marks (%)');
  down(wheel);
  move(wheel, -8, true);
  expect(wheel).toHaveValue('99.2');
  fireEvent.keyDown(wheel, { key: 'Escape' });
  expect(wheel).toHaveValue('100');
  for (const [input, value, step] of [[field('Haze (%)'), 100, .1], [field('Lens blur (px)'), 3, .01]]) {
    act(() => input.focus());
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(input).toHaveValue(String(value - step));
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue(String(value));
    down(input);
    move(input, -4, true);
    expect(input).toHaveValue(String(value - .4 * step));
    fireEvent.pointerCancel(input);
    expect(input).toHaveValue(String(value));
  }
  expect(onCommit).toHaveBeenCalledTimes(count);
});

test('Copy settings includes the current finish, light and exact fine adjustments, even when clipboard access fails', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  const writeText = jest.fn().mockResolvedValueOnce().mockRejectedValueOnce(new Error('blocked'));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
  try {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Porcelain 01' }));
    toggle();
    const copy = screen.getByRole('button', { name: 'Copy settings' });
    fireEvent.click(copy);
    expect(await screen.findByText('Settings copied')).toBeVisible();
    expect(writeText).toHaveBeenCalledWith([
      'Ware · Solid', 'Contrast 197%', 'Shadow lift -100%', 'Haze 10.0%', 'Light softness 31%',
      'Highlight roll-off -89%', 'Saturation 119%', 'Light direction -12°', 'Exposure -0.10EV',
      'Grain strength 3.00×', 'Particle size 0.8', 'Particle density 0',
      'Wheel marks 44%', 'Blur 0.25px', 'Light Studio', 'Finish Porcelain', 'Ground shadows on'
    ].join('\n'));
    choose('Daylight');
    choose('Custom colour');
    enter(field('Lens blur (px)'), 1.456);
    fireEvent.click(screen.getByLabelText('Ground shadows'));
    expect(screen.queryByText('Settings copied')).toBeNull();
    fireEvent.click(copy);
    const fallback = await screen.findByLabelText('Select and copy these settings');
    expect(fallback).toHaveValue(writeText.mock.calls[1][0]);
    expect(fallback.value).toContain('Blur 1.456px\nLight Daylight\nFinish Custom colour #6a8180\nGround shadows off');
    fireEvent.click(screen.getByRole('button', { name: 'Terracotta 01' }));
    fireEvent.click(copy);
    expect(await screen.findByText('Settings copied')).toBeVisible();
    expect(writeText).toHaveBeenLastCalledWith([
      'Ware · Solid', 'Contrast 94.08594%', 'Shadow lift -76.25781%', 'Haze 14.79726%', 'Light softness -100%',
      'Highlight roll-off -6.12109%', 'Saturation 144.01953%', 'Light direction -12°', 'Exposure -0.49664EV',
      'Grain strength 3.00×', 'Particle size 0.8', 'Particle density 0', 'Wheel marks 46.17578%',
      'Blur 0.25px', 'Light Studio', 'Finish Custom colour #873521', 'Ground shadows on'
    ].join('\n'));
  } finally {
    if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
    else delete navigator.clipboard;
  }
});
