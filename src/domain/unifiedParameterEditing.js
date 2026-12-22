import { createCapacityEvaluator, solveCapacity } from './capacitySolve';
import { MAX_EVALUATIONS } from './capacitySearch';
import { getDesignProfilePoints, profilesAgree } from './designProfile';
import { getDiameterForProfileHeight, getHeightForProfileDiameter } from '../utils/profileDimensions';
import { exteriorBounds } from '../utils/orderedExternalProfile';

// The physical contract is opt-in. Preserve the historical solver below
// for compatibility comparisons until the coordinated production switch.
export { editPhysicalDesign, previewProfileResize, applyProfileResize } from './physicalParameterEditing';

const proportionLock = 'preserveProfileProportions';
const parameters = new Set(['height', 'diameter', 'targetUsableVolume', 'wallThickness',
  'rimRadius', 'rimRoundness', 'fillPercentage', proportionLock]);
// Existing Ware dimension bounds. Solved sizes may exceed direct-input ranges.
const storable = value => Number.isFinite(value) && value >= 0.001;

function customSize(profile, dimensions, keepAspect, parameter, value) {
  let { height, diameter } = dimensions;
  if (parameter === 'height') height = value;
  if (parameter === 'diameter') diameter = value;
  if (keepAspect) {
    const points = getDesignProfilePoints(profile);
    if (!points?.length) return null;
    if (profile.sectionKind === 'complete-exterior') {
      // The explicit axis and the entire height span define the source ratio.
      const source = exteriorBounds(points);
      if (parameter === 'diameter') height = Number((diameter * source.height / source.diameter).toFixed(2));
      else diameter = Number((height * source.diameter / source.height).toFixed(2));
    } else if (parameter === 'diameter') {
      height = getHeightForProfileDiameter(points, diameter);
    } else {
      diameter = getDiameterForProfileHeight(points, height);
    }
  }
  return { height, diameter };
}

// Isolated Step 2A adapter for a validated Ware design. Only the design in a
// successful result is installable. Trial diagnostics stay outside that record.
export function editUnifiedDesign(design, intention, options = {}) {
  const fail = (reason, solve = null) => ({ ok: false, reason, design, solve });
  if (!design?.id || !['default', 'sampled', 'bezier'].includes(design.profile?.kind) ||
      !design.dimensions || !options || intention?.designId !== design.id ||
      intention.type !== 'set-parameter' || !parameters.has(intention.parameter)) return fail('invalid-intention');
  const { parameter, value } = intention;
  if ((parameter === proportionLock ? typeof value !== 'boolean' : !Number.isFinite(value)) ||
      (parameter === 'wallThickness' && !storable(value)) ||
      (parameter === 'targetUsableVolume' && !storable(value)) ||
      (parameter === 'rimRadius' && (value < 0 || value > 10)) ||
      (parameter === 'rimRoundness' && (value < 0 || value > 100 || design.profile.sectionKind)) ||
      (parameter === 'fillPercentage' && value > 100)) {
    return fail('invalid-parameter-value');
  }
  // An untagged historical wall retains its existing cap generator and
  // nominal sizing convention. Convert before creating its trial evaluator.
  if (parameter === 'rimRoundness' && 'rimRadius' in design.dimensions) {
    const dimensions = { ...design.dimensions, rimRoundness: value };
    delete dimensions.rimRadius;
    design = { ...design, dimensions };
  }
  const { dimensions, profile } = design;
  const custom = profile.kind !== 'default';
  const preferences = parameter === proportionLock
    ? { ...design.preferences, preserveProfileProportions: value } : design.preferences;
  const accept = (next, solve = null, measurement = null) => {
    let source = profile;
    if (profile.legacySamples && (next.height !== dimensions.height || next.diameter !== dimensions.diameter)) {
      const conflict = !profilesAgree(profile.legacySamples, profile.editor, next.height, next.diameter);
      if (conflict !== profile.conflict) source = { ...profile, conflict };
    }
    return { ok: true, reason: null, design: { ...design, profile: source, dimensions: next, preferences }, solve, measurement };
  };
  // The live legacy-wall path retains its nominal dimensions and integral.
  // The isolated Step 2A comparison still uses its historical drawing ratio.
  if (parameter === proportionLock && (options.currentProportions || !value || !custom)) return accept(dimensions);
  const keepCurrent = custom && options.currentProportions && preferences?.preserveProfileProportions;

  const { maxEvaluations = MAX_EVALUATIONS } = options;
  if (!Number.isSafeInteger(maxEvaluations) || maxEvaluations < 1 || maxEvaluations > MAX_EVALUATIONS) {
    return fail('invalid-request');
  }
  const evaluate = createCapacityEvaluator(design, options.geometryOptions);
  const direct = (patch, proposed) => {
    if (!proposed.exteriorValid || proposed.status === 'invalid-input') return fail(proposed.reason || 'invalid-exterior');
    const volume = proposed.available ? Math.max(1, proposed.workingMl) : dimensions.volume;
    return accept({ ...dimensions, ...patch, volume }, null, proposed);
  };
  const solve = (patch, mode = 'scale', target = dimensions.volume, start = null, prior = 0) => {
    // For ordered construction edits the proposed preflight is precisely
    // scale 1. Consume it once. Even an unchanged rounded answer is rechecked.
    const trial = d => {
      if (!start) return evaluate(d);
      const initial = start;
      start = null;
      return initial;
    };
    const result = solveCapacity(design, target, { ...options, patch, mode, preserveScale: keepCurrent,
      maxEvaluations: maxEvaluations - prior }, trial);
    result.evaluations += prior;
    return result.ok ? accept(result.dimensions, result) : fail(result.reason, result);
  };
  switch (parameter) {
    case 'height':
    case 'diameter':
    case proportionLock: {
      if (!custom) {
        return parameter === 'height'
          ? solve({ height: Math.max(value, dimensions.thickness + 0.1) }, 'diameter')
          : solve({ diameter: Math.max(value, 2 * dimensions.thickness + 0.2) }, 'height');
      }
      const other = parameter === 'height' ? 'diameter' : 'height';
      const patch = keepCurrent
        ? { [parameter]: value, [other]: dimensions[other] * (value / dimensions[parameter]) }
        : customSize(profile, dimensions, preferences?.preserveProfileProportions, parameter, value);
      if (!patch || !storable(patch.height) || !storable(patch.diameter)) {
        return fail('invalid-dimensions');
      }
      return direct(patch, evaluate(patch));
    }
    case 'rimRoundness':
      return solve({ rimRoundness: value });
    case 'wallThickness':
    case 'rimRadius': {
      const patch = parameter === 'wallThickness' ? { thickness: value } : { rimRadius: value };
      if (profile.sectionKind === 'complete-exterior') {
        const changed = value !== (parameter === 'wallThickness' ? dimensions.thickness : dimensions.rimRadius);
        if (changed && maxEvaluations < 2) return fail('evaluation-limit');
        const current = evaluate({});
        const proposed = changed ? evaluate(patch) : current;
        // A direct repair can restore a cavity or leave a valid open exterior.
        // Never reinterpret a failed target solve as permission to change size.
        if (!current.available || !proposed.available) return direct(patch, proposed);
        return solve(patch, 'scale', dimensions.volume, proposed, changed ? 1 : 0);
      }
      return solve(patch);
    }
    case 'targetUsableVolume':
      return solve({}, 'scale', value);
    case 'fillPercentage':
      return solve({ fillLevel: Math.max(1, value) });
    default:
      return fail('invalid-intention');
  }
}
