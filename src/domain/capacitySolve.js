import { createSolverCandidateEvaluator } from './geometryOwnership';
import { searchCapacity, RELATIVE_PRECISION, MAX_EVALUATIONS } from './capacitySearch';

const positive = n => Number.isFinite(n) && n > 0;
const storable = n => Number.isFinite(n) && n >= 0.001;
const physical = n => Number.isFinite(n) && n >= 0;
const round = n => Number(n.toFixed(2));
const validSize = d => [d.height, d.diameter, d.thickness].every(positive) &&
  ('rimRoundness' in d ? !('rimRadius' in d) && Number.isFinite(d.rimRoundness) &&
    d.rimRoundness >= 0 && d.rimRoundness <= 100 : Number.isFinite(d.rimRadius) && d.rimRadius >= 0) &&
  Number.isFinite(d.fillLevel) &&
  d.fillLevel >= 1 && d.fillLevel <= 100;

// The classifier's capacityAvailable predates integration. Only the final
// capacity stage can supply an ordinate. Preserve historical arithmetic order.
export function createCapacityEvaluator(design, geometryOptions = {}) {
  const evaluate = createSolverCandidateEvaluator(design, { options: geometryOptions, measurementsOnly: true });
  return (patch = {}) => {
    const { geometry, workingVolume } = evaluate(patch);
    const { exterior, material, cavity, capacity } = geometry;
    const ordered = geometry.interpretation === 'complete-exterior';
    const exteriorValid = ['valid', 'legacy'].includes(exterior.status);
    const limiting = [exterior, material, cavity, capacity].find(stage =>
      !['valid', 'supported', 'resolved', 'legacy'].includes(stage.status));
    const { brimMl, usableMl } = workingVolume;
    const workingMl = ordered ? workingVolume.targetWorkingMl : usableMl;
    const available = !limiting && physical(brimMl) && physical(workingMl);
    return Object.freeze({ available, exteriorValid, status: available ? capacity.status : limiting?.status ?? 'invalid-input',
      reason: available ? null : limiting?.reason ?? 'invalid-measurement',
      brimMl: available ? brimMl : null, workingMl: available ? workingMl : null,
      usableMl: available ? usableMl : null });
  };
}

function transformation(base, mode, isDefault) {
  const keys = mode === 'scale' ? ['height', 'diameter'] : [mode];
  const floor = { height: base.thickness + 0.1, diameter: 2 * base.thickness + 0.2 };
  if (isDefault) for (const key of keys) base[key] = Math.max(base[key], floor[key]);
  const minimum = isDefault ? Math.max(...keys.map(key => floor[key] / base[key])) : 0;
  function size(x, rounded = false) {
    const d = { ...base };
    for (const key of keys) d[key] = rounded ? round(base[key] * x) : base[key] * x;
    return d;
  }
  const sameCell = (a, b) => keys.every(k => round(base[k] * a) === round(base[k] * b));
  return { size, sameCell, minimum, degree: mode === 'scale' ? 3 : mode === 'diameter' ? 2 : 1,
    step: 0.01 / Math.min(...keys.map(k => base[k])) };
}

/** Solve on a fixed design. Only success supplies installable dimensions.
 * A caller doing direct-edit preflights can reuse its private evaluator. */
