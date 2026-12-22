import { getDesignProfilePoints } from './designProfile';
import { normalizeExterior, sampleOrderedEditorGeometry, scaleExterior, validateExterior, exteriorMeasurements } from '../utils/orderedExternalProfile';
import { constructOrderedMaterialSection, MAX_MATERIAL_SECTION_POINTS } from '../utils/orderedMaterialSection';
import { classifyOrderedCavity } from '../utils/orderedCavityClassification';
import { calculateOrderedCavityCapacity } from '../utils/orderedCavityCapacity';
import { defaultSection } from './defaultRim';
import { getCustomProfileInterior } from '../utils/customProfileCapacity';
import { getRevolvedProfileVolumeMl } from '../utils/revolvedProfileVolume';
import { validateEditorModel } from '../utils/editableProfile';
import { getFilledVolumeMl } from '../utils/vesselCapacity';
import { profileBounds } from './measurementExtrema';
import { measurePhysicalGeometry, measurementsAtFill } from './physicalMeasurements';
import { isGrowthInstalled } from './growth/runtime';
import { constructGrowth } from './growth/materialGrowth';

const pending = () => ({ status: 'not-evaluated', reason: 'upstream-stage-unavailable' });
const validPoints = (points, minimum) => Array.isArray(points) && points.length >= minimum &&
    Array.from(points).every(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
const validEditor = editor => editor && Array.isArray(editor.anchors) &&
    Array.from(editor.anchors).every(a => a && Number.isFinite(a.x) && Number.isFinite(a.y) &&
        (!a.c1 || (Number.isFinite(a.c1.x) && Number.isFinite(a.c1.y))) &&
        (!a.c2 || (Number.isFinite(a.c2.x) && Number.isFinite(a.c2.y)))) && validateEditorModel(editor);
const invalidOptions = value => value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value));

function prepareOrderedSource(profile) {
    let points, sourceEdgeProvenance, drawingBounds;
    if (profile.kind === 'sampled') {
        points = profile.points;
    } else if (profile.legacySamples) {
        return { error: { status: 'invalid-input', reason: 'conflicting-complete-exterior-source' } };
    } else {
        const editor = validEditor(profile.editor);
        const sampled = editor ? sampleOrderedEditorGeometry(editor.anchors, editor.segments) : null;
        drawingBounds = profileBounds(sampled?.points);
        points = sampled ? normalizeExterior(sampled.points, 'svg') : null;
        sourceEdgeProvenance = sampled?.edgeProvenance.map(edge => ({ kind: 'bezier-edge', ...edge }));
    }
    if (!validPoints(points, 3)) {
        return { error: { status: 'invalid-input', reason: 'source-sampling-unavailable' } };
    }
    const bounds = drawingBounds ?? profileBounds(points);
    const height = bounds.maxY - bounds.minY, diameter = 2 * bounds.maxX;
    if (!(height > 0) || !(diameter > 0) || !Number.isFinite(height) || !Number.isFinite(diameter)) {
        return { error: { status: 'invalid', reason: 'degenerate-bounds' } };
    }
    return { points, bounds, sourceEdgeProvenance: sourceEdgeProvenance ?? points.slice(1).map((_, index) => ({
        kind: 'sampled-edge', sourceSegmentIndex: index, sourcePointIndices: [index, index + 1]
    })) };
}

/** Derive geometry from a Ware design without mutating or persisting source data. */
export function deriveDesignGeometry(design, options = {}) {
    return derive(design, options, {});
}

// This owner holds a validated immutable unscaled source. Candidate trials
// share sampling and provenance only. Every new size still runs all stages.
export function prepareDesignDerivation(profile) {
    const source = {};
    if (profile.sectionKind === 'complete-exterior') {
        const prepared = prepareOrderedSource(profile);
        if (!prepared.error) Object.assign(source, prepared);
    } else if (profile.kind !== 'default') {
        source.points = getDesignProfilePoints(profile);
        source.bounds = profileBounds(source.points);
    }
    return (design, options, compact = false) => {
        if (design.profile !== profile) throw new Error('Mismatched prepared source');
        return derive(design, options, source, compact);
    };
}

const historicalUsable = (brim, fill) => Number.isFinite(fill) && fill >= 1 && fill <= 100
    ? getFilledVolumeMl(brim, fill) : null;

