import { editUnifiedDesign } from '../domain/unifiedParameterEditing';
import { searchScalar, RELATIVE_PRECISION } from '../domain/capacitySearch';
import { equalSnapshot } from '../domain/geometryOwnership';
import { positive, validDimensions } from '../domain/sizingVerification';
import { defaultRimLayout } from '../domain/defaultRim';

// Generated vessels have no classified spill. Use the verified default size
// and the historical integral explicitly, never a substitute ordered result.
const fields = { height: 'height', diameter: 'diameter', wallThickness: 'thickness',
  rimRadius: 'rimRadius', rimRoundness: 'rimRoundness', fillPercentage: 'fillLevel', targetUsableVolume: 'volume' };
const axis = p => p === 'height' || p === 'diameter';
const matches = (actual, target) => positive(actual) && Math.abs(actual - target) <= target * RELATIVE_PRECISION;

function defaultPlan(design, ticket) {
  const { parameter, value, rimRoundness } = ticket.intent;
  const lock = ticket.lockedWorkingMl;
  const termination = parameter === 'rimMode' || parameter === 'rimAngle';
  const key = termination ? parameter : fields[parameter];
  const toggle = parameter === 'lockVolume';
  if (toggle ? typeof value !== 'boolean' : !key || (key !== 'rimMode' && !Number.isFinite(value))) return null;
  if (key === 'rimAngle' && design.dimensions.rimMode !== 'custom') return null;
  const dimensions = { ...design.dimensions, ...(!toggle && { [key]: value }) };
  // A legacy angled cut keeps its original position through Open. An
  // explicit rim or wall edit can adopt its equivalent percentage.
  if (rimRoundness !== undefined) {
    const { rimRadius, thickness } = design.dimensions;
    if (!(rimRadius > 0) || !(termination || key === 'thickness') ||
        !matches(rimRoundness, 200 * rimRadius / thickness)) return null;
    dimensions.rimRoundness = rimRoundness;
  }
  if (key === 'rimRoundness' || rimRoundness !== undefined) delete dimensions.rimRadius;
  const layout = defaultRimLayout(dimensions);
  if (key === 'height') dimensions.height -= layout.rise;
  if (!validDimensions(dimensions)) return null;
  // New edits on the parallel generator require circular fillets, even
  // though old default files can still carry a taller elliptical cap.
  if ((termination || key === 'rimRadius' || key === 'thickness') &&
      dimensions.rimRadius > dimensions.thickness / 2) return { reason: 'rim-radius-cap-limit' };
  const target = toggle ? null : key === 'volume' ? value : lock;
  const scale = x => ({ ...dimensions,
    height: dimensions.height * (key === 'height' ? 1 : x),
    diameter: dimensions.diameter * (key === 'diameter' ? 1 : x) });
  return { target, dimensions, scale, key, toggle, layout };
}

