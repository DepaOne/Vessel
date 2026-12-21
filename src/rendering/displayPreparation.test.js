/** @jest-environment node */
import { EdgesGeometry, LatheGeometry, Vector2 } from 'three';
import { MessageChannel, receiveMessageOnPort } from 'worker_threads';
import { deriveDesignGeometry } from '../domain/deriveDesignGeometry';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import { getDefaultCupFillLine } from '../utils/vesselCapacity';
import { getCustomProfileFillLine } from '../utils/customProfileCapacity';
import { readProject } from '../utils/wareDocument';
import { prepareDerivedGeometry } from './derivedGeometryAdapter';
import { displayPoints, displayTransfers, prepareDisplay, validateDisplay } from './displayPreparation';
import { displayPlan } from './displayValidation';
import cup from '../testFixtures/step0/default.json';
import legacy from '../testFixtures/step0/legacy.json';
import editable from '../testFixtures/step0/editable.json';
import { bowlDesign, inward, measurementDesign, sampleDesign, smoothWaist, underside } from '../testFixtures/ordered/integrationProfiles';

const spec = (mode, roughness = 0, quality = 'full') => ({ mode, roughness, quality });
const active = file => Object.values(readProject(file).document.designs)[0];

// Independent replay of the original Cylinder CPU path, including its order
// of Float32 writes, displacement arithmetic and threshold-dependent edges.
function reference(adapted, { mode, roughness }) {
  const points = adapted.points.map(p => new Vector2(p.x, p.y));
  const sectors = points.length * 64 > 160000 ? Math.max(12, Math.floor(160000 / points.length)) : 64;
  const mesh = adapted.ordered ? createOrderedLatheGeometry(adapted.boundary || points, sectors) :
    new LatheGeometry(points, sectors);
  mesh.translate(0, -adapted.frame.centerY, 0);
  const { position, normal, uv } = mesh.attributes;
  if (roughness > 0) {
    for (let i = 0; i < position.count; i++) {
      const noise = f => {
        const n = Math.sin(i * .1 * f) * 43758.5453;
        return (n - Math.floor(n) - .5) * roughness;
      };
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      position.setXYZ(i, x + x * noise(12.9898), y + noise(39.346) * .5, z + z * noise(78.233));
    }
    mesh.computeVertexNormals();
  }
  const edges = mode === 'surface' ? null : new EdgesGeometry(mesh, mode === 'technical' ? 18 : 1);
  mesh.dispose();
  edges?.dispose();
  return { position: position.array, normal: normal.array, uv: uv.array, index: mesh.index.array,
    edges: edges?.attributes.position.array ?? new Float32Array(0) };
}

// Ordered wireframes draw Three's crease lines plus each connected
// meridian once. Compare undirected edges with Three's seam/pole weld.
function matchesWireframe({ position, index, edges }, creases) {
  const line = (data, offset) => {
    const point = i => [0, 1, 2].map(k => Math.round(data[i + k] * 1e4)).join(',');
    return [point(offset), point(offset + 3)].sort().join('|');
  };
  const expected = new Set();
  for (let i = 0; i < creases.length; i += 6) expected.add(line(creases, i));
  for (let i = 0; i < index.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = index[i + j], b = index[i + (j + 1) % 3];
      if (Math.abs(a - b) === 1) expected.add(line(position, 3 * Math.min(a, b)));
    }
  }
  for (let i = 0; i < edges.length; i += 6) {
    if (!expected.delete(line(edges, i))) return false;
  }
  return expected.size === 0;
}

test.each([
  ['default', active(cup), spec('wireframe')],
  ['legacy', active(legacy), spec('technical')],
  ['legacy editable', active(editable), spec('surface', .1)],
  ['straight', sampleDesign(underside(0)), spec('technical', .1)],
  ['projected', sampleDesign(underside(-6)), spec('wireframe', .005)],
  ['recessed', sampleDesign(underside(6, true)), spec('technical')],
  ['inward', sampleDesign(inward(0, 8)), spec('wireframe')],
  ['lower return', measurementDesign('lowerReturn'), spec('surface')],
  ['capacity unavailable', sampleDesign(inward(0, 1e-9)), spec('technical')],
  ['exterior only', measurementDesign('flare', { rimRadius: 3 }), spec('technical')],
  ['smooth', smoothWaist(6), spec('wireframe', .1)],
  ['dense', bowlDesign(1025), spec('surface')]
])('%s full-quality section, mesh and lines match the reference', (_, design, style) => {
  const result = deriveDesignGeometry(design);
  const original = JSON.stringify(result.physicalMeasurements);
  const adapted = prepareDerivedGeometry(result);
  const p = prepareDisplay(result, style);
  expect(p.ok).toBe(true);
  expect(validateDisplay(p, style, result.physicalMeasurements)).toBe(true);
  expect(displayPoints(p)).toEqual(adapted.points.map(({ x, y }) => ({ x, y })));
  expect(p.frame).toEqual(adapted.frame);
  expect(p.closed).toBe(adapted.closed);
  const exact = reference(adapted, style);
  for (const [key, array] of Object.entries(exact)) {
    const actual = p[key] ?? new Float32Array(0);
    expect(actual.constructor).toBe(array.constructor);
    const matches = key === 'edges' && p.ordered && style.mode === 'wireframe' ?
      matchesWireframe(p, array) : Buffer.from(actual.buffer).equals(Buffer.from(array.buffer));
    expect(matches).toBe(true);
  }
  expect(JSON.stringify(result.physicalMeasurements)).toBe(original);
});

