const DEFAULT_LENGTH_TOLERANCE = 1e-8;
const DEFAULT_RELATIVE_ROUNDOFF_TOLERANCE = 1e-8;
const MAX_BOUNDARY_EDGES = 10000;
const MAX_SLICE_BANDS = 10000;
const MAX_SLICE_VISITS = 1000000;
const MAX_COORDINATE = 1e100;
const MACHINE_EPSILON = Number.EPSILON;
const MM3_PER_ML = 1000;
const PI = Math.PI;

const failure = (status, reason, section, details = {}) => ({
    status,
    section: section ? {
        ...section,
        cavity: section.cavity ? { ...section.cavity, capacityAvailable: false } : section.cavity,
        capacity: { state: status, brimMl: null, usableMl: null, reason }
    } : null,
    brimMl: null,
    fill: { state: 'unavailable', height: null, volumeMl: null },
    diagnostics: { reason, ...details },
    stats: { bands: 0, radialIntervals: 0 }
});

function validateContract(classification, lengthTolerance, relativeRoundoffTolerance, maxEdges, maxBands) {
    const section = classification?.section;
    if (!classification || classification.status !== 'resolved' || !section) return 'classification-unresolved';
    if (section.material?.state !== 'supported' || section.cavity?.state !== 'supported') return 'validated-material-and-cavity-required';
    if (typeof section.cavity.capacityAvailable !== 'boolean') return 'invalid-capacity-availability-state';
    if (section.opening?.state !== 'resolved' || section.opening.kind !== 'basin-opening-at-spill' ||
        !Number.isFinite(section.opening.height) || !Number.isFinite(section.opening.geometry?.radius)) return 'resolved-opening-required';
    if (section.spill?.state !== 'resolved' || !Number.isFinite(section.spill.height)) return 'resolved-spill-height-required';
    if (Math.abs(section.opening.height - section.spill.height) > lengthTolerance) return 'opening-spill-height-mismatch';
    if (!Number.isFinite(lengthTolerance) || lengthTolerance <= 0 ||
        !Number.isFinite(relativeRoundoffTolerance) || relativeRoundoffTolerance <= 0 ||
        !Number.isSafeInteger(maxEdges) || maxEdges < 4 || maxEdges > MAX_BOUNDARY_EDGES ||
        !Number.isSafeInteger(maxBands) || maxBands < 1 || maxBands > MAX_SLICE_BANDS) return 'invalid-request';

    const boundary = section.cavity.boundary;
    if (!boundary || boundary.closed !== true || boundary.orientation !== 'counterclockwise' || boundary.units !== 'mm') return 'unsupported-cavity-contract';
    if (boundary.rings && boundary.rings.length !== 1) return 'multiple-cavity-rings';
    const { vertices, edges } = boundary;
    if (!Array.isArray(vertices) || !Array.isArray(edges) || vertices.length < 3 || edges.length !== vertices.length) return 'invalid-cavity-connectivity';
    if (edges.length > maxEdges) return 'capacity-edge-budget-exceeded';

    let minY = Infinity, maxY = -Infinity, axisEdges = 0, spillEdges = 0, coordinateScale = 0;
    const spill = section.spill.height;
    for (let i = 0; i < vertices.length; i++) {
        const point = vertices[i], edge = edges[i];
        if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 ||
            Math.max(Math.abs(point.x), Math.abs(point.y)) > MAX_COORDINATE ||
            !edge || edge.from !== i || edge.to !== (i + 1) % vertices.length) return 'invalid-cavity-connectivity';
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
        coordinateScale = Math.max(coordinateScale, Math.abs(point.x), Math.abs(point.y));
        if (edge.role === 'symmetry-axis') {
            axisEdges++;
            if (Math.abs(point.x) > lengthTolerance || Math.abs(vertices[edge.to].x) > lengthTolerance) return 'invalid-axis-boundary';
        }
        if (edge.role === 'spill-opening') {
            spillEdges++;
            if (Math.abs(point.y - spill) > lengthTolerance || Math.abs(vertices[edge.to].y - spill) > lengthTolerance) return 'spill-boundary-mismatch';
        }
        if (point.y > spill + lengthTolerance) return 'cavity-extends-above-spill';
    }
    if (axisEdges !== 1) return 'unsupported-axis-boundary';
    if (spillEdges < 1) return 'missing-spill-boundary';
    if (!Number.isFinite(boundary.signedArea) || boundary.signedArea <= 0) return 'invalid-cavity-area';
    if (maxY < spill - lengthTolerance) return 'spill-above-cavity';
    if (64 * MACHINE_EPSILON * coordinateScale > lengthTolerance) return 'coordinate-resolution-exceeds-tolerance';
    return { vertices, edges, minY, maxY, spill };
}

