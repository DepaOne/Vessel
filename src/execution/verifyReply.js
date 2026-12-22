import { equalSnapshot as same } from '../domain/geometryOwnership';
import { constraintsFor } from '../domain/dimensionSolve';
import { planPhysicalEdit, profileResizeRequest } from '../domain/physicalParameterEditing';
import { measureErrors, positive, validDimensions, verifySizing } from '../domain/sizingVerification';
import { checkGenerated } from './generatedEditing';
import { workingMlAtFill } from '../domain/physicalMeasurements';

const finite = Number.isFinite;
const record = value => value && typeof value === 'object' && !Array.isArray(value);

function extent(group, standingY) {
  if (group.available === false) return group.height === null && group.diameter === null &&
    group.bounds === null && typeof group.reason === 'string';
  const { minX, minY, maxX, maxY } = group.bounds;
  if (group.available !== true || ![minX, minY, maxX, maxY].every(finite) ||
      minX < 0 || maxX < minX || !(maxY > minY) || group.height !== maxY - minY ||
      group.diameter !== maxX * 2 || group.standingY !== minY) return false;
  return ['lowest', 'highest', 'widest'].every(key => {
    const runs = group.extrema[key];
    if (!Array.isArray(runs) || !runs.length || runs[0].start !== group.support[key]) return false;
    return runs.every(run => run.first.vertexIndex === run.start && run.last.vertexIndex === run.end &&
      [run.first, run.last].every(point =>
      Number.isSafeInteger(point.vertexIndex) && point.vertexIndex >= 0 &&
      finite(point.radius) && finite(point.y) && point.z === (standingY === null ? null : point.y - standingY) &&
      point.radius >= minX && point.radius <= maxX && point.y >= minY && point.y <= maxY &&
      (key === 'widest' ? point.radius === maxX : point.y === (key === 'lowest' ? minY : maxY))));
  });
}

function consistentMeasurements(t, m, d) {
  if (m.measurementVersion !== t.policy.measurement || m.derivationVersion !== t.policy.derivation ||
      m.interpretation !== t.interpretation || m.frame !== 'construction-y-up' ||
      !same(m.units, t.policy.units) || !same(m.options, t.geometryOptions) ||
      !extent(m.exterior, m.material.standingY) || !extent(m.material, m.material.standingY)) return false;
  const { height, diameter, thickness, rimRadius, fillLevel } = d;
  if (!same(m.construction, { height, diameter, thickness,
    ...('rimRoundness' in d ? { rimRoundness: d.rimRoundness } : { rimRadius }),
    ...('rimMode' in d && { rimMode: d.rimMode }), ...('rimAngle' in d && { rimAngle: d.rimAngle }) })) return false;
  const { spill, opening, material, exterior, capacity: c, diagnostics } = m;
  const { fullRadiusMm, radiusMm } = m.rim ?? {};
  if (!finite(radiusMm) || radiusMm < 0 ||
      (fullRadiusMm !== null && (!positive(fullRadiusMm) || fullRadiusMm > thickness))) return false;
  if (t.interpretation !== 'complete-exterior' && fullRadiusMm !== thickness / 2) return false;
  if (material.available || t.interpretation !== 'complete-exterior') {
    if (d.rimRoundness > 0 && fullRadiusMm == null) return false;
    const expected = rimRadius ?? fullRadiusMm * (d.rimRoundness / 100);
    if (radiusMm !== expected) return false;
  }
  if (t.interpretation === 'complete-exterior') {
    if (m.generated !== null || !exterior.available || !m.source || diagnostics.exterior !== 'valid' ||
        material.available !== (diagnostics.material === 'supported') ||
        m.source.kind !== t.sourceKind || !(m.source.radius > 0 && m.source.height > 0) ||
        m.source.scaleX !== diameter / (2 * m.source.radius) ||
        Math.abs(m.source.scaleY) !== height / m.source.height) return false;
    for (const p of [m.first, m.terminal]) {
      if (!p.available || !finite(p.radius) || !finite(p.y) || p.radius < 0 || p.radius > exterior.bounds.maxX ||
          p.y < exterior.bounds.minY || p.y > exterior.bounds.maxY ||
          p.z !== (material.available ? p.y - material.standingY : null)) return false;
    }
  } else {
    const g = m.generated;
    if (!g || g.verified !== material.available ||
        (material.available && (t.interpretation !== 'default' || !same(g.bounds, material.bounds))) ||
        (g.historicalBrimMl !== null && !finite(g.historicalBrimMl)) ||
        g.historicalWorkingMl !== workingMlAtFill(g.historicalBrimMl, fillLevel)) return false;
  }
  if (spill.available !== opening.available || c.fillLevel !== fillLevel ||
      c.workingAvailable !== c.available || c.workingMl !== workingMlAtFill(c.brimMl, fillLevel)) return false;
  if (spill.available && (!material.available || diagnostics.cavity !== 'resolved' ||
      !positive(opening.radius) || spill.y !== material.bounds.maxY ||
      spill.z !== spill.y - material.standingY || opening.y !== spill.y || opening.z !== spill.z ||
      !spill.branch || spill.crest.radius !== opening.radius || spill.crest.y !== spill.y)) return false;
  if (c.available === false) return c.brimMl === null && c.workingMl === null &&
    (diagnostics.capacity !== 'resolved' || !spill.available);
  return c.available === true && spill.available && diagnostics.capacity === 'resolved' &&
    finite(c.brimMl) && c.brimMl >= 0;
}

