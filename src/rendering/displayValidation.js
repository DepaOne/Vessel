import { MAX_EDITOR_SAMPLE_WORK } from '../utils/profileLimits';
import { finalSectors } from './displayTreatments';
import { validInsideSpan } from './solidMesh';

const finite = Number.isFinite;

export function validDisplaySpec(spec) {
  return !!spec && ['surface', 'wireframe', 'technical', 'section'].includes(spec.mode) &&
    ['full', 'preview'].includes(spec.quality) && finite(spec.roughness) &&
    spec.roughness >= 0 && spec.roughness <= 1;
}

// Cap work before Three allocates its temporary JS arrays and edge maps.
// At most six indices per lathe quad and one six-float line per triangle
// side. The byte bound covers transferable arrays, not transient JS heap.
export function displayPlan(count, spec) {
  if (!Number.isInteger(count) || count < 2 || count > MAX_EDITOR_SAMPLE_WORK + 1) return null;
  if (spec.mode === 'section') return { sectors: 0 };
  const full = finalSectors(count);
  const projected = (full + 1) * count;
  const sectors = spec.quality === 'full' || projected <= 4096 ? full :
    Math.min(full, projected > 100000 ? 12 : 16);
  const vertices = (sectors + 1) * count;
  const indices = sectors * (count - 1) * 6;
  const lines = spec.mode === 'surface' ? 0 : indices;
  const bytes = count * 16 + vertices * 32 + indices * 4 + lines * 24;
  return vertices <= 270000 && bytes <= 52 * 1024 * 1024 ? { sectors, vertices, indices } : null;
}

// Every transferred view exclusively owns its whole, fixed-size buffer.
const whole = (a, Type) => ArrayBuffer.isView(a) &&
  Object.prototype.toString.call(a) === '[object ' + Type.name + ']' &&
  Object.prototype.toString.call(a.buffer) === '[object ArrayBuffer]' &&
  !a.buffer.resizable && a.byteOffset === 0 && a.byteLength === a.buffer.byteLength;

export function displayTransfers(p) {
  if (!p?.ok) return [];
  const arrays = [p.profile];
  if (p.mode !== 'section') arrays.push(p.position, p.normal, p.uv, p.index);
  if (p.edges) arrays.push(p.edges);
  return arrays.map(view => view.buffer);
}

export function displayRings({ profile, rings }) {
  let i = 0;
  return rings.map(count => Array.from({ length: count }, () => ({ x: profile[i++], y: profile[i++] })));
}

export function displayPoints(p) {
  return displayRings(p)[0];
}

// Certified material takes precedence. A sealed/void preview may have exact
// contour extents for framing without an authoritative overall dimension.
export function displayBasis(m) {
  const ordered = m.interpretation === 'complete-exterior';
  const contourOnly = ordered && !m.material.available && !!m.contourBounds;
  const group = m.material.available ? m.material : ordered && !contourOnly ? m.exterior : null;
  return {
    ordered, contourOnly, group,
    bounds: contourOnly ? m.contourBounds : (group ?? m.generated).bounds,
    shader: ordered ? m.exterior : m.construction
  };
}

function validSection(p, m) {
  const { profile, frame, measurements: labels, shaderScale, fillLine } = p;
  const { ordered, group, contourOnly, bounds, shader } = displayBasis(m);
  const expected = group ?? m.construction;
  const { minX, maxX, minY, maxY } = bounds;
  const closed = !ordered || m.material.available || contourOnly;
  if (contourOnly ? labels !== null : labels.basis !== (group?.basis ?? 'nominal') || labels.units !== 'mm' ||
      labels.height !== expected.height || labels.diameter !== expected.diameter) return false;
  if (p.ordered !== ordered || p.closed !== closed ||
      p.kind !== (ordered ? (closed ? 'material' : 'exterior') : 'legacy-material') ||
      shaderScale.height !== shader.height || shaderScale.diameter !== shader.diameter ||
      !finite(p.widestY) || p.widestY < minY || p.widestY > maxY ||
      p.exteriorMinY !== minY || (group && p.widestY !== group.widestY) ||
      frame.height !== maxY - minY || frame.diameter !== maxX * 2 ||
      frame.centerY !== (maxY + minY) / 2 || !finite(frame.centerY)) return false;
  if (fillLine !== null && (ordered || !finite(fillLine.radius) || fillLine.radius < 0 || !finite(fillLine.y))) return false;
  if (!Array.isArray(p.rings) || !p.rings.length || (!contourOnly && p.rings.length !== 1)) return false;
  let start = 0;
  for (const count of p.rings) {
    const end = start + 2 * count;
    if (!Number.isInteger(count) || count < 2 || end > profile.length) return false;
    if (ordered && closed && (count < 4 || profile[start] !== profile[end - 2] ||
        profile[start + 1] !== profile[end - 1])) return false;
    start = end;
  }
  if (start !== profile.length) return false;
  if (ordered && !p.closed && (profile[0] !== m.first.radius || profile[1] !== m.first.y ||
    profile.at(-2) !== m.terminal.radius || profile.at(-1) !== m.terminal.y)) return false;
  let lo = Infinity, hi = -Infinity, inner = Infinity, outer = -Infinity;
  for (let i = 0; i < profile.length; i += 2) {
    const r = profile[i], y = profile[i + 1];
    if (!finite(r) || r < 0 || !finite(y)) return false;
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
    inner = Math.min(inner, r);
    outer = Math.max(outer, r);
  }
  return inner === minX && outer === maxX && lo === minY && hi === maxY;
}

