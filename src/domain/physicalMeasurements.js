import { coversMaterial, measureExtrema, profileBounds, vertexWitness } from './measurementExtrema';
import { generatedMeasurements } from './generatedMeasurements';

export const MEASUREMENT_VERSION = 1;
const finite = Number.isFinite;
const scalar = value => finite(value) ? value : null;

// Freeze only newly owned records. Raw source, options, classification and
// boundary objects never become members of the measurement snapshot.
function freeze(record) {
  if (record && typeof record === 'object' && !Object.isFrozen(record)) {
    for (const value of Object.values(record)) freeze(value);
    Object.freeze(record);
  }
  return record;
}

// Record only the scalar stage overrides. An owner pairs this evidence
// with the session, source identity and revision in its publication.
function optionEvidence(options) {
  const overrides = {};
  for (const stage of ['material', 'classification', 'capacity']) {
    const values = options?.[stage];
    if (values !== undefined) overrides[stage] = values && typeof values === 'object' && !Array.isArray(values) ?
      Object.fromEntries(Object.entries(values).map(([key, value]) => [key, scalar(value)])) : null;
  }
  return overrides;
}

function sourceFrame(profile, bounds, construction, ordered) {
  if (!bounds) return null;
  const drawing = ordered && profile.kind === 'bezier';
  const originX = ordered ? 0 : bounds.minX;
  const originY = drawing ? bounds.maxY : bounds.minY;
  const height = bounds.maxY - bounds.minY, radius = bounds.maxX - originX;
  const scaleX = construction.diameter / (2 * radius);
  const scaleY = construction.height / height;
  if (![height, radius, scaleX, scaleY].every(n => finite(n) && n > 0)) return null;
  return {
    kind: profile.kind, basis: ordered ? 'ordered-source' : 'legacy-wall',
    representation: profile.legacySamples ? 'legacy-samples' : drawing ? 'editor' : 'points',
    frame: drawing ? 'drawing-y-down' : 'source-y-up', bounds: { ...bounds },
    minYUp: drawing ? -originY : originY, height, radius, originX, originY,
    scaleX, scaleY: drawing ? -scaleY : scaleY
  };
}

const point = (x, y) => finite(x) && finite(y) ? { x, y } : null;
export function sourceToConstruction(measurements, p) {
  const s = measurements?.source;
  return s && finite(p?.x) && finite(p.y) ?
    point((p.x - s.originX) * s.scaleX, p.y === s.originY ? 0 : (p.y - s.originY) * s.scaleY) : null;
}

export function constructionToSource(measurements, p) {
  const s = measurements?.source;
  return s && finite(p?.x) && finite(p.y) ?
    point(p.x / s.scaleX + s.originX, p.y / s.scaleY + s.originY) : null;
}

export function toPhysicalElevation(measurements, y) {
  const b = measurements?.material?.standingY;
  return finite(b) && finite(y) ? scalar(y - b) : null;
}

export function toConstructionElevation(measurements, z) {
  const b = measurements?.material?.standingY;
  return finite(b) && finite(z) ? scalar(z + b) : null;
}

function unavailable(stage, reason) {
  return { available: false, stage, reason };
}

function extent(basis, contour, bounds, failure, compact) {
  if (failure) return { ...failure, basis, bounds: null, height: null, diameter: null,
    standingY: null, widestY: null, widestZ: null, support: null };
  return {
    available: true, basis, stage: null, reason: null, bounds: { ...bounds },
    height: bounds.maxY - bounds.minY, diameter: 2 * bounds.maxX,
    standingY: bounds.minY, ...measureExtrema(contour, bounds, compact)
  };
}

function validOpening(opening, spill, boundary) {
  const { radius, axisPoint, crestPoint, radialSegment } = opening.geometry ?? {};
  const closures = opening.terminalClosure?.materialEdgeIndices;
  const at = (p, x) => p?.x === x && p.y === spill.height;
  const onCrest = index => Number.isInteger(index) && boundary?.vertices[index]?.y === spill.height;
  return finite(spill.height) && opening.height === spill.height && finite(radius) && radius > 0 &&
    at(axisPoint, 0) && at(crestPoint, radius) && at(spill.crest, radius) &&
    Array.isArray(radialSegment) && radialSegment.length === 2 && at(radialSegment[0], 0) && at(radialSegment[1], radius) &&
    Array.isArray(closures) && closures.length === (boundary?.rounding ?
      boundary.rounding.last - boundary.rounding.first : 1) &&
    closures.every((index, i) => boundary?.edges[index]?.role === 'rim-closure' &&
      (!i || index === closures[i - 1] - 1)) &&
    Array.isArray(spill.crestMaterialVertexIndices) && spill.crestMaterialVertexIndices.length > 0 &&
    spill.crestMaterialVertexIndices.every(onCrest) &&
    spill.crestMaterialVertexIndices.some(i => boundary.vertices[i].x === radius);
}

