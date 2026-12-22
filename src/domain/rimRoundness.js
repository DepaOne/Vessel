// A short wall may have a much smaller reachable limit. Only the radius
// for a closed crown can establish the percentage of an older design.
export function roundnessPercent(dimensions, measurements) {
  const { rimRoundness, rimRadius } = dimensions;
  if (rimRoundness !== undefined) return rimRoundness;
  if (rimRadius === 0) return 0;
  const full = measurements?.rim?.fullRadiusMm;
  if (!(full > 0) || rimRadius > full + 1e-10) return null;
  return Math.min(100, (rimRadius / full) * 100);
}

export function compatibleRim(design, measurements) {
  const { dimensions: d, profile } = design;
  if (!(d.rimRadius > 0)) return null;
  // An old inclined face was positioned at its virtual sharp corner.
  // Moving that face on Open would move the physical rim.
  if ((d.rimMode === 'custom' && d.rimAngle) ||
      (d.rimMode === 'horizontal' && profile.sectionKind && !measurements.rim.normalToWall)) return null;
  if (profile.sectionKind && !measurements.material.available) return null;
  const rimRoundness = roundnessPercent(d, measurements);
  if (rimRoundness === null) return null;
  const dimensions = { ...d, rimRoundness };
  delete dimensions.rimRadius;
  return dimensions;
}
