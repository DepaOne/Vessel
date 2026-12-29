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
  ['Solid', 'surface', 'Solid', '3D'],
  ['Wireframe', 'wireframe', 'Wireframe', '3D'],
  ['Technical', 'technical', 'Technical', '2D']
])('Apply keeps %s (%s) selected as %s after editing from %s', (button, mode, radio, view) => {
  render(<App />);
  const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const change = (name, value) => fireEvent.change(screen.getByRole('spinbutton', { name }), { target: { value } });
  change('Surface Roughness', '0.025');
  change('Opacity', '0.65');
  choose('Technical');
  change('Stipple density', '7');
  change('Stipple contrast', '0.75');
  change('Stipple dot size', '2');
  change('Directional stipple shading', '0');
  if (button === 'Technical') choose('Wireframe');
  if (view === '2D') choose('2D');
  click('Edit profile');
  click(button);
  const roughness = mode === 'surface' ? 0 : 0.025;
  const appearance = {
    renderMode: mode, roughness, opacity: 0.65,
    solid: { finish: 'porcelain', grainStrength: 1, particleSize: .8, particleDensity: 0 }, lighting: { preset: 'studio' },
    technicalStippleDensity: 7, technicalGrainIntensity: 0.75, technicalGrainScale: 2, technicalShadingStrength: 0,
    display: { spec: { mode, roughness } }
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

test('Solid finish and profile edits undo independently while the scene keeps its lighting', () => {
  const { container } = render(<App />);
  const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const profile = () => screen.getByTestId('rendered-profile').textContent;
  const expectSolid = finish => expect(mockPreview).toMatchObject({
    renderMode: 'surface', solid: { finish }, lighting: { preset: 'gallery', shadows: false }
  });
  choose('Solid');
  const original = profile();
  choose('Red oxide');
  choose('Gallery');
  fireEvent.click(screen.getByText('Advanced'));
  fireEvent.click(screen.getByLabelText('Ground shadows'));
  expectSolid('red-oxide');
  click('Edit profile');
  expectSolid('red-oxide');
  fireEvent.mouseDown(container.querySelectorAll('.anchor')[1], { button: 0 });
  fireEvent.mouseUp(window);
  click('Curve');
  click('Apply profile');
  const applied = profile();
  expect(applied).not.toBe(original);
  expectSolid('red-oxide');

  click('Undo');
  expect(profile()).toBe(original);
  expectSolid('red-oxide');
  click('Undo');
  expectSolid('porcelain');
  expect(screen.getByRole('radio', { name: 'Porcelain' })).toBeChecked();
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  click('Redo');
  expectSolid('red-oxide');
  expect(screen.getByRole('radio', { name: 'Red oxide' })).toBeChecked();
  expect(profile()).toBe(original);
  click('Redo');
  expectSolid('red-oxide');
  expect(profile()).toBe(applied);
  expect(screen.getByRole('radio', { name: 'Gallery' })).toBeChecked();
});

test.each([
  ['Porcelain 01', { finish: 'porcelain', wheelMarks: 44 }, 197, -.1],
  ['Terracotta 01', { finish: 'custom', customColor: '#873521', wheelMarks: 46.17578 }, 94.08594, -.49664]
])('%s survives profile changes, undo and section switches', (name, finish, contrast, exposure) => {
  const { container } = render(<App />);
  const choose = name => fireEvent.click(screen.getByRole('radio', { name }));
  const click = name => fireEvent.click(screen.getByRole('button', { name }));
  const applied = () => expect(mockPreview).toMatchObject({
    renderMode: 'surface', solid: { ...finish, grainStrength: 3, particleSize: .8, particleDensity: 0 },
    lighting: { contrast, exposure, blurPx: .25 }
  });
  choose('Solid');
  click(name);
  applied();
  const original = mockPreview.display.payload;
  click(name);
  expect(mockPreview.display.payload).toBe(original);
  click('Edit profile');
  applied();
  fireEvent.mouseDown(container.querySelectorAll('.anchor')[1], { button: 0 });
  fireEvent.mouseUp(window);
  click('Curve');
  click('Apply profile');
  expect(mockPreview.display.payload).not.toBe(original);
  applied();
  click('Undo');
  applied();
  choose('2D');
  choose('3D');
  applied();
  click('Undo');
  expect(mockPreview.solid).toMatchObject({ finish: 'porcelain', customColor: '#6a8180', grainStrength: 1, wheelMarks: 0 });
  expect(mockPreview.lighting).toMatchObject({ contrast, blurPx: .25 });
  expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
  click('Redo');
  applied();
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
