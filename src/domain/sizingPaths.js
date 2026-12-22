import { searchScalar, RELATIVE_PRECISION } from './capacitySearch';
import { internalTolerance, lengthTolerance, storable, unsupported } from './sizingVerification';
import { directPair, reducedSizing } from './reducedSizing';

// Recompute the difference between physical and construction extents after
// every change of support. Correct only requested axes, leaving a free
// construction dimension untouched during Volume compensation.
function correctSize(c, trial, { height, diameter } = c) {
  let previous = Infinity;
  for (let i = 0; i < 24; i++) {
    const size = { height, diameter };
    const { m, reason } = trial(size);
    if (reason) return { reason, m };
    const dh = c.height == null ? 0 : c.height - m.material.height;
    const dd = c.diameter == null ? 0 : c.diameter - m.material.diameter;
    const error = Math.max(Math.abs(dh) / internalTolerance(c.height ?? height),
      Math.abs(dd) / internalTolerance(c.diameter ?? diameter));
    if (error <= 1) return { size, m };
    if (!(error < previous)) return { reason: 'stalled' };
    previous = error;
    height += dh;
    diameter += dd;
  }
  return { reason: 'iteration-limit' };
}

function scalar(path, c, trial, axis = null, fixed = null) {
  const target = axis ? c[axis] : c.brimMl;
  const tolerance = axis ? internalTolerance(target) : target * RELATIVE_PRECISION / 2;
  const corrected = path.correct ? new Map() : null;
  const evaluate = x => {
    const seed = path.size(x);
    const { m, size, reason } = corrected ? correctSize(c, trial, seed) : trial(seed);
    if (reason) return { available: false, reason,
      status: m?.diagnostics.material === 'unsupported' ? 'unsupported' : 'failed' };
    if (fixed && Math.abs(m.material[fixed] - c[fixed]) > lengthTolerance(c[fixed])) {
      return { available: false, reason: 'fixed-axis-changed' };
    }
    if (corrected) corrected.set(x, size);
    return { available: true, value: axis ? m.material[axis] : m.capacity.brimMl };
  };
  const result = searchScalar({ target, evaluate, tolerance, start: path.start, degree: path.degree });
  if (!result.ok) return { reason: result.reason === 'support-boundary' ? result.reason :
    result.failure?.measurement?.reason ?? result.reason };
  return { size: corrected ? corrected.get(result.solution.x) : path.size(result.solution.x) };
}

export function findSize(geometry, c, evaluate) {
  const { height: h, diameter: d } = geometry.physicalMeasurements.construction;
  const trial = size => {
    if (!storable(size.height) || !storable(size.diameter)) return { reason: 'invalid-size' };
    const m = evaluate(size);
    return m ? { m, reason: unsupported(m, c) } : { reason: 'evaluation-limit' };
  };
  if (c.height != null && c.diameter != null) {
    const size = directPair(geometry, c);
    if (size) return { method: 'fixed-allowance', size };
    const { size: corrected, reason } = correctSize(c, trial);
    return { method: 'dimension-correction', size: corrected, reason };
  }
  const axis = c.height != null ? 'height' : c.diameter != null ? 'diameter' : null;
  if (!axis || c.aspect != null) {
    const path = { start: 1, degree: axis ? 1 : 3, size: x => ({ height: h * x, diameter: d * x }) };
    return { method: 'scale', ...scalar(path, c, trial, axis) };
  }
  // Only the remaining free dimension may compensate for a hard Volume.
  const m = geometry.physicalMeasurements;
  if (m.diagnostics.engine && (m.construction.rimRoundness ?? m.construction.rimRadius) > 0) {
    // Trimming can move the controlling extremum as the aspect changes.
    // The previous allowance seeds each trial, never certifies its size.
    const free = axis === 'height' ? 'diameter' : 'height';
    const seed = m.construction[axis] + (c[axis] - m.material[axis]);
    const path = { start: m.construction[free], degree: free === 'height' ? 1 : 2,
      correct: true, size: x => ({ [axis]: seed, [free]: x }) };
    return { method: 'rounded-compensation', ...scalar(path, c, trial, null, axis) };
  }
  const path = reducedSizing(geometry, c);
  if (!path) return { reason: 'unsupported-combination' };
  if (path.kind === 'direct') return { method: 'cylinder', size: path.dimensions };
  return { method: 'reduced', ...scalar(path, c, trial, null, axis) };
}
