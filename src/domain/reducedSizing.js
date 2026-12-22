// Eliminate one physical constraint before a Volume solve. These paths only
// propose construction inputs. The caller verifies the fixed axis, material
// and capacity branch on every trial, including a fresh final construction.
const positive = n => Number.isFinite(n) && n > 0;

function cylinder(height, diameter, t, brimMl) {
  const volume = 1000 * brimMl / Math.PI;
  if (height != null && height > t) {
    diameter = 2 * (t + Math.sqrt(volume / (height - t)));
  } else if (diameter != null && diameter > 2 * t) {
    height = t + volume / (diameter / 2 - t) ** 2;
  } else return null;
  return positive(height) && positive(diameter) ? { kind: 'direct', dimensions: { height, diameter } } : null;
}

// Flat foot, upright wall, horizontal shoulder, vertical descent and
// optionally an inward run on the standing plane. The outer miter adds t
// above and radially. The final inward run adds t below as well.
function rectangularReturn(points) {
  if (points.length !== 5 && points.length !== 6) return false;
  const [axis, foot, neck, shoulder, end, lip] = points;
  return axis.y === 0 && foot.y === 0 && foot.x === neck.x &&
    neck.y === shoulder.y && neck.x < shoulder.x && shoulder.x === end.x &&
    shoulder.y > end.y && (!lip || (end.y === 0 && lip.y === 0 && lip.x < end.x));
}

// Only these exact sections have constant allowances proved independently
// of the starting aspect. All proposals still require a fresh construction.
function allowances(points, t) {
  if (points.length === 3 && points[0].y === 0 && points[1].y === 0 &&
      points[1].x === points[2].x) return { height: 0, diameter: 0 };
  if (!rectangularReturn(points)) return null;
  return { height: points.length === 6 ? 2 * t : t, diameter: 2 * t };
}

export function directPair(geometry, { height, diameter }) {
  const m = geometry.physicalMeasurements;
  if (m.interpretation !== 'complete-exterior' || (m.construction.rimRoundness ?? m.construction.rimRadius) !== 0) return null;
  if ((m.construction.rimMode ?? 'normal') !== 'normal') return null;
  const extra = allowances(geometry.exterior.profile, m.construction.thickness);
  return extra && { height: height - extra.height, diameter: diameter - extra.diameter };
}

export function reducedSizing(geometry, { height, diameter, brimMl }) {
  const m = geometry?.physicalMeasurements;
  const points = geometry?.exterior?.profile;
  const fixedHeight = height != null;
  if (m?.interpretation !== 'complete-exterior' || !m.material.available || !m.capacity.available ||
      !points || fixedHeight === (diameter != null) || !positive(height ?? diameter) || !positive(brimMl)) return null;
  const { height: h, diameter: d, thickness: t, rimRadius } = m.construction;
  if ((m.construction.rimRoundness ?? rimRadius) !== 0 || (m.construction.rimMode ?? 'normal') !== 'normal') return null;

  const [axis, foot, tip] = points;
  if (points.length === 3 && axis.y === 0 && foot.y === 0) {
    if (tip.x === foot.x) return cylinder(height, diameter, t, brimMl);
    if (fixedHeight && tip.x > foot.x) {
      // Outward flare. k = radial run / h. The highest point is the
      // inner end of the normal cap, t k / hypot(1,k) above the tip.
      const run = tip.x - foot.x;
      const start = run / height;
      const size = k => {
        const rise = height - t * (k / Math.hypot(1, k));
        return { height: rise, diameter: rise * k * (d / run) };
      };
      const initial = size(start);
      if (![start, initial.height, initial.diameter].every(positive)) return null;
      return { kind: 'scalar', start, degree: 2, size };
    }
  }

  // On the exterior-controlled branch the authored extent supplies the
  // fixed axis. If the controlling feature changes, remeasurement must
  // still satisfy that axis. Never infer an allowance from one residual.
  const extra = allowances(points, t);
  if (extra) {
    if (fixedHeight) height -= extra.height;
    else diameter -= extra.diameter;
  } else {
    const key = fixedHeight ? 'height' : 'diameter';
    if (m.material[key] !== m.exterior[key]) return null;
  }
  if (!positive(height ?? diameter)) return null;
  return fixedHeight ?
    { kind: 'scalar', start: d, degree: 2, size: diameter => ({ height, diameter }) } :
    { kind: 'scalar', start: h, degree: 1, size: height => ({ height, diameter }) };
}
