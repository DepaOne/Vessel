import { analyzeOrderedContourIntersections } from './orderedContourIntersections';

const MAX_EDGES = 10000;
const copy = p => ({ x: p.x, y: p.y });
const same = (a, b) => a.x === b.x && a.y === b.y;
function area(points) {
  const o = points[0];
  let sum = 0, correction = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i], b = points[i + 1];
    const term = (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    const adjusted = term - correction, next = sum + adjusted;
    correction = (next - sum) - adjusted; sum = next;
  }
  return sum / 2;
}

/** Stage 2C.1D.1d: geometric upright basin classification for a validated 1c
 * material ring. Never calls an exterior/offset constructor. Geometry is mm/y-up.
 *
 * For ONE simple material component attached to the axis along ONE interval,
 * the free axis above that interval is accessible from above. A material path
 * from the axis to its highest crest blocks escape to unbounded exterior below
 * that crest. At the crest liquid can escape over it. This planar argument uses
 * rotational symmetry (no azimuthal notch), not an assumption about endpoint y.
 *
 * Trace the cavity-facing boundary backwards from the upper axis attachment to
 * the first crest, and close to the axis at that level. Verify a unique crest
 * run, unobstructed opening, simple positive-area basin. Multiple competing
 * crest runs, near-level ambiguity and disconnected material are unresolved.
 *
 * Opening means the basin aperture AT SPILL, not necessarily a neck/throat or
 * the terminal rim endpoint. Hydrostatic geometry only: no capillarity, trapped
 * air, filling history, sublevel connectivity, volume integration or rendering.
 * Exterior/material objects remain shared read-only, including on failure.
 */
