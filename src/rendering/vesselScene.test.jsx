/* eslint-disable testing-library/no-node-access -- These tests inspect Three.js scene graph children, not DOM implementation details. */
import React, { StrictMode } from 'react';
import { act, render, screen, fireEvent } from '@testing-library/react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer';
import { OutlinePass } from 'three/examples/jsm/postprocessing/OutlinePass';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass';
import { createVesselScene, disposePresentation } from './vesselScene';
import Cylinder from '../components/Cylinder';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { immutableGeometrySnapshot } from '../domain/geometryOwnership';
import * as defaultProfile from '../utils/defaultCupProfile';
import * as customProfile from '../utils/customProfileCapacity';
import { prepareDisplay } from './displayPreparation';
import { measurementDesign } from '../testFixtures/ordered/integrationProfiles';

jest.mock('three', () => ({ ...jest.requireActual('three'), WebGLRenderer: jest.fn() }));
jest.mock('three/examples/jsm/controls/OrbitControls', () => ({ OrbitControls: jest.fn() }));
jest.mock('three/examples/jsm/postprocessing/EffectComposer', () => ({ EffectComposer: jest.fn() }));
jest.mock('three/examples/jsm/postprocessing/OutlinePass', () => ({ OutlinePass: jest.fn() }));
jest.mock('three/examples/jsm/postprocessing/RenderPass', () => ({ RenderPass: jest.fn() }));
jest.mock('three/examples/jsm/postprocessing/OutputPass', () => ({ OutputPass: jest.fn() }));

