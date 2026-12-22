/** @jest-environment node */
import { installTestGrowth } from '../../testFixtures/installTestGrowth';
import { growthDesign } from '../../testFixtures/ordered/growthProfiles';
import { deriveDesignGeometry } from '../deriveDesignGeometry';
import { editPhysicalDesign } from '../physicalParameterEditing';
import { signedVolumeMl } from '../../testFixtures/ordered/integrationProfiles';
import { orderedRoundnessLimit } from './materialGrowth';

beforeAll(installTestGrowth);
const design = (name, thickness, rimRoundness, mode = 'normal', changes = {}) => {
  const d = growthDesign(name, thickness);
  delete d.dimensions.rimRadius;
  const termination = typeof mode === 'number' ? { rimMode: 'custom', rimAngle: mode } : { rimMode: mode };
  return { ...d, dimensions: { ...d.dimensions, rimRoundness, ...termination, ...changes } };
};
const grow = (...args) => deriveDesignGeometry(design(...args));

function checkSharp({ material }, slope) {
  const { vertices, rounding } = material.boundary;
  expect(rounding).toBeUndefined();
  expect(vertices[2]).toEqual({ x: 32, y: 60 });
  expect(vertices[3].y).toBeCloseTo(60 - 6 * slope, 9);
}
function checkHalf({ material }, slope) {
  const { vertices, rounding } = material.boundary;
  expect(rounding.outerCenter).toEqual({ x: 30.5, y: 58.5 });
  expect(rounding.innerCenter.y).toBeCloseTo(58.5 - 3 * slope, 9);
  const a = vertices[rounding.outerCap], b = vertices[rounding.innerCap];
  expect((b.y - a.y) / (b.x - a.x)).toBeCloseTo(slope, 10);
}
function checkFull(g, slope, normal) {
  const { vertices, rounding } = g.material.boundary;
  expect(rounding.outerCenter).toEqual({ x: 29, y: 57 });
  expect(rounding.innerCenter).toEqual(rounding.outerCenter);
  expect(rounding.innerCap).toBe(rounding.outerCap);
  expect(vertices).toEqual(normal.material.boundary.vertices);
  expect(g.capacity.brimMl).toBe(normal.capacity.brimMl);
}

test.each([[0, checkSharp], [50, checkHalf], [100, checkFull]])('angle sweep at %i%% retains the selected flat and the position of the outer circle', (p, check) => {
  const normal = grow('cylinder', 6, p);
  const r = 3 * p / 100;
  for (const angle of [-70, -30, 0, 30, 70, 30, 0, -30, -70]) {
    const g = grow('cylinder', 6, p, angle);
    const slope = Math.tan(angle * Math.PI / 180);
    expect(g.exterior).toEqual(normal.exterior);
    expect(g.capacity.brimMl).toBeCloseTo(signedVolumeMl(g.cavity.boundary), 9);
    expect(g.physicalMeasurements.material.height).toBeCloseTo(60 + Math.max(0, -(6 - 2 * r) * slope), 9);
    check(g, slope, normal);
  }
});

test.each(['beaker', 'bowl', 'rolled-lip'])('%s keeps its actual tangent supports and has only one full crown', name => {
  const normal = grow(name, 3, 100);
  expect(normal.physicalMeasurements.material.available).toBe(true);
  for (const mode of ['horizontal', -30, 30]) {
    const sharp = grow(name, 3, 0, mode);
    const half = grow(name, 3, 50, mode);
    const full = grow(name, 3, 100, mode);
    expect(orderedRoundnessLimit(sharp)).toBe(100);
    expect(half.exterior).toEqual(sharp.exterior);
    expect(half.material.boundary.rounding.radius).toBeCloseTo(half.growth.fullRimRadius / 2, 10);
    expect(full.material.boundary.vertices).toEqual(normal.material.boundary.vertices);
    for (const g of [half, full]) {
      expect(g.capacity.brimMl).toBeCloseTo(signedVolumeMl(g.cavity.boundary), 9);
      const { vertices, rounding: f } = g.material.boundary;
      const tangent = (center, i, j) => {
        const a = vertices[i], b = vertices[j];
        const projection = (a.x - center.x) * (b.x - a.x) + (a.y - center.y) * (b.y - a.y);
        expect(projection / Math.hypot(b.x - a.x, b.y - a.y)).toBeCloseTo(0, 8);
      };
      tangent(f.outerCenter, f.outerTangent, f.outerTangent - 1);
      tangent(f.innerCenter, f.innerTangent, f.innerTangent + 1);
    }
  }
});

test('a short wall stops below a complete crown and never redefines 100%', () => {
  const short = p => grow('cylinder', 8, p, 'normal', { height: 10 });
  const limit = orderedRoundnessLimit(short(0));
  expect(limit).toBe(49.99999);
  const fitted = short(limit).material.boundary.rounding;
  expect(fitted.radius).toBeCloseTo(1.9999996, 8);
  expect(fitted.innerCap).toBeGreaterThan(fitted.outerCap);
  expect(short(100).material.reason).toBe('rim-radius-wall-limit');
  expect(short(100).physicalMeasurements.material.available).toBe(false);
});

test.each([0, 50, 100])('a %i%% rim keeps its lock across degrees of either sign and thickness edits', p => {
  let d = design('cylinder', 10, p, 0);
  const lockedWorkingMl = deriveDesignGeometry(d).physicalMeasurements.capacity.workingMl;
  for (const [parameter, value] of [['rimAngle', 30], ['rimAngle', -30], ['wallThickness', 6], ['rimAngle', 0]]) {
    const result = editPhysicalDesign(d, { type: 'set-parameter', designId: d.id, parameter, value }, { lockedWorkingMl });
    expect(result.reason).toBeNull();
    d = result.design;
    expect(d.dimensions.rimRoundness).toBe(p);
    expect(result.measurements.capacity.workingMl).toBeCloseTo(lockedWorkingMl, 7);
    const r = deriveDesignGeometry(d).material.boundary.rounding?.radius ?? 0;
    expect(r).toBe(d.dimensions.thickness * p / 200);
  }
});
