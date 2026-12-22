// The caller supplies the validated, scaled exterior and its source map.
// Only native CrossSection operations run against the installed WASM runtime.
import { growthRuntime } from './runtime';
import { authoredEnds } from './rimConstruction';
import { growSection } from './growthKernel';
import { validateGrowthSection } from './growthContract';
import { fullRimRadius, percentageLimit, roundByPercentage, roundRim } from './roundRim';
import { sub, unit } from './growthPlane';
import { classifyGrowth } from './growthCapacity';
import { profileBounds } from '../measurementExtrema';

const points = paths => paths.map(path => path.map(([x, y]) => ({ x, y })));

function scaledEnds(anchors, bounds, d) {
  if (!anchors) return {};
  const sx = d.diameter / (2 * bounds.maxX), sy = d.height / (bounds.maxY - bounds.minY);
  const point = p => p && ({ x: p.x * sx, y: p.y * sy });
  return authoredEnds(anchors.map(a => ({ ...point(a), c1: point(a.c1), c2: point(a.c2) })));
}

// Enclosed regions from the horizontal probe are diagnostic only. They
// never establish an opening, authorize sizing or add to liquid capacity.
function recordProbe(section, details) {
  if (!section.parts) {
    if (section.probeError) details.probeError = section.probeError;
    return [];
  }
  const enclosed = section.parts.filter(part => !part.open);
  details.openCount = section.parts.length - enclosed.length;
  details.enclosedCount = enclosed.length;
  return points(enclosed.flatMap(part => part.polygons));
}

