import { constructOrderedMaterialSection } from './orderedMaterialSection';
import { classifyOrderedCavity as classify } from './orderedCavityClassification';

const pts = pairs => pairs.map(([x, y]) => ({ x, y }));
const material = (pairs, thickness = 3) => {
  const result = constructOrderedMaterialSection(pts(pairs), thickness);
  expect(result.status).toBe('supported');
  return result;
};
const cylinder = () => material([[0, 0], [32, 0], [32, 60]]);
function resolved(input) {
  const result = classify(input);
  expect(result.status).toBe('resolved');
  expect(result.section.material).toBe(input.section.material);
  expect(result.section.exterior).toBe(input.section.exterior);
  expect(result.section.cavity.state).toBe('supported');
  expect(result.section.capacity.brimMl).toBeNull();
  expect(result.section.capacity.usableMl).toBeNull();
  expect(result.section.cavity.capacityAvailable).toBe(false);
  const boundary = result.section.cavity.boundary;
  expect(boundary.closed).toBe(true); expect(boundary.signedArea).toBeGreaterThan(0);
  expect(boundary.orientation).toBe('counterclockwise');
  boundary.edges.forEach((edge, i) => {
    expect(edge.from).toBe(i); expect(edge.to).toBe((i + 1) % boundary.vertices.length);
  });
  const wet = result.section.cavity.materialBoundaryEdgeIndices;
  const outside = result.surroundingSpace.materialBoundaryEdgeIndices;
  expect(outside.some(i => wet.includes(i))).toBe(false);
  expect(wet.length + outside.length + 1).toBe(input.section.material.boundary.edges.length);
  return result;
}

it('classifies the analytical cylinder basin and aperture without integrating volume', () => {
  const result = resolved(cylinder());
  expect(result.section.cavity.profile).toEqual(pts([[0, 3], [29, 3], [29, 60], [0, 60]]));
  expect(result.section.cavity.boundary.signedArea).toBe(29 * 57);
  expect(result.section.opening.geometry.radius).toBe(29);
  expect(result.section.opening.height).toBe(60); expect(result.section.spill.height).toBe(60);
  expect(result.section.opening.terminalClosure.points).toEqual([{ from: { x: 32, y: 60 }, to: { x: 29, y: 60 } }]);
  expect(result.section.cavity.boundary.edges.map(e => e.role)).toEqual(['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis']);
});

it('derives an outward-flaring spill crest from the higher inner end of the normal cap', () => {
  const input = material([[0, 0], [22, 0], [40, 60]], 2), result = resolved(input);
  const length = Math.hypot(18, 60);
  expect(result.section.spill.height).toBeCloseTo(60 + 36 / length, 12);
  expect(result.section.opening.geometry.radius).toBeCloseTo(40 - 120 / length, 12);
  expect(result.section.spill.height).toBeGreaterThan(input.section.exterior.measurements.absolute.terminalEndpointY);
  expect(result.section.exterior.measurements.relative.absoluteHeight).toBe(60);
});

it('derives inward-tapering spill at the outer cap edge, not the lower inner terminal', () => {
  const input = material([[0, 0], [32, 0], [20, 60]]), result = resolved(input);
  const length = Math.hypot(12, 60);
  expect(input.interiorProfile.at(-1).y).toBeCloseTo(60 - 36 / length, 12);
  expect(result.section.spill.height).toBe(60);
  expect(result.section.opening.geometry.radius).toBe(20);
  const roles = result.section.cavity.materialBoundaryEdgeIndices.map(i => input.section.material.boundary.edges[i].role);
  expect(roles).toContain('rim-closure');
});

it('classifies a shallow plate without assigning the terminal endpoint as spill height', () => {
  const result = resolved(material([[0, 0], [55, 0], [68, 5], [78, 8]], 2));
  expect(result.section.spill.height).toBeCloseTo(8 + 20 / Math.hypot(10, 3), 12);
  expect(result.section.opening.geometry.radius).toBeCloseTo(78 - 6 / Math.hypot(10, 3), 12);
});

it.each([32, 64, 128])('classifies a rounded bowl with %s input segments', count => {
  const source = Array.from({ length: count + 1 }, (_, i) => ({ x: 40 * i / count, y: 40 * (i / count) ** 2 }));
  const input = constructOrderedMaterialSection(source, 2);
  expect(input.status).toBe('supported');
  const result = resolved(input);
  expect(result.section.spill.height).toBe(input.interiorProfile.at(-1).y);
  expect(result.section.cavity.profile.slice(0, -1)).toEqual(input.interiorProfile);
});

