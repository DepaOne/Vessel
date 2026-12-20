// Scalar search on one sampled branch. The evaluator supplies a measurement or
// an explicit unavailable state. No vessel dimensions or UI rules live here.
export const MAX_ITERATIONS = 120;
export const MAX_EVALUATIONS = 128;
export const RELATIVE_PRECISION = 1e-10;

const finite = Number.isFinite;
const mid = (a, b) => a + (b - a) / 2;
const ordered = (a, b) => a <= b || a - b <= 32 * Number.EPSILON * Math.max(a, b);

export function searchCapacity(options) {
  return searchScalar({ ...options, read: m => m?.workingMl });
}

export function searchScalar({
  target, evaluate, start = 1, minimum = 0, degree = 1,
  read = m => m?.value, tolerance = target * RELATIVE_PRECISION,
  sameCell = () => true, maxIterations = MAX_ITERATIONS, maxEvaluations = MAX_EVALUATIONS
}) {
  let evaluations = 0, iterations = 0, barrier = null;
  const finish = (reason, solution = null, failure = null) => ({
    ok: !!solution, reason, solution, failure, barrier, iterations, evaluations
  });
  if (![target, start, minimum].every(finite) || target <= 0 || start <= 0 || minimum < 0 ||
      minimum > start || ![1, 2, 3].includes(degree) || typeof evaluate !== 'function' ||
      typeof sameCell !== 'function' || typeof read !== 'function' || !finite(tolerance) || tolerance < 0 ||
      !Number.isSafeInteger(maxIterations) ||
      maxIterations < 1 || maxIterations > MAX_ITERATIONS || !Number.isSafeInteger(maxEvaluations) ||
      maxEvaluations < 1 || maxEvaluations > MAX_EVALUATIONS) return finish('invalid-request');

  function trial(x) {
    if (!finite(x) || x <= 0 || x < minimum) return { error: 'invalid-scalar' };
    if (evaluations >= maxEvaluations) return { error: 'evaluation-limit' };
    if (iterations >= maxIterations) return { error: 'iteration-limit' };
    if (evaluations) iterations++;
    evaluations++;
    const measurement = evaluate(x);
    if (measurement?.available === false) return { error: 'unavailable', x, measurement };
    const y = read(measurement);
    if (measurement?.available !== true || !finite(y) || y < 0) return { error: 'invalid-measurement', x };
    return { x, y };
  }

  let current = trial(start);
  if (current.error) return finish(current.error === 'unavailable' ? 'unsupported-start' : current.error, null, current);
  if (current.y === target) return finish('exact', current);
  const up = current.y < target;
  let low, high;
  // Probe halfway before each doubling/halving, including on a direct hit.
  // A geometric barrier outside the bracket only bounds where we may probe.
  // Approach it from the supported side, never assign it an ordinate.
  while (!low) {
    const end = barrier ? mid(current.x, barrier.x) :
      up ? current.x * 2 : Math.max(minimum, current.x / 2);
    if (end === current.x || end === barrier?.x) return finish(barrier ? 'support-boundary' :
      current.x === minimum ? 'below-minimum' : 'stalled');
    if (!finite(end) || end <= 0) return finish('invalid-scalar');
    const half = mid(current.x, end);
    const probes = barrier || half === current.x || half === end ? [end] : [half, end];
    for (const x of probes) {
      const p = trial(x);
      if (p.error) {
        if (p.error === 'unavailable' && p.measurement.status === 'unsupported') {
          barrier = p;
          if (sameCell(current.x, x) && Math.abs(current.x - x) <= RELATIVE_PRECISION * current.x) {
            return finish('support-boundary', null, p);
          }
          break;
        }
        return finish(p.error === 'unavailable' ? 'unsupported-expansion' : p.error, null, p);
      }
      const [a, b] = up ? [current, p] : [p, current];
      if (!ordered(a.y, b.y)) return finish('contradictory-order', null, p);
      if (p.y === target) return finish('exact', p);
      if (a.y < target && b.y > target) {
        low = a;
        high = b;
        break;
      }
      current = p;
    }
  }

  // Linear interpolation in a root of the volume accelerates near-similar
  // shapes. Only a measured value updates the bracket. Force periodic bisection.
  const root = degree === 3 ? Math.cbrt : degree === 2 ? Math.sqrt : y => y;
  for (let step = 0; ; step++) {
    const best = target - low.y < high.y - target ? low : high;
    const close = Math.abs(best.y - target) <= tolerance;
    if (close && sameCell(low.x, high.x)) return finish('converged', best);
    const fraction = (root(target) - root(low.y)) / (root(high.y) - root(low.y));
    let x = low.x + fraction * (high.x - low.x);
    // Once the residual is small, try to certify the rounding cell from
    // the opposite side without bisecting the full interval to machine zero.
    if (close) x = best.x * (1 + (best === low ? 1 : -1) * Math.sqrt(Number.EPSILON));
    if (step % 5 === 4 || !(x > low.x && x < high.x)) x = mid(low.x, high.x);
    if (!(x > low.x && x < high.x)) return finish('stalled');
    const p = trial(x);
    if (p.error) return finish(p.error === 'unavailable' ? 'unsupported-intermediate' : p.error, null, p);
    if (!ordered(low.y, p.y) || !ordered(p.y, high.y)) return finish('contradictory-order', null, p);
    if (p.y === target) return finish('exact', p);
    if (p.y < target) low = p;
    else high = p;
  }
}