function classification(result, material, compact) {
  const { cavity, opening, spill } = result;
  const b = material.standingY;
  const radius = opening.geometry?.radius;
  let failure = !material.available ? unavailable(material.stage, material.reason) : null;
  if (!failure && (cavity.status !== 'resolved' || opening.status !== 'resolved' ||
      spill.status !== 'resolved' || !validOpening(opening, spill, result.material.boundary))) {
    failure = unavailable('cavity', cavity.reason ?? 'unclassified-opening-or-spill');
  }
  const level = failure ? { ...failure, y: null, z: null } :
    { available: true, stage: null, reason: null, y: spill.height, z: spill.height - b };
  const at = p => ({ radius: p.x, y: p.y, z: p.y - b });
  const detail = !failure && !compact;
  // Within a single fixed source, 1d walks one contiguous reversed chain
  // from the axis to one crest run. Keep its identity even in compact trials.
  const wet = cavity.materialBoundaryEdgeIndices;
  const crest = spill.crestMaterialVertexIndices;
  const branch = !failure && result.construction === 'growth' ? result.branch ?? null :
    !failure && wet?.length ? [
    wet[0], wet.length, wet[wet.length - 1], crest[0], crest.length, crest[crest.length - 1]
  ].join('/') : null;
  return {
    opening: { ...level, radius: failure ? null : radius, kind: failure ? null : opening.kind,
      ...(detail && {
        axisPoint: at(opening.geometry.axisPoint), crestPoint: at(opening.geometry.crestPoint),
        radialSegment: opening.geometry.radialSegment.map(at),
        closureEdgeIndices: [...opening.terminalClosure.materialEdgeIndices]
      }) },
    spill: { ...level, branch, criterion: failure ? null : spill.criterion,
      crest: failure ? null : at(spill.crest),
      ...(detail && { crestVertexIndices: [...spill.crestMaterialVertexIndices] }) }
  };
}

export function workingMlAtFill(brimMl, fill) {
  return finite(brimMl) && brimMl >= 0 && finite(fill) && fill >= 1 && fill <= 100 ?
    brimMl * (fill / 100) : null;
}

// No target is captured in this cache. Requested Volume belongs to the
// publication or trial patch, which may change while the geometry is reused.
function measureCapacity(capacity, spill, fillLevel) {
  const failure = !spill.available ? unavailable(spill.stage, spill.reason) :
    capacity.status !== 'resolved' || !finite(capacity.brimMl) || capacity.brimMl < 0 ?
      unavailable('capacity', capacity.reason ?? 'invalid-capacity') : null;
  const brimMl = failure ? null : capacity.brimMl;
  const workingMl = workingMlAtFill(brimMl, fillLevel);
  return { ...(failure ?? { available: true, stage: null, reason: null }),
    basis: 'geometric-brim-at-spill', brimMl, fillLevel: scalar(fillLevel), workingMl,
    workingAvailable: workingMl !== null, workingReason: failure?.reason ?? (workingMl === null ? 'invalid-fill' : null) };
}

// Fill is a readout of a measured brim. Preserve the original immutable
// geometry, including any explicitly requested physical sublevel query.
export function measurementsAtFill(result, fillLevel) {
  const previous = result.physicalMeasurements;
  const generated = previous.generated;
  return freeze({
    ...previous,
    generated: generated && { ...generated, historicalWorkingMl: workingMlAtFill(generated.historicalBrimMl, fillLevel) },
    capacity: measureCapacity(result.capacity, previous.spill, fillLevel)
  });
}

