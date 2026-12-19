import * as THREE from 'three';

// Keep Three's established winding, seam normals and radial tessellation, but
// omit its collapsed pole triangles. No profile decimation or y reordering.
export function createOrderedLatheGeometry(points, radialSegments=64) {
  const geometry=new THREE.LatheGeometry(points.map(p=>new THREE.Vector2(p.x,p.y)),radialSegments);
  const positions=geometry.attributes.position, index=geometry.index.array, kept=[];
  const a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3();
  for(let i=0;i<index.length;i+=3) {
    a.fromBufferAttribute(positions,index[i]);b.fromBufferAttribute(positions,index[i+1]);c.fromBufferAttribute(positions,index[i+2]);
    b.sub(a);c.sub(a);
    if(b.cross(c).lengthSq()>0) kept.push(index[i],index[i+1],index[i+2]);
  }
  geometry.setIndex(kept);
  return geometry;
}
