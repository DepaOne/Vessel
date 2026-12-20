import { classifyOrderedCavity } from './orderedCavityClassification';
import { constructOrderedMaterialSection } from './orderedMaterialSection';
import { calculateOrderedCavityCapacity as calculate } from './orderedCavityCapacity';

const PI = Math.PI;
const points = pairs => pairs.map(([x, y]) => ({ x, y }));
const clone = value => JSON.parse(JSON.stringify(value));
const frustum = (r0, r1, height) => PI * height * (r0 ** 2 + r0 * r1 + r1 ** 2) / 3;
function classified(vertices, roles, spillHeight, standingY = 0) {
    const polygon = points(vertices);
    const signedArea = polygon.reduce((sum, point, index) => {
        const next = polygon[(index + 1) % polygon.length];
        return sum + point.x * next.y - next.x * point.y;
    }, 0) / 2;
    const boundary = {
        closed: true,
        orientation: 'counterclockwise',
        units: 'mm',
        signedArea,
        vertices: polygon,
        edges: roles.map((role, from) => ({ from, to: (from + 1) % roles.length, role }))
    };
    return {
        status: 'resolved',
        section: {
            exterior: { state: 'valid', measurements: { absolute: { standingY } } },
            material: { state: 'supported', boundary: {} },
            cavity: { state: 'supported', boundary, profile: boundary.vertices, capacityAvailable: false },
            opening: { state: 'resolved', kind: 'basin-opening-at-spill', height: spillHeight, geometry: { radius: 1 } },
            spill: { state: 'resolved', height: spillHeight },
            capacity: { state: 'unavailable', brimMl: null, usableMl: null }
        }
    };
}
it('integrates an analytical cylindrical basin and converts mm3 to mL', () => {
    const input = classified([[0, 0], [29, 0], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    const result = calculate(input);
    expect(result.status).toBe('resolved');
    expect(result.brimMl).toBeCloseTo(PI * 29 ** 2 * 60 / 1000, 12);
    expect(result.section.capacity.units).toBe('mL');
    expect(result.section.capacity.usableMl).toBeNull();
    expect(result.section.capacity.integration).toBe('exact-quadratic-slices-of-linear-polygon-edges');
    expect(result.section.cavity.capacityAvailable).toBe(true);
});

it('matches analytic cone and frustum capacities', () => {
    const cone = classified([[0, 0], [20, 30], [0, 30]],
        ['material-interface', 'spill-opening', 'symmetry-axis'], 30);
    const coneResult = calculate(cone);
    expect(coneResult.status).toBe('resolved');
    expect(coneResult.brimMl).toBeCloseTo(frustum(0, 20, 30) / 1000, 12);

    const tapered = classified([[0, 0], [10, 0], [20, 30], [0, 30]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 30);
    expect(calculate(tapered).brimMl).toBeCloseTo(frustum(10, 20, 30) / 1000, 12);
});

it('integrates piecewise-linear bowl and shallow plate profiles analytically', () => {
    const bowl = classified([[0, 0], [5, 0], [10, 5], [15, 15], [20, 30], [0, 30]],
        ['material-interface', 'material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 30);
    const expectedBowl = (frustum(5, 10, 5) + frustum(10, 15, 10) + frustum(15, 20, 15)) / 1000;
    expect(calculate(bowl).brimMl).toBeCloseTo(expectedBowl, 12);

    const plate = classified([[0, 0], [40, 0], [40, 4], [0, 4]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 4);
    expect(calculate(plate).brimMl).toBeCloseTo(PI * 40 ** 2 * 4 / 1000, 12);
});

it('includes a recessed floor and stepped foot geometry without counting exterior void', () => {
    const cavity = classified([[0, 7], [10, 7], [10, 10], [30, 10], [30, 40], [0, 40]],
        ['material-interface', 'material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 40, 0);
    const expected = (PI * 10 ** 2 * 3 + PI * 30 ** 2 * 30) / 1000;
    expect(calculate(cavity).brimMl).toBeCloseTo(expected, 12);
});

it('integrates multiple radial intervals through a non-monotonic cavity slice', () => {
    const input = classified(
        [[0, 0], [4, 0], [4, 4], [2, 4], [2, 2], [1, 2], [1, 4], [5, 4], [5, 5], [0, 5]],
        ['material-interface', 'material-interface', 'material-interface', 'material-interface', 'material-interface',
            'material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 5);
    const result = calculate(input);
    expect(result.status).toBe('resolved');
    expect(result.stats.radialIntervals).toBeGreaterThan(3);
    expect(result.brimMl).toBeCloseTo(83 * PI / 1000, 12);
});

// One step below a positive power of two is half an EPSILON times that power.
// Isolate the first slab with fillHeight so even a tiny lost volume is observable.
it.each([
    [2, 1, 1],
    [2, 2, 1],
    [2 ** -6, 1, 1 / 64],
    [2 ** 19, 1, 64]
])('integrates a thin frustum ending at %d mm, %d steps deep, scale %d', (top, steps, scale) => {
    const low = top - steps * top * Number.EPSILON / 2;
    const spill = top + 32 * scale;
    const r = 5 * scale;
    const input = classified([[0, low], [r, low], [2 * r, top], [2 * r, spill], [0, spill]],
        ['material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], spill);
    const result = calculate(input, { fillHeight: top });
    const first = frustum(r, 2 * r, top - low);
    const total = first + PI * (2 * r) ** 2 * (spill - top);
    expect(result.status).toBe('resolved');
    expect(result.stats.bands).toBe(2);
    expect(result.fill.volumeMl / (first / 1000)).toBeCloseTo(1, 13);
    expect(result.brimMl / (total / 1000)).toBeCloseTo(1, 13);
    expect(result.section.capacity.usableMl).toBeNull();
    expect(calculate(input, { maxSliceBands: 1 }).brimMl).toBeNull();
});

it('preserves parity when two intervals open from points in a single floating-point step', () => {
    const low = 2 - Number.EPSILON, top = 2;
    const input = classified([[0, low], [4, top], [8, low], [12, top], [12, 20], [0, 20]],
        ['material-interface', 'material-interface', 'material-interface', 'material-interface',
            'spill-opening', 'symmetry-axis'], 20);
    const result = calculate(input, { fillHeight: top });
    const h = top - low;
    const expected = frustum(0, 4, h) + frustum(8, 12, h) - frustum(8, 4, h);
    expect(result.status).toBe('resolved');
    expect(result.stats).toMatchObject({ bands: 2, radialIntervals: 3, sliceVisits: 6 });
    expect(result.fill.volumeMl / (expected / 1000)).toBeCloseTo(1, 13);
    expect(calculate(input, { maxSliceVisits: 5 }).brimMl).toBeNull();
});

it('integrates a fill cut one floating-point step above a cylindrical floor', () => {
    const input = classified([[0, 1], [10, 1], [10, 20], [0, 20]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 20);
    const result = calculate(input, { fillHeight: 1 + Number.EPSILON });
    expect(result.status).toBe('resolved');
    expect(result.fill.volumeMl / (PI * 100 * Number.EPSILON / 1000)).toBeCloseTo(1, 13);
});

it('preserves a thin annular fill whose two cut radii round to the same coordinate', () => {
    const input = classified([[0, 5], [8, 1], [16, 5], [16, 20], [0, 20]],
        ['material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 20);
    // At height h above the trough, radii 8 ± 2h enclose an area of 64πh.
    const h = Number.EPSILON;
    const result = calculate(input, { fillHeight: 1 + h });
    expect(result.status).toBe('resolved');
    expect(result.fill.volumeMl / (32 * PI * h ** 2 / 1000)).toBeCloseTo(1, 13);
});

it.each([Number.MIN_VALUE, 1e-322, 1e-306])('rejects underflow in a positive slice of height %d mm', fillHeight => {
    const input = classified([[0, 0], [1, 0], [1, 20], [0, 20]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 20);
    expect(calculate(input, { fillHeight })).toMatchObject({
        status: 'incomplete', brimMl: null, fill: { state: 'unavailable', volumeMl: null }
    });
});

it('keeps unresolved radial order and insufficient coordinate precision unavailable', () => {
    // A malformed classification claims two crossing edges bound separate intervals.
    const crossing = classified([[0, 0], [10, 1], [4, 0], [8, 1], [12, 20], [0, 20]],
        ['material-interface', 'material-interface', 'material-interface', 'material-interface',
            'spill-opening', 'symmetry-axis'], 20);
    const large = classified([[0, 1e6], [10, 1e6], [10, 1e6 + 20], [0, 1e6 + 20]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 1e6 + 20);
    expect(calculate(crossing)).toMatchObject({ status: 'incomplete', brimMl: null });
    expect(calculate(large)).toMatchObject({ status: 'incomplete', brimMl: null,
        diagnostics: { reason: 'coordinate-resolution-exceeds-tolerance' } });
});

it('uses classified physical spill rather than terminal or maximum source height', () => {
    const source = points([[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]]);
    const material = constructOrderedMaterialSection(source, 1);
    expect(material.status).toBe('supported');
    const basin = classifyOrderedCavity(material);
    expect(basin.status).toBe('resolved');
    expect(basin.section.exterior.measurements.absolute.terminalEndpointY).toBe(55);
    expect(Math.max(...material.interiorProfile.map(p => p.y))).toBe(59);
    expect(basin.section.spill.height).toBe(60);
    const capacity = calculate(basin);
    expect(capacity.status).toBe('resolved');
    expect(capacity.section.capacity.spillHeight).toBe(60);
    expect(capacity.brimMl).toBeGreaterThan(0);
});

it('integrates a dense sampled bowl within the bounded active-edge sweep', () => {
    const source = Array.from({ length: 1025 }, (_, i) => ({ x: 40 * i / 1024, y: 40 * (i / 1024) ** 2 }));
    const material = constructOrderedMaterialSection(source, 2);
    expect(material.status).toBe('supported');
    const basin = classifyOrderedCavity(material);
    expect(basin.status).toBe('resolved');
    const capacity = calculate(basin);
    expect(capacity.status).toBe('resolved');
    expect(capacity.stats.bands).toBeGreaterThan(1000);
    expect(capacity.stats.sliceVisits).toBeLessThan(capacity.stats.bands * 10);
});

it('calculates bounded fill volume, monotonically, and equals brim at spill', () => {
    const input = classified([[0, 0], [29, 0], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    const levels = [-2, 0, 15, 30, 45, 60, 75];
    const values = levels.map(fillHeight => calculate(input, { fillHeight }).fill.volumeMl);
    expect(values[0]).toBe(0);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values.at(-1)).toBeCloseTo(calculate(input).brimMl, 12);
    expect(calculate(input, { fillHeight: 75 }).fill).toMatchObject({ height: 75, heightUsed: 60, clamped: true });
    expect(calculate(input, { fillHeight: -2 }).fill).toMatchObject({ height: -2, heightUsed: 0, clamped: true });
});

it.each(['unsupported', 'ambiguous', 'incomplete', 'invalid-input'])('does not fabricate capacity for %s classification', status => {
    const input = classified([[0, 0], [29, 0], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    input.status = status;
    const result = calculate(input);
    expect(result.status).toBe(status);
    expect(result.brimMl).toBeNull();
    expect(result.section.capacity.brimMl).toBeNull();
    expect(result.section.cavity.capacityAvailable).toBe(false);
    expect(result.section.material).toBe(input.section.material);
});

it('returns unresolved results for malformed cavity, missing spill and numerical budgets', () => {
    const input = classified([[0, 0], [29, 0], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    const malformed = clone(input);
    malformed.section.cavity.boundary.edges[0].to = 9;
    expect(calculate(malformed).status).toBe('incomplete');
    const noSpill = clone(input);
    noSpill.section.spill.height = null;
    expect(calculate(noSpill).brimMl).toBeNull();
    const multiBand = classified([[0, 0], [29, 0], [29, 30], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    expect(calculate(multiBand, { maxSliceBands: 1 }).status).toBe('incomplete');
    expect(calculate(multiBand, { maxSliceVisits: 1 }).status).toBe('incomplete');
    expect(calculate(input, { relativeRoundoffTolerance: 1e-30 }).status).toBe('incomplete');
});

it('leaves classified material, exterior and cavity geometry immutable', () => {
    const input = classified([[0, 0], [29, 0], [29, 60], [0, 60]],
        ['material-interface', 'material-interface', 'spill-opening', 'symmetry-axis'], 60);
    const before = JSON.stringify(input);
    const freeze = value => {
        if (value && typeof value === 'object' && !Object.isFrozen(value)) {
            Object.values(value).forEach(freeze);
            Object.freeze(value);
        }
    };
    freeze(input);
    const result = calculate(input, { fillHeight: 30 });
    expect(result.status).toBe('resolved');
    expect(JSON.stringify(input)).toBe(before);
    expect(result.section.material).toBe(input.section.material);
    expect(result.section.exterior).toBe(input.section.exterior);
});