function expectedPlan(t, design) {
  if (t.operation === 'edit') return planPhysicalEdit(design, t.intent, t.lockedWorkingMl);
  if (t.operation === 'solve') return { base: design, request: t.intent };
  if (t.operation === 'draft' || t.operation === 'apply') {
    return { base: design, request: profileResizeRequest(design, t.lockedWorkingMl, t.draftFromDefault) };
  }
  return { base: design, request: null };
}

// Replay the inexpensive acceptance rules only. The worker owns sampling,
// classification, the complete solve and fresh final verification.
function verifiedPatch({ ticket: t, design, reference }, result) {
  const { patch, measurements: m } = result;
  const d = patch.dimensions;
  if (!validDimensions(d) || !consistentMeasurements(t, m, d) ||
      result.brimMl !== m.capacity.brimMl || result.achievedWorkingMl !== m.capacity.workingMl ||
      result.requestedWorkingMl !== d.volume) return false;
  if (t.operation !== 'measure' && t.dimensionLocks &&
      Object.values(measureErrors(m, t.dimensionLocks)).some(error => !error.passed)) return false;
  if (t.operation === 'generated-edit') return checkGenerated({ ticket: t, design }, result);
  const { base, request } = expectedPlan(t, design);
  if (!base || !same(patch.preferences, base.preferences) ||
      Object.keys(patch).some(key => !['dimensions', 'preferences'].includes(key))) return false;

  let lock = t.lockedWorkingMl;
  if (t.operation === 'edit') {
    const { parameter, value } = t.intent;
    if (parameter === 'lockVolume') {
      lock = value ? lock ?? m.capacity.workingMl : null;
      if (value && !positive(lock)) return false;
    }
    if (parameter === 'targetUsableVolume' && lock !== null) lock = value;
  }
  if (result.lockedWorkingMl !== lock) return false;
  if (t.operation === 'apply' && (lock !== null || t.dimensionLocks) &&
      !same(t.intent.proposedSize, { height: d.height, diameter: d.diameter })) return false;

  const fixed = { ...base, dimensions: { ...base.dimensions } };
  for (const key of ['thickness', 'rimRadius', 'rimRoundness', 'fillLevel', 'rimMode', 'rimAngle']) {
    if (request && key in request) fixed.dimensions[key] = request[key];
  }
  if (request && 'rimRoundness' in request) delete fixed.dimensions.rimRadius;
  if (d.rimMode !== fixed.dimensions.rimMode || d.rimAngle !== fixed.dimensions.rimAngle ||
      d.rimRoundness !== fixed.dimensions.rimRoundness || d.rimRadius !== fixed.dimensions.rimRadius) return false;
  const solving = request && (!!t.dimensionLocks || request.preserveProfileProportions === true ||
    ['height', 'diameter', 'workingMl', 'brimMl'].some(key => key in request));
  if (solving && (!positive(result.base?.material?.height) || !positive(result.base.material.diameter) ||
      (m.source && (result.base.source?.radius !== m.source.radius || result.base.source?.height !== m.source.height)))) {
    return false;
  }
  if (solving && reference && (reference.height !== result.base.material.height ||
      reference.diameter !== result.base.material.diameter || reference.branch !== result.base.spill.branch ||
      reference.workingMl !== result.base.capacity.workingMl)) return false;
  const constraints = solving ? constraintsFor(request, fixed, result.base) : {};
  const errors = request === null && t.operation === 'edit' && lock !== null ?
    measureErrors(m, { workingMl: lock }) : measureErrors(m, constraints);
  if (!same(constraints, result.constraints) || !same(errors, result.residuals) ||
      Object.values(errors).some(error => !error.passed)) return false;
  if (!request && t.operation !== 'edit') return same(d, design.dimensions);
  return verifySizing(fixed, { ...base, dimensions: d }, m, constraints, errors, !solving, request) === null;
}

export function verifiedResult(job, result) {
  if (!record(result) || !Number.isSafeInteger(result.evaluations) || result.evaluations < 0 ||
      result.evaluations > job.ticket.maxEvaluations || !record(result.constraints) ||
      !record(result.residuals) || !record(result.stats)) return false;
  const limit = result.rimRoundnessLimit;
  if (limit != null && (!finite(limit) || limit < 0 || limit > 100 || !result.ok ||
      job.ticket.interpretation === 'legacy-custom')) return false;
  const { derivations, cacheHits, preparations, prepareMs } = result.stats;
  if (![derivations, cacheHits, preparations].every(n => Number.isSafeInteger(n) && n >= 0) ||
      !finite(prepareMs) || prepareMs < 0 || derivations + cacheHits !== result.evaluations) return false;
  if (result.ok === false) return typeof result.reason === 'string' && result.reason.length > 0 &&
    result.measurements === null && result.patch === null && result.lockedWorkingMl === job.ticket.lockedWorkingMl;
  return result.ok === true && result.reason === null && result.stage === 'verified' &&
    result.evaluations > 0 && verifiedPatch(job, result);
}
