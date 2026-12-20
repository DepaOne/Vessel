import { selectDrawableGeometry, selectGeometryMeasurements, selectVisualFillGeometry } from '../domain/geometrySelectors';

// Interpret explicit connectivity; never guess a cap, sort by height, or repair
// a disconnected boundary. The validated single-chain contract is intentional.
export function boundaryTraversal(boundary) {
  if (!boundary || typeof boundary.closed !== 'boolean' || !Array.isArray(boundary.vertices) || !Array.isArray(boundary.edges) || !boundary.edges.length) {
    throw new Error('Missing explicit boundary connectivity');
  }
  const { vertices, edges, closed } = boundary;
  const validIndex = index => Number.isInteger(index) && index >= 0 && index < vertices.length;
  const seen = new Set();
  const points = [];
  edges.forEach((edge, index) => {
    if (!edge || !validIndex(edge.from) || !validIndex(edge.to) || edge.from === edge.to ||
      (index && edges[index - 1].to !== edge.from) || seen.has(edge.from)) {
      throw new Error('Unsupported disconnected or repeated boundary traversal');
    }
    seen.add(edge.from);
    if (!index) points.push(vertices[edge.from]);
    points.push(vertices[edge.to]);
  });
  const closes = edges[edges.length - 1].to === edges[0].from;
  if (closes !== closed || (!closed && seen.has(edges[edges.length - 1].to))) throw new Error('Boundary closure disagrees with connectivity');
  if (!points.every(p => p && Number.isFinite(p.x) && p.x >= 0 && Number.isFinite(p.y))) throw new Error('Invalid drawable boundary coordinates');
  return points;
}

/** Read-only rendering projection of a unified result. No sampling, offsetting,
 * capacity calculation, default fallback or persisted source access. */
export function prepareDerivedGeometry(result) {
  const drawable = selectDrawableGeometry(result);
  const measurements = selectGeometryMeasurements(result);
  if (!drawable) return { available: false, reason: result?.exterior?.reason || 'no-current-drawable', measurements: null };
  if (drawable.kind === 'material' && drawable.boundary?.closed !== true) {
    return { available: false, reason: 'material-boundary-must-be-closed', measurements: null };
  }
  let points;
  try { points = drawable.boundary ? boundaryTraversal(drawable.boundary) : drawable.profile; }
  catch (error) { return { available: false, reason: error.message, measurements: null }; }
  if (!points || points.length < 2 || !points.every(p => p && Number.isFinite(p.x) && p.x >= 0 && Number.isFinite(p.y))) {
    return { available: false, reason: 'invalid-drawable-coordinates', measurements: null };
  }
  const bounds = points.reduce((b, p) => ({ minY: Math.min(b.minY, p.y), maxY: Math.max(b.maxY, p.y), radius: Math.max(b.radius, p.x) }),
    { minY: Infinity, maxY: -Infinity, radius: 0 });
  const exterior = result.exterior?.profile?.length ? result.exterior.profile : points;
  const exteriorMinY = exterior.reduce((min, p) => Math.min(min, p.y), Infinity);
  const widest = exterior.reduce((a, p) => p.x > a.x ? p : a, exterior[0]);
  return { available: true, kind: drawable.kind, points, boundary: drawable.boundary,
    closed: drawable.boundary ? drawable.boundary.closed : drawable.kind !== 'exterior',
    ordered: result.interpretation === 'complete-exterior',
    frame: { height: bounds.maxY - bounds.minY, diameter: bounds.radius * 2, centerY: (bounds.maxY + bounds.minY) / 2 },
    measurements, exteriorMinY, widestY: widest.y, fillLine: selectVisualFillGeometry(result) };
}
