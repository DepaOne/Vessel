import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import WareNumberField from './WareNumberField';

const change = (input, value) => fireEvent.change(input, { target: { value } });
const down = (input, clientX = 0) => fireEvent.pointerDown(input, { button: 0, clientX });
const move = (input, clientX, modifiers) => fireEvent.pointerMove(input, { buttons: 1, clientX, ...modifiers });

function field(options) {
  const onChange = jest.fn(), start = jest.fn(), end = jest.fn(), invalid = jest.fn();
  const props = { id: 'angle', label: 'Angle', unit: '°', min: -70, max: 70, value: 5,
    onChange, onInteractionStart: start, onInteractionEnd: end, onInvalid: invalid, ...options };
  const { rerender } = render(<WareNumberField {...props} />);
  const input = screen.getByRole('spinbutton', { name: 'Angle (°)' });
  return { input, start, end, onChange, invalid, update: changes => rerender(<WareNumberField {...props} {...changes} />) };
}

test('a click selects the number, then selection, Home, clipboard and undo remain native', () => {
  const { input, start, onChange } = field({ value: 13.37 });
  down(input);
  move(input, 2);
  fireEvent.pointerUp(input);
  expect(input).toHaveFocus();
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 5]);
  down(input);
  move(input, -180);
  fireEvent.pointerUp(input);
  expect(fireEvent.keyDown(input, { key: 'Home' })).toBe(true);
  expect(fireEvent.keyDown(input, { key: 'End' })).toBe(true);
  expect(fireEvent.keyDown(input, { key: 'z', metaKey: true })).toBe(true);
  expect(fireEvent.paste(input)).toBe(true);
  expect(fireEvent.wheel(input, { deltaY: 100 })).toBe(true);
  expect(start).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
});

test.each(['blur', 'Enter'])('%s commits only the edited decimal, once, despite external redraws', action => {
  const { input, update, onChange, start } = field();
  act(() => input.focus());
  for (const raw of ['', '-', '-.', '-.5', '-.513456789']) {
    change(input, raw);
    update({ value: 6 });
    expect(input).toHaveValue(raw);
    expect(onChange).not.toHaveBeenCalled();
  }
  if (action === 'Enter') fireEvent.keyDown(input, { key: action });
  fireEvent.blur(input);
  expect(onChange.mock.calls).toEqual([[-0.513456789]]);
  expect(start).not.toHaveBeenCalled();
});

test('empty, unchanged, cancelled, malformed and unedited confirmations never write back', () => {
  const { input, onChange, invalid } = field({ value: 41.12345 });
  for (const raw of [null, '', '41.123450', '1+2', '1.0.1', '0x20', '12']) {
    act(() => input.focus());
    if (raw !== null) change(input, raw);
    fireEvent.keyDown(input, { key: raw === '12' ? 'Escape' : 'Enter' });
    expect(input).toHaveValue('41.12345');
  }
  expect(invalid).toHaveBeenCalledTimes(3);
  expect(onChange).not.toHaveBeenCalled();
});

test('sensitivity is independent of the arrow step and modifiers affect only the next displacement', () => {
  const { input, start, end, onChange, update } = field({ unitsPerPixel: 0.2, step: 0.1 });
  down(input, 100);
  move(input, 102);
  expect(start).not.toHaveBeenCalled();
  move(input, 105);
  move(input, 105, { shiftKey: true });
  move(input, 107, { shiftKey: true });
  move(input, 107, { altKey: true });
  move(input, 97, { altKey: true });
  move(input, -100);
  expect(input).toHaveValue('-33.2');
  expect(onChange.mock.calls).toEqual([[6], [6.4], [6.2], [-33.2]]);
  update({ value: 6, confirming: true });
  fireEvent.pointerUp(input);
  fireEvent.lostPointerCapture(input);
  expect(start).toHaveBeenCalledTimes(1);
  expect(end.mock.calls).toEqual([[true]]);
  expect(input).toHaveValue('-33.2');
  update({ value: 5, confirming: false });
  expect(input).toHaveValue('5');
});

test('returning to a high-precision typed origin is a no-op', () => {
  const { input, end } = field({ value: 1.123456789, unitsPerPixel: 0.01 });
  down(input);
  move(input, 10);
  move(input, 0);
  fireEvent.pointerUp(input);
  expect(end.mock.calls).toEqual([[false]]);
  expect(input).toHaveValue('1.123456789');
});

test('clamping does not accumulate overshoot and lost capture cancels', () => {
  const { input, onChange, end } = field();
  down(input);
  move(input, 1000);
  move(input, 999);
  move(input, -2000);
  move(input, -1999);
  fireEvent.lostPointerCapture(input);
  fireEvent.pointerUp(input);
  expect(onChange.mock.calls).toEqual([[70], [69], [-70], [-69]]);
  expect(end.mock.calls).toEqual([[false]]);
  expect(input).toHaveValue('5');
});

test('a geometric stop discards pointer overshoot without clamping direct entry', () => {
  const { input, onChange, end } = field({
    min: 0, max: 10, value: 0, step: 0.1, unitsPerPixel: 0.01, scrubMax: 1.258769
  });
  down(input);
  move(input, 500);
  move(input, 850);
  expect(input).toHaveValue('1.258769');
  move(input, 849, { altKey: true });
  expect(input).toHaveValue('1.25777');
  move(input, 870);
  fireEvent.pointerUp(input);
  expect(end.mock.calls).toEqual([[true]]);
  expect(onChange.mock.calls).toEqual([[1.258769], [1.25777], [1.258769]]);
  act(() => input.focus());
  change(input, '2.1234567');
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onChange).toHaveBeenLastCalledWith(2.1234567);
});

test('only an enabled field with an explicit default resets', () => {
  const { input, onChange, update } = field();
  const label = screen.getByText('Angle');
  fireEvent.doubleClick(label);
  expect(onChange).not.toHaveBeenCalled();
  update({ disabled: true, value: null, resetValue: 0 });
  expect(input).toBeDisabled();
  expect(input).toHaveValue('');
  expect(input).toHaveAttribute('placeholder', 'Unavailable');
  fireEvent.doubleClick(label);
  down(input);
  move(input, 40);
  expect(onChange).not.toHaveBeenCalled();
  update({ resetValue: 0 });
  fireEvent.doubleClick(label);
  expect(onChange.mock.calls).toEqual([[0]]);
});

test('Escape cancels a held step sequence including repeat and ignores the late keyup', () => {
  const { input, start, end, onChange } = field({ step: 0.1 });
  act(() => input.focus());
  fireEvent.keyDown(input, { key: 'ArrowUp' });
  fireEvent.keyDown(input, { key: 'ArrowUp', repeat: true, altKey: true });
  fireEvent.keyDown(input, { key: 'ArrowDown', shiftKey: true });
  fireEvent.keyUp(input, { key: 'ArrowUp' });
  expect(end).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.keyUp(input, { key: 'ArrowDown' });
  expect(start).toHaveBeenCalledTimes(1);
  expect(onChange.mock.calls).toEqual([[5.1], [5.11], [4.11]]);
  expect(end.mock.calls).toEqual([[false]]);
  expect(input).toHaveValue('5');
});
