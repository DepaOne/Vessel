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
import { porcelain01, terracotta01 } from '../domain/solidLooks';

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

function packet(source, mode, roughness = .05) {
  const result = deriveDesignGeometry(source);
  const payload = prepareDisplay(result, { mode, roughness, quality: 'full' });
  return { freshness: 'current', measurements: result.physicalMeasurements, payload };
}

function solidView() {
  const display = packet(design, 'surface', 0);
  const view = render(<Cylinder display={display} showDimensions />);
  const renderer = latest(THREE.WebGLRenderer);
  renderer.debug = { onShaderError: jest.fn() };
  act(tick);
  const scene = renderer.render.mock.calls.at(-1)[0];
  const group = scene.children.find(object => object.isGroup);
  const [mesh, ground] = group.children;
  return { display, view, renderer, scene, group, mesh, ground };
}

test('an exterior has no false lining or shadow and recovers on the same Solid mesh', () => {
  const { display, view, mesh, ground } = solidView();
  const open = packet(measurementDesign('flare', { rimRadius: 3 }), 'surface', 0);
  expect(open.payload.kind).toBe('exterior');
  view.rerender(<Cylinder display={open} />);
  expect(mesh.material.side).toBe(THREE.FrontSide);
  expect(ground.visible).toBe(false);
  expect(mesh.geometry.attributes.wareInside.array.every(value => value === 0)).toBe(true);
  view.rerender(<Cylinder display={display} />);
  expect(mesh.material.side).toBe(THREE.DoubleSide);
  expect(ground.visible).toBe(true);
});

test('Porcelain 01 maps display units once and reuses the current mesh and actual viewing angle', () => {
  const { display, view, renderer, mesh, ground } = solidView();
  const { geometry, material } = mesh, u = material.uniforms;
  const section = geometry.attributes.wareSectionMM;
  const camera = latest(OrbitControls).object;
  camera.rotation.set(-33 * Math.PI / 180, 0, 0);
  const piece = { ...porcelain01.piece, customColor: '#0011ff' };
  let target = null;
  Object.assign(renderer, {
    capabilities: { maxTextureSize: 4096 },
    getSize: size => size.set(800, 600), getDrawingBufferSize: size => size.set(800, 600),
    getRenderTarget: () => target, setRenderTarget: next => { target = next; }
  });
  view.rerender(<Cylinder display={display} solid={piece} lighting={porcelain01.lighting} />);
  act(tick);
  expect(u.elevation.value).toBeCloseTo(.575958653, 8);
  expect(Math.atan2(u.lightRotation.value.y, u.lightRotation.value.x)).toBeCloseTo(-.20943951, 8);
  expect([u.exposure.value, u.grain.value, u.wheelAmount.value]).toEqual([-.1, 3, .44]);
  expect([ground.visible, u.lighting.value, u.finish.value, u.cavity.value]).toEqual([true, 0, 0, 1]);
  expect(u.tone.value.toArray()).toEqual([1.97, -1, .1, .31]);
  expect(u.grade.value.toArray()).toEqual([-.89, 1.19]);
  expect(u.tint.value.toArray()).toEqual([0, 17 / 255, 1]);
  expect(target).toBeNull();
  const lighting = { ...porcelain01.lighting, exposure: 4, lightSoftness: -100, haze: 0, blurPx: 0 };
  view.rerender(<Cylinder display={display} solid={{ ...piece, grainStrength: 2.5, wheelMarks: 0 }} lighting={lighting} />);
  act(tick);
  expect([u.exposure.value, u.grain.value, u.wheelAmount.value]).toEqual([4, 2.5, 0]);
  expect(u.tone.value.toArray()).toEqual([1.97, -1, 0, -1]);
  expect(mesh.geometry).toBe(geometry);
  expect(mesh.material).toBe(material);
  expect(mesh.geometry.attributes.wareSectionMM).toBe(section);
});