export function solveCapacity(design, requestedWorkingMl, options = {}, evaluator) {
  const report = { ok: false, dimensions: null, requestedWorkingMl, achievedWorkingMl: null,
    brimMl: null, absoluteResidualMl: null, relativeResidual: null, toleranceMl: null,
    roundedDimensions: null, iterations: 0, evaluations: 0, roundingEvaluations: 0 };
  const fail = (reason, failure = null) => ({ ...report, reason, failure });
  const { mode = 'scale', patch = {}, geometryOptions, maxIterations,
    maxEvaluations = MAX_EVALUATIONS } = options || {};
  const isDefault = design?.profile?.kind === 'default';
  if (!design?.id || !design.profile || !design.dimensions || !storable(requestedWorkingMl) ||
      (evaluator !== undefined && typeof evaluator !== 'function') ||
      !options || typeof options !== 'object' || Array.isArray(options) ||
      !patch || typeof patch !== 'object' || Array.isArray(patch) ||
      !['scale', 'height', 'diameter'].includes(mode) ||
      (!isDefault && mode !== 'scale') ||
      Object.keys(patch).some(key => !['height', 'diameter', 'thickness', 'rimRadius', 'rimRoundness', 'fillLevel'].includes(key))) {
    return fail('invalid-request');
  }
  const base = { ...design.dimensions, ...patch, volume: requestedWorkingMl };
  if (!validSize(base) || ![base.thickness, base.height, base.diameter].every(storable) ||
      base.rimRadius > 10) return fail('invalid-dimensions');
  const path = transformation(base, mode, isDefault);
  // Rounding the two nominal axes independently would change a locked
  // legacy profile on every target, wall, rim or Fill edit.
  const preserveScale = options.preserveScale && mode === 'scale' && !isDefault;
  const evaluate = evaluator ?? createCapacityEvaluator(design, geometryOptions);
  const measure = dimensions => {
    if (!validSize(dimensions)) return { available: false, status: 'invalid-input', reason: 'invalid-dimensions' };
    const sample = evaluate(dimensions);
    if (sample?.available === false) return sample;
    if (sample?.available !== true || !physical(sample.workingMl) || !physical(sample.brimMl)) {
      return { available: false, status: 'invalid-input', reason: 'invalid-measurement' };
    }
    return sample;
  };
  const search = searchCapacity({ target: requestedWorkingMl, degree: path.degree,
    minimum: path.minimum, sameCell: preserveScale ? undefined : path.sameCell, evaluate: x => measure(path.size(x)),
    maxIterations, maxEvaluations });
  report.iterations = search.iterations;
  report.evaluations = search.evaluations;
  report.barrier = search.barrier;
  if (!search.ok) return fail(search.reason, search.failure);
  const { x, y } = search.solution;
  report.continuous = { dimensions: path.size(x), workingMl: y, scale: x };
  const candidate = preserveScale ? report.continuous.dimensions : path.size(x, true);
  if (!preserveScale) report.roundedDimensions = candidate;
  if (!storable(candidate.height) || !storable(candidate.diameter)) {
    return fail(preserveScale ? 'invalid-dimensions' : 'invalid-rounded-dimensions');
  }
  const verify = d => {
    if (report.evaluations >= maxEvaluations) return null;
    report.evaluations++;
    if (!preserveScale) report.roundingEvaluations++;
    return measure(d);
  };
  const final = verify(candidate);
  if (!final) return fail('evaluation-limit');
  if (!final.available) return fail(preserveScale ? 'unsupported-scale' : 'unsupported-rounded', final);
  report.achievedWorkingMl = final.workingMl;
  report.brimMl = final.brimMl;
  report.absoluteResidualMl = Math.abs(final.workingMl - requestedWorkingMl);
  report.relativeResidual = report.absoluteResidualMl / requestedWorkingMl;

  // Move one tick in the smaller varying dimension along the same scalar
  // path. Stepping only the larger one can leave the smaller unchanged on
  // both sides of a root and underestimate the volume cost of rounding.
  if (!positive(final.workingMl) || !Number.isFinite(report.relativeResidual)) return fail('rounding-residual');
  const slack = requestedWorkingMl * RELATIVE_PRECISION;
  report.toleranceMl = slack;
  if (report.absoluteResidualMl > slack) {
    if (preserveScale) return fail('precision-limit');
    const neighbors = [];
    for (const s of [Math.max(path.minimum, x - path.step), x + path.step]) {
      if (search.barrier && (s - search.barrier.x) * (x - search.barrier.x) <= 0) {
        return fail('rounding-crosses-barrier');
      }
      const d = path.size(s, true);
      const check = verify(d);
      if (!check) return fail('evaluation-limit');
      if (!check.available) return fail('unsupported-neighbor', check);
      neighbors.push({ height: d.height, diameter: d.diameter, workingMl: check.workingMl });
    }
    report.neighbors = neighbors;
    const [lower, upper] = neighbors.map(n => n.workingMl);
    if (lower > Math.min(requestedWorkingMl, final.workingMl) + slack ||
        upper < Math.max(requestedWorkingMl, final.workingMl) - slack) return fail('rounding-order');
    // Require the historical rounded pair to be at least as close as the
    // supported neighbour toward the target. A jump on the other side must
    // never inflate this allowance.
    const toward = final.workingMl < requestedWorkingMl ? upper : lower;
    report.toleranceMl += Math.abs(toward - final.workingMl) / 2;
    if (report.absoluteResidualMl > report.toleranceMl) return fail('rounding-residual');
  }
  return { ...report, ok: true, reason: search.reason, dimensions: candidate };
}
