import * as THREE from 'three';

/**
 * Нормали с порогом «мягкости»: грани, угол между которыми меньше crease,
 * сглаживаются, а острые кромки остаются резкими. Это даёт аккуратные
 * цилиндры и при этом чёткие кубики после булевых операций.
 */
export function computeCreaseNormals(geometry, creaseDeg = 35) {
  const position = geometry.attributes.position;
  const index = geometry.index;
  if (!position || !index) return null;
  const triCount = Math.floor(index.count / 3);
  if (!triCount) return null;

  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const faceNormals = new Float32Array(triCount * 3);
  const adjacency = new Map();

  const ax = new THREE.Vector3();
  const bx = new THREE.Vector3();
  const cx = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const normal = new THREE.Vector3();

  for (let t = 0; t < triCount; t += 1) {
    const ia = index.getX(t * 3);
    const ib = index.getX(t * 3 + 1);
    const ic = index.getX(t * 3 + 2);
    positions[t * 9] = position.getX(ia);
    positions[t * 9 + 1] = position.getY(ia);
    positions[t * 9 + 2] = position.getZ(ia);
    positions[t * 9 + 3] = position.getX(ib);
    positions[t * 9 + 4] = position.getY(ib);
    positions[t * 9 + 5] = position.getZ(ib);
    positions[t * 9 + 6] = position.getX(ic);
    positions[t * 9 + 7] = position.getY(ic);
    positions[t * 9 + 8] = position.getZ(ic);

    ax.fromBufferAttribute(position, ia);
    bx.fromBufferAttribute(position, ib);
    cx.fromBufferAttribute(position, ic);
    ab.copy(bx).sub(ax);
    ac.copy(cx).sub(ax);
    normal.copy(ab).cross(ac).normalize();
    faceNormals[t * 3] = normal.x;
    faceNormals[t * 3 + 1] = normal.y;
    faceNormals[t * 3 + 2] = normal.z;

    for (const vertexIndex of [ia, ib, ic]) {
      let list = adjacency.get(vertexIndex);
      if (!list) {
        list = [];
        adjacency.set(vertexIndex, list);
      }
      list.push(t);
    }
  }

  const cosLimit = Math.cos((creaseDeg * Math.PI) / 180);
  const smooth = new THREE.Vector3();
  const other = new THREE.Vector3();
  const face = new THREE.Vector3();
  for (let t = 0; t < triCount; t += 1) {
    face.set(faceNormals[t * 3], faceNormals[t * 3 + 1], faceNormals[t * 3 + 2]);
    for (let corner = 0; corner < 3; corner += 1) {
      const vertexIndex = index.getX(t * 3 + corner);
      smooth.set(0, 0, 0);
      const list = adjacency.get(vertexIndex) || [];
      for (const otherTri of list) {
        other.set(
          faceNormals[otherTri * 3],
          faceNormals[otherTri * 3 + 1],
          faceNormals[otherTri * 3 + 2],
        );
        if (other.dot(face) >= cosLimit) smooth.add(other);
      }
      if (smooth.lengthSq() < 1e-10) smooth.copy(face);
      smooth.normalize();
      const offset = t * 9 + corner * 3;
      normals[offset] = smooth.x;
      normals[offset + 1] = smooth.y;
      normals[offset + 2] = smooth.z;
    }
  }

  const result = new THREE.BufferGeometry();
  result.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  result.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}