test('Terracotta 01 preserves the custom sRGB values and adjusts the particle field on the same mesh', () => {
  const { display, view, mesh, ground } = solidView();
  const { geometry, material } = mesh, u = material.uniforms;
  const params = u.particleParams.value;
  const apply = piece => view.rerender(<Cylinder display={display} solid={piece} lighting={terracotta01.lighting} />);
  apply(terracotta01.piece);
  expect([ground.visible, u.finish.value, u.lighting.value]).toEqual([true, 5, 0]);
  expect(u.tint.value.toArray()).toEqual([135 / 255, 53 / 255, 33 / 255]);
  const tone = u.tone.value.toArray(), grade = u.grade.value.toArray();
  [.9408594, -.7625781, .1479726, -1].forEach((value, i) => expect(tone[i]).toBeCloseTo(value, 12));
  [-.0612109, 1.4401953].forEach((value, i) => expect(grade[i]).toBeCloseTo(value, 12));
  expect(u.exposure.value).toBe(-.49664);
  expect(u.lightRotation.value.angle()).toBeCloseTo(2 * Math.PI - Math.PI / 15, 12);
  expect(u.wheelAmount.value).toBeCloseTo(.4617578, 12);
  expect(u.grain.value).toBe(3);
  expect(params.toArray()).toEqual([.8, 0]);
  for (const [grainStrength, particleSize, particleDensity] of [[0, .05, 30], [10, 4, 30], [6, 1.8, 14]]) {
    apply({ ...terracotta01.piece, grainStrength, particleSize, particleDensity });
    expect(u.grain.value).toBe(grainStrength);
    expect(params.toArray()).toEqual([particleSize, particleDensity]);
    expect(mesh.geometry).toBe(geometry);
    expect(mesh.material).toBe(material);
  }
  for (const [grain, strength] of [[1, .01], [100, 1], [125, 1.25], [300, 3]]) {
    apply({ finish: 'porcelain', customColor: '#ffffff', grain });
    expect(u.grain.value).toBe(strength);
    expect(params.toArray()).toEqual([.8, 0]);
  }
});

test('Solid updates finish, grain, lighting and shadows on the bound mesh without disturbing the view', () => {
  const { display, view, scene, group, mesh, ground } = solidView();
  const controls = latest(OrbitControls);
  controls.object.position.set(145, 40, 173);
  controls.target.set(-2, 3, 0);
  const { geometry, material } = mesh;
  const u = material.uniforms;
  expect(geometry.attributes.position.array).toBe(display.payload.position);
  expect(geometry.attributes.wareInside.count).toBe(geometry.attributes.position.count);
  expect(material.transparent).toBe(false);
  expect(material.toneMapped).toBe(false);
  expect(ground.material.uniforms.lightRotation).toBe(u.lightRotation);
  expect(ground.position.y).toBeLessThan(geometry.boundingBox.min.y);
  expect(ground.visible).toBe(true);
  expect(u.sizeMM.value.toArray()).toEqual([32, 60, 32]);
  expect(u.finish.value).toBe(0);
  expect(u.grain.value).toBe(1);
  expect(scene.background.getHexString()).toBe('f2f1ed');
  const released = [geometry, material, ground.geometry, ground.material].map(resource => jest.spyOn(resource, 'dispose'));
  const solid = { finish: 'custom', customColor: '#336699', grain: 125 };
  const lighting = { preset: 'gallery', direction: 90, exposure: -.5, shadows: false };
  view.rerender(<Cylinder display={display} solid={solid} lighting={lighting} showDimensions />);
  expect(scene.background.getHexString()).toBe('252524');
  expect(ground.material.uniforms.paper.value.toArray().map(x => Math.round(x * 255))).toEqual([37, 37, 36]);
  expect(ground.visible).toBe(false);
  expect(u.lighting.value).toBe(2);
  expect(u.exposure.value).toBe(-.5);
  expect(u.lightRotation.value.x).toBeCloseTo(0);
  expect(u.lightRotation.value.y).toBeCloseTo(1);
  expect(u.tint.value.toArray()).toEqual([.2, .4, .6]);
  view.rerender(<Cylinder display={display} solid={solid} lighting={{ preset: 'daylight' }} showDimensions />);
  act(tick);
  expect(scene.background.getHexString()).toBe('f3f5f6');
  expect(ground.visible).toBe(true);
  expect(u.lighting.value).toBe(1);
  expect(u.exposure.value).toBe(0);
  expect(u.finish.value).toBe(5);
  expect(u.grain.value).toBe(1.25);
  expect(group.children[0]).toBe(mesh);
  expect(mesh.geometry).toBe(geometry);
  expect(mesh.material).toBe(material);
  expect(group.children[1]).toBe(ground);
  expect(controls.object.position.toArray()).toEqual([145, 40, 173]);
  expect(controls.target.toArray()).toEqual([-2, 3, 0]);
  expect(OrbitControls).toHaveBeenCalledTimes(1);
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(1);
  expect(EffectComposer).not.toHaveBeenCalled();
  released.forEach(dispose => expect(dispose).not.toHaveBeenCalled());
  view.rerender(<Cylinder display={packet(design, 'wireframe')} />);
  expect(scene.background).toBeNull();
  expect(controls.enablePan).toBe(false);
  view.unmount();
  released.forEach(dispose => expect(dispose).toHaveBeenCalledTimes(1));
});

