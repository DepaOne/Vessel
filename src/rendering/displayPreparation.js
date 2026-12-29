import { BufferAttribute, BufferGeometry, LatheGeometry } from 'three';
import { createOrderedLatheGeometry } from '../utils/orderedLatheGeometry';
import { getFillLineForProfile } from '../utils/revolvedProfileVolume';
import { prepareDerivedGeometry } from './derivedGeometryAdapter';
import { applyRoughness } from './displayTreatments';
import { displayBasis, displayPlan, validDisplaySpec } from './displayValidation';
import { latheEdges } from './latheEdges';
import { cavityStrength, insideSpan } from './solidMesh';

export { displayPoints, displayRings, displayTransfers, validDisplaySpec, validateDisplay } from './displayValidation';

const failure = reason => ({ ok: false, reason });
const validLoop = ring => Array.isArray(ring) && ring.length >= 3 && ring.every(p =>
  p && Number.isFinite(p.x) && p.x >= 0 && Number.isFinite(p.y));

// The material-growth study gives sharp corners separate shading normals.
// The ordered lathe removes zero-area strips. Never duplicate section points,
// change the contour used for measurements or join adjacent contours.
function creasePath(closed) {
  const path = [closed[0]];
  const crease = Math.cos(Math.PI / 6);
  for (let i = 1; i < closed.length - 1; i++) {
    const a = closed[i - 1], b = closed[i], c = closed[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, ex = c.x - b.x, ey = c.y - b.y;
    path.push(b);
    if (dx * ex + dy * ey < crease * Math.hypot(dx, dy) * Math.hypot(ex, ey)) path.push(b);
  }
  path.push(closed[0]);
  return path;
}

function meshArrays(points, sectors, section) {
  const geometry = section.ordered ? createOrderedLatheGeometry(points, sectors) : new LatheGeometry(points, sectors);
  try {
    geometry.translate(0, -section.frame.centerY, 0);
    applyRoughness(geometry, section.roughness);
    // Wireframe has no filled mesh. Keep the complete ordered profile at
    // each azimuth, even where shallow slopes fall below the crease angle.
    const edges = section.mode === 'surface' ? null :
      latheEdges(geometry, section.mode === 'technical' ? 18 : 1, section.ordered && section.mode === 'wireframe');
    const { position, normal, uv } = geometry.attributes;
    return { position: position.array, normal: normal.array, uv: uv.array,
      index: geometry.index.array, edges };
  } finally {
    geometry.dispose();
  }
}

// Pack independent strips in a single draw. Index offsets are by vertex,
// never by profile length. A hole has its own winding, poles and seam.
function pack(parts, vertices) {
  if (parts.length === 1) return parts[0];
  const size = key => parts.reduce((n, part) => n + part[key].length, 0);
  function join(key) {
    const data = new Float32Array(size(key));
    let offset = 0;
    for (const part of parts) {
      data.set(part[key], offset);
      offset += part[key].length;
    }
    return data;
  }
  const Index = vertices > 65535 ? Uint32Array : Uint16Array;
  const index = new Index(size('index'));
  let offset = 0, i = 0;
  for (const part of parts) {
    for (const vertex of part.index) index[i++] = vertex + offset;
    offset += part.position.length / 3;
  }
  return { position: join('position'), normal: join('normal'), uv: join('uv'), index,
    edges: parts[0].edges && join('edges') };
}

function visualBounds({ position, edges }) {
  const geometry = new BufferGeometry();
  const sphere = () => {
    geometry.computeBoundingSphere();
    const { center: { x, y, z }, radius } = geometry.boundingSphere;
    return { x, y, z, radius };
  };
  try {
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox;
    const bounds = { minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z };
    const meshSphere = sphere();
    if (edges) geometry.setAttribute('position', new BufferAttribute(edges, 3));
    return { bounds, sphere: meshSphere, edgeSphere: edges ? sphere() : null };
  } finally {
    geometry.dispose();
  }
}

function prepare(result, { mode, quality, roughness }) {
  const spec = { mode, quality, roughness };
  const adapted = prepareDerivedGeometry(result);
  if (!adapted.available) return failure(adapted.reason);
  const m = result.physicalMeasurements;
  const { ordered, group, contourOnly, bounds, shader } = displayBasis(m);
  let paths = [adapted.points];
  if (contourOnly) {
    const { contours, status } = result.material;
    if (status !== 'supported' || !Array.isArray(contours) || !contours.length || !contours.every(validLoop)) {
      return failure('invalid-material-contours');
    }
    paths = contours.map(ring => [...ring, ring[0]]);
  }
  const kind = contourOnly ? 'material' : adapted.kind;
  const rings = paths.map(path => path.length);
  const length = rings.reduce((n, count) => n + count, 0);
  if (!displayPlan(length, spec)) return failure('display-limit');
  const profile = new Float64Array(2 * length);
  let i = 0;
  for (const path of paths) for (const point of path) {
    profile[i++] = point.x;
    profile[i++] = point.y;
  }
  const { minY, maxY, maxX } = bounds;
  const { height, diameter } = group ?? m.construction;
  const section = {
    ok: true, ...spec, kind, ordered, closed: contourOnly || adapted.closed, profile, rings,
    frame: { height: maxY - minY, diameter: maxX * 2, centerY: (maxY + minY) / 2 },
    measurements: contourOnly ? null : { height, diameter, basis: group?.basis ?? 'nominal', units: 'mm' },
    exteriorMinY: minY, widestY: group?.widestY ?? (contourOnly ? minY : adapted.widestY),
    shaderScale: { height: shader.height, diameter: shader.diameter },
    fillLine: ordered ? null : getFillLineForProfile(result.cavity.profile, m.capacity.fillLevel)
  };
  if (mode === 'section') return { ...section, sectors: 0 };
  if (result.construction === 'growth' && kind === 'material') paths = paths.map(creasePath);
  if (mode === 'surface') section.solidSpan = insideSpan(paths[0], adapted.boundary, cavityStrength(m));
  const meshRings = paths.map(path => path.length);
  const plan = displayPlan(meshRings.reduce((n, count) => n + count, 0), spec);
  if (!plan) return failure('display-limit');
  const mesh = pack(paths.map(path => meshArrays(path, plan.sectors, section)), plan.vertices);
  return { ...section, sectors: plan.sectors, meshRings,
    triangles: mesh.index.length / 3, lines: mesh.edges ? mesh.edges.length / 6 : 0,
    ...mesh, ...visualBounds(mesh) };
}

// Called only on the verified final graph of a request. The physical cache
// owns no array referenced here, even when the same request is repeated.
export function prepareDisplay(result, spec) {
  if (!validDisplaySpec(spec)) return failure('invalid-display-spec');
  try {
    return prepare(result, spec);
  } catch {
    return failure('display-preparation-failed');
  }
}
