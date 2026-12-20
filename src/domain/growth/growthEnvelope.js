import { TOL, area, add, sub, mul, length, edgesOf, segmentIntersection, check } from './growthPlane';

// All route segments must be strictly in free space, apart from the
// departure at the physical tip. The candidate is still unclipped here.
function clear(a, b, edges, depart = false) {
  const span = length(sub(b, a));
  if (span <= TOL) return false;
  const start = depart ? add(a, mul(sub(b, a), Math.min(0.1, 4 * TOL / span))) : a;
  return !edges.some(([p, q]) => segmentIntersection(start, b, p, q));
}

function safeRoute(points, edges) {
  for (let i = 1; i < points.length; i++) {
    if (!clear(points[i - 1], points[i], edges, i === 1)) return false;
    for (let j = 1; j < i - 1; j++) {
      if (segmentIntersection(points[i - 1], points[i], points[j - 1], points[j])) return false;
    }
  }
  return true;
}

export function constructionMask(source, cap, polygons, thickness) {
  if (cap[0] === 0) {
    check(cap[1] > source[0][1] + TOL, 'temporary envelope', 'Axis closure conflicts with the base');
    return { poly: [...source, cap], route: 'axis' };
  }
  const edges = edgesOf(polygons);
  for (let i = 1; i < source.length; i++) edges.push([source[i - 1], source[i]]);
  edges.push([source.at(-1), cap]);
  const pad = Math.max(1, thickness);
  let right = 0, top = -Infinity, bottom = Infinity;
  for (const [[x, y]] of edges) {
    right = Math.max(x + pad, right);
    top = Math.max(y + pad, top);
    bottom = Math.min(y - pad, bottom);
  }
  // From the physical cap try a clear vertical exit, then lateral exits
  // around returns. No search segment participates in growth or capacity.
  const [x, y] = cap;
  const paths = [[[x, top]]];
  for (const offset of [0, -pad, pad, -2 * pad, bottom - y]) {
    for (const via of [x / 2, right, Math.min(x / 4, pad / 2)]) {
      const start = offset ? [[x, y + offset]] : [];
      paths.push([...start, [via, y + offset], [via, top]]);
    }
  }
  for (const path of paths) {
    const route = [cap, ...path, [0, top]];
    if (!safeRoute(route, edges)) continue;
    const poly = [...source, ...route];
    if (area(poly) > 1e-8) return { poly, route: 'overhead' };
  }
  check(false, 'temporary envelope', 'No clear route above the candidate material');
}

// Independent check for enclosed voids. Do not classify when the
// horizontal probe would cut through material.
// This optional region is never used as a construction mask.
export function diagnosticRegion(source, cap, polygons) {
  const axis = [0, cap[1]];
  if (axis[1] <= source[0][1] + TOL) return null;
  if (!cap[0]) return { poly: [...source, cap], axis };
  if (!clear(cap, axis, edgesOf(polygons), true)) return null;
  const poly = [...source, cap, axis];
  return area(poly) > 1e-8 ? { poly, axis } : null;
}
