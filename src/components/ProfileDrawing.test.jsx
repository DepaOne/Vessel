/* eslint-disable testing-library/no-node-access -- SVG control positions and cursor changes are the user-visible result. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import ProfileEditor from './ProfileEditor';
import { createConstruction } from '../domain/profileConstruction';

const cup = [[0, 90], [12, 90], [12, 100], [20, 100], [20, 90], [40, 90], [40, 0], [30, 10]];
const model = { sectionKind: 'complete-exterior', lockRight: true, mirror: true,
  anchors: cup.map(([x, y], i) => ({ id: 'point' + i, x, y })) };
const button = name => screen.getByRole('button', { name });
const click = label => fireEvent.click(button(label));
const field = name => screen.getByRole('spinbutton', { name: name + ' (mm)' });
const canvas = () => screen.getByLabelText('Editable vessel profile');
const point = i => canvas().querySelectorAll('.anchor')[i];
const handle = (i, side) => canvas().querySelector('[data-point-type="' + side + '"][data-anchor-index="' + i + '"]');
const xy = node => [+node.getAttribute('cx'), +node.getAttribute('cy')];
const positions = () => [...canvas().querySelectorAll('.anchor')].map(xy);
const key = (key, modifiers = {}) => fireEvent.keyDown(window, { key, ...modifiers });
const release = key => fireEvent.keyUp(window, { key });
const coords = ([clientX, clientY], modifiers) => ({ clientX, clientY, ...modifiers });
function move(node, start, end, modifiers) {
  function send(target, type, [x, y]) {
    // jsdom MouseEvent truncates positions. Retain the fractional values
    // delivered by the browser's precision pointing events.
    const event = new MouseEvent(type, { bubbles: true, ...modifiers });
    Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
    fireEvent(target, event);
  }
  send(node, 'mousedown', start);
  if (end) send(window, 'mousemove', end);
  send(window, 'mouseup', end || start);
}
const pick = (i, shiftKey = false) => move(point(i), xy(point(i)), null, { shiftKey });
function editor(options = {}) {
  const onChange = jest.fn(), onFlush = jest.fn(), onApply = jest.fn();
  render(<ProfileEditor initialModel={model} datum={100} onChange={onChange} onFlush={onFlush} onApply={onApply} {...options} />);
  return { onChange, onFlush, onApply, latest: () => onChange.mock.calls.at(-1)[0].anchors };
}

test('additive marquee and Shift-click move the four foot vertices as one undoable gesture', () => {
  const { onChange, onFlush } = editor();
  pick(1);
  pick(2, true);
  pick(1, true);
  move(canvas(), [9, 86], [24, 103], { shiftKey: true });
  expect(screen.getByText('4 anchors')).toBeInTheDocument();
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onFlush).toHaveBeenCalledTimes(1);
  fireEvent.mouseDown(point(2), coords([12, 100]));
  fireEvent.mouseMove(window, coords([14, 100]));
  fireEvent.mouseMove(window, coords([15, 101], { shiftKey: true }));
  expect(onFlush).toHaveBeenCalledTimes(1);
  fireEvent.mouseUp(window);
  expect(onFlush).toHaveBeenCalledTimes(2);
  const moved = cup.map(([x, y], i) => [x + (i >= 1 && i <= 4 ? 3 : 0), y]);
  expect(positions()).toEqual(moved);
  key('z', { metaKey: true });
  expect(positions()).toEqual(cup);
  expect(button('Undo')).toBeDisabled();
  key('z', { shiftKey: true, metaKey: true });
  expect(positions()).toEqual(moved);
  pick(3);
  fireEvent.mouseDown(point(3), coords([23, 100]));
  fireEvent.mouseMove(window, coords([40, 100]));
  key('Escape');
  expect(positions()).toEqual(moved);
  expect(field('Radius')).toHaveValue('23');
});

test('whole profile has a fixed axis, held arrows coalesce, and partial deletion keeps the pole', () => {
  editor();
  key('v');
  move(canvas(), [-40, 45], [-46, 50]);
  expect(positions()).toEqual(cup.map(([x, y]) => [x, y + 5]));
  expect(field('Radial offset')).toBeDisabled();
  click('Undo');
  key('a');
  key('a', { metaKey: true });
  key('ArrowRight');
  release('ArrowRight');
  expect(button('Undo')).toBeDisabled();
  for (let j = 0; j < 3; j++) key('ArrowUp', { repeat: !!j });
  release('ArrowUp');
  expect(positions()).toEqual(cup.map(([x, y]) => [x, y - .3]));
  click('Undo');
  expect(button('Undo')).toBeDisabled();
  pick(0);
  pick(1, true);
  key('Backspace');
  expect(positions()).toEqual(cup.filter((_, i) => i !== 1));
  expect(xy(point(0))).toEqual([0, 90]);
});

test('subpixel motion keeps the grab offset and centres the axis even with the right-side preference off', () => {
  editor({ initialModel: { ...model, lockRight: false } });
  move(point(0), [0, 90.2], [4, 90.3]);
  expect(xy(point(0))[0]).toBe(0);
  expect(xy(point(0))[1]).toBeCloseTo(90.1, 10);
  move(point(5), [40, 89.8], [40, 89.9]);
  expect(xy(point(5))[1]).toBeCloseTo(90.1, 10);
});

test('anchor tool pulls paired tangents, Option breaks continuity, and Delete retracts only one', () => {
  const { latest } = editor();
  key('C', { shiftKey: true });
  expect(button('Anchor Point')).toHaveAttribute('aria-pressed', 'true');
  move(point(5), [40, 90], [46, 83], { shiftKey: true });
  const join = latest()[5];
  expect(join.behavior).toBe('symmetrical');
  expect(join.c2.x - 40).toBeCloseTo(90 - join.c2.y, 10);
  expect(join.c1.x + join.c2.x).toBeCloseTo(80, 10);
  const out = handle(5, 'c2');
  move(out, xy(out), [50, 79], { altKey: true });
  expect(latest()[5]).toMatchObject({ behavior: 'corner', c1: join.c1, c2: { x: 50, y: 79 } });
  expect(field('Length')).toBeEnabled();
  key('Delete');
  expect(handle(5, 'c2')).toBeNull();
  expect(latest()[5].c1).toEqual(join.c1);
  expect(positions()).toEqual(cup);
  click('Undo');
  expect(latest()[5].c2).toEqual({ x: 50, y: 79 });
});

test('Pen curves, direct bending and exact insertion stay open and locally editable', () => {
  const { latest } = editor();
  click('Clear');
  key('p');
  move(canvas(), [4, 100]);
  move(canvas(), [40, 100]);
  move(canvas(), [40, 0], [38, -10]);
  expect(latest()[2]).toMatchObject({ x: 40, y: 0, c1: { x: 42, y: 10 }, c2: { x: 38, y: -10 } });
  key('a');
  move(canvas(), [20, 100], [20, 96]);
  expect(positions()).toEqual([[0, 100], [40, 100], [40, 0]]);
  const curve = latest();
  expect(curve[0].c2.y).toBeCloseTo(100 - 4 / .75);
  click('Line');
  expect(latest()[0].c2).toBeNull();
  expect(latest()[2]).toEqual(curve[2]);
  click('Curve');
  expect(latest()[0].c2.y).toBe(100);
  key('p');
  fireEvent.mouseMove(canvas(), coords([20, 100]));
  expect(canvas().querySelector('.drawing-feedback circle')).toBeInTheDocument();
  move(canvas(), [20, 100]);
  expect(latest()[1].x).toBeCloseTo(20, 11);
  expect(latest()[1]).toMatchObject({ y: 100, behavior: 'smooth' });
  expect(latest()[3]).toEqual(curve[2]);
  expect(canvas().querySelector('.path-preview').getAttribute('d')).not.toContain('Z');
});

test('Smooth uses only the selected run and all numeric fields retain their own shortcuts', () => {
  const { latest } = editor();
  pick(4);
  pick(6, true);
  expect(button('Smooth')).toBeDisabled();
  pick(5, true);
  click('Smooth');
  expect(positions()).toEqual(cup);
  expect(latest()[5].behavior).toBe('smooth');
  expect(latest()[3]).toEqual(model.anchors[3]);
  expect(latest()[7]).toEqual(model.anchors[7]);
  const before = latest()[5];
  key('Escape');
  pick(5);
  const input = field('Diameter');
  for (const key of ['p', 'h', 'v', 'Delete', 'Backspace']) fireEvent.keyDown(input, { key });
  expect(button('Direct Selection')).toHaveAttribute('aria-pressed', 'true');
  expect(positions()).toEqual(cup);
  fireEvent.change(input, { target: { value: '86.25' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(field('Radius')).toHaveValue('43.125');
  expect(latest()[5].c2.x).toBeCloseTo(before.c2.x + 3.125, 9);
  expect(latest()[5].c1.x).toBeCloseTo(before.c1.x + 3.125, 9);
});

test('a shifted drawing keeps its initial grid until refit, including on Apply with the grid hidden', () => {
  const { onApply } = editor({ initialModel: { ...model, mirror: false,
    anchors: model.anchors.map(a => ({ ...a, x: a.x * 1.5, y: a.y - 4 })) } });
  key('v');
  move(point(0), [0, 86], [0, 66]);
  const view = canvas().getAttribute('viewBox');
  click('Grid & snap');
  expect(field('Width')).toHaveValue('120');
  expect(field('Height')).toHaveValue('100');
  fireEvent.click(screen.getByLabelText('Show grid'));
  const rect = () => canvas().querySelector('.construction-grid rect');
  expect(rect()).toHaveAttribute('y', '-4');
  click('Fit grid to drawing');
  click('Fit grid to drawing');
  expect(rect()).toHaveAttribute('y', '-24');
  expect(canvas()).toHaveAttribute('viewBox', view);
  click('Undo');
  expect(rect()).toHaveAttribute('y', '-4');
  click('Undo');
  expect(rect()).toBeNull();
  click('Apply profile');
  expect(onApply.mock.calls[0][1].construction).toMatchObject({ visible: false, width: 120, height: 100, baseline: 4 });
});

test('a drawing-only change leaves the worker idle, stores guide elevations and allows local undo', () => {
  const { onChange, onFlush, onApply } = editor({ initialConstruction: createConstruction() });
  click('Grid & snap');
  fireEvent.click(screen.getByLabelText('Snap to grid'));
  click('Fit grid');
  move(canvas().querySelector('[data-guide-axis="y"]'), [0, -10], [-10, 40.3]);
  expect(canvas().querySelector('.construction-guide')).toHaveAttribute('y1', '40');
  click('Undo');
  expect(canvas().querySelector('.construction-guide')).toBeNull();
  click('Redo');
  key('z');
  move(canvas(), [20, 30]);
  const magnified = canvas().getAttribute('viewBox');
  key(' ', { code: 'Space' });
  move(canvas(), [10, 20], [80, 70]);
  release(' ');
  expect(canvas().getAttribute('viewBox')).not.toEqual(magnified);
  expect(button('Zoom')).toHaveAttribute('aria-pressed', 'true');
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onFlush).toHaveBeenCalledTimes(1);
  click('Apply profile');
  expect(onApply.mock.calls[0][1].construction).toMatchObject({
    visible: true, guides: [{ axis: 'y', value: 60 }], snap: { grid: true }
  });
});

test('precision scrub and Escape restore both source and local undo state', () => {
  editor();
  pick(6);
  const radius = field('Radius');
  fireEvent.pointerDown(radius, { button: 0, clientX: 100 });
  fireEvent.pointerMove(radius, { buttons: 1, clientX: 130 });
  expect(xy(point(6))).toEqual([43, 0]);
  fireEvent.keyDown(radius, { key: 'Escape' });
  expect(xy(point(6))).toEqual([40, 0]);
  expect(button('Undo')).toBeDisabled();
});

test('leaving object mode and clicking a group member allow direct editing of one anchor', () => {
  editor();
  key('v');
  pick(5);
  key('a');
  pick(5);
  expect(field('Radius')).toHaveValue('40');
  pick(3, true);
  expect(field('Radial offset')).toBeEnabled();
  pick(3);
  expect(field('Radius')).toHaveValue('20');
  key('Delete');
  expect(positions()).toEqual(cup.filter((_, i) => i !== 3));
});

test('an immediate drag starts from the preceding numerical blur, with distinct Undo steps', () => {
  editor();
  pick(5);
  const input = field('Diameter');
  act(() => input.focus());
  fireEvent.change(input, { target: { value: '94' } });
  move(point(6), [40, 0], [44, 2]);
  expect(xy(point(5))).toEqual([47, 90]);
  expect(xy(point(6))).toEqual([44, 2]);
  click('Undo');
  expect(xy(point(5))).toEqual([47, 90]);
  expect(xy(point(6))).toEqual([40, 0]);
  click('Undo');
  expect(positions()).toEqual(cup);
});