let callbacks, observers, nextId;
const originalResize = global.ResizeObserver;
beforeEach(() => {
  jest.clearAllMocks();
  THREE.WebGLRenderer.mockImplementation(() => ({ domElement: document.createElement('canvas'), setPixelRatio: jest.fn(), setSize: jest.fn(), render: jest.fn(), dispose: jest.fn(), forceContextLoss: jest.fn() }));
  OrbitControls.mockImplementation(camera => ({ object: camera, target: new THREE.Vector3(), touches: {}, update: jest.fn(), dispose: jest.fn() }));
  EffectComposer.mockImplementation(() => ({ passes: [], addPass(pass) { this.passes.push(pass); }, setSize: jest.fn(), render: jest.fn(), dispose: jest.fn() }));
  OutlinePass.mockImplementation(() => ({ visibleEdgeColor: new THREE.Color(), hiddenEdgeColor: new THREE.Color(), dispose: jest.fn() }));
  RenderPass.mockImplementation(() => ({ dispose: jest.fn() }));
  OutputPass.mockImplementation(() => ({ dispose: jest.fn() }));
  callbacks = new Map(); observers = []; nextId = 0;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation(callback => { callbacks.set(++nextId, callback); return nextId; });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(id => callbacks.delete(id));
  global.ResizeObserver = jest.fn().mockImplementation(callback => {
    const observer = { callback, observe: jest.fn(), disconnect: jest.fn() }; observers.push(observer); return observer;
  });
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { jest.restoreAllMocks(); global.ResizeObserver = originalResize; });
const tick = () => { const pending = [...callbacks.values()]; callbacks.clear(); pending.forEach(callback => callback()); };
const latest = factory => factory.mock.results[factory.mock.results.length - 1].value;
const mountElement = () => {
  const node = document.createElement('div');
  Object.defineProperties(node, { clientWidth: { value: 800, configurable: true }, clientHeight: { value: 600, configurable: true } });
  return node;
};
const presentation = () => ({ group: new THREE.Group(), dispose: jest.fn(), composer: { setSize: jest.fn(), render: jest.fn() } });
const design = { profile: { kind: 'sampled', sectionKind: 'complete-exterior', points: [{ x: 0, y: 0 }, { x: 32, y: 0 }, { x: 32, y: 60 }] }, dimensions: { height: 60, diameter: 64, thickness: 3, rimRadius: 0 } };
const unified = () => immutableGeometrySnapshot(deriveDesignGeometry(design));

function packet(source, mode) {
  const result = deriveDesignGeometry(source);
  const payload = prepareDisplay(result, { mode, roughness: 0.05, quality: 'full' });
  return { freshness: 'current', measurements: result.physicalMeasurements, payload };
}

test('prepared display binds transferred arrays, preserves technical passes, and clears stale labels and resources', () => {
  const initial = packet(measurementDesign('lowerReturn'), 'technical');
  const view = render(<Cylinder display={initial} showDimensions />);
  const controls = latest(OrbitControls), composer = latest(EffectComposer);
  const scene = RenderPass.mock.calls[0][0];
  const group = () => scene.children.find(object => object.isGroup);
  const [mesh, line] = group().children;
  expect(mesh.geometry.attributes.position.array).toBe(initial.payload.position);
  expect(mesh.geometry.attributes.normal.array).toBe(initial.payload.normal);
  expect(mesh.geometry.attributes.uv.array).toBe(initial.payload.uv);
  expect(mesh.geometry.index.array).toBe(initial.payload.index);
  expect(line.geometry.attributes.position.array).toBe(initial.payload.edges);
  expect(screen.getByRole('img', { name: /Overall height 66.0.*diameter 86.0/ })).toBeInTheDocument();
  const spacing = mesh.material.uniforms.uSpacing.value;
  const surface = jest.spyOn(mesh.geometry, 'dispose'), edges = jest.spyOn(line.geometry, 'dispose');
  controls.object.position.set(40, 20, 550);
  const position = controls.object.position.clone();
  for (const freshness of ['pending', 'retained']) {
    view.rerender(<Cylinder display={{ ...initial, freshness, measurements: null }} showDimensions />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(surface).not.toHaveBeenCalled();
    expect(edges).not.toHaveBeenCalled();
  }
  const changed = packet(measurementDesign('lowerReturn', { height: 100 }), 'technical');
  view.rerender(<Cylinder display={changed} showDimensions />);
  expect(surface).toHaveBeenCalledTimes(1);
  expect(edges).toHaveBeenCalledTimes(1);
  expect(group().children[0]).toBe(mesh);
  expect(mesh.geometry.attributes.position.array).toBe(changed.payload.position);
  expect(mesh.material.uniforms.uSpacing.value).not.toBe(spacing);
  expect(EffectComposer).toHaveBeenCalledTimes(1);
  expect(controls.object.position.equals(position)).toBe(true);
  expect(composer.dispose).not.toHaveBeenCalled();
  view.rerender(<Cylinder display={packet(measurementDesign('flare'), 'wireframe')} />);
  expect(composer.dispose).toHaveBeenCalledTimes(1);
  expect(group().children[0].isLineSegments).toBe(true);
  view.rerender(<Cylinder display={null} showDimensions height={60} diameter={60} />);
  expect(group()).toBeUndefined();
  expect(screen.queryByRole('img')).toBeNull();
  expect(OrbitControls).toHaveBeenCalledTimes(1);
  view.unmount();
});

test('Technical stroke, fill and dots update independently in place across mesh replacements', () => {
  const initial = packet(measurementDesign('lowerReturn'), 'technical');
  const view = render(<Cylinder display={initial} strokeColor="#336699" />);
  const scene = RenderPass.mock.calls[0][0];
  const [mesh, lines] = scene.children.find(object => object.isGroup).children;
  const original = mesh.geometry;
  const fill = mesh.material.uniforms.uFillColor.value;
  const ink = mesh.material.uniforms.uStippleColor.value;
  expect(fill.getHexString()).toBe('ffffff');
  expect(ink.getHexString()).toBe('000000');
  const colors = { strokeColor: '#c05432', technicalFillColor: '#118822', technicalStippleColor: '#3b4fa6' };
  view.rerender(<Cylinder display={initial} {...colors} />);
  expect(mesh.geometry).toBe(original);
  expect(fill.getHexString()).toBe('118822');
  expect(ink.getHexString()).toBe('3b4fa6');
  expect(lines.material.color.getHexString()).toBe('c05432');
  expect(latest(OutlinePass).visibleEdgeColor.getHexString()).toBe('c05432');
  const resized = packet(measurementDesign('flare'), 'technical');
  view.rerender(<Cylinder display={resized} {...colors} />);
  expect(mesh.geometry).not.toBe(original);
  expect(fill.getHexString()).toBe('118822');
  expect(ink.getHexString()).toBe('3b4fa6');
  expect(EffectComposer).toHaveBeenCalledTimes(1);
});

test('a failed draw clears the presentation and leaves the same scene available for recovery', () => {
  const initial = packet(measurementDesign('flare'), 'surface');
  const view = render(<StrictMode><Cylinder display={initial} showDimensions /></StrictMode>);
  const renderer = latest(THREE.WebGLRenderer);
  renderer.render.mockImplementationOnce(() => { throw Error('render failure'); });
  act(tick);
  expect(screen.getByRole('alert')).toHaveTextContent('Unable to draw');
  expect(screen.queryByRole('img')).toBeNull();
  const recovered = packet(measurementDesign('lowerReturn'), 'surface');
  view.rerender(<StrictMode><Cylinder display={recovered} showDimensions /></StrictMode>);
  act(tick);
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('img', { name: /Overall height 66.0/ })).toBeInTheDocument();
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(2);
  view.unmount();
  expect(callbacks.size).toBe(0);
  observers.forEach(observer => expect(observer.disconnect).toHaveBeenCalledTimes(1));
});

test('scene, controls, orbit and dolly survive replacements; zoom/resize obey existing framing and cleanup is bounded', () => {
  const mount = mountElement(), runtime = createVesselScene(mount, jest.fn());
  runtime.setFraming({ height: 60, diameter: 64, zoom: 1, ordered: true, preserveDraftView: false });
  runtime.camera.position.set(70, 90, 400);
  const position = runtime.camera.position.clone(), control = runtime.controls;
  const a = presentation(), b = presentation();
  runtime.setPresentation(a); runtime.setPresentation(b);
  runtime.setFraming({ height: 70, diameter: 64, zoom: 1, ordered: true, preserveDraftView: false });
  expect(runtime.camera.position.equals(position)).toBe(true);
  expect(runtime.controls).toBe(control); expect(a.dispose).toHaveBeenCalledTimes(1);
  runtime.setFraming({ height: 70, diameter: 64, zoom: 2, ordered: true, preserveDraftView: false });
  expect(runtime.camera.position.length()).toBeCloseTo(position.length() / 2, 8);
  const beforeResize = runtime.camera.position.clone();
  Object.defineProperty(mount, 'clientWidth', { value: 1200 });
  observers[0].callback();
  expect(runtime.camera.aspect).toBe(2);
  expect(runtime.camera.position.equals(beforeResize)).toBe(true);
  expect(b.composer.setSize).toHaveBeenLastCalledWith(1200, 600);
  tick(); expect(b.composer.render).toHaveBeenCalled();
  runtime.clearPresentation(a); expect(b.dispose).not.toHaveBeenCalled();
  runtime.dispose(); runtime.dispose();
  expect(b.dispose).toHaveBeenCalledTimes(1);
  expect(control.dispose).toHaveBeenCalledTimes(1);
  expect(runtime.renderer.dispose).toHaveBeenCalledTimes(1);
  expect(runtime.renderer.forceContextLoss).toHaveBeenCalledTimes(1);
  expect(observers[0].disconnect).toHaveBeenCalledTimes(1); expect(callbacks.size).toBe(0);
  runtime.renderer.setSize.mockClear(); observers[0].callback();
  expect(runtime.renderer.setSize).not.toHaveBeenCalled();
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(1);
});

test('draft framing retains exact camera offset even when geometry grows substantially', () => {
  const runtime = createVesselScene(mountElement(), jest.fn());
  runtime.setFraming({ height: 60, diameter: 64, zoom: 1, ordered: true, preserveDraftView: true });
  const before = runtime.camera.position.clone();
  runtime.setFraming({ height: 600, diameter: 640, zoom: 1, ordered: true, preserveDraftView: true });
  expect(runtime.camera.position.equals(before)).toBe(true);
  runtime.dispose();
});

test('disposal releases shared geometries/materials once and every composer pass', () => {
  const group = new THREE.Group(), geometry = new THREE.BoxGeometry(), material = new THREE.MeshBasicMaterial();
  group.add(new THREE.Mesh(geometry, material), new THREE.Mesh(geometry, material));
  const unusedBase = new THREE.BoxGeometry(), baseDispose = jest.spyOn(unusedBase, 'dispose');
  const g = jest.spyOn(geometry, 'dispose'), m = jest.spyOn(material, 'dispose');
  const composer = { passes: [{ dispose: jest.fn() }, { dispose: jest.fn() }], dispose: jest.fn() };
  disposePresentation(group, [geometry, unusedBase], composer);
  expect(baseDispose).toHaveBeenCalledTimes(1);
  expect(g).toHaveBeenCalledTimes(1); expect(m).toHaveBeenCalledTimes(1);
  composer.passes.forEach(pass => expect(pass.dispose).toHaveBeenCalledTimes(1));
  expect(composer.dispose).toHaveBeenCalledTimes(1);
});

test('Cylinder replaces meshes without physical reconstruction, preserves controls, and clears unavailable geometry', () => {
  const geometry = unified(), before = JSON.stringify(geometry);
  const defaults = jest.spyOn(defaultProfile, 'createDefaultCupProfile'), custom = jest.spyOn(customProfile, 'createCustomCupLatheProfile');
  const props = { height: 60, diameter: 64, thickness: 3, renderMode: 'surface', showDimensions: true };
  const view = render(<Cylinder {...props} derivedGeometry={geometry} />);
  act(tick);
  const renderer = latest(THREE.WebGLRenderer), controls = latest(OrbitControls);
  const scene = renderer.render.mock.calls[renderer.render.mock.calls.length - 1][0];
  const group = () => scene.children.find(child => child.isGroup);
  const physical = group().children[0].geometry;
  const dispose = jest.spyOn(physical, 'dispose');
  controls.object.position.set(40, 70, 450);
  const orbit = controls.object.position.clone();
  view.rerender(<Cylinder {...props} derivedGeometry={geometry} zoom={2} />);
  expect(dispose).not.toHaveBeenCalled();
  expect(controls.object.position.length()).toBeCloseTo(orbit.length() / 2, 6);
  view.rerender(<Cylinder {...props} derivedGeometry={geometry} roughness={.1} zoom={2} />);
  expect(dispose).toHaveBeenCalledTimes(1);
  expect(group().children[0].geometry.attributes.position.array).not.toEqual(physical.attributes.position.array);
  expect(JSON.stringify(geometry)).toBe(before);
  expect(screen.getByRole('img', { name: /Overall height 60.0/ })).toBeInTheDocument();
  view.rerender(<Cylinder {...props} derivedGeometry={deriveDesignGeometry({ ...design, dimensions: { ...design.dimensions, rimRadius: 1 } })} />);
  expect(group().children[0].geometry.parameters.points).toHaveLength(3);
  view.rerender(<Cylinder {...props} derivedGeometry={null} />);
  expect(group()).toBeUndefined();
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(1); expect(OrbitControls).toHaveBeenCalledTimes(1);
  expect(defaults).not.toHaveBeenCalled(); expect(custom).not.toHaveBeenCalled();
  view.unmount(); expect(callbacks.size).toBe(0);
});

test('technical shader and linework settings are retained; passes are disposed on mode changes', () => {
  const props = { height: 60, diameter: 64, thickness: 3, derivedGeometry: unified(), renderMode: 'technical', technicalStippleDensity: 5 };
  const view = render(<Cylinder {...props} />);
  const composer = latest(EffectComposer);
  const outline = latest(OutlinePass), scene = RenderPass.mock.calls[0][0];
  const shader = scene.children.find(child => child.isGroup).children[0].material;
  expect(shader.name).toBe('Technical pen-and-ink stipple');
  expect(shader.uniforms.uUniformDensity.value).toBeCloseTo(5 / 30);
  expect(shader.transparent).toBe(false);
  expect(outline.usePatternTexture).toBe(false);
  expect(outline.edgeStrength).toBe(2);
  expect(outline.edgeThickness).toBe(1);
  expect(scene.children.filter(child => child.isLight).map(light => light.intensity)).toEqual([.5, 1]);
  act(tick); expect(composer.render).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Top' }));
  const camera = latest(OrbitControls).object, direction = camera.position.clone().normalize();
  view.rerender(<Cylinder {...props} technicalStippleDensity={8} />);
  expect(camera.position.clone().normalize().distanceTo(direction)).toBeLessThan(1e-10);
  expect(composer.dispose).toHaveBeenCalledTimes(1);
  composer.passes.forEach(pass => expect(pass.dispose).toHaveBeenCalledTimes(1));
  const updated = latest(EffectComposer);
  view.rerender(<Cylinder {...props} renderMode="wireframe" />);
  expect(updated.dispose).toHaveBeenCalledTimes(1);
  expect(OrbitControls).toHaveBeenCalledTimes(1);
  view.unmount();
});

test('legacy/default inputs retain construction paths and StrictMode releases each mount lifetime', () => {
  const defaults = jest.spyOn(defaultProfile, 'createDefaultCupProfile'), custom = jest.spyOn(customProfile, 'createCustomCupLatheProfile');
  const props = { height: 60, diameter: 64, thickness: 3, renderMode: 'surface' };
  const view = render(<StrictMode><Cylinder {...props} /></StrictMode>);
  expect(defaults).toHaveBeenCalled();
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(2);
  act(tick);
  const renderer = latest(THREE.WebGLRenderer);
  const scene = renderer.render.mock.calls[renderer.render.mock.calls.length - 1][0];
  const points = () => scene.children.find(child => child.isGroup).children[0].geometry.parameters.points.map(p => ({ x: p.x, y: p.y }));
  expect(points()).toEqual(defaultProfile.createDefaultCupProfile(60, 64, 3, 0).points);
  view.rerender(<StrictMode><Cylinder {...props} customProfile={[{ x: .5, y: 0 }, { x: .7, y: .5 }, { x: 1, y: 1 }]} /></StrictMode>);
  expect(custom).toHaveBeenCalled();
  expect(points()).toEqual(custom.mock.results[0].value);
  view.unmount();
  THREE.WebGLRenderer.mock.results.forEach(({ value }) => expect(value.dispose).toHaveBeenCalledTimes(1));
  OrbitControls.mock.results.forEach(({ value }) => expect(value.dispose).toHaveBeenCalledTimes(1));
  expect(callbacks.size).toBe(0);
});