function xAtY(a, b, y) {
    const fraction = (y - a.y) / (b.y - a.y);
    return a.x + fraction * (b.x - a.x);
}

function radiusAtBandEnd(vertices, edges, crossing, y) {
    const edge = edges[crossing.edgeIndex];
    return xAtY(vertices[edge.from], vertices[edge.to], y);
}

function uniqueSortedLevels(vertices, minY, maxY, upperY) {
    const levels = [minY, upperY];
    for (const point of vertices) if (point.y > minY && point.y < upperY) levels.push(point.y);
    levels.sort((a, b) => a - b);
    return levels.filter((level, index) => index === 0 || level !== levels[index - 1]);
}

function integrateBelow(vertices, edges, lowY, highY, maxBands, maxSliceVisits, lengthTolerance) {
    if (highY <= lowY) return { ok: true, volumeMm3: 0, absoluteTerms: 0, bands: 0, intervals: 0, sliceVisits: 0 };
    const levels = uniqueSortedLevels(vertices, lowY, highY, highY);
    if (levels.length - 1 > maxBands) return { ok: false, reason: 'capacity-band-budget-exceeded' };
    const levelIndices = new Map(levels.map((level, index) => [level, index]));
    const starts = Array.from({ length: levels.length }, () => []);
    const ends = Array.from({ length: levels.length }, () => []);
    for (let index = 0; index < edges.length; index++) {
        const edge = edges[index], a = vertices[edge.from], b = vertices[edge.to];
        if (a.y === b.y) continue;
        const low = Math.min(a.y, b.y), high = Math.max(a.y, b.y);
        if (low >= highY || high <= lowY) continue;
        const startIndex = levelIndices.get(low);
        const endIndex = levelIndices.get(high) ?? levels.length - 1;
        if (startIndex === undefined || startIndex >= levels.length - 1 || endIndex <= 0) continue;
        starts[startIndex].push(index);
        ends[endIndex].push(index);
    }
    const active = new Set();
    let volumeMm3 = 0, compensation = 0, absoluteTerms = 0, intervals = 0, sliceVisits = 0;

    for (let band = 0; band < levels.length - 1; band++) {
        const y0 = levels[band], y1 = levels[band + 1], deltaY = y1 - y0;
        if (!(deltaY > 0)) continue;
        const yMid = y0 + deltaY / 2;
        if (!(yMid > y0 && yMid < y1)) return { ok: false, reason: 'unresolvable-height-band', bandIndex: band };

        for (const edgeIndex of ends[band]) active.delete(edgeIndex);
        for (const edgeIndex of starts[band]) active.add(edgeIndex);
        sliceVisits += active.size;
        if (sliceVisits > maxSliceVisits) return { ok: false, reason: 'capacity-slice-work-budget-exceeded', bandIndex: band, sliceVisits };
        const crossings = [];
        for (const edgeIndex of active) {
            const edge = edges[edgeIndex];
            crossings.push({ edgeIndex, x: xAtY(vertices[edge.from], vertices[edge.to], yMid) });
        }
        crossings.sort((a, b) => a.x - b.x || a.edgeIndex - b.edgeIndex);
        if (crossings.length < 2 || crossings.length % 2 !== 0) return { ok: false, reason: 'unpaired-radial-intersections', bandIndex: band, crossingCount: crossings.length };

        for (let i = 0; i < crossings.length; i += 2) {
            const left = crossings[i], right = crossings[i + 1];
            const left0 = radiusAtBandEnd(vertices, edges, left, y0);
            const left1 = radiusAtBandEnd(vertices, edges, left, y1);
            const right0 = radiusAtBandEnd(vertices, edges, right, y0);
            const right1 = radiusAtBandEnd(vertices, edges, right, y1);
            const width0 = right0 - left0, width1 = right1 - left1;
            const sum0 = right0 + left0, sum1 = right1 + left1;
            const midLeft = (left0 + left1) / 2, midRight = (right0 + right1) / 2;
            const widthMid = midRight - midLeft, sumMid = midRight + midLeft;
            if ([left0, left1, right0, right1].some(value => !Number.isFinite(value)) ||
                widthMid < -lengthTolerance || width0 < -lengthTolerance || width1 < -lengthTolerance) {
                return { ok: false, reason: 'invalid-radial-interval', bandIndex: band, intervalIndex: i / 2 };
            }
            // For line segments, width(y) and radiusSum(y) are linear within this
            // vertex-bounded band; Simpson's rule integrates their quadratic product
            // exactly. This avoids subtracting two large squared-radius integrals.
            const radialIntegral = deltaY / 6 * (width0 * sum0 + 4 * widthMid * sumMid + width1 * sum1);
            if (!Number.isFinite(radialIntegral) || radialIntegral < -lengthTolerance * Math.max(sum0, sum1, 1) * deltaY) {
                return { ok: false, reason: 'invalid-slice-integral', bandIndex: band, intervalIndex: i / 2 };
            }
            const term = PI * Math.max(0, radialIntegral);
            const adjusted = term - compensation;
            const next = volumeMm3 + adjusted;
            compensation = (next - volumeMm3) - adjusted;
            volumeMm3 = next;
            absoluteTerms += Math.abs(term);
            intervals++;
        }
    }
    return { ok: true, volumeMm3, absoluteTerms, bands: levels.length - 1, intervals, sliceVisits };
}