test.each(['debug callback', 'thrown link error'])('Solid recovers from a shader %s and releases each resource once', failure => {
  const { display, view, renderer, group, mesh, ground } = solidView();
  const { geometry, material } = mesh;
  const originalHandler = renderer.debug.onShaderError;
  const disposed = [material, ground.geometry, ground.material].map(resource => jest.spyOn(resource, 'dispose'));
  const releaseMesh = jest.spyOn(geometry, 'dispose');
  renderer.render.mockClear().mockImplementationOnce(() => {
    if (failure === 'debug callback') renderer.debug.onShaderError();
    else throw Error('WebGL linkProgram failed');
  });
  act(tick);
  expect(renderer.render).toHaveBeenCalledTimes(2);
  expect(renderer.debug.onShaderError).toBe(originalHandler);
  expect(originalHandler).not.toHaveBeenCalled();
  expect(mesh.material.isMeshStandardMaterial).toBe(true);
  expect(mesh.geometry).toBe(geometry);
  expect(group.children).not.toContain(ground);
  disposed.forEach(dispose => expect(dispose).toHaveBeenCalledTimes(1));
  expect(releaseMesh).not.toHaveBeenCalled();
  act(tick);
  expect(screen.getByRole('status')).toHaveTextContent('basic matte finish');
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('img', { name: /Overall height 60.0/ })).toBeInTheDocument();
  const matte = mesh.material;
  const releaseMatte = jest.spyOn(matte, 'dispose');
  const solid = { finish: 'custom', customColor: '#2951b4', grain: 0 };
  view.rerender(<Cylinder display={display} solid={solid} showDimensions />);
  expect(mesh.material).toBe(matte);
  expect(matte.color.getHexString()).toBe('2951b4');
  expect(THREE.WebGLRenderer).toHaveBeenCalledTimes(1);
  view.unmount();
  [...disposed, releaseMesh, releaseMatte].forEach(dispose => expect(dispose).toHaveBeenCalledTimes(1));
  expect(callbacks.size).toBe(0);
});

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

test('Solid keeps a panned target through resize and profile changes until Fit', () => {
  const mount = mountElement(), runtime = createVesselScene(mount, jest.fn());
  const { controls, camera } = runtime;
  runtime.setPresentation({ ...presentation(), solid: { background: new THREE.Color() } });
  const config = { height: 60, diameter: 64, zoom: 1, ordered: true, preserveDraftView: true };
  runtime.setFraming(config);
  controls.target.set(12, -2, 5);
  camera.position.add(controls.target);
  const position = camera.position.clone();
  Object.defineProperty(mount, 'clientWidth', { value: 720 });
  observers[0].callback();
  expect(camera.position.distanceTo(position)).toBeLessThan(1e-8);
  runtime.setFraming({ ...config, height: 75 });
  expect(controls.target.toArray()).toEqual([12, -2, 5]);
  expect(camera.position.distanceTo(position)).toBeLessThan(1e-8);
  runtime.setView('fit');
  expect(controls.target.length()).toBe(0);
  runtime.dispose();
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