test('historical fill uses existing cavity points, never an ordered percentage plane', () => {
  const style = spec('section');
  const a = prepareDisplay(deriveDesignGeometry(active(cup)), style);
  expect(a.fillLine).toEqual(getDefaultCupFillLine(100, 80, 2, 0, cup.dimensions.fillLevel));
  const b = prepareDisplay(deriveDesignGeometry(active(legacy)), style);
  const { height, diameter, thickness, fillLevel, rimRadius } = active(legacy).dimensions;
  expect(b.fillLine).toEqual(getCustomProfileFillLine(legacy.profile.data, height, diameter, thickness, fillLevel, rimRadius));
  expect(b.measurements.basis).toBe('nominal');
  const ordered = prepareDisplay(deriveDesignGeometry(measurementDesign('lowerReturn')), style);
  expect(ordered.fillLine).toBeNull();
  expect(ordered.measurements).toMatchObject({ height: 66, diameter: 86 });
  expect(ordered.shaderScale).toEqual({ height: 60, diameter: 80 });
  expect(ordered.exteriorMinY).toBe(-3);
  expect(displayTransfers(ordered)).toHaveLength(1);
});

test('transferring every prepared array detaches only this reply', () => {
  const style = spec('wireframe', .025);
  const result = deriveDesignGeometry(measurementDesign('lowerReturn'));
  const p = prepareDisplay(result, style);
  const second = prepareDisplay(result, style);
  const { port1, port2 } = new MessageChannel();
  try {
    const buffers = displayTransfers(p);
    expect(new Set(buffers).size).toBe(6);
    port1.postMessage(p, buffers);
    expect(buffers.every(b => b.byteLength === 0)).toBe(true);
    const received = receiveMessageOnPort(port2).message;
    expect(received.profile.length).toBe(second.profile.length);
    expect(validateDisplay(received, style, result.physicalMeasurements)).toBe(true);
    expect(validateDisplay(second, style, result.physicalMeasurements)).toBe(true);
    expect(validateDisplay(p, style, result.physicalMeasurements)).toBe(false);
    expect(prepareDisplay(result, style).profile).toEqual(second.profile);
  } finally {
    port1.close();
    port2.close();
  }
});

test('malformed or mismatched packets never pass installation checks', () => {
  const result = deriveDesignGeometry(measurementDesign('flare'));
  const style = spec('technical');
  const m = result.physicalMeasurements;
  const p = prepareDisplay(result, style);
  expect(validateDisplay(p, style, m)).toBe(true);
  for (const patch of [
    { mode: 'wireframe' }, { quality: 'preview' }, { roughness: .2 }, { closed: false }, { rings: [] },
    { uv: p.uv.slice(2) }, { normal: p.position }, { edges: p.edges.slice(6) }, { index: p.index.slice(3) },
    { index: p.index.slice().fill(65535, 0, 1) }, { profile: p.profile.slice().fill(-1, 0, 1) },
    { position: p.position.slice().fill(Infinity, 0, 1) }, { normal: p.normal.slice().fill(NaN, 2, 3) },
    { edges: p.edges.slice().fill(NaN, 0, 1) }, { sphere: { ...p.sphere, radius: 0 } },
    { bounds: { ...p.bounds, minX: 0 } }, { frame: { ...p.frame, centerY: -1 } },
    { measurements: { ...p.measurements, height: m.exterior.height } }, { fillLine: { y: 10, radius: 2 } }
  ]) {
    expect(validateDisplay({ ...p, ...patch }, style, m)).toBe(false);
  }
  expect(validateDisplay(p, style, deriveDesignGeometry(measurementDesign('lowerReturn')).physicalMeasurements)).toBe(false);
  const edge = result.material.boundary.edges[0];
  edge.to = edge.from;
  expect(prepareDisplay(result, style).ok).toBe(false);
});

test('adaptive sectors are bounded, preserve the full section and recover exact detail', () => {
  const result = deriveDesignGeometry(bowlDesign(257));
  const preview = prepareDisplay(result, spec('surface', .05, 'preview'));
  const full = prepareDisplay(result, spec('surface', .05));
  expect(preview.sectors).toBe(16);
  expect(full.sectors).toBe(64);
  expect(preview.profile).toEqual(full.profile);
  expect(preview.measurements).toEqual(full.measurements);
  expect(displayPlan(20, spec('technical', 0, 'preview')).sectors).toBe(64);
  expect(displayPlan(2051, spec('technical', 0, 'preview')).sectors).toBe(12);
  expect(displayPlan(9999, spec('technical')).sectors).toBe(16);
  expect(displayPlan(19982, spec('wireframe')).sectors).toBe(12);
  expect(displayPlan(119924, spec('wireframe'))).toBeNull();
  expect(displayPlan(119924, spec('section'))).toEqual({ sectors: 0 });
});
