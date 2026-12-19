import {
  getCapacityForUsableVolumeMl, getDiameterForCapacity, getHeightForCapacity,
  getDimensionsForCapacity, getFilledVolumeMl
} from '../utils/vesselCapacity';
import { getCustomProfileCapacityMl, getDimensionsForCustomProfileCapacity } from '../utils/customProfileCapacity';
import { getDiameterForProfileHeight, getHeightForProfileDiameter } from '../utils/profileDimensions';
import { getDesignProfilePoints, profilesAgree } from './designProfile';

const parameters = new Set(['height', 'diameter', 'targetUsableVolume', 'wallThickness', 'rimRadius', 'fillPercentage', 'preserveProfileProportions']);

// Small adapter boundary for the existing App state. profilePoints is derived
// data supplied by the caller, never part of the returned persisted parameters.
export function resolveParameterEdit(current, intention, profilePoints) {
  if (!intention || intention.type !== 'set-parameter' || !parameters.has(intention.parameter)) {
    throw new Error('Unsupported parameter edit');
  }
  if (!current.id || intention.designId !== current.id) throw new Error('Parameter edit target does not match design');
  const { parameter, value } = intention;
  if (parameter === 'preserveProfileProportions' ? typeof value !== 'boolean' : !Number.isFinite(value)) {
    throw new Error('Parameter value must be a finite number, or a boolean for proportion locking');
  }
  if (profilePoints !== null && !Array.isArray(profilePoints)) throw new Error('Expected derived profile points or null');
  const dimensions = { ...current.dimensions };
  let preferences = current.preferences;
  const { height, diameter, volume, thickness, rimRadius, fillLevel } = current.dimensions;
  const sectionKind = current.profile?.sectionKind;
  const custom = profilePoints !== null;
  const customVolume = (h, d) => {
    const capacity = getCustomProfileCapacityMl(profilePoints, h, d, thickness, rimRadius, sectionKind);
    return capacity === null ? volume : Math.max(1, getFilledVolumeMl(capacity, fillLevel));
  };

  const scaleForTarget = (targetVolume, wall = thickness, rim = rimRadius, fill = fillLevel) => {
    const capacity = getCapacityForUsableVolumeMl(targetVolume, fill);
    return custom
      ? getDimensionsForCustomProfileCapacity(capacity, profilePoints, height, diameter, wall, rim, sectionKind)
      : getDimensionsForCapacity(capacity, height, diameter, wall, rim);
  };

  // Unsupported cavity: keep the target as an intention, permit construction
  // repairs, but never run a capacity solver on missing geometry.
  if (sectionKind === 'complete-exterior') {
    const capacity = getCustomProfileCapacityMl(profilePoints,height,diameter,thickness,rimRadius,sectionKind);
    const proposedWall = parameter === 'wallThickness' ? value : thickness;
    const proposedRim = parameter === 'rimRadius' ? value : rimRadius;
    const proposed = getCustomProfileCapacityMl(profilePoints,height,diameter,proposedWall,proposedRim,sectionKind);
    if (capacity === null || proposed === null) {
      if (parameter === 'targetUsableVolume' || parameter === 'fillPercentage') throw new Error('Capacity unavailable: resolve the interior limitation before using capacity-dependent controls.');
      if (parameter === 'wallThickness' || parameter === 'rimRadius') {
        dimensions.thickness=proposedWall; dimensions.rimRadius=proposedRim;
        if(proposed !== null) dimensions.volume=Math.max(1,getFilledVolumeMl(proposed,fillLevel));
        return {dimensions,preferences};
      }
    }
  }
  switch (parameter) {
    case 'height':
      if (custom) {
        dimensions.height = value;
        dimensions.diameter = preferences.preserveProfileProportions
          ? getDiameterForProfileHeight(profilePoints, value) : diameter;
        dimensions.volume = customVolume(value, dimensions.diameter);
      } else {
        dimensions.height = Math.max(value, thickness + 0.1);
        dimensions.diameter = getDiameterForCapacity(
          getCapacityForUsableVolumeMl(volume, fillLevel), dimensions.height, thickness, rimRadius
        );
      }
      break;
    case 'diameter':
      if (custom) {
        dimensions.diameter = value;
        dimensions.height = preferences.preserveProfileProportions
          ? getHeightForProfileDiameter(profilePoints, value) : height;
        dimensions.volume = customVolume(dimensions.height, value);
      } else {
        dimensions.diameter = Math.max(value, thickness * 2 + 0.2);
        dimensions.height = getHeightForCapacity(
          getCapacityForUsableVolumeMl(volume, fillLevel), dimensions.diameter, thickness, rimRadius
        );
      }
      break;
    case 'targetUsableVolume':
      Object.assign(dimensions, scaleForTarget(value), { volume: value });
      break;
    case 'wallThickness':
      Object.assign(dimensions, scaleForTarget(volume, value), { thickness: value });
      break;
    case 'rimRadius':
      Object.assign(dimensions, scaleForTarget(volume, thickness, value), { rimRadius: value });
      break;
    case 'fillPercentage': {
      const fill = Math.max(1, value);
      Object.assign(dimensions, scaleForTarget(volume, thickness, rimRadius, fill), { fillLevel: fill });
      break;
    }
    case 'preserveProfileProportions':
      preferences = { ...preferences, preserveProfileProportions: value };
      if (value && custom) {
        dimensions.diameter = getDiameterForProfileHeight(profilePoints, height);
        dimensions.volume = customVolume(height, dimensions.diameter);
      }
      break;
    default: break;
  }
  return { dimensions, preferences };
}

// Assumes a design already validated at the document boundary. Only the target
// profile is sampled, and unchanged source arrays/anchors/material remain shared.
export function editDesign(design, intention) {
  const next = resolveParameterEdit(design, intention, getDesignProfilePoints(design.profile));
  let profile = design.profile;
  if (profile.legacySamples) {
    const conflict = !profilesAgree(profile.legacySamples, profile.editor, next.dimensions.height, next.dimensions.diameter);
    if (conflict !== profile.conflict) profile = { ...profile, conflict };
  }
  return { ...design, ...next, profile };
}

// Copy the document shell and design index, not the inactive designs, source
// geometry, placements, workspace or migration data. No whole-document validation.
export function editDocumentDesign(document, intention) {
  if (!intention || !Object.prototype.hasOwnProperty.call(document.designs, intention.designId)) {
    throw new Error('Unknown parameter edit target');
  }
  const design = editDesign(document.designs[intention.designId], intention);
  return { ...document, designs: { ...document.designs, [design.id]: design } };
}
