import { solvePhysicalSize, verifyCurrentSize } from './dimensionSolve';
import { equalSnapshot, immutableGeometrySnapshot } from './geometryOwnership';
import { measureErrors, positive, storable } from './sizingVerification';

const proportions = 'preserveProfileProportions';
const fields = {
  height: 'height', diameter: 'diameter', wallThickness: 'thickness',
  rimMode: 'rimMode', rimAngle: 'rimAngle',
  rimRadius: 'rimRadius', rimRoundness: 'rimRoundness',
  fillPercentage: 'fillLevel', targetUsableVolume: 'workingMl'
};

function refused(reason, lockedWorkingMl, result = {}) {
  return { evaluations: 0, residuals: {}, ...result, ok: false, reason,
    stage: result.ok ? 'verification' : result.stage ?? 'input',
    lockedWorkingMl, design: null, measurements: null };
}

function accepted(result, lockedWorkingMl) {
  const { brimMl, workingMl } = result.measurements.capacity;
  return { ...result, requestedWorkingMl: result.design.dimensions.volume, achievedWorkingMl: workingMl,
    lockedWorkingMl, brimMl, exteriorOnly: !result.measurements.material.available };
}

// The execution owner and the accepting host share this exact mapping.
// A null request means that only the unchanged size needs verification.
export function planPhysicalEdit(design, intention, lock = null) {
  const { parameter, value } = intention ?? {};
  const toggle = parameter === 'lockVolume' || parameter === proportions;
  if (!design?.id || !design.dimensions || !design.profile || typeof parameter !== 'string' ||
      intention?.designId !== design.id || intention.type !== 'set-parameter' ||
      (lock !== null && !positive(lock)) ||
      (toggle ? typeof value !== 'boolean' : parameter === 'rimMode' ?
        !['normal', 'horizontal', 'custom'].includes(value) :
        !Object.prototype.hasOwnProperty.call(fields, parameter) || !Number.isFinite(value))) {
    return { reason: 'invalid-intention' };
  }
  const volumeEdit = parameter === 'targetUsableVolume';
  if (volumeEdit && !storable(value)) return { reason: 'invalid-parameter-value' };
  const base = parameter === proportions ?
    { ...design, preferences: { ...design.preferences, [proportions]: value } } :
    volumeEdit ? { ...design, dimensions: { ...design.dimensions, volume: value } } : design;

  // Toggling the preference leaves the accepted physical pair unchanged.
  if (toggle) return { base, request: null };
  const request = { [fields[parameter]]: value };
  // An old inclined cap stays in its original position until its first
  // explicit rim or wall edit. Solve the new placement from that real base.
  if ('rimRoundness' in intention) {
    if (!(design.dimensions.rimRadius > 0) || !['wallThickness', 'rimMode', 'rimAngle'].includes(parameter)) {
      return { reason: 'invalid-intention' };
    }
    request.rimRoundness = intention.rimRoundness;
  }
  if (lock !== null && !volumeEdit) request.workingMl = lock;
  return { base, request };
}

// The Volume lock is transient and supplied by the caller, never inferred from
// volumeMode, preferences or the last saved request.
export function editPhysicalDesign(design, intention, options = {}, execution) {
  const { lockedWorkingMl: lock = null } = options ?? {};
  if (!options) return refused('invalid-intention', lock);
  const { base, request, reason } = planPhysicalEdit(design, intention, lock);
  if (reason) return refused(reason, lock);
  const { parameter, value } = intention;
  if (request === null) {
    const result = verifyCurrentSize(base, options, execution);
    if (!result.ok) return refused(result.reason, lock, result);
    const achieved = result.measurements.capacity.workingMl;
    const next = parameter === proportions ? lock : value ? lock ?? achieved : null;
    if (parameter === 'lockVolume' && value && !positive(achieved)) {
      return refused('capacity-unavailable', lock, result);
    }
    if (next != null) {
      const residuals = measureErrors(result.measurements, { workingMl: next });
      if (!residuals.workingMl.passed) return refused('lock-mismatch', lock, { ...result, residuals });
      return accepted({ ...result, residuals }, next);
    }
    return accepted(result, next);
  }

  const result = solvePhysicalSize(base, request, options, execution);
  if (!result.ok) return refused(result.reason, lock, result);
  return accepted(result, parameter === 'targetUsableVolume' && lock !== null ? value : lock);
}

// The editor supplies a completed, freely edited source. Preview returns
// only a size proposal and evidence. Apply is a separate explicit request.
export function previewProfileResize(draft, options = {}) {
  const result = verifyProfileResize(draft, options);
  if (!result.ok) return result;
  const { height, diameter } = result.design.dimensions;
  return Object.freeze({ ...result, design: null, proposedSize: Object.freeze({ height, diameter }),
    basis: immutableGeometrySnapshot({ draft, options }) });
}

export function applyProfileResize(draft, preview, options = {}) {
  const lock = options?.lockedWorkingMl ?? null;
  if (!preview?.ok || !equalSnapshot(preview.basis, { draft, options })) {
    return refused('stale-preview', lock);
  }
  return verifyProfileResize(draft, options, preview.proposedSize ?? null);
}

export function profileResizeRequest(design, lock, fromDefault) {
  if (lock == null && !design.dimensionLocks) return null;
  // The generated cup has no active proportions switch. Its saved default
  // for future custom profiles cannot pin a second axis during drawing.
  return { ...(lock != null && { workingMl: lock }),
    ...(fromDefault && design.dimensionLocks && { preserveProfileProportions: false }) };
}

// A worker preview returns only the dimensions and measured evidence.
// The main-thread owner checks the draft basis before dispatching Apply.
export function verifyProfileResize(draft, options, proposedSize, execution) {
  const lock = options?.lockedWorkingMl ?? null;
  const request = profileResizeRequest(draft, lock, options?.draftFromDefault);
  if (!request) return refused('missing-volume-lock', null);
  const result = solvePhysicalSize(draft, request, options, execution);
  if (!result.ok) return refused(result.reason, lock, result);
  const { height, diameter } = result.design.dimensions;
  if (proposedSize !== undefined && !equalSnapshot({ height, diameter }, proposedSize)) {
    return refused('stale-preview', lock, result);
  }
  return accepted(result, lock);
}
