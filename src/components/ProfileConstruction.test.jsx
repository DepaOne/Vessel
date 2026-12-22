/* eslint-disable testing-library/no-node-access, testing-library/no-container -- SVG lattice geometry and ruler event targets have no semantic query equivalents. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import ProfileEditor from './ProfileEditor';
import { ConstructionControls, ConstructionLayer, ConstructionRulers } from './ProfileConstruction';
import { createConstruction } from '../domain/profileConstruction';
import useProfileDraft from './useProfileDraft';

const viewBox = { x: -60, y: -10, w: 120, h: 120 };
const anchors = [{ x: 0, y: 90, c2: { x: 48, y: 70 } }, { x: 0, y: 30, c1: { x: 48, y: 50 } }];

function Studio({ onFit, onChange }) {
  const draft = useProfileDraft({ initialConstruction: createConstruction(), datum: 100 });
  const { construction } = draft;
  return <>
    <ConstructionControls construction={construction} anchors={anchors} onFit={onFit}
      onBegin={draft.begin} onSample={next => draft.sample({ construction: next })}
      onEnd={draft.end} onCancel={draft.cancel}
      onChange={next => { draft.commit({ construction: next }); onChange(next); }} />
    <svg>
      <ConstructionLayer construction={construction} viewBox={viewBox} units={0.2} datum={100} />
      <ConstructionRulers viewBox={viewBox} units={0.2} datum={100} />
    </svg>
  </>;
}

test('grid dimensions, visibility, snapping and fit are independent', () => {
  const onFit = jest.fn(), onChange = jest.fn();
  const { container } = render(<Studio onFit={onFit} onChange={onChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Grid & snap' }));
  fireEvent.click(screen.getByLabelText('Snap to grid'));
  expect(container.querySelector('.construction-grid')).toBeNull();
  fireEvent.click(screen.getByLabelText('Show grid'));
  const rect = container.querySelector('.construction-grid rect');
  expect(rect).toHaveAttribute('x', '-40');
  expect(rect).toHaveAttribute('y', '0');
  expect(container.querySelector('.grid-major')).toHaveAttribute('d', expect.stringContaining('M30 0V100'));
  expect(container.querySelector('.grid-minor')).toHaveAttribute('d', expect.stringContaining('M35 0V100'));
  const width = screen.getByLabelText('Width (mm)');
  fireEvent.focus(width);
  fireEvent.change(width, { target: { value: '94.5' } });
  expect(rect).toHaveAttribute('width', '94.5');
  fireEvent.blur(width);
  expect(rect).toHaveAttribute('width', '94.5');
  fireEvent.change(width, { target: { value: '17' } });
  expect(rect).toHaveAttribute('width', '17');
  fireEvent.keyDown(width, { key: 'Escape' });
  expect(width).toHaveValue('94.5');
  expect(rect).toHaveAttribute('width', '94.5');
  expect(onChange).toHaveBeenCalledTimes(2);
  expect(onFit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Fit grid' }));
  expect(onFit).toHaveBeenCalledWith(expect.objectContaining({ width: 94.5, visible: true }));
  expect(screen.queryByLabelText('Show grid')).toBeNull();
});

test('fitting to the drawing captures mirrored curve extrema and bottom elevation', () => {
  const { container } = render(<Studio onChange={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Grid & snap' }));
  fireEvent.click(screen.getByRole('button', { name: 'Fit grid to drawing' }));
  const rect = container.querySelector('.construction-grid rect');
  expect(rect).toHaveAttribute('width', '72');
  expect(rect).toHaveAttribute('height', '60');
  expect(rect).toHaveAttribute('y', '30');
  fireEvent.pointerDown(document.body);
  expect(screen.queryByLabelText('Show grid')).toBeNull();
});

test('clicking another control finishes the pending edit without reframing or changing the profile', () => {
  const onChange = jest.fn(), onFlush = jest.fn();
  render(<ProfileEditor initialModel={{ anchors }} initialConstruction={{ ...createConstruction(), visible: true }}
    onChange={onChange} onFlush={onFlush} />);
  const canvas = screen.getByLabelText('Editable vessel profile');
  const frame = canvas.getAttribute('viewBox');
  const grid = canvas.querySelector('.construction-grid rect');
  function press(node) {
    fireEvent.pointerDown(node, { button: 0 });
    fireEvent.pointerUp(node);
    fireEvent.click(node);
  }
  const click = name => press(screen.getByRole('button', { name }));
  click('Grid & snap');
  const width = screen.getByLabelText('Width (mm)');
  press(width);
  fireEvent.change(width, { target: { value: '140' } });
  expect(grid).toHaveAttribute('width', '140');
  press(screen.getByLabelText('Snap to grid'));
  expect(screen.getByLabelText('Snap to grid')).toBeChecked();
  click('Undo');
  expect(grid).toHaveAttribute('width', '140');
  click('Grid & snap');
  expect(screen.getByLabelText('Snap to grid')).not.toBeChecked();
  click('Undo');
  expect(grid).toHaveAttribute('width', '80');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect(canvas).toHaveAttribute('viewBox', frame);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(onFlush).toHaveBeenCalledTimes(1);
});

test('dense divisions thin at low zoom and leave the finite rectangle in place', () => {
  const construction = { ...createConstruction(), visible: true, columns: 200, rows: 200, subdivisions: 20 };
  const draw = units => <svg><ConstructionLayer {...{ construction, viewBox, units, datum: 100 }} /></svg>;
  const { container, rerender } = render(draw(1));
  const count = type => container.querySelector('.grid-' + type).getAttribute('d').split('M').length - 1;
  const border = container.querySelector('.construction-grid rect').outerHTML;
  expect(count('minor')).toBe(0);
  expect(count('major')).toBeGreaterThan(0);
  expect(count('major')).toBeLessThan(30);
  rerender(draw(.003));
  expect(count('major')).toBe(397);
  expect(count('minor')).toBe(7600);
  expect(container.querySelector('.construction-grid rect').outerHTML).toBe(border);
});

test('rulers, persistent guide targets and transient indicators track drawing coordinates', () => {
  const construction = { ...createConstruction(), guides: [{ id: 'a', axis: 'y', value: 45 }] };
  const snap = { point: { x: 7, y: 45 }, y: { value: 45, kind: 'guides' } };
  const { container } = render(<svg>
    <ConstructionLayer {...{ construction, viewBox, units: 0.2, datum: 100, snap }} />
    <ConstructionRulers viewBox={viewBox} units={0.2} datum={100} />
  </svg>);
  expect(container.querySelector('.construction-rulers')).toHaveAttribute('transform', 'translate(-60,-10) scale(0.2)');
  expect(container.querySelector('rect[data-guide-axis=x]')).toBeInTheDocument();
  expect(container.querySelector('rect[data-guide-axis=y]')).toBeInTheDocument();
  expect(container.querySelector('line[data-guide-id=a]')).toHaveAttribute('y1', '45');
  expect(container.querySelector('.construction-alignment line')).toHaveAttribute('y2', '45');
  expect(container.querySelector('.construction-alignment circle')).toHaveAttribute('cx', '7');
});