export function geometryAtFill(result, fillLevel) {
    if (result.physicalMeasurements.capacity.fillLevel === fillLevel) return result;
    const capacity = result.capacity.status === 'legacy'
        ? Object.freeze({ ...result.capacity, usableMl: historicalUsable(result.capacity.brimMl, fillLevel) })
        : result.capacity;
    return Object.freeze({ ...result, capacity, physicalMeasurements: measurementsAtFill(result, fillLevel) });
}

// A solver owns a frozen base and options for one search. Only unscaled
// source data is reusable. Never expose that cache or retain a trial ring.
export function createTrialDerivation(base, options = {}) {
    const source = {};
    const statusOf = ({ status, reason }) => ({ status, reason });
    return patch => {
        const dimensions = { ...base.dimensions, ...patch };
        const result = derive({ ...base, dimensions }, options, source, true);
        return {
            interpretation: result.interpretation, capacity: result.capacity,
            physicalMeasurements: result.physicalMeasurements,
            exterior: statusOf(result.exterior), material: statusOf(result.material),
            cavity: statusOf(result.cavity)
        };
    };
}

// Project every exit, including partial failures, before dropping trial data.
function derive(design, options, source, compact = false) {
    const result = construct(design, options, source);
    result.physicalMeasurements = measurePhysicalGeometry(result, design, source.bounds, options, compact);
    // The historical raw bounds remain available to the drawing adapter.
    // Both projections use the same scan of the actual material vertices.
    if (result.material.profile || 'boundary' in result.material) {
        const { generated, material } = result.physicalMeasurements;
        result.material.bounds = generated ? generated.bounds : material.bounds;
    }
    return result;
}

