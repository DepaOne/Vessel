import { getTechnicalStippleScale } from './technicalStippleScale';
import { createTechnicalStippleMaterial } from './technicalStippleMaterial';

const uniforms = (height, diameter, dotSize = 0.8) => {
  const material = createTechnicalStippleMaterial({height, diameter, dotSize});
  const values = Object.fromEntries(Object.entries(material.uniforms).map(([key, entry]) => [key, entry.value]));
  material.dispose();
  return values;
};

test.each([60, 100, 150, 300, 1000])('%i mm vessels retain the same relative frequency and dot coverage', size => {
  const u = uniforms(size, size * 0.8);
  expect(size / u.uSpacing).toBeCloseTo(250, 10);
  expect(u.uDotSize / size).toBeCloseTo(0.8 / 500, 10);
  expect(u.uDotSize / u.uSpacing).toBeCloseTo(0.4, 10);
  expect(u.uColumns).toBe(uniforms(100, 80).uColumns);
});

test('one characteristic dimension treats tall and wide vessels uniformly', () => {
  expect(getTechnicalStippleScale(300, 60, 0.8)).toEqual(getTechnicalStippleScale(60, 300, 0.8));
  const sampling = getTechnicalStippleScale(100, 80, 0.8);
  expect(sampling.spacing).toBeCloseTo(0.4, 12);
  expect(sampling.dotSize).toBeCloseTo(0.16, 12);
});

test('uniformly scaled object positions address the same cylindrical and planar cells', () => {
  const a = uniforms(100, 80), b = uniforms(300, 240);
  const point = {x: 12, y: 23, z: 31};
  expect(Math.atan2(point.x, point.z) * a.uColumns).toBeCloseTo(Math.atan2(point.x * 3, point.z * 3) * b.uColumns, 10);
  for(const axis of ['x','y','z']) expect(point[axis] / a.uSpacing).toBeCloseTo(point[axis] * 3 / b.uSpacing, 10);
  expect(Number.isInteger(a.uColumns)).toBe(true); // periodic seam remains intact
});

test('dot-size controls affect mark size without shifting the candidate grid', () => {
  const small = uniforms(100, 80, 0.05), large = uniforms(100, 80, 4);
  expect(large.uDotSize / small.uDotSize).toBeCloseTo(80, 10);
  expect(large.uSpacing).toBe(small.uSpacing);
  expect(large.uColumns).toBe(small.uColumns);
  expect(large.uLightDirection).toEqual(small.uLightDirection);
  expect(large.uShadingStrength).toBe(small.uShadingStrength);
  expect(large.uUniformDensity).toBe(small.uUniformDensity);
  expect(large.uContrast).toBe(small.uContrast);
});
