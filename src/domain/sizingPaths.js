import { searchScalar, RELATIVE_PRECISION } from './capacitySearch';
import { internalTolerance, lengthTolerance, storable, unsupported } from './sizingVerification';
import { directPair, reducedSizing } from './reducedSizing';

// The physical extents equal the two construction dimensions plus measured
// excesses. Update both together. Recompute the excesses after every change
// of support, including a change of standing plane.
function correctPair(c, trial) {
  let { height, diameter } = c;
  let previous = Infinity;
  for (let i = 0; i < 24; i++) {
    const size = { height, diameter };
    const { m, reason } = trial(size);
    if (reason) return { reason };
    const dh = c.height - m.material.height;
    const dd = c.diameter - m.material.diameter;
    const error = Math.max(Math.abs(dh) / internalTolerance(c.height),
      Math.abs(dd) / internalTolerance(c.diameter));
    if (error <= 1) return { size };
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
  const evaluate = x => {
    const { m, reason } = trial(path.size(x));
    if (reason) return { available: false, reason,
      status: m?.diagnostics.material === 'unsupported' ? 'unsupported' : 'failed' };
    if (fixed && Math.abs(m.material[fixed] - c[fixed]) > lengthTolerance(c[fixed])) {
      return { available: false, reason: 'fixed-axis-changed' };
    }
    return { available: true, value: axis ? m.material[axis] : m.capacity.brimMl };
  };
  const result = searchScalar({ target, evaluate, tolerance, start: path.start, degree: path.degree });
  if (!result.ok) return { reason: result.reason === 'support-boundary' ? result.reason :
    result.failure?.measurement?.reason ?? result.reason };
  return { size: path.size(result.solution.x) };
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
    return { method: 'dimension-correction', ...correctPair(c, trial) };
  }
  const axis = c.height != null ? 'height' : c.diameter != null ? 'diameter' : null;
  if (!axis || c.aspect != null) {
    const diameter = c.aspect == null ? d : h * c.aspect;
    const path = { start: 1, degree: axis ? 1 : 3, size: x => ({ height: h * x, diameter: diameter * x }) };
    return { method: 'scale', ...scalar(path, c, trial, axis) };
  }
  // Only the remaining free dimension may compensate for a hard Volume.
  const path = reducedSizing(geometry, c);
  if (!path) return { reason: 'unsupported-combination' };
  if (path.kind === 'direct') return { method: 'cylinder', size: path.dimensions };
  return { method: 'reduced', ...scalar(path, c, trial, null, axis) };
}
