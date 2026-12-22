import { createDefaultCupProfile } from '../utils/defaultCupProfile';
import { signedArea } from './growth/growthContract';
import { rimLimit, roundByPercentage, roundRim } from './growth/roundRim';

// On this parallel wall the two equal radii meet at half the wall width.
// Seat the outer circle one radius below the end. Only the remaining
// width between the two centres carries the selected slope. At 100% the
// centres coincide, so the same semicircle serves every termination.
export function defaultRimLayout({ thickness, rimRadius, rimRoundness, rimMode, rimAngle }) {
  const slope = rimMode === 'custom' ? Math.tan((rimAngle ?? 0) * Math.PI / 180) : 0;
  if (rimRoundness !== undefined) {
    const radius = thickness / 2 * (rimRoundness / 100);
    const drop = (thickness - 2 * radius) * slope;
    return { radius, slope: rimRoundness === 100 ? 0 : slope, outer: radius,
      inner: radius + drop, rise: Math.max(0, -drop) };
  }
  // Legacy millimetre files anchor the virtual sharp cut to the outer end.
  const inset = rimRadius * Math.hypot(1, slope);
  const outer = inset + rimRadius * slope;
  const inner = inset + (thickness - rimRadius) * slope;
  return { radius: rimRadius, slope, outer, inner, rise: rimRadius - Math.min(outer, inner) };
}

// The level generator reserves 0.1 mm above its floor. Avoid rejecting
// decimal contact (e.g. 4.1 - 3 - 0.1) solely because of subtraction noise.
function floorRun(height, thickness) {
  return height - thickness - 0.1 + 8 * Number.EPSILON * height;
}

export function levelRimClearance(height, thickness) {
  return Math.max(0, floorRun(height, thickness));
}

// Provide the same directed material supports as the ordered boundary.
// A rising face extends the bore, while the outer endpoint stays fixed.
function inclinedRing({ height, diameter, thickness }, slope) {
  const tip = height - thickness * slope;
  const outer = diameter / 2, inner = outer - thickness;
  if (height <= thickness || tip <= thickness || inner <= 0) return null;
  const vertices = [{ x: 0, y: 0 }, { x: outer, y: 0 }, { x: outer, y: height },
    { x: inner, y: tip }, { x: inner, y: thickness }, { x: 0, y: thickness }];
  const roles = ['exterior', 'exterior', 'rim-closure', 'interior', 'interior', 'axis-closure'];
  const edges = roles.map((role, i) => ({ role, from: i, to: (i + 1) % roles.length,
    sourceSegmentIndex: [0, 1, null, 1, 0, null][i] }));
  return { vertices, edges, signedArea: signedArea(vertices) };
}

// The floor can limit a radius before the flat disappears. Return a true
// percentage of full closure, leaving the unreachable part of the range
// unavailable. An inclined face can move its inner contact up as r grows.
export function defaultRoundnessLimit(d, heldHeight) {
  // With a rising cut and a fixed crest, construction height follows
  // the angle. The inner tangent stays one radius below the held height.
  if (heldHeight != null && d.rimMode === 'custom' && d.rimAngle < 0) {
    d = { ...d, height: heldHeight, rimMode: 'normal' };
  }
  const { thickness, height, diameter } = d;
  if (diameter <= 2 * thickness || height <= thickness) return 0;
  const room = floorRun(height, thickness);
  if (room >= thickness / 2) return 100;
  const { slope } = defaultRimLayout({ ...d, rimRoundness: 0 });
  if (slope >= 0.5) return 0;
  const radius = Math.max(0, (room - thickness * slope) / (1 - 2 * slope));
  const percent = radius / (thickness / 2) * 100;
  const accepted = d.rimRoundness > 0 && defaultRimLayout(d).inner <= room ? d.rimRoundness : 0;
  return Math.max(accepted, Math.floor(percent * 1e5) / 1e5);
}

export function defaultRimLimit(d) {
  const { slope } = defaultRimLayout(d);
  if (!slope) {
    // On the existing level generator the two quarter circles meet after
    // consuming the flat. Its inner wall must also clear the floor by 0.1 mm.
    if (d.diameter <= 2 * d.thickness) return 0;
    return Math.min(10, d.thickness / 2, levelRimClearance(d.height, d.thickness));
  }
  const sharp = inclinedRing(d, slope);
  return sharp ? rimLimit(sharp, 1, undefined, d.rimRadius) : 0;
}

export function defaultSection(d) {
  const { slope, radius, inner } = defaultRimLayout(d);
  const seated = d.rimRoundness !== undefined && radius > 0;
  if (seated && inner > floorRun(d.height, d.thickness)) return { reason: 'rim-radius-wall-limit' };
  // Normal and Horizontal coincide. Preserve the historical geometry and
  // volume of saved default designs, including their past elliptical caps.
  if (!slope) return createDefaultCupProfile(d.height, d.diameter, d.thickness, radius);
  const sharp = inclinedRing(d, seated && slope > 0 ? 0 : slope);
  if (!sharp) return { reason: 'rim-radius-wall-limit' };
  const { boundary, reason } = seated ? roundByPercentage({ sharpBoundary: sharp, terminalStart: 1,
    tangent: [0, 1], slope, fullRimRadius: d.thickness / 2 }, d.rimRoundness) :
    radius ? roundRim(sharp, 1, radius) : { boundary: sharp };
  if (reason) return { reason };
  const { vertices: points } = boundary;
  // Trace from the axis to the first highest point. The descending dry
  // part of the inclined rim must not enter capacity or the fill line.
  let crest = points.length - 3;
  for (let i = crest - 1; i >= 2; i--) if (points[i].y > points[crest].y) crest = i;
  return { points, innerPoints: points.slice(crest).reverse() };
}