export function classifyOrderedCavity(input, options = {}) {
  const original = input?.section;
  const section = { ...original,
    cavity: { state: 'unavailable', profile: [], boundary: null, capacityAvailable: false },
    capacity: { state: 'unavailable', brimMl: null, usableMl: null, reason: 'Volume integration is deferred to 1e.' },
    opening: { state: 'unavailable', height: null, geometry: null },
    spill: { state: 'unavailable', height: null }
  };
  const result = { status: 'invalid-input', section, surroundingSpace: { state: 'unavailable' },
    diagnostics: { reason: null }, stats: { boundaryEdges: 0, topologyPairVisits: 0 } };
  const stop = (status, reason, details = {}) => {
    result.status = status; result.diagnostics = { reason, ...details };
    section.cavity = { ...section.cavity, state: status, reason };
    section.opening = { ...section.opening, state: 'unavailable', reason };
    section.spill = { ...section.spill, state: 'unavailable', reason };
    return result;
  };
  const tolerance = options?.lengthTolerance ?? 1e-8;
  const maxEdges = options?.maxBoundaryEdges ?? MAX_EDGES;
  const maxPairVisits = options?.maxPairVisits ?? 1000000;
  if (!original || !Number.isFinite(tolerance) || tolerance <= 0 ||
      !Number.isSafeInteger(maxEdges) || maxEdges < 4 || maxEdges > MAX_EDGES ||
      !Number.isSafeInteger(maxPairVisits) || maxPairVisits < 1 || maxPairVisits > 1000000) return stop('invalid-input', 'invalid-request');
  if (input.status !== 'supported' || original.material?.state !== 'supported') return stop('unsupported', 'validated-material-required');
  const boundary = original.material.boundary;
  if (!boundary || boundary.closed !== true || boundary.orientation !== 'counterclockwise' || boundary.units !== 'mm') return stop('unsupported', 'unsupported-material-contract');
  if (boundary.rings && boundary.rings.length !== 1) return stop('unsupported', 'multiple-material-rings');
  const { vertices, edges } = boundary;
  if (!Array.isArray(vertices) || !Array.isArray(edges) || vertices.length < 4 || edges.length !== vertices.length) return stop('invalid-input', 'invalid-boundary-connectivity');
  if (edges.length > maxEdges) return stop('incomplete', 'boundary-budget-exceeded');
  result.stats.boundaryEdges = edges.length;
  let height = -Infinity, coordinateScale = 0, axisEdge = -1, axisCount = 0;
  for (let i = 0; i < vertices.length; i++) {
    const p = vertices[i], e = edges[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 ||
        !e || e.from !== i || e.to !== (i + 1) % vertices.length) return stop('invalid-input', 'invalid-boundary-connectivity');
    if (e.role === 'axis-closure') { axisCount++; axisEdge = i; }
    coordinateScale = Math.max(coordinateScale, Math.abs(p.x), Math.abs(p.y));
    height = Math.max(height, p.y);
  }
  if (coordinateScale > 1e100 || 64 * Number.EPSILON * coordinateScale > tolerance) return stop('incomplete', 'coordinate-resolution-exceeds-tolerance');
  if (axisCount !== 1) return stop('unsupported', 'multiple-or-missing-axis-attachments');
  const floor = vertices[edges[axisEdge].from], underside = vertices[edges[axisEdge].to];
  if (floor.x !== 0 || underside.x !== 0 || floor.y <= underside.y) return stop('unsupported', 'unsupported-axis-attachment');
  for (let i = 0; i < vertices.length; i++) {
    if (i !== edges[axisEdge].from && i !== edges[axisEdge].to && vertices[i].x <= tolerance) return stop('ambiguous', 'additional-axis-contact');
  }
  if (height - floor.y <= tolerance) return stop('unsupported', 'no-positive-axis-accessible-basin');

  // Follow existing connectivity; do not reconstruct a profile from source data
  // or assume a permanent relationship between a rim treatment and spill height.
  const wall = [copy(floor)], wallEdges = [], rimEdges = [];
  let cursor = edges[axisEdge].from, phase = 0;
  const roleOrder = ['interior', 'rim-closure', 'exterior'];
  const counts = [0, 0, 0];
  for (let step = 0; step < edges.length - 1; step++) {
    const index = (cursor + edges.length - 1) % edges.length, edge = edges[index];
    const nextPhase = roleOrder.indexOf(edge.role);
    if (nextPhase < phase || nextPhase > phase + 1 || nextPhase < 0) return stop('unsupported', 'unsupported-boundary-role-layout');
    phase = nextPhase; counts[phase]++;
    wall.push(copy(vertices[edge.from])); wallEdges.push(index);
    if (edge.role === 'rim-closure') rimEdges.push(index);
    cursor = edge.from;
  }
  if (counts.some(n => n === 0)) return stop('unsupported', 'unsupported-boundary-role-layout');
  // An almost horizontal fillet puts its cap tangent just below its
  // exact vertical extremum. It belongs to that same continuous crest,
  // provided the incident rim segment runs directly to the extremum.
  const adjacentRimCrest = i => {
    const f = boundary.rounding;
    if (!f || i <= 0 || i >= wall.length - 1) return false;
    const vertex = edges[wallEdges[i - 1]].from;
    return (vertex === f.outerCap || vertex === f.innerCap) &&
      (wall[i - 1].y === height || wall[i + 1].y === height);
  };
  let crestIndex = -1, runs = 0, onCrest = false;
  for (let i = 0; i < wall.length; i++) {
    const atCrest = wall[i].y === height;
    if (!atCrest && height - wall[i].y <= tolerance && !adjacentRimCrest(i)) return stop('ambiguous', 'near-level-crest');
    if (atCrest && !onCrest) { runs++; if (crestIndex < 0) crestIndex = i; }
    onCrest = atCrest;
  }
  if (runs !== 1) return stop('ambiguous', 'multiple-spill-crest-runs', { crestRuns: runs });
  const crest = wall[crestIndex];
  if (crest.x <= tolerance) return stop('unsupported', 'closed-or-unresolved-opening');
  if (wall.some(p => p.y === height && p.x < crest.x - tolerance)) return stop('ambiguous', 'opening-occluded-by-crest');
  const wet = wall.slice(0, crestIndex + 1), axisTop = { x: 0, y: height };
  const profile = [...wet, axisTop];
  const topology = analyzeOrderedContourIntersections([...profile, copy(profile[0])], { maxPairVisits });
  result.stats.topologyPairVisits = topology.stats.pairVisits;
  if (!topology.complete) return stop('incomplete', 'cavity-topology-analysis-incomplete', { analysis: topology });
  const intersections = topology.intersections.filter(r => !(r.classification === 'endpoint-contact' &&
    r.segmentIndices[0] === 0 && r.segmentIndices[1] === profile.length - 1 && same(r.point, profile[0])));
  // The adjacent inclined face can approach the spill disc to within the
  // same tolerance. Both ends must be strictly below it, ascending to the
  // tangent. No intersection, degeneracy or remote proximity is exempt.
  const proximities = topology.proximities.filter(({ segmentIndices: [i, j] }) => !(
    j === crestIndex && i === j - 2 && adjacentRimCrest(i + 1) &&
    wall[i].y < wall[i + 1].y && wall[i + 1].y < height));
  if (intersections.length || topology.degenerates.length || proximities.length) return stop('ambiguous', 'non-simple-or-unresolved-basin', { intersections, degenerates: topology.degenerates, proximities });
  const signedArea = area(profile);
  let span = 1;
  for (const p of profile) span = Math.max(span, p.x, Math.abs(p.y - floor.y));
  if (!Number.isFinite(signedArea) || signedArea <= tolerance * span) return stop('unsupported', 'non-positive-or-unresolved-basin-area');
  const wetEdges = wallEdges.slice(0, crestIndex), wetSet = new Set(wetEdges);
  const cavityEdges = profile.map((_, i) => ({ from: i, to: (i + 1) % profile.length,
    role: i < wetEdges.length ? 'material-interface' : i === wetEdges.length ? 'spill-opening' : 'symmetry-axis',
    materialEdgeIndex: i < wetEdges.length ? wetEdges[i] : null,
    materialDirection: i < wetEdges.length ? 'reverse' : null }));
  const descending = wet.some((p, i) => i > 0 && p.y < wet[i - 1].y - tolerance);
  section.cavity = { state: 'supported', profile, capacityAvailable: false, accessibleFromAbove: true,
    interpretation: 'axis-connected geometric basin at incipient spill',
    boundary: { closed: true, orientation: 'counterclockwise', units: 'mm', vertices: profile, edges: cavityEdges, signedArea },
    materialBoundaryEdgeIndices: wetEdges, nonMonotonicBoundary: descending,
    fillConnectivity: 'not-classified', airTrapping: 'not-modelled' };
  section.opening = { state: 'resolved', kind: 'basin-opening-at-spill', height,
    geometry: { type: 'axisymmetric-disc', radius: crest.x, axisPoint: copy(axisTop), crestPoint: copy(crest), radialSegment: [copy(axisTop), copy(crest)] },
    terminalClosure: { materialEdgeIndices: rimEdges, points: rimEdges.map(i => ({ from: copy(vertices[edges[i].from]), to: copy(vertices[edges[i].to]) })) } };
  const standingY = original.exterior?.measurements?.absolute?.standingY;
  section.spill = { state: 'resolved', height, heightAboveStanding: Number.isFinite(standingY) ? height - standingY : null,
    criterion: 'gravity escape to unbounded exterior for one axis-attached material component',
    crest: copy(crest), crestMaterialVertexIndices: vertices.flatMap((p, i) => p.y === height ? [i] : []) };
  result.surroundingSpace = { state: 'resolved', kind: 'unbounded-external-space',
    materialBoundaryEdgeIndices: edges.flatMap((e, i) => i !== axisEdge && !wetSet.has(i) ? [i] : []),
    excludedRegions: ['material', 'classified-spill-basin'] };
  result.status = 'resolved';
  result.diagnostics = { reason: null, tolerance, assumptions: ['upright', 'rotational-symmetry', 'hydrostatic-geometric-basin', 'no-capillarity-or-trapped-air-model'],
    deferred: ['sublevel-connectivity', 'volume', 'fill-history'] };
  return result;
}