it('excludes the recessed underside and foot-ring external space from the cavity', () => {
  const input = material([[0, 5], [15, 5], [15, 0], [30, 0], [35, 10], [35, 60]], 2);
  const result = resolved(input);
  expect(result.section.cavity.profile.slice(0, -1)).toEqual(input.interiorProfile);
  expect(result.section.cavity.profile[0]).toEqual({ x: 0, y: 7 });
  expect(result.section.cavity.nonMonotonicBoundary).toBe(true);
  expect(result.section.cavity.fillConnectivity).toBe('not-classified');
  expect(result.section.spill.height).toBe(60);
  const roles = result.section.cavity.materialBoundaryEdgeIndices.map(i => input.section.material.boundary.edges[i].role);
  expect(roles.every(role => role === 'interior')).toBe(true);
});

it('supports a bulbous vessel with a narrow, but resolved, neck', () => {
  const result = resolved(material([[0, 0], [25, 0], [40, 20], [40, 45], [12, 70], [12, 80]], 2));
  expect(result.section.opening.geometry.radius).toBe(10);
  expect(result.section.spill.height).toBe(80);
});

it('supports angular and curved shoulders through the material contract alone', () => {
  const source = pts([[0, 0], [25, 0], [35, 10], [35, 40]]);
  for (let i = 1; i <= 32; i++) {
    const angle = Math.PI * i / 64;
    source.push({ x: 25 + 10 * Math.cos(angle), y: 40 + 10 * Math.sin(angle) });
  }
  source.push({ x: 18, y: 50 }, { x: 18, y: 65 });
  const input = constructOrderedMaterialSection(source, 1);
  expect(input.status).toBe('supported');
  expect(resolved(input).section.spill.height).toBe(65);
});

it('classifies a returning rim below maximum height, including wetted cap and exterior', () => {
  const input = material([[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]], 1);
  const result = resolved(input);
  expect(input.section.exterior.measurements.absolute.terminalEndpointY).toBe(55);
  expect(Math.max(...input.interiorProfile.map(p => p.y))).toBe(59);
  expect(result.section.spill.height).toBe(60);
  expect(result.section.opening.geometry.radius).toBe(24);
  const roles = result.section.cavity.materialBoundaryEdgeIndices.map(i => input.section.material.boundary.edges[i].role);
  expect(roles).toContain('exterior'); expect(roles).toContain('rim-closure');
  expect(result.section.cavity.nonMonotonicBoundary).toBe(true);
  expect(result.section.cavity.profile.at(-2)).toEqual({ x: 24, y: 60 });
});

it('keeps a valid flat material disc supported when no retaining cavity exists', () => {
  const input = material([[0, 0], [10, 0], [20, 0]], 2);
  const result = classify(input);
  expect(result.status).toBe('unsupported');
  expect(result.diagnostics.reason).toBe('no-positive-axis-accessible-basin');
  expect(result.section.material).toBe(input.section.material);
  expect(result.section.material.state).toBe('supported');
  expect(result.section.opening.height).toBeNull(); expect(result.section.spill.height).toBeNull();
});

it('leaves competing crest basins ambiguous without invalidating the previously supported material', () => {
  const input = material([[0, 0], [20, 0], [20, 60], [30, 60], [30, 40], [40, 40], [40, 60], [50, 60], [50, 30]], 2);
  const result = classify(input);
  expect(result.status).toBe('ambiguous');
  expect(result.diagnostics.reason).toBe('multiple-spill-crest-runs');
  expect(result.section.material).toBe(input.section.material);
  expect(result.section.cavity.profile).toEqual([]); expect(result.section.capacity.brimMl).toBeNull();
});

it('does not arbitrarily choose a crest when cap heights differ only within numerical tolerance', () => {
  const input = material([[0, 0], [32, 0], [32 + 1e-9, 60]]);
  const result = classify(input);
  expect(result.status).toBe('ambiguous'); expect(result.diagnostics.reason).toBe('near-level-crest');
  expect(result.section.material.state).toBe('supported');
});

