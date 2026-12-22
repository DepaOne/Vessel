/* eslint-disable testing-library/no-node-access, testing-library/no-container -- Tests inspect SVG path and control point coordinates without ARIA roles. */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import App from './App';
import { installTestGrowth } from './testFixtures/installTestGrowth';

beforeAll(async () => { await installTestGrowth(); });

let mockPreview;
jest.mock('./components/Cylinder', () => function Preview(props) {
  mockPreview = props;
  return <output data-testid="rendered-profile">{JSON.stringify(props.display?.payload?.profile)}</output>;
});
jest.mock('./components/ContainerSVG', () => () => null);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

test.each([
  ['Technical', 'technical', 'Technical', '3D'],
  ['Solid', 'surface', 'Surface', '3D'],
  ['Wireframe', 'wireframe', 'Wireframe', '3D'],
  ['Technical', 'technical', 'Technical', '2D']
])('Apply keeps %s (%s) selected as %s after editing from %s', (button, mode, radio, view) => {
  render(<App />);
  const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const change = (name, value) => fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
  choose('Surface');
  change('Surface Roughness', '0.025');
  change('Material Roughness', '0.35');
  change('Opacity', '0.65');
  change('Metalness', '0.3');
  fireEvent.click(screen.getByLabelText('Flat Shading'));
  choose('Technical');
  change('Stipple density', '7');
  change('Stipple contrast', '0.75');
  change('Stipple dot size', '2');
  change('Directional stipple shading', '0');
  if (button === 'Technical') choose('Wireframe');
  if (view === '2D') choose('2D');
  click('Edit profile');
  click(button);
  const appearance = {
    renderMode: mode, roughness: 0.025, materialRoughness: 0.35, opacity: 0.65, metalness: 0.3, flatShading: true,
    technicalStippleDensity: 7, technicalGrainIntensity: 0.75, technicalGrainScale: 2, technicalShadingStrength: 0,
    display: { spec: { mode, roughness: 0.025 } }
  };
  expect(mockPreview).toMatchObject(appearance);
  click('Apply profile');
  expect(screen.getByRole('radio', { name: view })).toBeChecked();
  if (view === '2D') choose('3D');
  expect(screen.getByRole('radio', { name: radio })).toBeChecked();
  expect(mockPreview).toMatchObject(appearance);
  click('Undo');
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  expect(mockPreview).toMatchObject(appearance);
});

test('live draft is isolated, cancel restores the vessel, and applied curves can be reopened', () => {
  const { container } = render(<App />);
  const original = screen.getByTestId('rendered-profile').textContent;
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(screen.getByLabelText('Live vessel preview')).toBeInTheDocument();
  const lastValidPreview = screen.getByTestId('rendered-profile').textContent;
  expect(lastValidPreview).not.toBe('');
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  act(() => jest.advanceTimersByTime(120));
  // Intentional correction: invalid drafts retain the last valid mesh/camera.
  expect(screen.getByTestId('rendered-profile').textContent).toBe(lastValidPreview);
  expect(screen.getByText(/Preview paused/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByTestId('rendered-profile').textContent).toBe(original);

  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.mouseDown(container.querySelectorAll('.anchor')[1], { button: 0 });
  fireEvent.mouseUp(window);
  fireEvent.click(screen.getByRole('button', { name: 'Curve', exact: true }));
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }));
  const applied = screen.getByTestId('rendered-profile').textContent;
  expect(applied).not.toBe(original);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(container.querySelectorAll('.handle')).toHaveLength(4);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(screen.getByTestId('rendered-profile').textContent).toBe(applied);
});

test('grid-only Apply preserves a generated profile and its measurements through undo and reopen', () => {
  render(<App />);
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const before = screen.getByTestId('rendered-profile').textContent;
  click('Edit profile');
  click('Grid & snap');
  click('Fit grid');
  click('Apply profile');
  expect(screen.getByTestId('rendered-profile').textContent).toEqual(before);
  expect(screen.queryByText(/Custom profile active/)).toBeNull();
  click('Undo');
  click('Edit profile');
  click('Grid & snap');
  expect(screen.getByLabelText('Show grid')).not.toBeChecked();
  click('Cancel');
  click('Redo');
  click('Edit profile');
  click('Grid & snap');
  expect(screen.getByLabelText('Show grid')).toBeChecked();
});

test('vertical placement survives re-entry while construction dimensions keep their original span', () => {
  render(<App />);
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  click('Edit profile');
  const svg = () => screen.getByLabelText('Editable vessel profile');
  const first = () => svg().querySelector('.anchor');
  const origin = +first().getAttribute('cy');
  fireEvent.keyDown(window, { key: 'v' });
  fireEvent.mouseDown(first(), { button: 0, clientX: 0, clientY: 100 });
  fireEvent.mouseMove(window, { clientX: 35, clientY: 93 });
  fireEvent.mouseUp(window);
  expect(+first().getAttribute('cy')).toBeCloseTo(origin - 7, 10);
  click('Apply profile');
  click('Edit profile');
  expect(+first().getAttribute('cy')).toBeCloseTo(origin - 7, 10);
  expect(+first().getAttribute('cx')).toBe(0);
  expect(+svg().querySelector('.construction-baseline').getAttribute('y1')).toBeCloseTo(origin, 10);
});
