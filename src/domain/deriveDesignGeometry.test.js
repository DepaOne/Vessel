import { deriveDesignGeometry } from './deriveDesignGeometry';
import { validProfiles } from '../testFixtures/ordered/profiles';
import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { getCustomProfileInterior, getCustomProfileCapacityMl } from '../utils/customProfileCapacity';
import { getInternalCapacityMl } from '../utils/vesselCapacity';
import { sampleOrderedEditorGeometry } from '../utils/orderedExternalProfile';

const design = points => ({
    id: 'test', profile: { kind: 'sampled', sectionKind: 'complete-exterior', points },
    dimensions: { height: 59, diameter: 92, thickness: 2, rimRadius: 0 }
});

test('composes the ordered cylinder through material, cavity and capacity', () => {
    const source = design(validProfiles.cylinder);
    const before = JSON.stringify(source);
    const result = deriveDesignGeometry(source, { capacity: { fillHeight: 30 } });
    expect(result.interpretation).toBe('complete-exterior');
    expect(result.exterior.status).toBe('valid');
    expect(result.material.status).toBe('supported');
    expect(result.cavity.status).toBe('resolved');
    expect(result.capacity.status).toBe('resolved');
    expect(result.capacity.brimMl).toBeCloseTo(Math.PI * 44 ** 2 * 57 / 1000, 10);
    expect(result.fill.status).toBe('resolved');
    expect(result.exterior.diagnostics).toMatchObject({ status: 'valid', detailAvailability: 'not-exposed-by-material-constructor' });
    expect(JSON.stringify(source)).toBe(before);
    expect(deriveDesignGeometry(source, { capacity: { fillHeight: 30 } })).toEqual(result);
});

test('retains the exterior when complete-exterior rim construction is unavailable', () => {
    const source = design(validProfiles.recessed);
    source.dimensions.rimRadius = 1;
    const result = deriveDesignGeometry(source);
    expect(result.exterior.status).toBe('valid');
    expect(result.exterior.profile).toEqual(validProfiles.recessed);
    expect(result.material.status).toBe('unsupported');
    expect(result.capacity.status).toBe('not-evaluated');
});

const points = pairs => pairs.map(([x, y]) => ({ x, y }));
const physicalDesign = (pairs, thickness = 2) => {
    const contour = points(pairs);
    const height = Math.max(...contour.map(point => point.y)) - Math.min(...contour.map(point => point.y));
    const diameter = 2 * Math.max(...contour.map(point => point.x));
    return { ...design(contour), dimensions: { height, diameter, thickness, rimRadius: 0 } };
};

test.each([
    ['taper', [[0, 0], [22, 0], [40, 70]], 2],
    ['plate', [[0, 0], [55, 0], [68, 5], [78, 8]], 2],
    ['recessed foot', [[0, 5], [15, 5], [15, 0], [30, 0], [35, 10], [35, 60]], 2],
    ['shoulder', [[0, 0], [30, 0], [40, 20], [40, 50], [22, 65], [22, 80]], 2],
    ['returning rim', [[0, 0], [32, 0], [32, 60], [24, 60], [24, 40], [16, 40], [16, 55]], 1],
    ['sampled bowl', Array.from({ length: 33 }, (_, index) => [40 * index / 32, 40 * (index / 32) ** 2]), 2]
])('%s retains traversal and resolves the full geometry chain', (_, pairs, thickness) => {
    const source = physicalDesign(pairs, thickness);
    const result = deriveDesignGeometry(source);
    expect(result.exterior.profile).toEqual(source.profile.points);
    expect(result.material.status).toBe('supported');
    expect(result.cavity.status).toBe('resolved');
    expect(result.capacity.status).toBe('resolved');
    expect(result.capacity.usableMl).toBeNull();
    expect(result.material.boundary.edges[0].sourceSegmentIndex).toBe(0);
});

test('scales the exterior physically without scaling thickness or mutating source', () => {
    const source = design(validProfiles.recessed);
    source.dimensions.height = 118;
    source.dimensions.diameter = 184;
    const result = deriveDesignGeometry(source);
    expect(result.exterior.profile[0]).toEqual({ x: 0, y: 6 });
    expect(result.exterior.measurements.relative.absoluteHeight).toBe(118);
    expect(result.exterior.measurements.diameter).toBe(184);
    expect(result.material.status).toBe('supported');
    expect(result.diagnostics.material.clearance.requestedClearance).toBe(2);
    expect(source.profile.points[0]).toEqual({ x: 0, y: 3 });
});

