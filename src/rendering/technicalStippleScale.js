// Preserve the previous material's proportions at a 500 mm reference size:
// 2 mm spacing gives 250 cells across the characteristic dimension. One scalar
// applies to every object-space direction; there is no per-axis normalisation.
export const STIPPLE_REFERENCE_DIMENSION = 500;
export const STIPPLE_REFERENCE_SPACING = 2;

export function getTechnicalStippleScale(height, diameter, dotSize) {
  const characteristicDimension = Math.max(height, diameter);
  const scale = characteristicDimension / STIPPLE_REFERENCE_DIMENSION;
  return {
    spacing: STIPPLE_REFERENCE_SPACING * scale,
    dotSize: dotSize * scale
  };
}
