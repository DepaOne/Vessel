import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ProfilePrecision from './ProfilePrecision';

const field = label => screen.getByRole('spinbutton', { name: label + (label === 'Angle' ? ' (°)' : ' (mm)') });
const enter = (input, value) => {
  act(() => input.focus());
  fireEvent.change(input, { target: { value } });
  fireEvent.keyDown(input, { key: 'Enter' });
};
const down = input => fireEvent.pointerDown(input, { button: 0, clientX: 100 });
const move = (input, dx, options) => fireEvent.pointerMove(input, { buttons: 1, clientX: 100 + dx, ...options });

function controls(options) {
  const props = {
    indices: [1], anchors: [{ x: 0, y: 100 }, { x: 35, y: 12.5 }], datum: 100,
    onBegin: jest.fn(), onTranslate: jest.fn(), onHandle: jest.fn(), onEnd: jest.fn(), onCancel: jest.fn(),
    ...options
  };
  const { rerender } = render(<ProfilePrecision {...props} />);
  return { ...props, update: changes => rerender(<ProfilePrecision {...Object.assign(props, changes)} />) };
}

test('height uses the fixed drawing baseline and radius and diameter share one precise coordinate', () => {
  const { update, onTranslate, onBegin, onEnd } = controls();
  expect(field('Height')).toHaveValue('87.5');
  expect(field('Radius')).toHaveValue('35');
  expect(field('Diameter')).toHaveValue('70');
  enter(field('Height'), '-3.125');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: 0, y: 90.625 });
  enter(field('Diameter'), '92.12345678');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: 46.06172839 - 35, y: 0 });
  update({ anchors: [{ x: 0, y: 100 }, { x: 46.06172839, y: 103.125 }] });
  expect(field('Height')).toHaveValue('-3.125');
  expect(field('Radius')).toHaveValue('46.06173');
  expect(field('Diameter')).toHaveValue('92.12346');
  enter(field('Radius'), '40');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: 40 - 46.06172839, y: 0 });
  expect(onBegin).toHaveBeenCalledTimes(3);
  expect(onEnd).toHaveBeenCalledTimes(3);
});

test('one scrub measures from the original anchor through live redraws, modifiers and Escape', () => {
  const { update, onBegin, onTranslate, onEnd, onCancel } = controls();
  const radius = field('Radius');
  down(radius);
  move(radius, 2);
  expect(onBegin).not.toHaveBeenCalled();
  move(radius, 10);
  update({ anchors: [{ x: 0, y: 100 }, { x: 36, y: 12.5 }] });
  expect(field('Diameter')).toHaveValue('72');
  move(radius, 20, { altKey: true });
  expect(radius).toHaveValue('36.1');
  expect(onTranslate.mock.calls[1][0].x).toBeCloseTo(1.1);
  fireEvent.keyDown(radius, { key: 'Escape' });
  fireEvent.pointerUp(radius);
  expect(onBegin).toHaveBeenCalledTimes(1);
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onEnd).not.toHaveBeenCalled();
});

test('selection offsets are relative and the radial stop stays at the original nearest anchor', () => {
  const { update, onTranslate, onEnd } = controls({ indices: [0, 1], anchors: [{ x: 3 }, { x: 10 }] });
  const radial = field('Radial offset');
  down(radial);
  move(radial, -10);
  update({ anchors: [{ x: 2 }, { x: 9 }] });
  move(radial, -100);
  update({ anchors: [{ x: 0 }, { x: 7 }] });
  move(radial, -99);
  fireEvent.pointerUp(radial);
  expect(onTranslate.mock.calls).toEqual([[{ x: -1, y: 0 }], [{ x: -3, y: 0 }], [{ x: -2.9, y: 0 }]]);
  expect(radial).toHaveValue('0');
  expect(onEnd).toHaveBeenCalledTimes(1);
  enter(field('Height offset'), '2.125');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: 0, y: -2.125 });
});

test('the axis locks individual and group radial fields while height stays editable', () => {
  const { update, onTranslate } = controls({ indices: [0], radialLocked: true });
  expect(field('Radius')).toBeDisabled();
  expect(field('Diameter')).toBeDisabled();
  expect(field('Height')).toBeEnabled();
  update({ indices: [0, 1] });
  expect(field('Radial offset')).toBeDisabled();
  expect(field('Height offset')).toBeEnabled();
  update({ indices: [1], radialLocked: false, lockRight: false });
  enter(field('Radius'), '-5');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: -40, y: 0 });
  update({ indices: [1, 2], lockRight: true, anchors: [{ x: 0 }, { x: -5 }, { x: 10 }] });
  enter(field('Radial offset'), '1');
  expect(onTranslate).toHaveBeenLastCalledWith({ x: 1, y: 0 });
});

test('held steps form one transaction and drawing shortcuts stay out of text editing', () => {
  const { onBegin, onTranslate, onEnd } = controls();
  const height = field('Height'), listener = jest.fn();
  window.addEventListener('keydown', listener);
  try {
    act(() => height.focus());
    fireEvent.keyDown(height, { key: 'p' });
    fireEvent.keyDown(height, { key: 'z', metaKey: true });
    fireEvent.keyDown(height, { key: 'ArrowUp' });
    fireEvent.keyDown(height, { key: 'ArrowUp', shiftKey: true, repeat: true });
    fireEvent.keyUp(height, { key: 'ArrowUp' });
    expect(listener).not.toHaveBeenCalled();
    expect(onBegin).toHaveBeenCalledTimes(1);
    expect(onTranslate.mock.calls[1][0].y).toBeCloseTo(-1.1);
    expect(onEnd).toHaveBeenCalledTimes(1);
  } finally {
    window.removeEventListener('keydown', listener);
  }
});

test('handle angle preserves length and length retains direction even through a zero-length preview', () => {
  const anchor = { x: 0, y: 50, c2: { x: 3, y: 46 } };
  const { onHandle, update, onTranslate } = controls({
    indices: [0], handle: { i: 0, side: 'c2' }, anchors: [anchor], radialLocked: true
  });
  expect(field('Length')).toHaveValue('5');
  expect(field('Angle')).toHaveValue('53.1301');
  enter(field('Angle'), '90');
  expect(onHandle).toHaveBeenLastCalledWith({ x: 0, y: 45 });
  enter(field('Angle'), '-90');
  expect(onHandle).toHaveBeenLastCalledWith({ x: 0, y: 55 });
  const length = field('Length');
  down(length);
  move(length, -80);
  expect(onHandle).toHaveBeenLastCalledWith({ x: 0, y: 50 });
  update({ anchors: [{ ...anchor, c2: { x: 0, y: 50 } }] });
  expect(field('Angle')).toBeDisabled();
  move(length, -70);
  fireEvent.pointerUp(length);
  expect(onHandle).toHaveBeenLastCalledWith({ x: 0.6, y: 49.2 });
  expect(onTranslate).not.toHaveBeenCalled();
});