test('samples an editable Bezier source once without changing handles', () => {
    const source = design(null);
    const anchors = [
        { id: 'axis', x: 0, y: 59, c2: { x: 15, y: 59 } },
        { id: 'wall', x: 46, y: 59, c1: { x: 30, y: 59 } }, { id: 'rim', x: 46, y: 0 }
    ];
    source.profile = {
        kind: 'bezier', sectionKind: 'complete-exterior', editor: {
            anchors, segments: [
                { id: 'authored-base', from: 'axis', to: 'wall', type: 'cubic' },
                { id: 'authored-wall', from: 'wall', to: 'rim', type: 'line' }
            ]
        }
    };
    const before = JSON.stringify(source);
    const result = deriveDesignGeometry(source);
    expect(result.exterior.profile).toEqual(validProfiles.cylinder);
    expect(result.exterior.sourceEdgeProvenance.map(edge => edge.sourceSegmentId)).toEqual(['authored-base', 'authored-wall']);
    expect(result.exterior.sourceEdgeProvenance[0].t0).toBe(0);
    expect(result.exterior.sourceEdgeProvenance[0].t1).toBe(1);
    expect(result.material.boundary.edges.find(edge => edge.role === 'exterior').authoredSource.sourceSegmentId).toBe('authored-base');
    expect(result.diagnostics.material.clearance.segments[0].nearest.authoredSource).toBeTruthy();
    expect(result.capacity.status).toBe('resolved');
    expect(JSON.stringify(source)).toBe(before);
});

test('maps every adaptively sampled curve edge to its authored segment and parameter interval', () => {
    const anchors = [
        { id: 'a', x: 0, y: 0, c2: { x: 0, y: 25 } },
        { id: 'b', x: 40, y: 40, c1: { x: 20, y: 40 }, c2: { x: 60, y: 40 } },
        { id: 'c', x: 40, y: 0, c1: { x: 60, y: 0 } }
    ];
    const segments = [
        { id: 'curve-a-b', from: 'a', to: 'b', type: 'cubic' },
        { id: 'curve-b-c', from: 'b', to: 'c', type: 'cubic' }
    ];
    const sampled = sampleOrderedEditorGeometry(anchors, segments);
    expect(sampled.points.length).toBeGreaterThan(anchors.length);
    expect(sampled.edgeProvenance).toHaveLength(sampled.points.length - 1);
    for (const id of ['curve-a-b', 'curve-b-c']) {
        const spans = sampled.edgeProvenance.filter(edge => edge.sourceSegmentId === id);
        expect(spans.length).toBeGreaterThan(1);
        expect(spans[0].t0).toBe(0);
        expect(spans.at(-1).t1).toBe(1);
        for (let i = 1; i < spans.length; i++) expect(spans[i].t0).toBeCloseTo(spans[i - 1].t1, 12);
    }
});

test('distinguishes invalid source, unsupported and incomplete material, and unevaluated stages', () => {
    const invalid = deriveDesignGeometry(design(points([[0, 0], [-1, 0], [46, 59]])));
    expect(invalid.exterior.status).toBe('invalid');
    expect(invalid.material.status).toBe('not-evaluated');
    const narrow = physicalDesign([[0, 0], [20, 0], [20, 40], [2, 60], [2, 80]], 3);
    const unsupported = deriveDesignGeometry(narrow);
    expect(unsupported.exterior.status).toBe('valid');
    expect(unsupported.material.status).toBe('unsupported');
    expect(unsupported.cavity.status).toBe('not-evaluated');
    const incomplete = deriveDesignGeometry(design(validProfiles.cylinder), { material: { maxPairVisits: 1 } });
    expect(incomplete.exterior.status).toBe('valid');
    expect(incomplete.material.status).toBe('incomplete');
    expect(incomplete.cavity.status).toBe('not-evaluated');
});

test('validates the transformed physical exterior rather than only the source coordinates', () => {
    const source = physicalDesign([[0, 0], [1e-7, 0], [1, 0], [1, 1]], 0.1);
    source.dimensions.diameter = 0.002;
    const result = deriveDesignGeometry(source);
    expect(result.exterior.status).toBe('invalid');
    expect(result.exterior.reason).toBe('invalid-exterior-topology');
    expect(result.exterior.diagnostics.analysis.degenerates[0].authoredSources[0].sourcePointIndices).toEqual([0, 1]);
    expect(result.material.status).toBe('not-evaluated');
});

test('retains a valid exterior beyond the material point budget', () => {
    const source = physicalDesign(Array.from({ length: 5001 }, (_, index) => [40 * index / 5000, 40 * (index / 5000) ** 2]));
    const result = deriveDesignGeometry(source);
    expect(result.exterior.status).toBe('valid');
    expect(result.exterior.profile).toHaveLength(5001);
    expect(result.material.status).toBe('incomplete');
    expect(result.material.reason).toBe('section-point-budget-exceeded');
    expect(result.capacity.brimMl).toBeNull();
});

