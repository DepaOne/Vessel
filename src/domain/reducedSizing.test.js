import { deriveDesignGeometry as derive } from './deriveDesignGeometry';
import { reducedSizing } from './reducedSizing';
import { inward, measurementDesign, sampleDesign, underside } from '../testFixtures/ordered/integrationProfiles';

function measure(design, dimensions) {
  return derive({ ...design, dimensions: { ...design.dimensions, ...dimensions } }).physicalMeasurements;
}

test.each([{ height: 100 }, { diameter: 80 }])('cylinder inverts brim and %p directly', axis => {
  const design = sampleDesign(underside(0));
  const path = reducedSizing(derive(design), { ...axis, brimMl: 250 });
  expect(path.kind).toBe('direct');
  const m = measure(design, path.dimensions);
  expect(m.material).toMatchObject(axis);
  expect(m.capacity.brimMl).toBeCloseTo(250, 10);
});

test.each([false, true])('flare eliminates height by wall slope, editable %s', editable => {
  const design = measurementDesign('flare', {}, editable);
  const path = reducedSizing(derive(design), { height: 100, brimMl: 250 });
  expect(path).toMatchObject({ kind: 'scalar', start: 0.08, degree: 2 });
  for (const k of [0.06, 0.08, 0.1]) {
    expect(measure(design, path.size(k)).material.height).toBeCloseTo(100, 10);
  }
  const m = measure(design, path.size(69.9332746854 / (10 * 99.7902736233)));
  expect(m.capacity.workingMl).toBeCloseTo(225, 7);
});

test.each([
  ['down wall', measurementDesign('downWall'), 97, 74],
  ['lower return', measurementDesign('lowerReturn'), 94, 74],
  ['ascender', sampleDesign(inward(0, 8)), 100, 80],
  ['ledge', sampleDesign(inward(0, 0)), 100, 80],
  ['descender', sampleDesign(inward(0, -8)), 100, 80],
  ['recess', sampleDesign(underside(6, true)), 100, 80],
  ['projection', sampleDesign(underside(-6, true)), 100, 80]
])('%s keeps the requested axis when the other varies', (_, design, height, diameter) => {
  const g = derive(design);
  const fixedH = reducedSizing(g, { height: 100, brimMl: 250 });
  const fixedD = reducedSizing(g, { diameter: 80, brimMl: 250 });
  expect(fixedH).toMatchObject({ kind: 'scalar', start: design.dimensions.diameter, degree: 2 });
  expect(fixedD).toMatchObject({ kind: 'scalar', start: design.dimensions.height, degree: 1 });
  for (const x of [64, 90]) {
    expect(fixedH.size(x)).toEqual({ height, diameter: x });
    expect(fixedD.size(x)).toEqual({ height: x, diameter });
    expect(measure(design, fixedH.size(x)).material.height).toBeCloseTo(100, 10);
    expect(measure(design, fixedD.size(x)).material.diameter).toBeCloseTo(80, 10);
  }
});

test('flare diameter uses the exterior while height is free', () => {
  const design = measurementDesign('flare');
  const path = reducedSizing(derive(design), { diameter: 120, brimMl: 250 });
  expect(path.size(90)).toEqual({ height: 90, diameter: 120 });
  expect(measure(design, path.size(90)).material.diameter).toBe(120);
});

test('elimination uses the actual radial run and thickness after nonuniform sizing', () => {
  const design = measurementDesign('flare', { height: 72, diameter: 92, thickness: 4 });
  design.profile.points[1].x = 26;
  const base = derive(design);
  const path = reducedSizing(base, { height: 110, brimMl: 275 });
  expect(path.start).toBeCloseTo(14 * 92 / 80 / 110, 12);
  const m = measure(design, path.size(0.12));
  expect(m.material.height).toBeCloseTo(110, 10);
  expect(m.construction.thickness).toBe(4);
  expect(reducedSizing(base, { height: 1, brimMl: 275 })).toBeNull();
});

test('no path for uncovered coupling, missing capacity or invalid requests', () => {
  for (const axis of [{ height: 100 }, { diameter: 80 }]) {
    for (const design of [measurementDesign('slopingReturn'), sampleDesign(inward(0, 1e-9))]) {
      expect(reducedSizing(derive(design), { ...axis, brimMl: 250 })).toBeNull();
    }
  }
  const cylinder = derive(sampleDesign(underside(0)));
  for (const invalid of [{}, { height: 100, diameter: 80 }, { height: 3 }, { diameter: 6 },
    { height: Infinity }, { diameter: 80, brimMl: 0 }]) {
    expect(reducedSizing(cylinder, { brimMl: 250, ...invalid })).toBeNull();
  }
});
