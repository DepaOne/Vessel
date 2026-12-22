import { createTrialDerivation, deriveDesignGeometry } from './deriveDesignGeometry';
import { immutableGeometrySnapshot } from './geometryOwnership';
import { MAX_EVALUATIONS } from './capacitySearch';
import { findSize } from './sizingPaths';
import { checkGrowthSize } from './growth/growthSizingVerification';
import { validDimensionLocks } from '../utils/wareDocument';
import {
  internalTolerance, measureErrors, positive, unsupported, validDimensions, validSource, verifySizing
} from './sizingVerification';

const axes = ['height', 'diameter'];
const goals = [...axes, 'workingMl', 'brimMl'];
const edits = ['thickness', 'rimRadius', 'rimRoundness', 'fillLevel', 'rimMode', 'rimAngle'];
const proportion = 'preserveProfileProportions';

export function constraintsFor(request, fixed, m) {
  const { height, diameter, fillLevel } = fixed.dimensions;
  const c = { ...fixed.dimensionLocks };
  for (const key of goals) if (key in request) c[key] = request[key];
  const preserve = request[proportion] ?? fixed.preferences?.[proportion];
  const lockedAspect = preserve && fixed.profile.kind !== 'default';
  const hardVolume = c.workingMl != null || c.brimMl != null;
  if (hardVolume) {
    c.brimMl ??= c.workingMl / (fillLevel / 100);
    c.branch = m.spill.branch;
  }
  // The finished rim and foot can lie beyond the authored bounds. Use the
  // measured pair before the edit, including its unrounded allowances.
  if (lockedAspect) c.aspect = m.material.diameter / m.material.height;
  const count = axes.filter(key => c[key] != null).length;
  if (lockedAspect && count === 1) {
    if (c.height == null) c.height = c.diameter / c.aspect;
    else c.diameter = c.height * c.aspect;
  } else if (!hardVolume && !fixed.dimensionLocks && (!count || !lockedAspect)) {
    c.held = c.height == null ? 'height' : c.diameter == null ? 'diameter' : null;
    if (c.held) c[c.held] = m.material[c.held];
  }
  if (hardVolume && !count && !lockedAspect) c.scaleRatio = diameter / height;
  c.overdetermined = count + Number(hardVolume) + Number(!!lockedAspect) > 2 ||
    (request.workingMl != null && request.brimMl != null);
  return c;
}

function alreadySatisfied(m, c) {
  const errors = measureErrors(m, c);
  return Object.values(errors).every(e => e.passed) &&
    axes.every(key => !errors[key] || errors[key].absolute <= internalTolerance(c[key]));
}

// Validated Ware design in, independent prospective design out. An explicit
// construction edit without a goal holds h,d and permits exterior-only repair.
export function solvePhysicalSize(design, request, options = {}, execution) {
  return runSizing(design, request, options, false, execution);
}

// Lock-only edits need the same source and availability checks but no solve.
export function verifyCurrentSize(design, options = {}, execution) {
  return runSizing(design, {}, options, true, execution);
}

