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

function scalar(path, c, trial, fixed = null) {
  const target = c.brimMl;
  const tolerance = target * RELATIVE_PRECISION / 2;
  const corrected = path.correct ? new Map() : null;
  // Keep repeated branch losses bounded for interactive edits. Eight
  // halvings can reduce the initial 50% probe to less than 0.2%.
  let branchRetries = 8;
  const evaluate = x => {
    const seed = path.size(x);
    const { m, size, reason } = corrected ? correctSize(path.goals?.(x) ?? c, trial, seed) : trial(seed);
    // A long expansion probe can change the wetted strips well beyond a
    // nearby solution. Treat that probe as a barrier with no volume. The
    // scalar search only approaches it from the original side and still
    // fails on any missing measurement once it has a bracket.
    if (reason) {
      const barrier = m?.diagnostics.material === 'unsupported' ||
        (m?.diagnostics.engine && reason === 'capacity-branch-changed' && branchRetries-- > 0);
      return { available: false, reason, status: barrier ? 'unsupported' : 'failed' };
    }
    if (fixed && Math.abs(m.material[fixed] - c[fixed]) > lengthTolerance(c[fixed])) {
      return { available: false, reason: 'fixed-axis-changed' };
    }
    if (corrected) corrected.set(x, size);
    return { available: true, value: m.capacity.brimMl };
  };
  const result = searchScalar({ target, evaluate, tolerance, start: path.start, degree: path.degree });
  if (!result.ok) {
    if (result.reason === 'support-boundary') {
      const cause = result.barrier?.measurement.reason;
      return { reason: cause === 'capacity-branch-changed' ? cause : result.reason };
    }
    return { reason: result.failure?.measurement?.reason ?? result.reason };
  }
  return { size: corrected ? corrected.get(result.solution.x) : path.size(result.solution.x) };
}

export function findSize(geometry, c, evaluate, remeasure = false) {
  const { height: h, diameter: d } = geometry.physicalMeasurements.construction;
  const trial = size => {
    if (!storable(size.height) || !storable(size.diameter)) return { reason: 'invalid-size' };
    const m = evaluate(size);
    return m ? { m, reason: unsupported(m, c) } : { reason: 'evaluation-limit' };
  };
  if (c.height != null && c.diameter != null) {
    const size = !remeasure && directPair(geometry, c);
    if (size) return { method: 'fixed-allowance', size };
    const { size: corrected, reason } = correctSize(c, trial);
    return { method: 'dimension-correction', size: corrected, reason };
  }
  const axis = c.height != null ? 'height' : c.diameter != null ? 'diameter' : null;
  const m = geometry.physicalMeasurements;
  if (!axis) {
    const path = { start: 1, degree: 3, size: x => ({ height: h * x, diameter: d * x }) };
    if (c.aspect != null) {
      // Search one scale of the finished pair. Each trial remeasures the
      // rim and foot before using its capacity as a bracket endpoint.
      path.correct = true;
      path.goals = x => ({ height: m.material.height * x, diameter: m.material.diameter * x });
    }
    return { method: 'scale', ...scalar(path, c, trial) };
  }
  if (c.brimMl == null) {
    // A former rising cut can leave too little wall at the old input
    // height even though the new crown fits at the held physical height.
    const { size, reason } = correctSize(c, trial, { height: c.height ?? h, diameter: c.diameter ?? d });
    return { method: 'dimension-correction', size, reason };
  }
  // Only the remaining free dimension may compensate for a hard Volume.
  if (remeasure || (m.diagnostics.engine && (m.construction.rimRoundness ?? m.construction.rimRadius) > 0)) {
    // Trimming can move the controlling extremum as the aspect changes.
    // The previous allowance seeds each trial, never certifies its size.
    const free = axis === 'height' ? 'diameter' : 'height';
    const seed = remeasure ? c[axis] : m.construction[axis] + (c[axis] - m.material[axis]);
    const path = { start: m.construction[free], degree: free === 'height' ? 1 : 2,
      correct: true, size: x => ({ [axis]: seed, [free]: x }) };
    return { method: remeasure ? 'axis-compensation' : 'rounded-compensation', ...scalar(path, c, trial, axis) };
  }
  const path = reducedSizing(geometry, c);
  if (!path) return { reason: 'unsupported-combination' };
  if (path.kind === 'direct') return { method: 'cylinder', size: path.dimensions };
  return { method: 'reduced', ...scalar(path, c, trial, axis) };
}