/**
 * Integrate a resolved axisymmetric cavity polygon in physical millimetres.
 * Each horizontal slice uses even/odd polygon crossings, so multiple radial
 * intervals and non-monotonic boundaries are supported. Polygonal line edges
 * make the radial section quadratic within each vertex-height band; Simpson's
 * rule is exact for that quadratic. Source profiles and upstream results are
 * read-only and are never reconstructed or mutated.
 */
export function calculateOrderedCavityCapacity(classification, options = {}) {
    const inputSection = classification?.section || null;
    const lengthTolerance = options?.lengthTolerance ?? DEFAULT_LENGTH_TOLERANCE;
    const relativeRoundoffTolerance = options?.relativeRoundoffTolerance ?? DEFAULT_RELATIVE_ROUNDOFF_TOLERANCE;
    const maxEdges = options?.maxBoundaryEdges ?? MAX_BOUNDARY_EDGES;
    const maxBands = options?.maxSliceBands ?? MAX_SLICE_BANDS;
    const maxSliceVisits = options?.maxSliceVisits ?? MAX_SLICE_VISITS;
    const contract = validateContract(classification, lengthTolerance, relativeRoundoffTolerance, maxEdges, maxBands);
    if (typeof contract === 'string') return failure(classification?.status === 'resolved' ? 'incomplete' : (classification?.status || 'invalid-input'), contract, inputSection);

    const { vertices, edges, minY, spill } = contract;
    if (!Number.isSafeInteger(maxSliceVisits) || maxSliceVisits < 1 || maxSliceVisits > MAX_SLICE_VISITS) return failure('invalid-input', 'invalid-request', inputSection);
    const brim = integrateBelow(vertices, edges, minY, spill, maxBands, maxSliceVisits, lengthTolerance);
    if (!brim.ok) return failure('incomplete', brim.reason, inputSection, brim);
    const roundoffEstimateMm3 = 32 * MACHINE_EPSILON * Math.max(1, brim.bands + brim.intervals) * brim.absoluteTerms;
    const relativeRoundoffEstimate = brim.volumeMm3 > 0 ? roundoffEstimateMm3 / brim.volumeMm3 : 0;
    if (!Number.isFinite(brim.volumeMm3) || brim.volumeMm3 <= 0 || !Number.isFinite(relativeRoundoffEstimate) || relativeRoundoffEstimate > relativeRoundoffTolerance) {
        return failure('incomplete', 'capacity-roundoff-or-positive-volume-unresolved', inputSection, { roundoffEstimateMm3, relativeRoundoffEstimate });
    }

    let fill = { state: 'unavailable', height: null, heightUsed: null, volumeMl: null, clamped: false };
    if (Object.prototype.hasOwnProperty.call(options, 'fillHeight')) {
        if (!Number.isFinite(options.fillHeight)) return failure('invalid-input', 'invalid-fill-height', inputSection);
        const heightUsed = Math.min(spill, Math.max(minY, options.fillHeight));
        const partial = integrateBelow(vertices, edges, minY, heightUsed, maxBands, maxSliceVisits, lengthTolerance);
        if (!partial.ok) return failure('incomplete', partial.reason, inputSection, partial);
        fill = {
            state: 'resolved',
            height: options.fillHeight,
            heightUsed,
            volumeMl: partial.volumeMm3 / MM3_PER_ML,
            clamped: heightUsed !== options.fillHeight
        };
    }

    const brimMl = brim.volumeMm3 / MM3_PER_ML;
    const section = {
        ...inputSection,
        cavity: { ...inputSection.cavity, capacityAvailable: true },
        capacity: {
            state: 'resolved',
            brimMl,
            usableMl: null,
            reason: null,
            units: 'mL',
            spillHeight: spill,
            integration: 'exact-quadratic-slices-of-linear-polygon-edges',
            roundoffEstimateMl: roundoffEstimateMm3 / MM3_PER_ML
        }
    };
    return {
        status: 'resolved',
        classificationStatus: classification.status,
        section,
        brimMl,
        fill,
        diagnostics: { reason: null, method: 'exact-quadratic-slices-of-linear-polygon-edges', roundoffEstimateMm3, relativeRoundoffEstimate },
        stats: { bands: brim.bands, radialIntervals: brim.intervals, sliceVisits: brim.sliceVisits }
    };
}