export function constructGrowth(result, design, sourceBounds, options) {
  const { profile: exterior } = result.exterior;
  const { dimensions: d, profile } = design;
  const { rimMode: mode = 'normal', rimAngle: angle = 0 } = d;
  const rim = { mode, angle };
  const details = { engine: 'manifold-3d@4.0.0', coverageToleranceMm: 1e-6,
    cap: typeof mode === 'string' ? mode : null,
    angle: mode === 'custom' && Number.isFinite(angle) ? angle : 0, failureStage: null };
  result.construction = 'growth';
  result.diagnostics.growth = details;
  const reject = (reason, stage = 'Boolean result') => {
    details.failureStage = stage;
    result.material = { status: 'unsupported', reason };
    return result;
  };
  const runtime = growthRuntime();
  if (!runtime) return reject('manifold-unavailable', 'runtime');
  if (!['normal', 'horizontal', 'custom'].includes(mode) || !Number.isFinite(angle) || Math.abs(angle) > 70) {
    return reject('invalid-rim-termination', 'terminal cap');
  }
  if (exterior[0].x !== 0 || exterior.slice(1).some(p => p.x <= 0)) return reject('exterior-axis-contract', 'exterior');
  const source = exterior.map(p => [p.x, p.y]);
  const ends = profile.kind === 'bezier' ? scaledEnds(profile.editor.anchors, sourceBounds, d) : {};
  const tangent = unit(ends.last ?? sub(source.at(-1), source.at(-2)));
  if (mode === 'horizontal' && Math.abs(tangent[1]) <= 1e-8) {
    return reject('Horizontal face parallel to terminal wall', 'terminal cap');
  }
  const slope = mode === 'custom' ? Math.tan(angle * Math.PI / 180) :
    mode === 'horizontal' ? tangent[0] / tangent[1] : 0;
  // A down-sloping face would remove the supports needed to seat the
  // circles. An up-sloping face must retain its validated extension until
  // the flat disappears. The finished material, not this support, is sized.
  const percentage = d.rimRoundness;
  const useNormal = percentage === 100 || (percentage > 0 && slope > 0);
  let section;
  try {
    section = growSection(runtime.CrossSection, source, d.thickness, useNormal ? {} : rim, ends);
  } catch (error) {
    return reject(error.message || 'Material growth failed', error.stage);
  }
  details.exteriorCovered = section.coverage.covered;
  if (section.failure) {
    details.firstGap = section.coverage.missing[0];
    return reject(section.failure);
  }
  Object.assign(details, {
    capClippedAtAxis: section.capClippedAtAxis, maxArcSagittaMm: section.maxSagitta,
    route: section.route, terminalTangent: section.tangent, capEndpoints: [source.at(-1), section.cap]
  });
  const contours = points(section.polygons);
  result.material = { status: 'supported', contours, bounds: profileBounds(contours.flat()) };
  const { boundary, ...contract } = validateGrowthSection(result, section, d.thickness, options.material);
  result.growth = { topology: contract.topology, enclosedContours: recordProbe(section, details) };
  result.diagnostics.contract = contract;
  // Edits cannot publish an unfulfilled radius. An existing file with no
  // accepted predecessor can still show the selected sharp termination,
  // explicitly labelled and excluded from sizing and capacity until repaired.
  const refuseRounding = reason => {
    details.failureStage = 'rim rounding';
    result.material.reason = reason;
    return result;
  };
  if (!boundary) {
    // Preserve these drawable Boolean sections without putting a sealed or
    // disconnected liquid region through the single-ring measurement rules.
    const { reason, topology } = contract;
    if (reason === 'sealed-opening' || reason === 'multiple-material-rings' ||
        (reason === 'multiple-or-missing-axis-attachments' && topology.axisEdges > 1)) {
      if (percentage > 0 || d.rimRadius > 0) return refuseRounding('rim-radius-unsupported');
      result.material.reason = reason;
      return result;
    }
    return reject(reason, 'material validation');
  }

  // Keep this sharp ring in the derived geometry only. The worker can
  // verify a pointer stop against it without repeating the Boolean pass.
  const full = fullRimRadius(boundary, section.terminalStart, tangent, d.thickness);
  Object.assign(result.growth, { sharpBoundary: boundary, terminalStart: section.terminalStart,
    tangent, slope, fullRimRadius: full, ...(slope > 0 && !useNormal && { trimmedEnd: ends }) });
  if (percentage > 0 || d.rimRadius > 0) {
    const rounded = percentage > 0 ? roundByPercentage(result.growth, percentage, options.material) :
      roundRim(boundary, section.terminalStart, d.rimRadius, options.material);
    if (rounded.reason) return refuseRounding(rounded.reason);
    details.maxArcSagittaMm = Math.max(section.maxSagitta, rounded.boundary.rounding.maxSagittaMm);
    const { vertices } = rounded.boundary;
    result.material = { status: 'supported', boundary: rounded.boundary,
      contours: [vertices], bounds: profileBounds(vertices) };
    if (percentage > 0) {
      const { outerCap, innerCap } = rounded.boundary.rounding;
      details.capEndpoints = [outerCap, innerCap].map(i => [vertices[i].x, vertices[i].y]);
    }
  } else {
    result.material.boundary = boundary;
  }
  if (options.classification !== undefined && (!options.classification ||
      typeof options.classification !== 'object' || Array.isArray(options.classification))) {
    result.cavity = { status: 'invalid-input', reason: 'invalid-classification-options' };
    return result;
  }
  const { diagnostics, ...classified } = classifyGrowth(result, options, boundary);
  Object.assign(result, classified);
  Object.assign(result.diagnostics, diagnostics);
  return result;
}

export function orderedRoundnessLimit(geometry, options = {}) {
  const support = geometry.growth;
  if (!support?.sharpBoundary) return null;
  const d = geometry.physicalMeasurements.construction;
  const accepted = geometry.material.boundary?.rounding ? d.rimRoundness : 0;
  if (!support.trimmedEnd) return percentageLimit(support, options.material, accepted);
  // A sharp, inclined legacy section can have lost the inner support for
  // a full crown. Rebuild that support once on measurement/confirmation.
  const source = geometry.exterior.profile.map(p => [p.x, p.y]);
  try {
    const section = growSection(growthRuntime().CrossSection, source, d.thickness, {}, support.trimmedEnd);
    if (section.failure) return 0;
    const contours = points(section.polygons);
    const base = { exterior: geometry.exterior, material: { contours, bounds: profileBounds(contours.flat()) },
      diagnostics: { growth: { capEndpoints: [source.at(-1), section.cap] } } };
    const { boundary } = validateGrowthSection(base, section, d.thickness, options.material);
    if (!boundary) return 0;
    return percentageLimit({ ...support, sharpBoundary: boundary,
      fullRimRadius: fullRimRadius(boundary, section.terminalStart, support.tangent, d.thickness) }, options.material);
  } catch {
    return 0;
  }
}
