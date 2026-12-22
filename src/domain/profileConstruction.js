import { sampleOrderedEditorPoints } from '../utils/orderedExternalProfile';

// Construction references use editor coordinates (y down). The frozen drawing
// datum is supplied by the editor, independently of the current profile bounds.
export function createConstruction() {
  return {
    width: 80, height: 100, columns: 8, rows: 5, subdivisions: 2,
    visible: false, guides: [],
    snap: { grid: false, axis: false, baseline: false, anchors: false,
      horizontal: false, vertical: false, guides: false }
  };
}

const size = { min: 0.001, max: 100000 };
const count = { min: 1, max: 200, integer: true };
export const gridLimits = {
  width: size, height: size, columns: count, rows: count,
  subdivisions: { ...count, max: 20 }
};

const defaults = createConstruction();
const positioned = { ...defaults, baseline: 0 };
const exactFields = (object, template) => !!object && typeof object === 'object' &&
  !Array.isArray(object) && Object.keys(object).length === Object.keys(template).length &&
  Object.keys(template).every(key => Object.prototype.hasOwnProperty.call(object, key));

export function validConstruction(c) {
  if (!exactFields(c, defaults) && !(exactFields(c, positioned) && Number.isFinite(c.baseline))) return false;
  if (typeof c.visible !== 'boolean' || !exactFields(c.snap, defaults.snap) ||
    Object.values(c.snap).some(value => typeof value !== 'boolean') || !Array.isArray(c.guides)) return false;
  for (const [key, { min, max, integer }] of Object.entries(gridLimits)) {
    if (!Number.isFinite(c[key]) || c[key] < min || c[key] > max ||
      (integer && !Number.isInteger(c[key]))) return false;
  }
  const ids = new Set();
  for (const guide of c.guides) {
    if (!exactFields(guide, { id: '', axis: '', value: 0 }) ||
        typeof guide.id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(guide.id) || ids.has(guide.id) ||
        !['x', 'y'].includes(guide.axis) || !Number.isFinite(guide.value)) return false;
    ids.add(guide.id);
  }
  return true;
}

// Store the lower edge as an elevation above drawing zero. The editor's SVG
// origin can move on re-entry after a resize. Earlier grids sit at zero.
export const gridBottom = (c, datum) => datum - (c.baseline ?? 0);

export function fitConstruction(c, anchors, datum) {
  // Ordered sampling includes the derivative roots of both cubic coordinates.
  // Use the authored frame, before standing-plane normalisation or compensation.
  const points = sampleOrderedEditorPoints(anchors);
  if (!points) return null;
  let radius = 0, top = Infinity, bottom = -Infinity;
  for (const { x, y } of points) {
    radius = Math.max(radius, Math.abs(x));
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const fitted = { ...c, width: 2 * radius, height: bottom - top, baseline: datum - bottom, visible: true };
  return validConstruction(fitted) ? fitted : null;
}

export function initialConstruction(anchors, datum) {
  const fitted = fitConstruction(createConstruction(), anchors, datum);
  return fitted ? { ...fitted, visible: false } : createConstruction();
}

// Render and snap from the same finite lattice. Derive every line directly
// from its index to avoid accumulating roundoff across the drawing.
export function gridAxes(c, datum) {
  const nx = c.columns * c.subdivisions, ny = c.rows * c.subdivisions;
  const bottom = gridBottom(c, datum);
  return {
    x: { count: nx, at: i => (i - nx / 2) * c.width / nx },
    y: { count: ny, at: i => bottom - i * c.height / ny }
  };
}

// All distances are measured in CSS pixels. A retained target gets a small
// head start around a midpoint, and a wider release band at the outer edge.
const acquire = 6, hold = 2;
const scoreFor = (distance, sticky) => sticky ? Math.max(distance - hold, distance / 2) : distance;

export function snapPoint({ point, anchors = [], exclude, construction: c, datum, units, previous, axis }) {
  const enabled = c.snap;
  const best = { x: Infinity, y: Infinity };
  const result = { point: { x: point.x, y: point.y } };
  function offer(key, value, kind) {
    if (axis && axis !== key) return;
    const sticky = previous?.[key]?.kind === kind && previous[key].value === value;
    const score = scoreFor(Math.abs(point[key] - value) / units, sticky);
    if (score <= acquire && score < best[key]) {
      best[key] = score;
      result.point[key] = value;
      result[key] = { kind, value };
    }
  }

  if (enabled.axis) offer('x', 0, 'axis');
  if (enabled.baseline) offer('y', datum, 'baseline');
  if (enabled.guides) {
    for (const guide of c.guides) offer(guide.axis, guide.value, 'guides');
  }
  if (enabled.horizontal || enabled.vertical || enabled.anchors) {
    let nearest = null, distance = Infinity;
    for (let i = 0; i < anchors.length; i++) {
      if (exclude?.has(i)) continue;
      const a = anchors[i];
      if (enabled.horizontal) offer('y', a.y, 'horizontal');
      if (enabled.vertical) offer('x', a.x, 'vertical');
      // Point snapping is atomic. A constraint cannot silently turn it into
      // horizontal or vertical alignment when those options are switched off.
      if (!enabled.anchors || (axis === 'x' && a.y !== point.y) || (axis === 'y' && a.x !== point.x)) continue;
      const sticky = previous?.x?.kind === 'anchors' && previous.x.value === a.x && previous.y?.value === a.y;
      const score = scoreFor(Math.hypot(a.x - point.x, a.y - point.y) / units, sticky);
      if (score <= acquire && score < distance) {
        distance = score;
        nearest = a;
      }
    }
    if (nearest) return {
      point: { x: nearest.x, y: nearest.y },
      x: { value: nearest.x, kind: 'anchors' }, y: { value: nearest.y, kind: 'anchors' }
    };
  }
  const bottom = gridBottom(c, datum);
  if (enabled.grid && Math.abs(point.x) <= c.width / 2 + (acquire + hold) * units &&
    point.y >= bottom - c.height - (acquire + hold) * units && point.y <= bottom + (acquire + hold) * units) {
    const axes = gridAxes(c, datum);
    for (const key of ['x', 'y']) {
      const { count, at } = axes[key];
      const index = Math.round((point[key] - at(0)) / (at(count) - at(0)) * count);
      const closest = Math.min(count, Math.max(0, index));
      offer(key, at(closest), 'grid');
      if (previous?.[key]?.kind === 'grid') {
        // Consider the previous line only if it still belongs to this grid.
        if (closest > 0) offer(key, at(closest - 1), 'grid');
        if (closest < count) offer(key, at(closest + 1), 'grid');
      }
    }
  }
  return result;
}
