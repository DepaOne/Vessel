import { EdgesGeometry, MathUtils, REVISION, Triangle, Vector3 } from 'three';

// Three r169 EdgesGeometry welds rounded position triplets. Assign each
// triplet its own ID once, even at the seam, at poles and after displacement.
// Never apply this rounding to the actual drawn coordinates.
function positionIds(points) {
  const ids = new Uint32Array(points.length / 3);
  const rounded = new Float64Array(points.length);
  // Mix both words of each rounded number. Looking only at low integer
  // bits makes very large coordinates collide in one slot. Like Three's
  // string keys, the table identifies -0 with +0.
  const words = new Uint32Array(rounded.buffer);
  const welds = new Uint32Array(2 ** Math.ceil(Math.log2(Math.max(1, ids.length * 2))));
  const mask = welds.length - 1;
  for (let i = 0; i < ids.length; i++) {
    const offset = i * 3;
    const x = rounded[offset] = Math.round(points[offset] * 1e4) || 0;
    const y = rounded[offset + 1] = Math.round(points[offset + 1] * 1e4) || 0;
    const z = rounded[offset + 2] = Math.round(points[offset + 2] * 1e4) || 0;
    const w = offset * 2;
    const hash = Math.imul(words[w] ^ words[w + 1], 73856093) ^
      Math.imul(words[w + 2] ^ words[w + 3], 19349663) ^
      Math.imul(words[w + 4] ^ words[w + 5], 83492791);
    let slot = (hash ^ (hash >>> 16)) & mask;
    while (welds[slot]) {
      const k = (welds[slot] - 1) * 3;
      if (x === rounded[k] && y === rounded[k + 1] && z === rounded[k + 2]) break;
      slot = (slot + 1) & mask;
    }
    if (!welds[slot]) welds[slot] = i + 1;
    ids[i] = welds[slot] - 1;
  }
  return ids;
}

const next = i => i % 3 === 2 ? i - 2 : i + 1;

// At most one occupied slot per directed triangle side. Keep the load at
// most one half even for fully disjoint triangles. Hash collisions compare
// exact endpoint IDs. Zero is empty, negative is a retained matched slot.
function directedSlots(ids, index) {
  const entries = new Int32Array(2 ** Math.ceil(Math.log2(Math.max(1, index.length * 2))));
  const mask = entries.length - 1;
  function locate(u, v) {
    let slot = (Math.imul(u, 73856093) ^ Math.imul(v, 19349663)) & mask;
    while (entries[slot]) {
      const j = Math.abs(entries[slot]) - 1;
      if (ids[index[j]] === u && ids[index[next(j)]] === v) break;
      slot = (slot + 1) & mask;
    }
    return slot;
  }
  return { entries, locate };
}

// Only for preflighted, indexed lathe triangles. Keep insertion order and
// matched slots, as repeated, coincident or reversed triangles can revisit
// the same directed edge. A slot stores an index into the triangle stream.
export function indexedEdges(geometry, degrees, keepMeridians = false) {
  const index = geometry.index.array;
  const position = geometry.attributes.position;
  const points = position.array;
  const ids = positionIds(points);
  const threshold = Math.cos(MathUtils.DEG2RAD * degrees);
  const { entries, locate } = directedSlots(ids, index);
  const unmatched = new Uint8Array(index.length);
  const output = new Uint32Array(index.length);
  const normals = new Float64Array(index.length);
  const triangle = new Triangle(), normal = new Vector3(), previous = new Vector3();
  // Three lays out each meridian as consecutive section vertices. At a
  // pole, a collapsed triangle leaves one side indexed as a diagonal and
  // the other as a meridian. Check both sides of the welded edge once.
  const meridian = j => Math.abs(index[j] - index[next(j)]) === 1;
  let count = 0;
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i], b = index[i + 1], c = index[i + 2];
    if (ids[a] === ids[b] || ids[b] === ids[c] || ids[a] === ids[c]) continue;
    triangle.a.fromBufferAttribute(position, a);
    triangle.b.fromBufferAttribute(position, b);
    triangle.c.fromBufferAttribute(position, c);
    triangle.getNormal(normal).toArray(normals, i);
    for (let j = i; j < i + 3; j++) {
      const u = ids[index[j]], v = ids[index[next(j)]];
      const reverse = locate(v, u);
      const match = entries[reverse] - 1;
      if (match >= 0) {
        previous.fromArray(normals, match - match % 3);
        const profileEdge = keepMeridians && (meridian(j) || meridian(match));
        if (normal.dot(previous) <= threshold || profileEdge) {
          output[count++] = j;
          // Merged corners may revisit a welded meridian in reverse.
          // Mark both directions drawn within the same bounded table.
          if (profileEdge) entries[locate(u, v)] = -(j + 1);
        }
        entries[reverse] *= -1;
        unmatched[match] = 0;
      } else {
        const forward = locate(u, v);
        if (!entries[forward]) {
          entries[forward] = j + 1;
          unmatched[j] = 1;
        }
      }
    }
  }
  for (let j = 0; j < unmatched.length; j++) if (unmatched[j]) output[count++] = j;
  const lines = new Float32Array(count * 6);
  for (let i = 0; i < count; i++) {
    const j = output[i];
    const a = index[j] * 3, b = index[next(j)] * 3;
    for (let k = 0; k < 3; k++) {
      lines[i * 6 + k] = points[a + k];
      lines[i * 6 + 3 + k] = points[b + k];
    }
  }
  return lines;
}

export function latheEdges(geometry, degrees, keepMeridians = false) {
  if (keepMeridians || (REVISION === '169' && geometry.attributes.position.count > 4096)) {
    return indexedEdges(geometry, degrees, keepMeridians);
  }
  const edges = new EdgesGeometry(geometry, degrees);
  const positions = edges.attributes.position.array;
  edges.dispose();
  return positions;
}
