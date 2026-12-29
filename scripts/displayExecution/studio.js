import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../src/index.css';
import App from '../../src/App';
import { dragThreshold, fineScrubFactor, unitsPerPixelByParameter } from '../../src/components/numberScrubbing';
import { readProject, versionDocument } from '../../src/utils/wareDocument';
import defaultFile from '../../src/testFixtures/step0/default.json';

// Exercise ProjectFiles against synthetic in-memory handles only.
let input, saved, index = 0;
const template = readProject(defaultFile).document;
const { designId } = template.placements[0];
export const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
export const view = () => document.querySelector('.visualization-container');
export const check = (ok, message) => { if (!ok) throw new Error(message); };

export async function waitFor(predicate, label, timeout = 10000) {
  const start = performance.now();
  while (!predicate()) {
    if (performance.now() - start > timeout) {
      throw new Error('Timeout ' + label + ' ' + document.body.innerText.slice(0, 1200));
    }
    await frame();
  }
}

export async function ready() {
  await frame();
  await waitFor(() => view()?.dataset.revision && view().dataset.quality === 'full' &&
    view().getAttribute('aria-busy') === 'false' && !document.querySelector('.profile-editor'), 'full display');
  await frame();
  await frame();
  const failure = document.querySelector('.vessel-viewport [role=alert]');
  check(!failure, failure?.textContent);
}

export async function mount(createTransport) {
  window.showOpenFilePicker = async () => [input];
  window.showSaveFilePicker = async () => ({
    name: 'saved' + ++index + '.json',
    createWritable: async () => ({ write: async value => { saved = JSON.parse(value); }, close: async () => {} })
  });
  const root = createRoot(document.getElementById('root'));
  root.render(React.createElement(React.StrictMode, null, React.createElement(App, { createTransport })));
  await ready();
  await document.fonts.ready;
  return root;
}

export function project({ profile, dimensions, preferences }, mode = 'wireframe') {
  const doc = structuredClone(template);
  const design = doc.designs[designId];
  Object.assign(design, { profile, dimensions });
  Object.assign(design.preferences, { preserveProfileProportions: false, ...preferences });
  Object.assign(doc.workspace.view, { activeView: mode === 'section' ? '2D' : '3D',
    renderMode: mode === 'section' ? 'wireframe' : mode, showDimensions: true });
  return versionDocument(doc);
}

export function button(text, scope = document) {
  const found = [...scope.querySelectorAll('button')].find(el => el.textContent.trim() === text);
  check(found, 'Missing button ' + text);
  return found;
}

export function select(label) {
  const input = [...document.querySelectorAll('.controls label')].find(l => l.textContent.trim() === label)
    ?.querySelector('input');
  check(input && !input.disabled, 'Missing or disabled option ' + label);
  input.click();
}

// Direct entry exercises the visible field. Appearance still uses ranges
// and colour pickers, which accept their changes during the input event.
export function setControl(id, value, enter = false) {
  const input = document.getElementById(id);
  check(input && !input.disabled, 'Missing or disabled control ' + id);
  if (input.type === 'text') input.focus();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
  if (enter) input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  if (input.type === 'text') input.blur();
}

export function number(id) {
  const raw = document.getElementById(id).value;
  check(raw !== '' && Number.isFinite(Number(raw)), 'No numerical value for ' + id);
  return Number(raw);
}

// Replay the 3b.1 target series through the field's actual pointer handlers.
export function scrub(node) {
  const parameter = { thickness: 'wallThickness', volume: 'targetUsableVolume',
    fillLevel: 'fillPercentage', 'rim-angle': 'rimAngle' }[node.id] ?? node.id;
  const sensitivity = unitsPerPixelByParameter[parameter] ??
    ({ 'solid-grain': .04, 'solid-particle-size': .015, 'solid-particle-density': .12,
      'light-direction': 1, 'light-exposure': .02 })[parameter];
  check(sensitivity, 'Unknown scrub parameter ' + parameter);
  node.scrollIntoView({ block: 'center' });
  const rect = node.getBoundingClientRect();
  let x = rect.x + rect.width / 2, previous = number(node.id), first = true;
  const pointer = (type, altKey = false) => node.dispatchEvent(new PointerEvent(type, {
    bubbles: true, cancelable: true, pointerType: 'mouse', pointerId: 1, isPrimary: true, altKey,
    button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: x, clientY: rect.y + rect.height / 2
  }));
  pointer('pointerdown');
  return {
    move(value) {
      const dx = (value - previous) / sensitivity;
      if (dx === 0) return;
      const fine = first && Math.abs(dx) < dragThreshold + 1;
      const pixels = fine ? dx / fineScrubFactor : dx;
      // A 0.1° first move is only one fine pixel. Cross the click threshold
      // and return to the requested value before the first animation frame.
      if (first && Math.abs(pixels) < dragThreshold) {
        const origin = x;
        x += Math.sign(pixels) * (dragThreshold + 1);
        pointer('pointermove', true);
        x = origin;
      }
      x += pixels;
      pointer('pointermove', fine);
      previous = value;
      first = false;
    },
    end: () => pointer('pointerup')
  };
}

export async function open(doc) {
  const name = 'fixture' + ++index + '.json';
  input = { name, getFile: async () => new File([JSON.stringify(doc)], name, { type: 'application/json' }) };
  button('Open…').click();
  await waitFor(() => document.querySelector('.file-status').textContent.includes('Opened ' + name), 'open ' + name);
  await ready();
}

export async function save(action = 'Save as…') {
  saved = null;
  button(action).click();
  await waitFor(() => saved && document.querySelector('.file-status').textContent.includes('Saved saved' + index),
    action);
  return saved;
}

export function send(report) {
  return fetch('/report', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(report) });
}
