import { RELATIVE_PRECISION } from './capacitySearch';
import { isWareIdentifier, validateParameters, validateSource } from '../utils/wareDocument';

export const positive = n => Number.isFinite(n) && n > 0;
export const storable = n => Number.isFinite(n) && n >= 0.001;
export const LENGTH_POLICY = Object.freeze({ absoluteMm: 1e-6, relative: 1e-7, internalMm: 1e-9, margin: 10 });
export const lengthTolerance = target => Math.min(LENGTH_POLICY.absoluteMm, LENGTH_POLICY.relative * target);
export const internalTolerance = target => Math.min(LENGTH_POLICY.internalMm, lengthTolerance(target) / LENGTH_POLICY.margin);

export function validSource(design) {
  if (!isWareIdentifier(design?.id)) return false;
  try {
    validateSource(design.profile);
    return true;
  } catch {
    return false;
  }
}

export function validDimensions(d) {
  try {
    validateParameters(d);
    return true;
  } catch {
    return false;
  }
}

function error(actual, target, tolerance) {
  const signed = Number.isFinite(actual) ? actual - target : null;
  const absolute = signed === null ? null : Math.abs(signed);
  return { actual, target, signed, absolute, relative: absolute === null ? null : absolute / target,
    tolerance, passed: absolute !== null && absolute <= tolerance };
}

export function measureErrors(m, constraints) {
  const errors = {};
  for (const key of ['height', 'diameter']) {
    const target = constraints[key];
    if (target != null) errors[key] = error(m.material[key], target, lengthTolerance(target));
  }
  for (const key of ['workingMl', 'brimMl']) {
    const target = constraints[key];
    if (target != null) errors[key] = error(m.capacity[key], target, target * RELATIVE_PRECISION);
  }
  if (constraints.aspect != null || constraints.scaleRatio != null) {
    const { height, diameter } = constraints.aspect == null ? m.construction : m.material;
    const k = constraints.aspect ?? constraints.scaleRatio;
    errors.aspect = error(diameter, k * height, lengthTolerance(diameter));
    errors.ratio = error(diameter / height, k, k * LENGTH_POLICY.relative);
  }
  return errors;
}

export function unsupported(m, constraints) {
  if (!m.material.available) {
    if (m.diagnostics.engine && (m.construction.rimRoundness ?? m.construction.rimRadius) > 0 &&
        m.material.reason) return m.material.reason;
    return 'material-unavailable';
  }
  if (constraints.brimMl == null) return null;
  if (!m.capacity.workingAvailable || !positive(m.capacity.brimMl) || !m.spill.branch) {
    return m.diagnostics.cavity === 'ambiguous' ? 'ambiguous-cavity' : 'capacity-unavailable';
  }
  return m.spill.branch === constraints.branch ? null : 'capacity-branch-changed';
}

// Size proposals can change h,d only. The caller owns an immutable source
// and has already incorporated the explicit parameter edit into fixed.
export function verifySizing(fixed, proposed, m, constraints, errors, directEdit, request) {
  const d = proposed.dimensions;
  if (proposed.profile !== fixed.profile || proposed.id !== fixed.id ||
      m.capacity.fillLevel !== d.fillLevel ||
      Object.keys(m.construction).some(key => m.construction[key] !== d[key]) ||
      Object.keys(fixed.dimensions).some(key => (directEdit || (key !== 'height' && key !== 'diameter')) &&
        d[key] !== fixed.dimensions[key])) return 'protected-input-changed';
  // A rim edit must produce the selected cap and both fillets. A thinner
  // wall must not silently discard an active rounded interior either.
  const requiresRim = request && ('rimMode' in request || 'rimAngle' in request || 'rimRoundness' in request ||
    (m.diagnostics.engine && (d.rimRoundness ?? d.rimRadius) > 0 && ('rimRadius' in request || 'thickness' in request)));
  if (requiresRim && !m.material.available) return m.material.reason ?? 'material-unavailable';
  // Other direct repairs can explicitly leave only the authored exterior.
  if (directEdit && m.exterior.available && m.diagnostics.material === 'unsupported') return null;
  const failure = unsupported(m, constraints);
  if (failure) return failure;
  if (Object.values(errors).some(e => !e.passed)) {
    return constraints.overdetermined ? 'incompatible-constraints' : 'precision-limit';
  }
  return null;
}