// A full result keeps the supporting features. A compact trial keeps just
// their indices and measurements and has no references into the trial graph.
export function measurePhysicalGeometry(result, design, sourceBounds, options, compact = false) {
  const { interpretation, exterior, material, cavity, capacity } = result;
  const d = design?.dimensions ?? {};
  const construction = { height: scalar(d.height), diameter: scalar(d.diameter),
    thickness: scalar(d.thickness), ...(d.rimRoundness !== undefined
      ? { rimRoundness: scalar(d.rimRoundness) } : { rimRadius: scalar(d.rimRadius) }),
    ...(d.rimMode !== undefined && { rimMode: typeof d.rimMode === 'string' ? d.rimMode : null }),
    ...(d.rimAngle !== undefined && { rimAngle: scalar(d.rimAngle) }) };
  const growth = result.diagnostics?.growth;
  const contoursOnly = !!(growth && material.contours && !material.boundary);
  const ordered = interpretation === 'complete-exterior';
  const fullRadiusMm = ordered ? result.growth?.fullRimRadius : d.thickness / 2;
  const radiusMm = ordered ? material.boundary?.rounding?.radius ?? 0 :
    d.rimRadius ?? fullRadiusMm * (d.rimRoundness / 100);
  const { generated, verified } = generatedMeasurements(result, d);
  const external = ordered && exterior.status === 'valid' ? profileBounds(exterior.profile) : null;
  const exteriorFailure = external && external.minX >= 0 && finite(external.maxX * 2) &&
    finite(external.maxY - external.minY) ? null :
    unavailable('exterior', exterior.reason ?? (generated ? 'no-authored-exterior' : material.reason ?? 'invalid-exterior'));

  let failure = exteriorFailure;
  if (generated) {
    failure = verified ? null : unavailable('material', generated.reason);
    generated.historicalBrimMl = scalar(capacity.brimMl);
    generated.historicalWorkingMl = workingMlAtFill(generated.historicalBrimMl, d.fillLevel);
  } else if (!failure) {
    if (material.status !== 'supported' || contoursOnly) failure = unavailable('material', material.reason ?? material.status);
    else if (!coversMaterial(material.boundary, exterior.profile)) failure = unavailable('material', 'invalid-material-coverage');
  }
  const bounds = verified ? generated.bounds : failure ? null : profileBounds(material.boundary.vertices);
  if (!failure && (!bounds || !finite(bounds.maxY - bounds.minY) || !finite(bounds.maxX * 2))) {
    failure = unavailable('material', 'invalid-material-bounds');
  }
  const standingY = failure ? null : bounds.minY;
  const body = { points: verified ? material.profile : material.boundary?.vertices,
    edges: material.boundary?.edges, closed: true, standingY };
  const outer = { points: exterior.profile, sources: exterior.sourceEdgeProvenance, closed: false, standingY };
  const physical = extent(verified ? 'verified-default' : 'constructed-material', body, bounds, failure, compact);
  const authored = extent('authored-exterior', outer, external, exteriorFailure, compact);
  const endpoint = i => {
    if (exteriorFailure) return { ...exteriorFailure, radius: null, y: null, z: null };
    const p = outer.points[i];
    return { available: true, stage: null, reason: null, radius: p.x, y: p.y,
      z: standingY === null ? null : p.y - standingY, vertexIndex: i,
      ...(!compact && { witness: vertexWitness(outer, i) }) };
  };
  const { opening, spill } = classification(result, physical, compact);
  return freeze({
    measurementVersion: MEASUREMENT_VERSION, derivationVersion: 1, options: optionEvidence(options),
    ...(contoursOnly && { contourBounds: { ...material.bounds } }),
    interpretation, construction,
    rim: { fullRadiusMm: scalar(fullRadiusMm), radiusMm: scalar(radiusMm),
      ...(ordered && d.rimMode === 'horizontal' && { normalToWall: result.growth?.slope === 0 }) },
    units: { length: 'mm', volume: 'mL' }, frame: 'construction-y-up',
    source: !exteriorFailure || generated ? sourceFrame(design?.profile, sourceBounds, construction, ordered) : null,
    exterior: authored, first: endpoint(0), terminal: endpoint(outer.points?.length - 1),
    material: physical, generated, opening, spill, capacity: measureCapacity(capacity, spill, d.fillLevel),
    diagnostics: { exterior: exterior.status, material: contoursOnly ? 'unsupported' : material.status,
      ...(growth && { engine: growth.engine, enclosedCount: growth.enclosedCount ?? null,
        annular: !!result.diagnostics.classification?.annulus, materialReason: material.reason ?? null }),
      cavity: cavity.status,
      capacity: capacity.status, cavityReason: cavity.reason ?? null }
  });
}