it('explicitly defers disconnected material and multiple axis attachments', () => {
  const input = cylinder();
  const disconnected = { ...input, section: { ...input.section, material: { ...input.section.material,
    boundary: { ...input.section.material.boundary, rings: [{}, {}] } } } };
  const result = classify(disconnected);
  expect(result.status).toBe('unsupported'); expect(result.diagnostics.reason).toBe('multiple-material-rings');
  expect(result.section.material).toBe(disconnected.section.material);
  const extraAxis = JSON.parse(JSON.stringify(input));
  extraAxis.section.material.boundary.edges[0].role = 'axis-closure';
  expect(classify(extraAxis).diagnostics.reason).toBe('multiple-or-missing-axis-attachments');
});

it('consumes only material boundaries, never reconstructing from source, raw offset or interior snapshots', () => {
  const input = cylinder();
  const read = () => { throw new Error('Reconstruction data accessed'); };
  Object.defineProperty(input, 'rawOffset', { get: read });
  Object.defineProperty(input, 'interiorProfile', { get: read });
  Object.defineProperty(input.section.exterior, 'profile', { get: read });
  expect(classify(input).status).toBe('resolved');
});

it('supports a future subdivided cap through connectivity without a rim formula', () => {
  const input = cylinder(), boundary = input.section.material.boundary;
  const vertices = boundary.vertices.map(p => ({ ...p }));
  vertices.splice(3, 0, { x: 30.5, y: 60 });
  const roles = ['exterior', 'exterior', 'rim-closure', 'rim-closure', 'interior', 'interior', 'axis-closure'];
  input.section.material = { ...input.section.material, boundary: { ...boundary, vertices,
    edges: roles.map((role, i) => ({ from: i, to: (i + 1) % roles.length, role })) } };
  const result = resolved(input);
  expect(result.section.opening.geometry.radius).toBe(29);
  expect(result.section.opening.terminalClosure.materialEdgeIndices).toHaveLength(2);
});

it('is deterministic, leaves frozen material unchanged and translates height correctly', () => {
  const input = cylinder();
  const snapshot = JSON.stringify(input);
  const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } };
  freeze(input);
  const result = classify(input);
  expect(classify(input)).toEqual(result);
  result.section.cavity.profile[0].y = 999;
  expect(JSON.stringify(input)).toBe(snapshot);
  const shifted = material([[0, 100], [32, 100], [32, 160]]);
  const translated = resolved(shifted);
  expect(translated.section.spill.height).toBe(160);
  expect(translated.section.spill.heightAboveStanding).toBe(60);
  expect(translated.section.opening.geometry.radius).toBe(29);
});

it('reports bounded work as incomplete with unavailable results and unchanged material', () => {
  const input = cylinder();
  for (const options of [{ maxBoundaryEdges: 4 }, { maxPairVisits: 1 }]) {
    const result = classify(input, options);
    expect(result.status).toBe('incomplete');
    expect(result.section.material).toBe(input.section.material);
    expect(result.section.cavity.profile).toEqual([]);
    expect(result.section.spill.height).toBeNull();
  }
});

it('rejects unavailable or malformed contracts without altering their exterior/material states', () => {
  const unavailable = constructOrderedMaterialSection(pts([[0, 0], [2, 0], [2, 40]]), 3);
  const result = classify(unavailable);
  expect(result.status).toBe('unsupported'); expect(result.section.material).toBe(unavailable.section.material);
  expect(classify(null).status).toBe('invalid-input');
  expect(classify(cylinder(), { lengthTolerance: -1 }).status).toBe('invalid-input');
  const malformed = cylinder(); malformed.section.material.boundary.edges[1].to = 99;
  expect(classify(malformed).status).toBe('invalid-input');
});

it('keeps a large sampled basin within a near-linear topology workload', () => {
  const source = Array.from({ length: 1025 }, (_, i) => ({ x: 40 * i / 1024, y: 40 * (i / 1024) ** 2 }));
  const input = constructOrderedMaterialSection(source, 2);
  expect(input.status).toBe('supported');
  const result = classify(input);
  expect(result.status).toBe('resolved');
  expect(result.stats.topologyPairVisits).toBeLessThan(result.stats.boundaryEdges * 20);
});

it('leaves uncertain numerical resolution incomplete rather than invalidating material', () => {
  const input = cylinder();
  const result = classify(input, { lengthTolerance: 1e-15 });
  expect(result.status).toBe('incomplete');
  expect(result.diagnostics.reason).toBe('coordinate-resolution-exceeds-tolerance');
  expect(result.section.material.state).toBe('supported');
});
