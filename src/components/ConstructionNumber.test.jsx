import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ConstructionNumber from './ConstructionNumber';
import { createConstruction } from '../domain/profileConstruction';
import useProfileDraft from './useProfileDraft';

function GridEdit({ field, onChange, onFlush }) {
  const draft = useProfileDraft({ initialConstruction: createConstruction(), datum: 100, onChange, onFlush });
  const { construction } = draft;
  return <>
    <ConstructionNumber label={field} field={field} value={construction[field]}
      onBegin={draft.begin} onEnd={draft.end} onCancel={draft.cancel}
      onSample={n => draft.sample({ construction: { ...construction, [field]: n } })} />
    <button disabled={!draft.canUndo} onClick={() => draft.step(false)}>Undo</button>
    <button disabled={!draft.canRedo} onClick={() => draft.step(true)}>Redo</button>
  </>;
}

function setup(field) {
  const onChange = jest.fn(), onFlush = jest.fn();
  render(<GridEdit {...{ field, onChange, onFlush }} />);
  onChange.mockClear();
  onFlush.mockClear();
  const input = screen.getByRole('spinbutton', { name: field });
  return {
    input, onChange, onFlush, undo: screen.getByText('Undo'), redo: screen.getByText('Redo'),
    down: () => fireEvent.pointerDown(input, { button: 0, clientX: 0 }),
    move: (clientX, altKey) => fireEvent.pointerMove(input, { buttons: 1, clientX, altKey }),
    change: value => fireEvent.change(input, { target: { value } })
  };
}

test.each([
  ['width', 80, 84, 88], ['height', 100, 104, 108],
  ['columns', 8, 9, 10], ['rows', 5, 6, 7], ['subdivisions', 2, 3, 4]
])('%s scrubs live with one undo and no profile publication or flush', (field, start, first, final) => {
  const { input, down, move, undo, redo, onChange, onFlush } = setup(field);
  down();
  move(2);
  expect(input).toHaveValue(String(start));
  move(4);
  expect(input).toHaveValue(String(first));
  move(8);
  expect(input).toHaveValue(String(final));
  expect(undo).toBeDisabled();
  fireEvent.pointerUp(input);
  fireEvent.click(undo);
  expect(input).toHaveValue(String(start));
  expect(undo).toBeDisabled();
  fireEvent.click(redo);
  expect(input).toHaveValue(String(final));
  expect(onChange).not.toHaveBeenCalled();
  expect(onFlush).not.toHaveBeenCalled();
});

test.each(['Escape', 'pointerCancel', 'lostPointerCapture'])('%s restores the entire scrub', action => {
  const { input, down, move, undo } = setup('width');
  down();
  move(6);
  move(9, true);
  expect(input).toHaveValue('86.3');
  if (action === 'Escape') fireEvent.keyDown(input, { key: action });
  else fireEvent[action](input);
  move(12);
  fireEvent.pointerUp(input);
  expect(input).toHaveValue('80');
  expect(undo).toBeDisabled();
});

test('scrubbing back to a precise starting value preserves the undo and redo stacks', () => {
  const { input, down, move, undo, redo, change } = setup('width');
  change('42.123456789');
  fireEvent.blur(input);
  change('60');
  fireEvent.blur(input);
  fireEvent.click(undo);
  down();
  move(-6);
  move(0);
  fireEvent.pointerUp(input);
  expect(input).toHaveValue('42.123456789');
  expect(redo).toBeEnabled();
  fireEvent.click(undo);
  expect(input).toHaveValue('80');
  expect(undo).toBeDisabled();
});

test('typed values preview immediately and invalid or cancelled entries preserve redo', () => {
  const { input, change, down, undo, redo } = setup('height');
  down();
  fireEvent.pointerUp(input);
  expect(input).toHaveFocus();
  change('1');
  expect(input).toHaveAttribute('aria-valuenow', '1');
  change('12.123456789');
  expect(input).toHaveAttribute('aria-valuenow', '12.123456789');
  fireEvent.keyDown(input, { key: 'Enter' });
  fireEvent.click(undo);
  change('18');
  fireEvent.keyDown(input, { key: 'Escape' });
  expect(input).toHaveValue('100');
  change('23');
  change('23..');
  fireEvent.blur(input);
  expect(input).toHaveValue('100');
  expect(undo).toBeDisabled();
  fireEvent.click(redo);
  expect(input).toHaveValue('12.123456789');
});

test('arrow holds step, repeat and cancel as a unit, counts stay bounded and integral', () => {
  const { input, change, undo } = setup('subdivisions');
  change('9.8');
  expect(input).toHaveAttribute('aria-valuenow', '10');
  fireEvent.blur(input);
  fireEvent.keyDown(input, { key: 'ArrowUp', shiftKey: true });
  fireEvent.keyDown(input, { key: 'ArrowUp', repeat: true });
  expect(input).toHaveValue('20');
  fireEvent.keyDown(input, { key: 'Escape' });
  fireEvent.keyUp(input, { key: 'ArrowUp' });
  expect(input).toHaveValue('10');
  fireEvent.keyDown(input, { key: 'ArrowDown', altKey: true });
  fireEvent.keyDown(input, { key: 'ArrowDown', repeat: true });
  fireEvent.keyUp(input, { key: 'ArrowDown' });
  expect(input).toHaveValue('8');
  fireEvent.click(undo);
  expect(input).toHaveValue('10');
  fireEvent.click(undo);
  expect(input).toHaveValue('2');
});
