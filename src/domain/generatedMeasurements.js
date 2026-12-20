import { analyzeOrderedContourIntersections } from '../utils/orderedContourIntersections';
import { profileBounds } from './measurementExtrema';

const at = (point, x, y) => point.x === x && point.y === y;
const agrees = (actual, expected, scale) =>
  Math.abs(actual - expected) <= 8 * Number.EPSILON * scale;

// The default generator has two parallel walls, a horizontal base and floor,
// and one inward cap above the shoulder. Strictly decreasing cap radii prove
// simplicity on this branch. Only the base and floor meet the axis closure.
function defaultFailure(points, bounds, { height, diameter, thickness, rimRadius }) {
  const outer = diameter / 2, inner = outer - thickness, shoulder = height - rimRadius;
  if (!(inner > 0 && inner < outer)) return 'invalid-default-bore';
  if (!(height > thickness)) return 'invalid-default-depth';
  if (rimRadius > Math.max(0, height - thickness - 0.1)) return 'clamped-default-rim';
  const end = points.length - 3;
  if (end < 3 || !at(points[0], 0, 0) || !at(points[1], outer, 0) ||
      !at(points[2], outer, shoulder) || !at(points[end + 1], inner, thickness) ||
      !at(points[end + 2], 0, thickness)) return 'invalid-default-traversal';

  // The last trig sample can differ from the ideal inner shoulder by roundoff.
  // Never snap the material or replace its measured extent by the request.
  const last = points[end];
  if ((end === 3) !== (rimRadius === 0) || !(last.x > 0 && last.x < outer && last.y > thickness) ||
      !agrees(last.x, inner, outer) || !agrees(last.y, shoulder, height) ||
      !agrees(bounds.maxY, height, height)) return 'invalid-default-cap';
  for (let i = 3; i < end; i++) {
    const { x, y } = points[i];
    if (!(x < points[i - 1].x && x > Math.max(inner, last.x) &&
          y > Math.max(shoulder, last.y))) return 'invalid-default-cap';
  }
  return null;
}

// A rounded historical cap can cross itself even when its brim is positive.
// Inspect only the cap for diagnostic evidence. Passing this check does not
// establish a closed, validated material section for an untagged wall.
function legacyEvidence(points, shoulderIndex, rimRadius) {
  if (rimRadius > 0 && shoulderIndex > 0 && shoulderIndex < points.length) {
    const shoulder = points[shoulderIndex];
    let end = shoulderIndex + 1;
    while (end < points.length && points[end].y >= shoulder.y) end++;
    const analysis = analyzeOrderedContourIntersections(points.slice(shoulderIndex, end));
    const crossing = analysis.intersections.find(hit => hit.classification === 'proper-crossing');
    if (crossing) return {
      reason: 'legacy-rim-self-intersection',
      edgeIndices: crossing.segmentIndices.map(index => index + shoulderIndex)
    };
  }
  return { reason: 'unverified-legacy-material' };
}

export function generatedMeasurements(result, dimensions) {
  const points = result.material.profile;
  if (result.material.status !== 'legacy' || !points?.length) return { generated: null, verified: false };
  const bounds = profileBounds(points);
  const basis = { basis: 'generated-profile', frame: 'construction' };
  if (!bounds || !Number.isFinite(bounds.maxY - bounds.minY) || !Number.isFinite(2 * bounds.maxX)) {
    return { verified: false, generated: { ...basis, bounds: null, height: null, diameter: null,
      verified: false, reason: 'invalid-generated-coordinates' } };
  }
  const evidence = bounds.minX < 0 ? { reason: 'negative-generated-radius' } :
    result.interpretation === 'default' ? { reason: defaultFailure(points, bounds, dimensions) } :
      legacyEvidence(points, result.exterior.profile?.length, dimensions.rimRadius);
  const verified = evidence.reason === null;
  return { verified, generated: { ...basis, bounds, height: bounds.maxY - bounds.minY,
    diameter: 2 * bounds.maxX, verified, ...evidence } };
}
