/* eslint-disable testing-library/no-node-access -- SVG mark positions, hit targets and visibility. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ProfileEditor from './ProfileEditor';
import { drawingControls, nearestControl } from './profileDrawingControls';
import { createConstruction } from '../domain/profileConstruction';

const anchors = [
  { x: 0, y: 100 }, { x: 40, y: 100, c2: { x: 50, y: 80 } }, { x: 40, y: 0, c1: { x: 34, y: 18 } }
];
function canvas(points = anchors, construction) {
  render(<ProfileEditor initialModel={{ anchors: points, mirror: true }} initialConstruction={construction} />);
  return screen.getByLabelText('Editable vessel profile');
}

test('square anchors and round handles retain their screen dimensions after zoom', () => {
  const svg = canvas();
  const anchor = svg.querySelector('rect.anchor');
  const handle = svg.querySelector('circle.handle');
  const units = () => +svg.getAttribute('viewBox').split(' ')[2] / 800;
  const before = units();
  function sizes() {
    expect(+anchor.getAttribute('width') / units()).toBeCloseTo(5);
    expect(anchor.getAttribute('width')).toBe(anchor.getAttribute('height'));
    expect(+handle.getAttribute('r') / units()).toBeCloseTo(2);
  }
  sizes();
  fireEvent.wheel(svg, { deltaY: -180 });
  expect(units()).toBeLessThan(before);
  sizes();
});

test('hover and press agree outside the visible mark and preserve the grab offset', () => {
  const svg = canvas();
  for (const [x, y, selector] of [[41, 100, 'rect'], [51, 80, 'circle']]) {
    const event = { clientX: x, clientY: y };
    fireEvent.mouseMove(svg, event);
    expect(svg.querySelector(selector + '.control-hover')).toHaveAttribute('cx', String(x - 1));
    fireEvent.mouseDown(svg, event);
    fireEvent.mouseMove(window, { ...event, clientY: y - 2, ctrlKey: true });
    fireEvent.mouseUp(window);
    expect(svg.querySelector(selector + '.selected')).toHaveAttribute('cx', String(x - 1));
    expect(svg.querySelector(selector + '.selected')).toHaveAttribute('cy', String(y - 2));
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  }
});

test('a guide retains priority in the expanded hit area of an anchor', () => {
  const svg = canvas(anchors, { ...createConstruction(), guides: [{ id: 'guide', axis: 'x', value: 41 }] });
  const guide = svg.querySelector('[data-guide-id="guide"]');
  const start = { clientX: 41, clientY: 100 };
  fireEvent.mouseMove(guide, start);
  expect(svg.querySelector('.control-hover')).toBeNull();
  fireEvent.mouseDown(guide, start);
  fireEvent.mouseMove(window, { clientX: 20, clientY: 100 });
  fireEvent.mouseUp(window);
  expect(svg.querySelector('.construction-guide')).toHaveAttribute('x1', '20');
  expect(svg.querySelectorAll('.anchor')[1]).toHaveAttribute('cx', '40');
});

test('overlapping anchor marks reveal at higher zoom and keep the segment middle available', () => {
  const points = [{ x: 0, y: 100 }, { x: 1, y: 100 }, { x: 40, y: 100 }, { x: 40, y: 0 }];
  const small = drawingControls(points, { indices: [] }, .2);
  const large = drawingControls(points, { indices: [] }, .05);
  expect(small.points[1].hidden).toBe(true);
  expect(large.points[1].hidden).toBe(false);
  expect(nearestControl(small, points[1]).anchorIndex).toBe(1);
  expect(nearestControl(small, { x: .5, y: 100 })).toBeNull();
  expect(nearestControl(small, { x: 1, y: 101.2 }).anchorIndex).toBe(1);
  expect(nearestControl(small, { x: 1, y: 102 })).toBeNull();
  const svg = canvas(points);
  fireEvent.mouseMove(svg, { clientX: 1, clientY: 100 });
  expect(svg.querySelector('.control-hover')).toHaveAttribute('cx', '1');
  fireEvent.mouseDown(svg, { clientX: 1, clientY: 100 });
  fireEvent.mouseUp(window);
  expect(svg.querySelector('.anchor.selected')).toHaveAttribute('cx', '1');
  expect(svg.querySelector('.anchor.selected')).not.toHaveAttribute('visibility', 'hidden');
});

test('a short cubic remains insertable between the two handle targets', () => {
  const controls = drawingControls([
    { x: 0, y: 0, c2: { x: 6, y: 0 } },
    { x: 18, y: 0, c1: { x: 12, y: 0 } }
  ], { indices: [1] }, 1);
  expect(nearestControl(controls, { x: 5, y: 0 }).pointType).toBe('c2');
  expect(nearestControl(controls, { x: 13, y: 0 }).pointType).toBe('c1');
  expect(nearestControl(controls, { x: 9, y: 0 })).toBeNull();
});
