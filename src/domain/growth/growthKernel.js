// Adapted from the directed growth study. Only authored edges and turns
// contribute growth. The physical rim is finished before routing the mask.
import { TOL, assert, check, add, sub, mul, cross, dot, length, ccw, contours, edgesOf } from './growthPlane';
import { terminate } from './rimConstruction';
import { constructionMask, diagnosticRegion } from './growthEnvelope';

const COVER_TOL = TOL / Math.SQRT2;
const AREA_TOL = 1e-8;

// Use supporting tangents. A short chord at either end
// avoids a spurious flat at a smooth pole or two touching circular joins.
// Its radial deficit is bounded by 4e-9 mm, tested again on the merged ring.
function tangentFan(center, thickness, before, after, turn) {
  const start = add(center, mul(before, thickness));
  const end = add(center, mul(after, thickness));
  const angle = Math.atan2(before[1], before[0]);
  const inset = Math.min(-turn / 2, Math.sqrt(32e-9 / thickness));
  const span = -turn - 2 * inset;
  const steps = Math.max(1, Math.ceil(span / (2 * Math.acos(thickness / (thickness + 0.0001)))));
  check(steps <= 4096, 'Boolean result', 'Corner subdivision budget exceeded');
  const point = (a, r) => add(center, [r * Math.cos(a), r * Math.sin(a)]);
  const delta = span / steps;
  const radius = thickness / Math.cos(delta / 2);
  const arc = [start, point(angle - inset, thickness)];
  if (span > 0) {
    for (let j = 0; j < steps; j++) arc.push(point(angle - inset - (j + 0.5) * delta, radius));
    arc.push(point(angle + turn + inset, thickness));
  }
  arc.push(end);
  return { arc, error: Math.max(radius - thickness, thickness * (1 - Math.cos(inset / 2))) };
}

function makePatches(source, thickness, first) {
  const result = [], segments = [], groups = [];
  let maxSagitta = 0, fanPoints = 0;
  for (let i = 0; i < source.length - 1; i++) {
    const a = source[i], b = source[i + 1], v = sub(b, a), l = length(v);
    const normal = [-v[1] / l, v[0] / l];
    segments.push({ vector: v, normal });
    groups.push([result.length]);
    const start = add(a, mul(normal, thickness));
    const pole = first && first[0] > 0 && first[1] === 0;
    // A descending first strip otherwise leaves only a single point on
    // the axis. Use the reference's first offset line, never an envelope.
    if (i === 0 && start[0] > 0 && !pole) {
      check(v[0] / l > 1e-8, 'exterior', 'Axis start nearly vertical');
      start[0] = 0;
      start[1] = a[1] + thickness * l / v[0];
    }
    result.push(ccw([a, b, add(b, mul(normal, thickness)), start]));
  }
  // On a smooth pole, the first sampled chord can face slightly away from
  // the axis. Complete the sector between the two authored/chord normals.
  const pole = first && first[0] > 0 && first[1] === 0;
  for (let i = pole ? 0 : 1; i < source.length - 1; i++) {
    const before = i ? segments[i - 1] : { vector: first, normal: [0, 1] };
    const after = segments[i];
    const turn = Math.atan2(cross(before.vector, after.vector), dot(before.vector, after.vector));
    if (Math.abs(turn) < 1e-10) continue;
    if (turn < 0) {
      const { arc, error } = tangentFan(source[i], thickness, before.normal, after.normal, turn);
      fanPoints += arc.length;
      check(fanPoints <= 120000, 'Boolean result', 'Combined corner budget exceeded');
      maxSagitta = Math.max(maxSagitta, error);
      groups[i].push(result.length);
      result.push(ccw([source[i], ...arc]));
    }
  }
  return { patches: result, groups, maxSagitta };
}

function coverageOnSegment(a, b, edges) {
  const v = sub(b, a), l = length(v), l2 = l * l, intervals = [];
  const x0 = Math.min(a[0], b[0]) - COVER_TOL, x1 = Math.max(a[0], b[0]) + COVER_TOL;
  const y0 = Math.min(a[1], b[1]) - COVER_TOL, y1 = Math.max(a[1], b[1]) + COVER_TOL;
  for (const [p, q] of edges) {
    if (Math.max(p[0], q[0]) < x0 || Math.min(p[0], q[0]) > x1 ||
        Math.max(p[1], q[1]) < y0 || Math.min(p[1], q[1]) > y1) continue;
    if (Math.abs(cross(v, sub(p, a))) > COVER_TOL * l || Math.abs(cross(v, sub(q, a))) > COVER_TOL * l) continue;
    const t0 = dot(sub(p, a), v) / l2, t1 = dot(sub(q, a), v) / l2;
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
    if (hi > lo) intervals.push([lo, hi]);
  }
  intervals.sort((x, y) => x[0] - y[0]);
  let cursor = 0;
  const missing = [];
  for (const [lo, hi] of intervals) {
    if (lo > cursor + COVER_TOL / l) missing.push([cursor, lo]);
    cursor = Math.max(cursor, hi);
  }
  if (cursor < 1 - COVER_TOL / l) missing.push([cursor, 1]);
  return missing.map(([lo, hi]) => ({ a: add(a, mul(v, lo)), b: add(a, mul(v, hi)), length: (hi - lo) * l }));
}

