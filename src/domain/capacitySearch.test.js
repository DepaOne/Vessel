/** @jest-environment node */
import { searchCapacity, MAX_EVALUATIONS, MAX_ITERATIONS } from './capacitySearch';
import { solveCapacity, createCapacityEvaluator } from './capacitySolve';
import { sampleDesign, underside, inward, smoothWaist } from '../testFixtures/ordered/integrationProfiles';
import { createSolverCandidateEvaluator } from './geometryOwnership';

const measured = workingMl => ({ available: true, workingMl, brimMl: workingMl / 0.9 });
const missing = { available: false, status: 'unsupported', workingMl: null };
const linear = x => measured(x);

it.each([0.125, 1.1, 10, 4096])('expands only toward %s from a supported positive point', target => {
  const visited = [];
  const result = searchCapacity({ target, evaluate: x => { visited.push(x); return linear(x); } });
  expect(result.solution.y).toBeCloseTo(target, 12);
  expect(visited.every(x => x > 0 && (target < 1 ? x <= 1 : x >= 1))).toBe(true);
  expect(result.evaluations).toBe(visited.length);
});

it('accepts measured zero as a supported lower endpoint', () => {
  const result = searchCapacity({ target: 0.25, evaluate: x => measured(x - 1) });
  expect(result.solution).toEqual({ x: 1.25, y: 0.25 });
});

it.each([null, undefined, NaN, Infinity, -1, '1'])('rejects invalid measurements including %s', value => {
  const result = searchCapacity({ target: 2, evaluate: () => ({ available: true, workingMl: value }) });
  expect(result).toMatchObject({ ok: false, reason: 'invalid-measurement', evaluations: 1 });
});

it('rejects contradictory expansion and refinement samples', () => {
  const outward = searchCapacity({ target: 2, evaluate: x => measured(2 - x) });
  expect(outward.reason).toBe('contradictory-order');
  const interior = searchCapacity({ target: 1.25, evaluate: x => measured(x === 1.25 ? 10 : x) });
  expect(interior.reason).toBe('contradictory-order');
});

it('never bridges a sampled gap to an exact solution on the far side', () => {
  const visited = [];
  const result = searchCapacity({ target: 2, evaluate: x => {
    visited.push(x);
    return x > 1.4 && x < 1.6 ? missing : linear(x);
  } });
  expect(result).toMatchObject({ reason: 'support-boundary', solution: null });
  expect(Math.max(...visited)).toBe(1.5);
});

it('can bracket on the near side of a known support barrier', () => {
  const result = searchCapacity({ target: 1.2, evaluate: x => x >= 1.4 ? missing : linear(x) });
  expect(result.barrier.x).toBe(1.5);
  expect(result.solution).toEqual({ x: 1.2, y: 1.2 });
});

it('stops immediately on a missing measurement between two supported endpoints', () => {
  const result = searchCapacity({ target: 1.25, evaluate: x => x === 1.25 ? missing : linear(x) });
  expect(result).toMatchObject({ reason: 'unsupported-intermediate', evaluations: 3, solution: null });
});

it('does not back off from ambiguous or incomplete measurements as though they were geometric limits', () => {
  for (const status of ['ambiguous', 'incomplete']) {
    const result = searchCapacity({ target: 2, evaluate: x => x === 1 ? linear(x) : { ...missing, status } });
    expect(result).toMatchObject({ reason: 'unsupported-expansion', evaluations: 2, solution: null });
  }
});

it('terminates at consecutive floats around a jump without declaring convergence', () => {
  const result = searchCapacity({ target: 1.5, evaluate: x => measured(x < 1.3 ? 1 : 2) });
  expect(result).toMatchObject({ reason: 'stalled', solution: null });
  expect(result.iterations).toBeLessThan(MAX_ITERATIONS);
});

it('stops on the physical minimum and never evaluates an overflowing dimension', () => {
  expect(searchCapacity({ target: 0.1, minimum: 0.2, evaluate: linear }).reason).toBe('below-minimum');
  const result = searchCapacity({ target: 1, start: Number.MAX_VALUE, evaluate: () => measured(0) });
  expect(result).toMatchObject({ reason: 'invalid-scalar', evaluations: 1 });
});

it('enforces separate iteration and evaluation limits during expansion and verification', () => {
  const constant = { target: 1, evaluate: () => measured(0) };
  expect(searchCapacity({ ...constant, maxIterations: 2 })).toMatchObject({
    reason: 'iteration-limit', iterations: 2, evaluations: 3
  });
  expect(searchCapacity({ ...constant, maxEvaluations: 2 })).toMatchObject({
    reason: 'evaluation-limit', iterations: 1, evaluations: 2
  });
  for (const invalid of [{ maxIterations: MAX_ITERATIONS + 1 }, { maxEvaluations: MAX_EVALUATIONS + 1 },
    { maxIterations: 1.5 }, { maxEvaluations: Infinity }, { minimum: -1 }, { start: 0 }, { target: NaN }]) {
    expect(searchCapacity({ ...constant, ...invalid })).toMatchObject({ reason: 'invalid-request', evaluations: 0 });
  }
  const base = sampleDesign(inward(0, 2));
  const normal = solveCapacity(base, 9);
  const limited = solveCapacity(base, 9, { maxEvaluations: normal.evaluations - 1 });
  expect(limited).toMatchObject({ reason: 'evaluation-limit', dimensions: null, evaluations: normal.evaluations - 1 });
});

