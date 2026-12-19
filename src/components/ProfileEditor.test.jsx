import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ProfileEditor from './ProfileEditor';

const model = {
  anchors: [{ x: 0, y: 100, c2: { x: 12, y: 70 } }, { x: 40, y: 0, c1: { x: 35, y: 25 } }],
  mirror: true, lockRight: true
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test('reopens editable curves and applies the complete model', () => {
  const onApply = jest.fn();
  render(<ProfileEditor initialModel={model} onApply={onApply} />);
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }));
  expect(onApply).toHaveBeenCalledWith('M0,100 C12,70,35,25,40,0', model);
});

test('clear publishes an invalid draft, undo restores curves and redo clears again', () => {
  const onChange = jest.fn();
  render(<ProfileEditor initialModel={model} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  expect(screen.getByRole('button', { name: 'Apply profile' })).toBeDisabled();
  act(() => jest.advanceTimersByTime(120));
  expect(onChange.mock.calls.at(-1)[0].anchors).toEqual([]);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  expect(screen.getByRole('button', { name: 'Apply profile' })).toBeEnabled();
  act(() => jest.advanceTimersByTime(120));
  expect(onChange.mock.calls.at(-1)[0].anchors).toEqual(model.anchors);
  fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
  expect(screen.getByRole('button', { name: 'Apply profile' })).toBeDisabled();
});

test('cancel never applies the changed draft', () => {
  const onApply = jest.fn(), onCancel = jest.fn();
  render(<ProfileEditor initialModel={model} onApply={onApply} onCancel={onCancel} />);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(onCancel).toHaveBeenCalledTimes(1);
  expect(onApply).not.toHaveBeenCalled();
  expect(model.anchors).toHaveLength(2);
});

test('undoing all local edits retains the original legacy profile interpretation',()=>{
  const onApply=jest.fn();render(<ProfileEditor initialModel={model} onApply={onApply}/>);
  fireEvent.click(screen.getByRole('button',{name:'Clear'}));
  fireEvent.click(screen.getByRole('button',{name:'Undo'}));
  fireEvent.click(screen.getByRole('button',{name:'Apply profile'}));
  expect(onApply.mock.calls[0][1]).toEqual(model);
  expect(onApply.mock.calls[0][1].sectionKind).toBeUndefined();
});
