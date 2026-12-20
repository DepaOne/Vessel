// Production-facing selectors. No dependency on offset algorithms or diagnostics.
const finite = Number.isFinite;
const pointsBounds = points => points?.length ? points.reduce((b, p) => ({
  minX: Math.min(b.minX, p.x), maxX: Math.max(b.maxX, p.x),
  minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y)
}), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity }) : null;

export function selectDrawableGeometry(result) {
  if (result?.material?.status === 'supported' && result.material.boundary?.vertices?.length) {
    return { kind: 'material', boundary: result.material.boundary, profile: result.material.boundary.vertices,
      bounds: result.material.bounds || pointsBounds(result.material.boundary.vertices) };
  }
  if (result?.material?.status === 'legacy' && result.material.profile?.length) {
    return { kind: 'legacy-material', profile: result.material.profile, boundary: null,
      bounds: result.material.bounds || pointsBounds(result.material.profile) };
  }
  if (result?.exterior?.status === 'valid' && result.exterior.profile?.length) {
    return { kind: 'exterior', profile: result.exterior.profile, boundary: null, bounds: pointsBounds(result.exterior.profile) };
  }
  return null;
}

// Existing drawing adapter uses the authored/nominal sizes. Keep this
// compatibility projection separate until coordinated consumer migration.
export function selectGeometryMeasurements(result) {
  const exterior = result?.exterior;
  if (!['valid', 'legacy'].includes(exterior?.status)) return null;
  const m = exterior.measurements;
  const height = m?.relative?.absoluteHeight ?? m?.height;
  const diameter = m?.diameter;
  return finite(height) && finite(diameter) ? { height, diameter, units: 'mm', basis: 'authored-exterior' } : null;
}

export function selectPhysicalMeasurements(result) {
  return result?.physicalMeasurements ?? null;
}

export function selectGeometryAvailability(result) {
  return Object.fromEntries(['exterior', 'material', 'cavity', 'opening', 'spill', 'capacity', 'fill'].map(stage => {
    const value = result?.[stage];
    return [stage, { status: value?.status ?? 'not-evaluated', reason: value?.reason ?? null,
      available: ['valid', 'supported', 'resolved', 'legacy'].includes(value?.status) }];
  }));
}

export function selectWorkingVolume(result, fillPercentage, requestedWorkingMl = null) {
  const capacity = result?.capacity;
  const brimMl = ['resolved', 'legacy'].includes(capacity?.status) && finite(capacity.brimMl) && capacity.brimMl >= 0
    ? capacity.brimMl : null;
  const fraction = finite(fillPercentage) && fillPercentage >= 1 && fillPercentage <= 100 ? fillPercentage / 100 : null;
  const computed = brimMl !== null && fraction !== null ? brimMl * fraction : null;
  // targetWorkingMl is the historical computed ordinate used by capacitySolve.
  // Only classified, integrated geometry can supply the new physical readout.
  return { brimMl, targetWorkingMl: computed,
    requestedWorkingMl: finite(requestedWorkingMl) ? requestedWorkingMl : null,
    achievedWorkingMl: selectPhysicalMeasurements(result)?.capacity.available ? computed : null,
    usableMl: result?.interpretation === 'complete-exterior' ? null : capacity?.usableMl ?? null,
    basis: 'percentage-of-geometric-brim-design-convention' };
}

export function selectVisualFillGeometry(result) {
  // Explicit fillHeight/sublevel volume is NOT a percentage-derived fill plane.
  if (result?.interpretation === 'complete-exterior') return null;
  return result?.fill?.visualGeometry ?? null;
}