function runSizing(design, request, options, verifyOnly, execution) {
  // The execution owner supplies its exact validated immutable profile.
  // Never take execution data from a request or its geometry options.
  const prepared = execution && execution.profile === design?.profile;
  const base = prepared
    ? Object.freeze({ ...immutableGeometrySnapshot({ ...design, profile: null }), profile: execution.profile })
    : immutableGeometrySnapshot(design);
  const intent = immutableGeometrySnapshot(request);
  const { maxEvaluations = MAX_EVALUATIONS, geometryOptions = {} } = options ?? {};
  let evaluations = 0, method = null, last = null, constraints = {}, lastSupported = null;
  const finish = (reason, stage, candidate = null) => ({
    ok: !reason, reason, stage, method, evaluations, request: intent, constraints,
    design: reason ? null : candidate, measurements: reason ? null : last,
    diagnostics: last && { ...last.diagnostics, materialReason: last.material.reason,
      capacityReason: last.capacity.reason, branch: last.spill.branch },
    residuals: last ? measureErrors(last, constraints) : {},
    ...(reason && lastSupported && lastSupported !== last &&
      { lastSupportedResiduals: measureErrors(lastSupported, constraints) })
  });
  if (!prepared && !validSource(base)) return finish('invalid-source', 'input');
  if (!validDimensions(base.dimensions) || !validDimensionLocks(base.dimensionLocks) ||
      (base.preferences?.[proportion] !== undefined && typeof base.preferences[proportion] !== 'boolean') ||
      !intent || typeof intent !== 'object' || Array.isArray(intent) ||
      !options || typeof options !== 'object' || Array.isArray(options) || !Number.isSafeInteger(maxEvaluations) ||
      maxEvaluations < 1 || maxEvaluations > MAX_EVALUATIONS ||
      Object.keys(intent).some(key => ![...goals, ...edits, proportion].includes(key)) ||
      goals.some(key => key in intent && !positive(intent[key])) ||
      (proportion in intent && typeof intent[proportion] !== 'boolean')) return finish('invalid-request', 'input');

  const patch = Object.fromEntries(edits.filter(key => key in intent).map(key => [key, intent[key]]));
  const editing = Object.keys(patch).length > 0;
  if (axes.some(axis => axis in intent && base.dimensionLocks?.[axis] != null &&
      intent[axis] !== base.dimensionLocks[axis])) return finish('incompatible-constraints', 'input');
  const directEdit = verifyOnly || (editing && !base.dimensionLocks && !goals.some(key => key in intent));
  if ((!directEdit && !base.dimensionLocks && !goals.some(key => key in intent) && !(intent[proportion] && base.profile.kind !== 'default')) ||
      (editing && (axes.some(key => key in intent) || proportion in intent))) return finish('invalid-request', 'input');
  const dimensions = { ...base.dimensions, ...patch };
  if ('rimRoundness' in patch && !('rimRadius' in patch)) delete dimensions.rimRadius;
  Object.freeze(dimensions);
  const rimEdit = 'rimMode' in patch || 'rimAngle' in patch;
  if (!validDimensions(dimensions) || (rimEdit && base.profile.sectionKind !== 'complete-exterior')) {
    return finish('invalid-request', 'input');
  }
  const fixed = Object.freeze({ ...base, dimensions });
  const settings = immutableGeometrySnapshot(geometryOptions);
  const full = record => {
    evaluations++;
    const result = prepared ? execution.evaluate(record) : deriveDesignGeometry(record, settings);
    last = result.physicalMeasurements;
    return result;
  };

  let size = { height: dimensions.height, diameter: dimensions.diameter };
  method = editing && directEdit ? 'construction-edit' : 'unchanged';
  if (!directEdit) {
    const geometry = full(base);
    constraints = Object.freeze(constraintsFor(intent, fixed, last));
    const c = constraints;
    const failure = unsupported(last, c);
    if (failure) return finish(failure, 'start');
    lastSupported = last;
    if ((c.brimMl != null && !positive(c.brimMl)) || (c.aspect != null && !positive(c.aspect))) {
      return finish('precision-limit', 'start');
    }
    const changed = Object.keys(patch).some(key => patch[key] !== base.dimensions[key]);
    if (changed || !alreadySatisfied(last, c)) {
      const compact = prepared
        ? size => execution.evaluate({ ...fixed, dimensions: { ...dimensions, ...size } }, true)
        : createTrialDerivation(fixed, settings);
      const outcome = findSize(geometry, c, proposed => {
        if (evaluations >= maxEvaluations - 1) return null;
        evaluations++;
        last = compact(proposed).physicalMeasurements;
        if (!unsupported(last, c)) lastSupported = last;
        return last;
      }, editing || !!base.dimensionLocks);
      method = outcome.method ?? null;
      if (outcome.reason) return finish(outcome.reason, 'search');
      size = outcome.size;
    }
  }

  if (evaluations >= maxEvaluations) return finish('evaluation-limit', 'verification');
  const candidate = Object.freeze({ ...fixed, dimensions: Object.freeze({
    ...dimensions, height: size.height, diameter: size.diameter
  }) });
  if (!validDimensions(candidate.dimensions)) return finish('invalid-size', 'verification');
  const geometry = full(candidate);
  const failure = verifySizing(fixed, candidate, last, constraints, measureErrors(last, constraints), directEdit, intent) ||
    (geometry.construction === 'growth' && last.material.available ?
      checkGrowthSize(geometry, candidate, constraints) : null);
  return finish(failure, failure ? 'verification' : 'verified', candidate);
}