function construct(design, options, source) {
    const result = {
        interpretation: 'unknown', exterior: pending(), material: pending(), cavity: pending(),
        opening: { ...pending(), height: null }, spill: { ...pending(), height: null },
        capacity: { ...pending(), brimMl: null, usableMl: null },
        fill: { ...pending(), height: null, volumeMl: null }, diagnostics: {}
    };
    const profile = design?.profile;
    const dimensions = design?.dimensions;
    if (!profile || !dimensions || !['default', 'sampled', 'bezier'].includes(profile.kind) ||
        (profile.sectionKind !== undefined && profile.sectionKind !== 'complete-exterior') ||
        ![dimensions.height, dimensions.diameter, dimensions.thickness].every(value => Number.isFinite(value) && value > 0) ||
        ('rimRoundness' in dimensions ?
            'rimRadius' in dimensions || !Number.isFinite(dimensions.rimRoundness) ||
            dimensions.rimRoundness < 0 || dimensions.rimRoundness > 100 :
            !Number.isFinite(dimensions.rimRadius) || dimensions.rimRadius < 0) ||
        !options || typeof options !== 'object' || Array.isArray(options)) {
        result.exterior = { status: 'invalid-input', reason: 'invalid-design-or-options' };
        return result;
    }
    const { height, diameter, thickness } = dimensions;
    const complete = profile.sectionKind === 'complete-exterior';
    if (complete && profile.kind === 'default') {
        result.exterior = { status: 'invalid-input', reason: 'invalid-source-interpretation' };
        return result;
    }
    result.interpretation = complete ? 'complete-exterior' : profile.kind === 'default' ? 'default' : 'legacy-custom';

    if (!complete) {
        if (profile.kind === 'bezier' && !profile.legacySamples && !source.points && !validEditor(profile.editor)) {
            result.exterior = { status: 'invalid-input', reason: 'legacy-profile-unavailable' };
            return result;
        }
        const points = profile.kind === 'default' ? null : source.points ?? getDesignProfilePoints(profile);
        if (profile.kind !== 'default' && !validPoints(points, 2)) {
            result.exterior = { status: 'invalid-input', reason: 'legacy-profile-unavailable' };
            return result;
        }
        if (points && !source.points) source.bounds = profileBounds(points);
        source.points = points;
        // Only the historical wall generator uses its nominal horizontal width.
        const rimRadius = dimensions.rimRadius ?? thickness / 2 * (dimensions.rimRoundness / 100);
        const legacy = profile.kind === 'default'
            ? defaultSection(dimensions)
            : getCustomProfileInterior(points, height, diameter, thickness, rimRadius);
        if (profile.kind === 'default' && legacy.reason) {
            result.exterior = { status: 'unsupported', reason: legacy.reason };
            result.material = { status: 'unsupported', reason: legacy.reason };
            return result;
        }
        const outline = profile.kind === 'default' ? legacy.points : legacy.outerProfile;
        const inner = profile.kind === 'default' ? legacy.innerPoints : legacy.innerProfile;
        if (!validPoints(outline, 2) || !validPoints(inner, 2)) {
            result.exterior = { status: 'unsupported', reason: 'legacy-geometry-unavailable' };
            return result;
        }
        result.exterior = { status: 'legacy', profile: outline, measurements: { height, diameter } };
        result.material = { status: 'legacy', profile: profile.kind === 'default' ? legacy.points : legacy.latheProfile };
        result.cavity = { status: 'legacy', profile: inner };
        const brimMl = getRevolvedProfileVolumeMl(inner);
        const usableMl = historicalUsable(brimMl, dimensions.fillLevel);
        result.capacity = Number.isFinite(brimMl) && brimMl >= 0
            ? { status: 'legacy', brimMl, usableMl }
            : { status: 'unavailable', reason: 'non-finite-legacy-capacity', brimMl: null, usableMl: null };
        return result;
    }

    if (!source.points) {
        const prepared = prepareOrderedSource(profile);
        if (prepared.error) {
            result.exterior = prepared.error;
            return result;
        }
        Object.assign(source, prepared);
    }
    const { points: sourcePoints, sourceEdgeProvenance } = source;
    const exterior = scaleExterior(sourcePoints, height, diameter);
    if (!validPoints(exterior, 3)) {
        result.exterior = { status: 'invalid-input', reason: 'non-finite-scaled-exterior' };
        return result;
    }
    const setExteriorFromValidation = validation => {
        result.exterior = {
            status: validation.valid ? 'valid' : 'invalid', profile: exterior,
            measurements: exteriorMeasurements(exterior), sourceEdgeProvenance,
            reason: validation.valid ? null : validation.reason,
            diagnostics: validation.valid ? validation : {
                ...validation, authoredSourceSegments: validation.segmentIndices.map(index => sourceEdgeProvenance[index] ?? null)
            }
        };
    };
    // Only the historical offset comparison in tests lacks rim treatment.
    const growth = process.env.NODE_ENV !== 'test' || isGrowthInstalled();
    if ((dimensions.rimRoundness ?? dimensions.rimRadius) > 0 && !growth) {
        const validation = validateExterior(exterior);
        setExteriorFromValidation(validation);
        if (!validation.valid) {
            return result;
        }
        result.material = { status: 'unsupported', reason: 'rounded-complete-exterior-rim-not-supported' };
        return result;
    }
    if (invalidOptions(options.material)) {
        setExteriorFromValidation(validateExterior(exterior));
        result.material = { status: 'invalid-input', reason: 'invalid-material-options' };
        return result;
    }
    // Preserve the previous offset implementation strictly for the original
    // differential tests. A worker that has not initialized cannot silently
    // select another constructor, including after a Manifold refusal.
    if (growth || exterior.length > MAX_MATERIAL_SECTION_POINTS) {
        const validation = validateExterior(exterior);
        setExteriorFromValidation(validation);
        if (!validation.valid) {
            result.material = { status: 'not-evaluated', reason: 'invalid-exterior' };
            return result;
        }
        if (growth) {
            if (exterior.length > MAX_MATERIAL_SECTION_POINTS) {
                result.material = { status: 'incomplete', reason: 'section-point-budget-exceeded' };
                return result;
            }
            return constructGrowth(result, design, source.bounds, options);
        }
    }
    const material = constructOrderedMaterialSection(exterior, thickness, options.material);
    const constructedExterior = material.section.exterior;
    const stageDiagnostics = { ...material.section.diagnostics };
    if (stageDiagnostics.analysis) {
        stageDiagnostics.analysis = {
            ...stageDiagnostics.analysis,
            intersections: stageDiagnostics.analysis.intersections?.map(item => ({
                ...item, authoredSources: item.segmentIndices?.map(edgeSource => sourceEdgeProvenance[edgeSource] ?? null) ?? []
            })),
            degenerates: stageDiagnostics.analysis.degenerates?.map(item => ({
                ...item, authoredSources: item.segmentIndices?.map(edgeSource => sourceEdgeProvenance[edgeSource] ?? null) ?? []
            }))
        };
    }
    if (result.exterior.status !== 'valid') {
        const exteriorDiagnostics = constructedExterior.state === 'invalid' ? stageDiagnostics : material.section.diagnostics.exteriorValidation || {
            status: constructedExterior.state,
            detailAvailability: 'not-exposed-by-material-constructor'
        };
        result.exterior = {
            status: constructedExterior.state === 'valid' ? 'valid' : constructedExterior.state === 'invalid' ? 'invalid' : 'incomplete',
            profile: constructedExterior.profile?.length ? constructedExterior.profile : exterior,
            measurements: constructedExterior.measurements || exteriorMeasurements(exterior),
            sourceEdgeProvenance,
            reason: constructedExterior.state === 'invalid' ? stageDiagnostics.reason : null,
            diagnostics: exteriorDiagnostics
        };
        result.diagnostics.exterior = exteriorDiagnostics;
    }
    const edgeSource = index => Number.isInteger(index) ? sourceEdgeProvenance[index] ?? null : null;
    const rawOffset = material.rawOffset && {
        ...material.rawOffset,
        segments: material.rawOffset.segments.map(segment => segment && ({
            ...segment, authoredSource: edgeSource(segment.sourceSegmentIndex)
        })),
        joins: material.rawOffset.joins.map(join => ({
            ...join,
            authoredSources: [edgeSource(join.pointIndex - 1), edgeSource(join.pointIndex)].filter(Boolean)
        }))
    };
    const boundary = material.section.material.boundary;
    const materialBoundary = boundary && {
        ...boundary, edges: boundary.edges.map(edge => ({
            ...edge, authoredSource: edgeSource(edge.sourceSegmentIndex)
        }))
    };
    const clearanceSegments = material.clearance?.segments?.map(segment => ({
        ...segment,
        nearest: segment.nearest ? { ...segment.nearest, authoredSource: edgeSource(segment.nearest.sourceSegmentIndex) } : segment.nearest
    })) ?? null;
    result.diagnostics.material = {
        status: material.status, section: stageDiagnostics,
        rawOffset, axisConnection: material.axisConnection,
        clearance: material.clearance ? { ...material.clearance, segments: clearanceSegments } : null
    };
    if (material.status === 'invalid-exterior') {
        result.material = { status: 'not-evaluated', reason: 'invalid-exterior' };
        return result;
    }
    result.material = {
        status: material.status, reason: material.section.material.reason,
        boundary: materialBoundary
    };
    if (material.status !== 'supported') return result;

    if (invalidOptions(options.classification)) {
        result.cavity = { status: 'invalid-input', reason: 'invalid-classification-options' };
        return result;
    }
    const classification = classifyOrderedCavity(material, options.classification);
    const cavityMaterialSource = index => {
        const materialEdgeIndex = classification.section.cavity.boundary?.edges?.[index]?.materialEdgeIndex;
        return Number.isInteger(materialEdgeIndex) ? materialBoundary?.edges?.[materialEdgeIndex]?.authoredSource ?? null : null;
    };
    const classificationDiagnostics = { ...classification.diagnostics };
    if (Array.isArray(classificationDiagnostics.segmentIndices)) {
        classificationDiagnostics.authoredSourceSegments = classificationDiagnostics.segmentIndices.map(cavityMaterialSource);
    }
    if (Array.isArray(classificationDiagnostics.intersections)) {
        classificationDiagnostics.intersections = classificationDiagnostics.intersections.map(intersection => ({
            ...intersection,
            authoredSources: intersection.segmentIndices?.map(cavityMaterialSource) ?? []
        }));
    }
    result.diagnostics.classification = {
        ...classificationDiagnostics, stats: classification.stats,
        surroundingSpace: classification.surroundingSpace
    };
    const cavity = classification.section.cavity;
    const cavityBoundary = cavity.boundary && {
        ...cavity.boundary, edges: cavity.boundary.edges.map((edge, index) => ({
            ...edge, authoredSource: cavityMaterialSource(index)
        }))
    };
    result.cavity = {
        status: classification.status, reason: classification.diagnostics.reason,
        ...cavity, ...(cavityBoundary ? { boundary: cavityBoundary } : {})
    };
    result.opening = { status: classification.section.opening.state, ...classification.section.opening };
    result.spill = { status: classification.section.spill.state, ...classification.section.spill };
    if (classification.status !== 'resolved') return result;

    if (invalidOptions(options.capacity)) {
        result.capacity = { status: 'invalid-input', reason: 'invalid-capacity-options', brimMl: null, usableMl: null };
        return result;
    }
    const capacity = calculateOrderedCavityCapacity(classification, options.capacity);
    result.diagnostics.capacity = { ...capacity.diagnostics, stats: capacity.stats };
    result.capacity = { status: capacity.status, ...capacity.section.capacity };
    result.fill = { status: capacity.fill.state, ...capacity.fill };
    return result;
}