it('does not accept invalid inputs or unavailable, stale or non-finite rounded measurements', () => {
  const base = sampleDesign(underside(0));
  for (const target of [0, -1, Infinity, NaN, null, undefined]) {
    expect(solveCapacity(base, target)).toMatchObject({ ok: false, dimensions: null, evaluations: 0 });
  }
  for (const patch of [{ thickness: 0 }, { diameter: Infinity }, { height: null }, { fillLevel: NaN }]) {
    expect(solveCapacity(base, 1, { patch })).toMatchObject({ ok: false, dimensions: null, evaluations: 0 });
  }
  for (const bad of [null, { ...measured(1), available: false }, { ...measured(1), brimMl: Infinity },
    { ...measured(1), workingMl: null }, measured(NaN)]) {
    const evaluate = jest.fn().mockReturnValueOnce(measured(1)).mockReturnValue(bad);
    expect(solveCapacity(base, 1, {}, evaluate)).toMatchObject({ ok: false, dimensions: null });
  }
});

it('rejects a finite rounded measurement far from a converged target', () => {
  const base = sampleDesign(underside(0));
  const evaluate = jest.fn().mockReturnValueOnce(measured(9)).mockReturnValue(measured(98));
  const result = solveCapacity(base, 9, {}, evaluate);
  expect(result).toMatchObject({ ok: false, dimensions: null, achievedWorkingMl: 98, absoluteResidualMl: 89 });
});

it('uses the resolution of both scaled dimensions even for a tall narrow cylinder', () => {
  const base = sampleDesign(underside(0));
  Object.assign(base.dimensions, { height: 600, diameter: 32 });
  const result = solveCapacity(base, 287.46);
  expect(result.ok).toBe(true);
  expect(result.absoluteResidualMl).toBeLessThanOrEqual(result.toleranceMl);
  expect(result.neighbors[1].diameter - result.neighbors[0].diameter).toBeCloseTo(0.02, 10);
});

it('keeps the immutable source, trial settings and final availability independent of other patches', () => {
  const design = smoothWaist(6);
  const options = { capacity: { maxSliceVisits: 1000000 } };
  const reference = createSolverCandidateEvaluator(design);
  const trial = createCapacityEvaluator(design, options);
  design.profile.editor.anchors[2].c2.x = 0;
  options.capacity.maxSliceVisits = 1;
  for (const patch of [{ height: 65, thickness: 2, fillLevel: 70 }, { rimRadius: 1 }, {}, { diameter: 70 }]) {
    const result = trial(patch);
    const { geometry, workingVolume } = reference(patch);
    expect(geometry.cavity.capacityAvailable).toBeFalsy();
    expect(result.workingMl).toBe(workingVolume.targetWorkingMl);
    expect(result.brimMl).toBe(geometry.capacity.brimMl);
    expect(result.usableMl).toBeNull();
    expect(Object.isFrozen(result)).toBe(true);
  }
});

it('rejects an ordered, finite rounded result outside the local half-step allowance', () => {
  const evaluate = jest.fn().mockReturnValueOnce(measured(10))
    .mockReturnValueOnce(measured(10.009))
    .mockReturnValueOnce(measured(9.999))
    .mockReturnValueOnce(measured(10.019));
  const result = solveCapacity(sampleDesign(underside(0)), 10, {}, evaluate);
  expect(result).toMatchObject({ reason: 'rounding-residual', dimensions: null, evaluations: 4 });
  expect(result.absoluteResidualMl).toBeGreaterThan(result.toleranceMl);
});

it('requires both neighbours to support the rounding estimate', () => {
  const evaluate = jest.fn().mockReturnValueOnce(measured(10))
    .mockReturnValueOnce(measured(10.001))
    .mockReturnValueOnce(measured(9.99))
    .mockReturnValueOnce(missing);
  const result = solveCapacity(sampleDesign(underside(0)), 10, {}, evaluate);
  expect(result).toMatchObject({ reason: 'unsupported-neighbor', dimensions: null, evaluations: 4 });
});

it('keeps genuine legacy zero, and invalid or incomplete ordered capacity separate', () => {
  const design = sampleDesign(underside(0));
  const legacy = createCapacityEvaluator({ ...design, profile: { kind: 'default' } });
  const zero = legacy({ height: 10, diameter: 10, thickness: 10 });
  expect(zero).toMatchObject({ available: true, status: 'legacy', brimMl: 0, workingMl: 0, usableMl: 0 });
  const ordered = createCapacityEvaluator(design, { capacity: { maxSliceVisits: 1 } });
  expect(ordered({})).toMatchObject({ available: false, status: 'incomplete', brimMl: null, workingMl: null });
  expect(ordered({ height: Infinity })).toMatchObject({ available: false, exteriorValid: false, workingMl: null });
});
