import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import App from './App';
import { enterNumber } from './testFixtures/numberField';
import { installTestGrowth } from './testFixtures/installTestGrowth';
import defaultProject from './testFixtures/step0/default.json';
import editableProject from './testFixtures/step0/editable.json';
import legacyProject from './testFixtures/step0/legacy.json';
import { deserializeProject, serializeProject } from './utils/saveLoad';
import { documentToState } from './utils/wareDocument';
import { sampleEditorProfile } from './utils/editableProfile';
import { getInternalCapacityMl } from './utils/vesselCapacity';
import { getCustomProfileCapacityMl } from './utils/customProfileCapacity';
import { getFillLineForProfile, getRevolvedProfileVolumeMl } from './utils/revolvedProfileVolume';

beforeAll(async () => { await installTestGrowth(); });

const coordinates = editor => editor && ({ mirror:editor.mirror, lockRight:editor.lockRight, anchors:editor.anchors.map(({id, ...a}) => a) });

// Capture the real App -> renderer boundary; WebGL/orbit is deliberately not simulated.
// ContainerSVG and the profile editor remain real components.
jest.mock('./components/Cylinder', () => function Preview({ display, ...props }) {
  props.section = display?.payload && {
    mode: display.spec.mode, profile: Array.from(display.payload.profile), measurements: display.payload.measurements
  };
  return <output data-testid="preview-input">{JSON.stringify(props)}</output>;
});
const preview = () => JSON.parse(screen.getByTestId('preview-input').textContent);
const input = label => screen.getByRole('spinbutton', { name: label });
const change = (label, value) => enterNumber(input(label), value);
// SVG section paths and editing handles are graphical primitives without roles.
// eslint-disable-next-line testing-library/no-node-access
const paths = () => Array.from(document.querySelectorAll('#container g path'), p => p.getAttribute('d'));
// eslint-disable-next-line testing-library/no-node-access
const handles = () => document.querySelectorAll('.handle');

const capacity = p => p.customProfile
  ? getCustomProfileCapacityMl(p.customProfile, p.height, p.diameter, p.thickness, p.rimRadius)
  : getInternalCapacityMl(p.height, p.diameter, p.thickness, p.rimRadius);
let disk;
beforeEach(() => {
  window.showOpenFilePicker = jest.fn(async () => [{
    name: 'synthetic.json', getFile: async () => ({ name: 'synthetic.json', text: async () => JSON.stringify(disk) })
  }]);
  window.showSaveFilePicker = jest.fn(async () => ({ name: 'synthetic-copy.json', createWritable: async () => ({
    write: async text => { disk = JSON.parse(text); }, close: async () => {}
  }) }));
});
afterEach(() => {
  delete window.showOpenFilePicker;
  delete window.showSaveFilePicker;
});
async function open(project) {
  disk = project;
  fireEvent.click(screen.getByRole('button', { name: 'Open…' }));
  await screen.findByText('Opened synthetic.json');
}
async function save() {
  fireEvent.click(screen.getByRole('button', { name: 'Save as…' }));
  await screen.findByText('Saved synthetic-copy.json');
  return disk;
}

