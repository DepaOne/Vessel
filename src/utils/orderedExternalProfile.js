// Complete exterior source: ordered radial x, physical y up, in millimetres.
// Editor and SVG coordinates are y down. Axis is explicit, never min(x).
import { MAX_PROFILE_SOURCE_POINTS, MAX_EDITOR_SAMPLE_WORK, editorLimitError } from './profileLimits';
export const COMPLETE_EXTERIOR = 'complete-exterior';
const EPS = 1e-8;
export function exteriorMeasurements(points) {
  let minY = Infinity, maxY = -Infinity, radius = 0;
  for (const p of points) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); radius = Math.max(radius, p.x); }
  const terminal = points.length ? points[points.length - 1] : null;
  const underside = points.length ? points[0] : null;
  return {
    absolute: { standingY: minY, maximumExteriorY: maxY, terminalEndpointY: terminal?.y ?? null },
    relative: {
      absoluteHeight: maxY - minY,
      maximumExteriorElevation: maxY - minY,
      terminalEndpointElevation: (terminal?.y ?? minY) - minY,
      undersideEndpointElevation: (underside?.y ?? minY) - minY
    },
    diameter: 2 * radius
  };
}
export function exteriorBounds(points) {
  const measurements = exteriorMeasurements(points);
  return {
    standingY: measurements.absolute.standingY,
    height: measurements.relative.absoluteHeight,
    diameter: measurements.diameter,
    undersideElevation: measurements.relative.undersideEndpointElevation
  };
}
export function normalizeExterior(points, coordinateSystem = 'physical', axisX = 0) {
  const converted = points.map(p => ({ x: p.x - axisX, y: coordinateSystem === 'svg' ? -p.y : p.y }));
  const { standingY } = exteriorBounds(converted);
  return converted.map(p => ({ x: p.x, y: p.y - standingY }));
}
export function scaleExterior(points, height, diameter) {
  const b = exteriorBounds(points);
  return points.map(p => ({ x: p.x * (diameter / b.diameter), y: (p.y - b.standingY) * (height / b.height) }));
}
const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const between = (a, b, p) => p.x >= Math.min(a.x, b.x) - EPS && p.x <= Math.max(a.x, b.x) + EPS && p.y >= Math.min(a.y, b.y) - EPS && p.y <= Math.max(a.y, b.y) + EPS;
export function segmentsIntersect(a, b, c, d) {
  if (Math.max(a.x, b.x) < Math.min(c.x, d.x) - EPS || Math.max(c.x, d.x) < Math.min(a.x, b.x) - EPS ||
    Math.max(a.y, b.y) < Math.min(c.y, d.y) - EPS || Math.max(c.y, d.y) < Math.min(a.y, b.y) - EPS) return false;
  const abC = cross(a, b, c), abD = cross(a, b, d), cdA = cross(c, d, a), cdB = cross(c, d, b);
  return (abC * abD < 0 && cdA * cdB < 0) || (Math.abs(abC) < EPS && between(a, b, c)) ||
    (Math.abs(abD) < EPS && between(a, b, d)) || (Math.abs(cdA) < EPS && between(c, d, a)) || (Math.abs(cdB) < EPS && between(c, d, b));
}
// Uniform spatial bins avoid an all-pairs intersection scan on every drag.
export function findIntersection(points) {
  // A y-monotonic path cannot intersect itself except by retracing a horizontal
  // run. This is an acceleration, not a restriction: returning paths use bins.
  let increasing = true, decreasing = true;
  for (let i = 1; i < points.length; i++) {
    increasing = increasing && points[i].y >= points[i - 1].y;
    decreasing = decreasing && points[i].y <= points[i - 1].y;
    if (i > 1) {
      const a = points[i - 2], b = points[i - 1], c = points[i];
      if (Math.abs(cross(a, b, c)) < EPS && (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return [i - 2, i - 1];
    }
  }
  if (increasing || decreasing) return null;
  const b = exteriorBounds(points), bins = new Map();
  const cell = Math.max(b.height, b.diameter / 2, EPS) / Math.max(1, Math.ceil(Math.sqrt(points.length)));
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i], z = points[i + 1], checked = new Set();
    const x0 = Math.floor(Math.min(a.x, z.x) / cell), x1 = Math.floor(Math.max(a.x, z.x) / cell);
    const y0 = Math.floor((Math.min(a.y, z.y) - b.standingY) / cell), y1 = Math.floor((Math.max(a.y, z.y) - b.standingY) / cell);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
      const key = `${x},${y}`, entries = bins.get(key) || [];
      for (const j of entries) {
        if (j === i - 1 || checked.has(j)) continue;
        checked.add(j);
        if (segmentsIntersect(a, z, points[j], points[j + 1])) return [j, i];
      }
      entries.push(i); bins.set(key, entries);
    }
  }
  return null;
}
export function validateExterior(points) {
  const bad = (reason, segmentIndices = []) => ({ valid: false, reason, segmentIndices });
  if (!Array.isArray(points) || points.length < 3) return bad('insufficient_geometry');
  if (points.length > MAX_EDITOR_SAMPLE_WORK) return bad('profile_limit');
  if (points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) return bad('non_finite');
  if (Math.abs(points[0].x) > EPS) return bad('underside_endpoint_off_axis', [0]);
  for (let i = 0; i < points.length; i++) {
    if (points[i].x < 0 || (i > 0 && points[i].x === 0)) return bad('axis_crossing', [Math.max(0, i - 1)]);
    if (i && Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y) < EPS) return bad('degenerate_segment', [i - 1]);
    if (i > 1 && Math.abs(cross(points[i - 2], points[i - 1], points[i])) < EPS) {
      const a = points[i - 2], p = points[i - 1], c = points[i];
      if ((p.x - a.x) * (c.x - p.x) + (p.y - a.y) * (c.y - p.y) < 0) return bad('overlapping_segments', [i - 2, i - 1]);
    }
  }
  const bounds = exteriorBounds(points);
  if (!Number.isFinite(bounds.height) || !Number.isFinite(bounds.diameter)) return bad('non_finite_bounds');
  if (bounds.height < EPS || bounds.diameter < EPS) return bad('degenerate_bounds');
  const intersection = findIntersection(points);
  if (intersection) return bad('self_intersection', intersection);
  return { valid: true, ...bounds };
}
// Derivative roots explicitly include extrema; adaptive flatness controls accuracy.
function roots(a, b, c, d) {
  const A = -a + 3 * b - 3 * c + d, B = 2 * (a - 2 * b + c), C = b - a;
  if (Math.abs(A) < 1e-12) return Math.abs(B) < 1e-12 ? [] : [-C / B];
  const disc = B * B - 4 * A * C;
  return disc < 0 ? [] : [(-B + Math.sqrt(disc)) / (2 * A), (-B - Math.sqrt(disc)) / (2 * A)];
}
function sampleEditorGeometry(anchors, sourceSegments, includeProvenance) {
  if (!Array.isArray(anchors) || anchors.length < 2 || anchors.length > MAX_PROFILE_SOURCE_POINTS || editorLimitError(anchors)) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const anchor of anchors) for (const p of [anchor, anchor.c1, anchor.c2].filter(Boolean)) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
  }
  const tolerance = Math.max(1e-10, Math.max(maxX - minX, maxY - minY) * 1e-5);
  const points = [], edgeProvenance = includeProvenance ? [] : null;
  const emit = (p, provenance = null) => {
    if (points.length >= MAX_EDITOR_SAMPLE_WORK) throw new Error('profile_limit');
    if (points.length && includeProvenance) edgeProvenance.push(provenance);
    points.push(p);
  };
  const provenance = (segmentIndex, t0, t1) => {
    if (!includeProvenance) return null;
    const from = anchors[segmentIndex], to = anchors[segmentIndex + 1];
    const segment = Array.isArray(sourceSegments) ? sourceSegments[segmentIndex] : null;
    const matching = segment && (!from.id || segment.from === from.id) && (!to.id || segment.to === to.id);
    return {
      sourceSegmentIndex: segmentIndex, sourceSegmentId: matching ? segment.id : null,
      fromAnchorId: from.id ?? null, toAnchorId: to.id ?? null, t0, t1
    };
  };
  try {
    emit({ x: anchors[0].x, y: anchors[0].y });
    for (let i = 1; i < anchors.length; i++) {
      const a = anchors[i - 1], d = anchors[i], b = a.c2, c = d.c1;
      if (!b || !c) { emit({ x: d.x, y: d.y }, provenance(i - 1, 0, 1)); continue; }
      if ([a, b, c, d].some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y))) return null;
      const at = t => ({ x: (1 - t) ** 3 * a.x + 3 * (1 - t) ** 2 * t * b.x + 3 * (1 - t) * t * t * c.x + t ** 3 * d.x, y: (1 - t) ** 3 * a.y + 3 * (1 - t) ** 2 * t * b.y + 3 * (1 - t) * t * t * c.y + t ** 3 * d.y });
      const breaks = [0, ...roots(a.x, b.x, c.x, d.x), ...roots(a.y, b.y, c.y, d.y), 1].filter(t => t >= 0 && t <= 1).sort((x, y) => x - y).filter((t, j, arr) => !j || t - arr[j - 1] > 1e-10);
      const flatten = (s, t, depth = 0) => {
        const p = at(s), q = at(t);
        const derivative = u => ({ x: 3 * ((1 - u) ** 2 * (b.x - a.x) + 2 * (1 - u) * u * (c.x - b.x) + u * u * (d.x - c.x)), y: 3 * ((1 - u) ** 2 * (b.y - a.y) + 2 * (1 - u) * u * (c.y - b.y) + u * u * (d.y - c.y)) });
        const ds = derivative(s), dt = derivative(t), span = (t - s) / 3;
        const controls = [{ x: p.x + ds.x * span, y: p.y + ds.y * span }, { x: q.x - dt.x * span, y: q.y - dt.y * span }];
        const dx = q.x - p.x, dy = q.y - p.y, lengthSquared = dx * dx + dy * dy;
        const distance = r => {
          const u = lengthSquared ? Math.max(0, Math.min(1, ((r.x - p.x) * dx + (r.y - p.y) * dy) / lengthSquared)) : 0;
          return Math.hypot(r.x - p.x - u * dx, r.y - p.y - u * dy);
        };
        if (Math.max(...controls.map(distance)) <= tolerance) emit(q, provenance(i - 1, s, t));
        else { if (depth >= 24) throw new Error('sampling_limit'); flatten(s, (s + t) / 2, depth + 1); flatten((s + t) / 2, t, depth + 1); }
      };
      for (let j = 1; j < breaks.length; j++) flatten(breaks[j - 1], breaks[j]);
    }
    return includeProvenance ? { points, edgeProvenance } : points;
  } catch { return null; }
}
export function sampleOrderedEditorGeometry(anchors, sourceSegments = []) {
  return sampleEditorGeometry(anchors, sourceSegments, true);
}
export function sampleOrderedEditorPoints(anchors) {
  return sampleEditorGeometry(anchors, [], false);
}

export function inspectExteriorEditor(anchors) {
  const raw = sampleOrderedEditorPoints(anchors);
  if (!raw) return { points: null, validation: { valid: false, reason: 'sampling_limit_or_malformed_curve', segmentIndices: [] } };
  const physical = normalizeExterior(raw, 'svg');
  const validation = validateExterior(physical);
  return { points: validation.valid ? physical : null, validation };
}
export function sampleExteriorEditor(anchors) {
  return inspectExteriorEditor(anchors).points;
}
