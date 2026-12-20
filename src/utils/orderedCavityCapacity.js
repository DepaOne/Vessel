const DEFAULT_LENGTH_TOLERANCE = 1e-8;
const DEFAULT_RELATIVE_ROUNDOFF_TOLERANCE = 1e-8;
const MAX_BOUNDARY_EDGES = 10000;
const MAX_SLICE_BANDS = 10000;
const MAX_SLICE_VISITS = 1000000;
const MAX_COORDINATE = 1e100;
const MACHINE_EPSILON = Number.EPSILON;
const MIN_NORMAL = 2 ** -1022; // Smallest binary64 number with full relative precision.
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
    // Shared vertices must give exactly the same radius in either traversal.
    if (y === a.y) return a.x;
    if (y === b.y) return b.x;
    const dy = b.y - a.y, dx = b.x - a.x;
    return Math.abs(y - a.y) <= Math.abs(y - b.y)
        ? a.x + (y - a.y) / dy * dx
        : b.x + (y - b.y) / dy * dx;
}

// Brim and fill use the same complete vertex bands, even when a cut is just
// one floating-point step from a vertex. Never merge distinct elevations.
function createSweep(vertices, edges, maxBands) {
    const levels = [...new Set(vertices.map(p => p.y))].sort((a, b) => a - b);
    if (levels.length - 1 > maxBands) return null;
    const levelIndices = new Map(levels.map((level, index) => [level, index]));
    const starts = Array.from({ length: levels.length }, () => []);
    const ends = Array.from({ length: levels.length }, () => []);
    for (let index = 0; index < edges.length; index++) {
        const edge = edges[index], a = vertices[edge.from], b = vertices[edge.to];
        if (a.y === b.y) continue;
        const low = Math.min(a.y, b.y), high = Math.max(a.y, b.y);
        starts[levelIndices.get(low)].push(index);
        ends[levelIndices.get(high)].push(index);
    }
    return { vertices, edges, levels, starts, ends };
}

function integrateBelow(sweep, highY, maxSliceVisits) {
    const { vertices, edges, levels, starts, ends } = sweep;
    if (highY > levels[levels.length - 1]) return { ok: false, reason: 'spill-above-cavity' };
    const active = new Set();
    let volumeMm3 = 0, compensation = 0, absoluteTerms = 0, intervals = 0, sliceVisits = 0, band = 0;

    for (; levels[band] < highY; band++) {
        const y0 = levels[band], y1 = levels[band + 1], deltaY = Math.min(highY, y1) - y0;

        for (const edgeIndex of ends[band]) active.delete(edgeIndex);
        for (const edgeIndex of starts[band]) active.add(edgeIndex);
        sliceVisits += active.size;
        if (sliceVisits > maxSliceVisits) return { ok: false, reason: 'capacity-slice-work-budget-exceeded', bandIndex: band, sliceVisits };
        const crossings = [];
        for (const edgeIndex of active) {
            const edge = edges[edgeIndex], a = vertices[edge.from], b = vertices[edge.to];
            const x0 = xAtY(a, b, y0), x1 = xAtY(a, b, y1);
            if (!Number.isFinite(x0) || !Number.isFinite(x1) || x0 < 0 || x1 < 0) {
                return { ok: false, reason: 'invalid-radial-interval', bandIndex: band, edgeIndex };
            }
            crossings.push({ x0, x1 });
        }
        if (crossings.length < 2 || crossings.length % 2 !== 0) return { ok: false, reason: 'unpaired-radial-intersections', bandIndex: band, crossingCount: crossings.length };

        // Radius differences are affine. Consistent endpoint order with at
        // least one strict inequality gives strict order throughout the open
        // band, even if no representable interior y exists. Check gaps too.
        crossings.sort((a, b) => a.x0 - b.x0 || a.x1 - b.x1);
        for (let i = 1; i < crossings.length; i++) {
            const a = crossings[i - 1], b = crossings[i];
            if (a.x1 > b.x1 || (a.x0 === b.x0 && a.x1 === b.x1)) {
                return { ok: false, reason: 'unresolved-radial-order', bandIndex: band, crossingIndex: i };
            }
        }
        for (let i = 0; i < crossings.length; i += 2) {
            const left = crossings[i], right = crossings[i + 1];
            const width0 = right.x0 - left.x0, sum0 = right.x0 + left.x0;
            let width1 = right.x1 - left.x1, sum1 = right.x1 + left.x1;
            if (highY < y1) {
                // Interpolate width directly. Subtracting the two radii at
                // the cut can lose a narrow annulus when both round alike.
                const lower = (y1 - highY) / (y1 - y0), upper = deltaY / (y1 - y0);
                width1 = lower * width0 + upper * width1;
                sum1 = lower * sum0 + upper * sum1;
            }
            // For line segments, width(y) and radiusSum(y) are linear within this
            // vertex-bounded band; Simpson's rule integrates their quadratic product
            // exactly. This avoids subtracting two large squared-radius integrals.
            const widthMid = (width0 + width1) / 2, sumMid = (sum0 + sum1) / 2;
            const radialIntegral = deltaY * (width0 * sum0 + 4 * widthMid * sumMid + width1 * sum1) / 6;
            if (!Number.isFinite(radialIntegral) || radialIntegral < MIN_NORMAL) {
                return { ok: false, reason: 'invalid-slice-integral', bandIndex: band, intervalIndex: i / 2 };
            }
            const term = PI * radialIntegral;
            const adjusted = term - compensation;
            const next = volumeMm3 + adjusted;
            compensation = (next - volumeMm3) - adjusted;
            volumeMm3 = next;
            absoluteTerms += Math.abs(term);
            intervals++;
        }
    }
    // The relative roundoff model assumes normal results. Only a fill at
    // the floor (no intervals) can legitimately convert to zero mL.
    if (intervals && volumeMm3 / MM3_PER_ML < MIN_NORMAL) {
        return { ok: false, reason: 'capacity-volume-underflow' };
    }
    return { ok: true, volumeMm3, absoluteTerms, bands: band, intervals, sliceVisits };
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
    const sweep = createSweep(vertices, edges, maxBands);
    if (!sweep) return failure('incomplete', 'capacity-band-budget-exceeded', inputSection);
    const brim = integrateBelow(sweep, spill, maxSliceVisits);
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
        const partial = integrateBelow(sweep, heightUsed, maxSliceVisits);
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