test('preserves supported material when cavity classification is ambiguous', () => {
    const source = physicalDesign([[0, 0], [20, 0], [20, 60], [30, 60], [30, 40], [40, 40], [40, 60], [50, 60], [50, 30]], 2);
    const result = deriveDesignGeometry(source);
    expect(result.material.status).toBe('supported');
    expect(result.cavity.status).toBe('ambiguous');
    expect(result.capacity.status).toBe('not-evaluated');
    expect(result.material.boundary).not.toBeNull();
});

test('preserves material and classified cavity when integration exhausts its budget', () => {
    const result = deriveDesignGeometry(design(validProfiles.cylinder), { capacity: { maxSliceVisits: 1 } });
    expect(result.material.status).toBe('supported');
    expect(result.cavity.status).toBe('resolved');
    expect(result.cavity.boundary).not.toBeNull();
    expect(result.capacity.status).toBe('incomplete');
    expect(result.capacity.brimMl).toBeNull();
});

test('reports invalid stage options without discarding earlier geometry', () => {
    const source = design(validProfiles.cylinder);
    const material = deriveDesignGeometry(source, { material: null });
    expect(material.exterior.status).toBe('valid');
    expect(material.material.status).toBe('invalid-input');
    const cavity = deriveDesignGeometry(source, { classification: null });
    expect(cavity.material.status).toBe('supported');
    expect(cavity.cavity.status).toBe('invalid-input');
    const capacity = deriveDesignGeometry(source, { capacity: null });
    expect(capacity.cavity.status).toBe('resolved');
    expect(capacity.capacity).toMatchObject({ status: 'invalid-input', brimMl: null, usableMl: null });
});

test('preserves material when classification cannot finish its work budget', () => {
    const result = deriveDesignGeometry(design(validProfiles.cylinder), { classification: { maxPairVisits: 1 } });
    expect(result.exterior.status).toBe('valid');
    expect(result.material.status).toBe('supported');
    expect(result.cavity.status).toBe('incomplete');
    expect(result.capacity.status).toBe('not-evaluated');
    expect(result.capacity.brimMl).toBeNull();
});

test('keeps material bounds distinct from authored exterior height', () => {
    const result = deriveDesignGeometry(physicalDesign([[0, 0], [22, 0], [40, 60]], 2));
    expect(result.exterior.measurements.relative.absoluteHeight).toBe(60);
    expect(result.material.bounds.maxY).toBeGreaterThan(60);
    expect(result.spill.height).toBeGreaterThan(60);
});

test('dispatches the default and legacy profiles using their established geometry', () => {
    const base = design(validProfiles.cylinder);
    const defaults = { ...base, profile: { kind: 'default' } };
    defaults.dimensions = { ...defaults.dimensions, fillLevel: 90 };
    const result = deriveDesignGeometry(defaults);
    expect(result.interpretation).toBe('default');
    expect(result.material.profile).toEqual(createDefaultCupProfile(59, 92, 2, 0).points);
    expect(result.capacity.brimMl).toBeCloseTo(getInternalCapacityMl(59, 92, 2, 0), 12);
    expect(result.capacity.usableMl).toBeCloseTo(result.capacity.brimMl * 0.9, 12);
    const legacy = { ...base, dimensions: { ...base.dimensions, fillLevel: 75 }, profile: { kind: 'sampled', points: validProfiles.cylinder } };
    const legacyResult = deriveDesignGeometry(legacy);
    expect(legacyResult.interpretation).toBe('legacy-custom');
    expect(legacyResult.material.profile).toEqual(getCustomProfileInterior(validProfiles.cylinder, 59, 92, 2, 0).latheProfile);
    expect(legacyResult.capacity.brimMl).toBeCloseTo(getCustomProfileCapacityMl(validProfiles.cylinder, 59, 92, 2, 0), 12);
    expect(legacyResult.capacity.usableMl).toBeCloseTo(legacyResult.capacity.brimMl * 0.75, 12);
});
test.each([undefined, null, {}, [], [null, {}, {}], new Array(3), [{ x: Infinity, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 2 }]])('malformed ordered samples fail safely: %p', points => {
    const result = deriveDesignGeometry(design(points));
    expect(result.exterior.status).toBe('invalid-input');
    expect(result.capacity.brimMl).toBeNull();
    expect(result.material.status).toBe('not-evaluated');
});

test('sparse Bezier anchors are rejected before sampling for both interpretations', () => {
    for (const sectionKind of [undefined, 'complete-exterior']) {
        const source = { ...design([]), profile: { kind: 'bezier', sectionKind, editor: { anchors: new Array(3) } } };
        expect(deriveDesignGeometry(source).exterior.status).toBe('invalid-input');
    }
});

test('overflowing default dimensions never expose non-finite capacity', () => {
    const source = { profile: { kind: 'default' }, dimensions: { height: 1e200, diameter: 1e200, thickness: 2, rimRadius: 0, fillLevel: 90 } };
    const result = deriveDesignGeometry(source);
    expect(result.capacity.brimMl).toBeNull();
    expect(result.capacity.usableMl).toBeNull();
});