export function editGenerated(ticket, design, execution) {
  let evaluations = 0;
  const fail = reason => ({ ok: false, reason, evaluations });
  const { intent, lockedWorkingMl: lock, maxEvaluations } = ticket;
  if (design.profile.sectionKind) return fail('invalid-request');
  const read = candidate => {
    evaluations++;
    return execution.evaluate(candidate).physicalMeasurements;
  };
  let next = design, anchor = lock;
  if (design.profile.kind !== 'default') {
    // Untagged walls retain their historical sizing and explicit nominal basis.
    if (lock !== null || intent.parameter === 'lockVolume') return fail('legacy-volume-lock-unavailable');
    const result = editUnifiedDesign(design, intent, { maxEvaluations, currentProportions: true });
    if (!result.ok) return fail(result.reason);
    next = result.design;
    if (next.profile !== design.profile) return fail('legacy-conflict-changed');
  } else {
    const plan = defaultPlan(design, ticket);
    if (!plan) return fail('invalid-parameter-value');
    if (plan.reason) return fail(plan.reason);
    next = { ...design, dimensions: plan.dimensions };
    if (plan.target != null) {
      const { thickness, height, diameter, rimRoundness } = plan.dimensions;
      const { slope, inner, outer, radius } = plan.layout;
      const clearance = !slope || rimRoundness > 0 ? 0.1 : 1e-7;
      const minHeight = Math.max(thickness + 1e-7, thickness + inner + clearance, outer + radius + 1e-7);
      const minimum = Math.max(plan.key === 'height' ? 0 : minHeight / height,
        plan.key === 'diameter' ? 0 : (2 * thickness + 0.2) / diameter);
      const solution = searchScalar({
        target: plan.target, minimum, start: Math.max(1, minimum),
        degree: plan.key === 'height' ? 2 : plan.key === 'diameter' ? 1 : 3,
        maxEvaluations: maxEvaluations - 1,
        evaluate(x) {
          const dimensions = plan.scale(x);
          if (!validDimensions(dimensions)) return { available: false, status: 'unsupported' };
          const m = read({ ...design, dimensions });
          return { available: m.material.available, status: 'unsupported', value: m.generated?.historicalWorkingMl };
        }
      });
      if (!solution.ok) return fail(solution.reason);
      next.dimensions = plan.scale(solution.solution.x);
      if (lock !== null) anchor = plan.target;
    }
  }
  const measurements = read(next);
  const working = measurements.generated?.historicalWorkingMl;
  if (!Number.isFinite(working) || (design.profile.kind === 'default' && !measurements.material.available)) {
    if (measurements.material.reason === 'clamped-default-rim') return fail('rim-radius-wall-limit');
    return fail(measurements.material.reason || 'capacity-unavailable');
  }
  if (intent.parameter === 'lockVolume') anchor = intent.value ? lock ?? working : null;
  if (anchor !== null && !matches(working, anchor)) return fail('lock-mismatch');
  return { ok: true, stage: 'verified', reason: null, method: 'generated', design: next,
    evaluations, measurements, lockedWorkingMl: anchor };
}

export function checkGenerated(job, result) {
  const { ticket: t, design } = job;
  const { parameter, value } = t.intent;
  const { dimensions: d, preferences } = result.patch;
  const { generated, material } = result.measurements;
  const working = generated?.historicalWorkingMl;
  if (design.profile.sectionKind || !Number.isFinite(working) || working < 0 ||
      working !== generated.historicalBrimMl * (d.fillLevel / 100) ||
      Object.keys(result.patch).some(key => !['dimensions', 'preferences'].includes(key))) return false;
  const lock = t.lockedWorkingMl;
  if (design.profile.kind === 'default') {
    const plan = defaultPlan(design, t);
    if (!plan || plan.reason || !material.available || !equalSnapshot(preferences, design.preferences) ||
        d.rimRoundness !== plan.dimensions.rimRoundness || d.rimRadius !== plan.dimensions.rimRadius ||
        d.rimMode !== plan.dimensions.rimMode || d.rimAngle !== plan.dimensions.rimAngle ||
        !matches(material.height, d.height + plan.layout.rise) || material.diameter !== d.diameter) return false;
    const expectedLock = plan.toggle ? (value ? lock ?? working : null) : lock === null ? null : plan.target;
    if (expectedLock !== result.lockedWorkingMl || (expectedLock !== null && !matches(working, expectedLock))) return false;
    if (plan.target === null) return equalSnapshot(d, plan.dimensions);
    if (!matches(working, plan.target)) return false;
    if (!axis(parameter) && !matches(d.height / d.diameter, plan.dimensions.height / plan.dimensions.diameter)) return false;
    return Object.keys(d).every(k => (axis(k) && k !== parameter) || d[k] === plan.dimensions[k]);
  }
  const expected = parameter === 'preserveProfileProportions' ?
    { ...design.preferences, preserveProfileProportions: value } : design.preferences;
  const key = fields[parameter];
  if (lock !== null || result.lockedWorkingMl !== null || !equalSnapshot(preferences, expected) ||
      d.rimMode !== design.dimensions.rimMode || d.rimAngle !== design.dimensions.rimAngle ||
      (!key && parameter !== 'preserveProfileProportions') || (key && d[key] !== value)) return false;
  if (parameter === 'preserveProfileProportions') return equalSnapshot(d, design.dimensions);
  const { height, diameter } = design.dimensions;
  if (t.preserveProfileProportions && !matches(d.diameter / d.height, diameter / height)) return false;
  return Object.keys(d).every(k => axis(k) || k === key || (k === 'volume' && axis(parameter)) ||
    d[k] === design.dimensions[k]);
}
