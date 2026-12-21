// The caller supplies the validated, scaled exterior and its source map.
// Only native CrossSection operations run against the installed WASM runtime.
import { growthRuntime } from './runtime';
import { authoredEnds } from './rimConstruction';
import { growSection } from './growthKernel';
import { validateGrowthSection } from './growthContract';
import { roundRim } from './roundRim';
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
  let section;
  try {
    section = growSection(runtime.CrossSection, source, d.thickness, rim, ends);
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
      if (d.rimRadius > 0) return refuseRounding('rim-radius-unsupported');
      result.material.reason = reason;
      return result;
    }
    return reject(reason, 'material validation');
  }

  if (d.rimRadius > 0) {
    const rounded = roundRim(boundary, section.terminalStart, d.rimRadius, options.material);
    if (rounded.reason) return refuseRounding(rounded.reason);
    details.maxArcSagittaMm = Math.max(section.maxSagitta, rounded.boundary.rounding.maxSagittaMm);
    const { vertices } = rounded.boundary;
    result.material = { status: 'supported', boundary: rounded.boundary,
      contours: [vertices], bounds: profileBounds(vertices) };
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