test.each([
  ['default', defaultProject, true],
  ['editable locked', editableProject, true],
  ['editable unlocked', editableProject, false],
  ['legacy locked', legacyProject, true],
  ['legacy unlocked', legacyProject, false]
])('%s: height and thickness edits reach section, preview and reopened file', async (name, project, locked) => {
  render(<App />);
  await open(project);
  const initial = preview();
  expect(initial.customProfile).toEqual(project.profile.data);
  expect(initial.height).toBe(project.dimensions.height);
  const initialVolume = initial.customProfile ? project.dimensions.volume * (project.version === 1 ? .8 : 1)
    : capacity(initial) * project.dimensions.fillLevel / 100;
  expect(Number(input('Volume (mL)').value)).toBe(Number(initialVolume.toFixed(5)));
  if (initial.customProfile && !locked) fireEvent.click(screen.getByLabelText('Preserve profile proportions'));
  fireEvent.click(screen.getByRole('radio', { name: '2D' }));
  const originalSection = paths()[0];
  fireEvent.click(screen.getByRole('radio', { name: '3D' }));
  const targetBefore = Number(input('Volume (mL)').value);
  change('Overall height (mm)', 120);
  const taller = preview();
  expect(taller.height).toBe(120);
  const expectedDiameter = initial.customProfile && locked
    ? initial.diameter * 120 / initial.height : initial.diameter;
  expect(taller.diameter).toBe(expectedDiameter);
  expect(Number(input('Volume (mL)').value)).toBeGreaterThan(targetBefore);
  if (!initial.customProfile) fireEvent.click(screen.getByLabelText('Lock Volume'));
  const target = Number(input('Volume (mL)').value);
  expect(Math.abs(capacity(taller) * project.dimensions.fillLevel / 100 - target)).toBeLessThan(.2);
  change('Thickness (mm)', 3);
  const thicker = preview();
  expect(thicker.thickness).toBe(3);
  expect(Number(input('Volume (mL)').value)).toBe(target);
  expect(thicker.height).toBeGreaterThan(taller.height);
  // Only unlocked historical sizing still rounds the axes independently.
  const tolerance = initial.customProfile && !locked ? .0002 : 1e-12;
  expect(Math.abs(thicker.diameter / thicker.height - taller.diameter / taller.height)).toBeLessThan(tolerance);
  expect(Math.abs(capacity(thicker) * project.dimensions.fillLevel / 100 - target)).toBeLessThan(.2);
  expect(thicker.fillLine.y).toBeGreaterThan(3);
  expect(thicker.fillLine.y).toBeLessThan(thicker.height);
  fireEvent.click(screen.getByRole('radio', { name: '2D' }));
  const section = paths();
  expect(section).toHaveLength(2);
  expect(section[0]).not.toBe(originalSection);
  expect(section.join('')).not.toMatch(/NaN|Infinity/);
  const saved = await save();
  const savedRequest = initial.customProfile ? capacity(taller) * project.dimensions.fillLevel / 100 : project.dimensions.volume;
  expect(documentToState(saved).volume).toBe(savedRequest);
  expect(documentToState(saved).customProfile).toEqual(project.profile.data);
  expect(coordinates(documentToState(saved).editableProfile)).toEqual(project.profile.editor || null);
  change('Overall height (mm)', 90);
  await open(saved);
  expect(paths()).toEqual(section);
  fireEvent.click(screen.getByRole('radio', { name: '3D' }));
  expect(preview()).toEqual(thicker);
});

test('loaded Bezier handles survive cancel, apply, save and reopening the editor', async () => {
  render(<App />);
  await open(editableProject);
  const original = preview();
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  expect(handles()).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Clear' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(preview()).toEqual(original);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  fireEvent.click(screen.getByRole('button', { name: 'Apply profile' }));
  const applied = preview();
  const saved = await save();
  expect(documentToState(saved).editableProfile.anchors[1].c2).toBeDefined();
  expect(documentToState(saved).editableProfile.anchors[2].c1).toBeDefined();
  await open(saved);
  expect(preview()).toEqual(applied);
  fireEvent.click(screen.getByRole('button', { name: 'Edit profile' }));
  await waitFor(() => expect(handles()).toHaveLength(2));
});

test.each([defaultProject, editableProject, legacyProject])('$name: JSON round-trip preserves dimensions, samples and handles', project => {
  const loaded = deserializeProject(project);
  const reopened = deserializeProject(JSON.parse(JSON.stringify(serializeProject(loaded))));
  expect({ ...reopened, projectName: loaded.projectName }).toEqual(loaded);
});

test('synthetic editable fixture samples agree with its curves', () => {
  const samples = sampleEditorProfile(editableProject.profile.editor.anchors);
  expect(samples).toHaveLength(editableProject.profile.data.length);
  samples.forEach((p, i) => {
    expect(p.x).toBeCloseTo(editableProject.profile.data[i].x, 10);
    expect(p.y).toBeCloseTo(editableProject.profile.data[i].y, 10);
  });
});

test.each([[18, 18], [10, 20]])('analytical cavity r=%s to %s: brim and 50%% fill height', (r0, r1) => {
  const base = 2, h = 98;
  const profile = [{ x: 0, y: base }, { x: r0, y: base }, { x: r1, y: base + h }];
  const expectedBrim = Math.PI * h * (r0*r0 + r0*r1 + r1*r1) / 3000;
  const expectedHeight = r0 === r1 ? h / 2
    : h * (Math.cbrt((r0**3 + r1**3) / 2) - r0) / (r1 - r0);
  expect(getRevolvedProfileVolumeMl(profile)).toBeCloseTo(expectedBrim, 8);
  expect(getFillLineForProfile(profile, 50).y).toBeCloseTo(base + expectedHeight, 8);
});

// Opt-in local reference: never copy client data into the repository.
const localReferencePath = process.env.WARE_BASELINE_PROJECT;
(localReferencePath ? test : test.skip)('local read-only reference preserves dimensions and profile on save/reopen', async () => {
  const project = JSON.parse(require('fs').readFileSync(localReferencePath, 'utf8'));
  render(<App />);
  await open(project);
  const before = preview();
  const saved = await save();
  expect(documentToState(saved).customProfile).toEqual(project.profile.data);
  expect(coordinates(documentToState(saved).editableProfile)).toEqual(project.profile.editor || null);
  await open(saved);
  expect(preview()).toEqual(before);
});