// Check the transmitted visual bounds against the actual display floats.
// They can differ from the exact profile bounds through sector spacing,
// single precision and intentional displacement. Never use them as labels.
function validBounds(a, sphere, box, edges) {
  const { x, y, z, radius } = sphere;
  if (![x, y, z, radius].every(finite)) return false;
  if (!a.length) return edges && !x && !y && !z && !radius;
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, maxSq = 0;
  for (let i = 0; i < a.length; i += 3) {
    const u = a[i], v = a[i + 1], w = a[i + 2];
    minX = Math.min(minX, u);
    minY = Math.min(minY, v);
    minZ = Math.min(minZ, w);
    maxX = Math.max(maxX, u);
    maxY = Math.max(maxY, v);
    maxZ = Math.max(maxZ, w);
    maxSq = Math.max(maxSq, (u - x) ** 2 + (v - y) ** 2 + (w - z) ** 2);
  }
  if (x !== (minX + maxX) / 2 || y !== (minY + maxY) / 2 || z !== (minZ + maxZ) / 2 ||
      radius !== Math.sqrt(maxSq)) return false;
  return edges ? minX >= box.minX && minY >= box.minY && minZ >= box.minZ &&
    maxX <= box.maxX && maxY <= box.maxY && maxZ <= box.maxZ :
    minX === box.minX && minY === box.minY && minZ === box.minZ &&
    maxX === box.maxX && maxY === box.maxY && maxZ === box.maxZ;
}

// The first meridian reaches the maximum positive radius. Translation and
// displacement each write back to Float32. Require their exact rounding
// envelope independently of the reported mesh box and physical label.
function fitsSection({ frame, bounds, roughness }, section) {
  const radius = Math.fround(section.maxX);
  const limit = Math.fround(radius * (1 + roughness / 2));
  const low = Math.fround(Math.fround(section.minY) - frame.centerY);
  const high = Math.fround(Math.fround(section.maxY) - frame.centerY);
  return bounds.minX >= -limit && bounds.maxX <= limit && bounds.minZ >= -limit && bounds.maxZ <= limit &&
    bounds.maxZ >= Math.fround(radius * (1 - roughness / 2)) &&
    bounds.minY >= Math.fround(low - roughness / 4) && bounds.minY <= Math.fround(low + roughness / 4) &&
    bounds.maxY >= Math.fround(high - roughness / 4) && bounds.maxY <= Math.fround(high + roughness / 4);
}

// Lathe quads emit (a,b,d) then (c,d,b), possibly omitting either collapsed
// triangle. Check winding, forward progress and absence of inter-ring bridges.
function validTriangles({ index, meshRings, sectors }) {
  let ring = 0, start = 0, stride = meshRings[0], end = stride * (sectors + 1), previous = -1;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    while (a >= end) {
      if (++ring === meshRings.length) return false;
      stride = meshRings[ring];
      start = end;
      end += stride * (sectors + 1);
    }
    const second = a > b;
    const base = second ? b - 1 : a;
    const order = 2 * base + Number(second);
    if (order <= previous || base < start || base + stride + 1 >= end ||
        (base - start) % stride === stride - 1 ||
        (second ? a !== b + stride || c !== a - 1 : b !== a + stride || c !== a + 1)) return false;
    previous = order;
  }
  return true;
}

function validMesh(p, plan) {
  const { vertices, indices } = plan;
  const { position, normal, uv, index, edges } = p;
  if (!whole(position, Float32Array) || position.length !== vertices * 3 ||
      !whole(normal, Float32Array) || normal.length !== vertices * 3 ||
      !whole(uv, Float32Array) || uv.length !== vertices * 2 ||
      !(whole(index, Uint16Array) || whole(index, Uint32Array)) ||
      !index.length || index.length > indices || index.length % 3 || index.length !== p.triangles * 3 ||
      (!p.ordered && index.length !== indices)) return false;
  if (p.mode === 'surface') {
    if (edges !== null || p.edgeSphere !== null || p.lines !== 0) return false;
  } else if (!whole(edges, Float32Array) || edges.length % 6 || edges.length > index.length * 6 ||
      edges.length !== p.lines * 6 || !validBounds(edges, p.edgeSphere, p.bounds, true)) return false;
  if (!validTriangles(p)) return false;
  for (let i = 0; i < normal.length; i++) if (!finite(normal[i])) return false;
  for (let i = 0; i < uv.length; i++) if (!(uv[i] >= 0 && uv[i] <= 1)) return false;
  return validBounds(position, p.sphere, p.bounds, false);
}

// The host checks the transport identity and the physical reply first.
// Reject malformed data before passing any typed array to Three.
export function validateDisplay(p, spec, measurements) {
  try {
    if (p?.ok !== true || !validDisplaySpec(spec) || p.mode !== spec.mode ||
        p.quality !== spec.quality || p.roughness !== spec.roughness ||
        !whole(p.profile, Float64Array)) return false;
    if (!displayPlan(p.profile.length / 2, spec) || !validSection(p, measurements)) return false;
    if (spec.mode === 'section') return p.sectors === 0 && !p.position && !p.normal && !p.uv && !p.index && !p.edges;
    if (!Array.isArray(p.meshRings) || p.meshRings.length !== p.rings.length) return false;
    let count = 0;
    for (let i = 0; i < p.rings.length; i++) {
      const n = p.meshRings[i];
      if (!Number.isInteger(n) || n < p.rings[i] || n > 2 * p.rings[i]) return false;
      count += n;
    }
    const plan = displayPlan(count, spec);
    if (!plan) return false;
    if (p.sectors !== plan.sectors || !validMesh(p, plan) || !fitsSection(p, displayBasis(measurements).bounds)) return false;
    if (spec.mode === 'surface' && !validInsideSpan(p, measurements)) return false;
    const buffers = displayTransfers(p);
    return new Set(buffers).size === buffers.length;
  } catch {
    return false;
  }
}