export function exteriorCoverage(source, boundaries) {
  const edges = edgesOf(boundaries);
  // The common dense case retains most original edges verbatim. Exact
  // directed matches are sufficient. All other cases (including splits)
  // still require the original full interval-union test.
  const exact = new Map();
  if (source.length > 64) for (const edge of edges) exact.set(edge[0][0] + '/' + edge[0][1], edge[1]);
  const missing = source.slice(1).flatMap((b, i) => {
    const a = source[i];
    const end = exact.size && exact.get(a[0] + '/' + a[1]);
    if (end && end[0] === b[0] && end[1] === b[1]) return [];
    return coverageOnSegment(a, b, edges).map(item => ({ ...item, segment: i }));
  });
  return { missing, missingLengthMm: missing.reduce((sum, item) => sum + item.length, 0), covered: missing.length === 0 };
}

// The region above a provisional opening is deliberately not classified.
// Only positive-length contact with its horizontal edge counts as an exit.
function classifyParts(cavity, cap, openingEnd) {
  const parts = cavity.decompose();
  try {
    return parts.map(part => {
      const polygons = contours(part);
      const width = length(sub(openingEnd, cap));
      const gaps = width > TOL ? coverageOnSegment(cap, openingEnd, edgesOf(polygons)) : [];
      const contact = Math.max(0, width - gaps.reduce((sum, item) => sum + item.length, 0));
      return { polygons, open: contact > TOL, contact };
    });
  } finally {
    for (const part of parts) part.delete();
  }
}

function checkContours(polygons) {
  for (const polygon of polygons) {
    assert(polygon.length >= 3 && polygon.every(([x, y]) =>
      x >= 0 && Number.isFinite(x) && Number.isFinite(y)), 'Invalid section coordinates');
  }
}

function provisionalParts(CrossSection, source, cap, material, polygons) {
  const region = diagnosticRegion(source, cap, polygons);
  if (!region) return null;
  let diagnostic, cavity;
  try {
    diagnostic = new CrossSection([region.poly]);
    cavity = diagnostic.subtract(material);
    const parts = classifyParts(cavity, cap, region.axis);
    for (const part of parts) checkContours(part.polygons);
    return parts;
  } finally {
    cavity?.delete();
    diagnostic?.delete();
  }
}

export function growSection(CrossSection, source, thickness, rim = {}, authored = {}) {
  check(source.every((p, i) => !i || length(sub(p, source[i - 1])) > TOL), 'exterior', 'Degenerate exterior segment');
  check(Number.isFinite(thickness) && thickness > 0, 'Boolean result', 'Invalid growth thickness');
  const { patches, groups, maxSagitta } = makePatches(source, thickness, authored.first);
  const { cap, capClippedAtAxis, tangent, terminalStart } = terminate(source, thickness, rim, authored, patches, groups);
  let raw, envelope, material;
  try {
    raw = new CrossSection(patches);
    const candidate = contours(raw);
    const end = source.at(-1);
    check(!coverageOnSegment(end, cap, edgesOf(candidate)).length,
      'terminal cap', 'Face collides with another material region');
    const { poly, route } = constructionMask(source, cap, candidate, thickness);
    envelope = new CrossSection([poly]);
    material = raw.intersect(envelope);
    const polygons = contours(material);
    checkContours(polygons);
    assert(material.area() > AREA_TOL && polygons.length > 0, 'Empty material section');
    const coverage = exteriorCoverage(source, polygons);
    if (!coverage.covered) {
      return { failure: 'Growth loses exterior segment ' + (coverage.missing[0].segment + 1), coverage };
    }
    const pieces = material.decompose();
    for (const piece of pieces) piece.delete();
    assert(pieces.length === 1, 'Material has disconnected components');
    assert(!coverageOnSegment(end, cap, edgesOf(polygons)).length, 'Physical rim face lost during merging');
    let parts = null, probeError;
    try {
      parts = provisionalParts(CrossSection, source, cap, material, polygons);
    } catch (error) {
      // A diagnostic failure cannot take a verified material section away.
      probeError = error.message || 'Opening probe unavailable';
    }
    const closure = [...poly.slice(source.length), source[0]];
    return { polygons, parts, patches, groups, probeError, coverage, cap, capClippedAtAxis,
      maxSagitta, route, closure, tangent, terminalStart };
  } finally {
    material?.delete();
    envelope?.delete();
    raw?.delete();
  }
}
