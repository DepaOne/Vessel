import { solvePhysicalSize } from './dimensionSolve';
import { deriveDesignGeometry } from './deriveDesignGeometry';
import { immutableGeometrySnapshot } from './geometryOwnership';
import { inward, measurementDesign, sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';
import defaultFile from '../testFixtures/step0/default.json';
import { readProject } from '../utils/wareDocument';

const heights = [30, 45, 60, 75, 90, 100, 130];
const diameters = [40, 55, 64, 80, 95, 110, 140];
const profiles = {
  straight: sampleDesign(underside(0)),
  flare: measurementDesign('flare'),
  lowerReturn: measurementDesign('lowerReturn'),
  downWall: measurementDesign('downWall'),
  slopingReturn: measurementDesign('slopingReturn'),
  shelf: measurementDesign('shelf'),
  wideFoot: measurementDesign('wideFoot'),
  ascending: sampleDesign(inward(0, 8)),
  horizontal: sampleDesign(inward(0, 0)),
  descending: sampleDesign(inward(0, -8)),
  steep: sampleDesign(inward(0, -21.6887)),
  twoCrests: measurementDesign('twoCrests')
};

// Stage 3a.5 §4 replay. For each height, these grid diameters and all
// smaller ones stopped on material construction. No interpolation between rows.
const refusedThrough = {
  wideFoot: { 30: 140 },
  descending: { 130: 40 },
  steep: { 45: 40, 60: 55, 75: 64, 90: 95, 100: 95, 130: 110 },
  twoCrests: { 60: 40, 75: 55, 90: 64, 100: 80, 130: 95 }
};

function verifyReopened(project, base, result, request) {
  const { height, diameter } = result.design.dimensions;
  expect(result.design).toStrictEqual({ ...base, dimensions: { ...base.dimensions, height, diameter } });
  const prospective = { ...project, designs: { ...project.designs, [base.id]: result.design } };
  const reopened = readProject(JSON.parse(JSON.stringify(prospective))).document.designs[base.id];
  expect(reopened).toStrictEqual(result.design);

  const geometry = deriveDesignGeometry(reopened);
  const points = geometry.material.boundary.vertices;
  const ys = points.map(p => p.y);
  const actual = {
    height: Math.max(...ys) - Math.min(...ys),
    diameter: 2 * Math.max(...points.map(p => p.x))
  };
  expect(geometry.physicalMeasurements.material).toMatchObject({ available: true, ...actual });
  expect(result.measurements.material).toMatchObject({ available: true, ...actual });
  for (const axis of ['height', 'diameter']) {
    const target = request[axis];
    expect(Math.abs(actual[axis] - target)).toBeLessThanOrEqual(Math.min(1e-6, 1e-7 * target));
  }
}

test('all 542 prior successes and the two-crest trial limit survive an exact Ware round trip', () => {
  const { document: project } = readProject(defaultFile);
  const active = project.designs[project.placements[0].designId];
  const counts = { verified: 0, recovered: 0, refused: 0 };
  for (const [name, { profile, dimensions }] of Object.entries(profiles)) {
    const base = immutableGeometrySnapshot({ ...active, profile, dimensions,
      preferences: { ...active.preferences, preserveProfileProportions: false } });
    for (const height of heights) for (const diameter of diameters) {
      const request = Object.freeze({ height, diameter });
      const result = solvePhysicalSize(base, request);
      expect(result.evaluations).toBeGreaterThan(0);
      expect(result.evaluations).toBeLessThanOrEqual(128);
      const refused = diameter <= (refusedThrough[name]?.[height] ?? 0);
      const expected = refused ? { ok: false, design: null, reason: 'material-unavailable' } : { ok: true };
      expect({ name, height, diameter, result }).toMatchObject({ name, height, diameter, result: expected });
      if (refused) {
        counts.refused++;
        continue;
      }
      verifyReopened(project, base, result, request);
      if (name === 'twoCrests' && height === 45 && diameter === 40) counts.recovered++;
      else counts.verified++;
    }
  }
  expect(counts).toEqual({ verified: 542, recovered: 1, refused: 45 });
});
