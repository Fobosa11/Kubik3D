import * as THREE from 'three';

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _cb = new THREE.Vector3();

export function triangleCount(geometry) {
  if (!geometry) return 0;
  const index = geometry.index;
  if (index) return Math.floor(index.count / 3);
  const position = geometry.attributes.position;
  return position ? Math.floor(position.count / 3) : 0;
}

export function meshVolume(geometry) {
  if (!geometry) return 0;
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  let volume = 0;
  for (let i = 0; i < count; i += 3) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;
    _a.fromBufferAttribute(position, i0);
    _b.fromBufferAttribute(position, i1);
    _c.fromBufferAttribute(position, i2);
    volume += _a.dot(_cb.copy(_b).cross(_c)) / 6;
  }
  return Math.abs(volume);
}

export function surfaceArea(geometry) {
  if (!geometry) return 0;
  const position = geometry.attributes.position;
  const index = geometry.index;
  const count = index ? index.count : position.count;
  let area = 0;
  for (let i = 0; i < count; i += 3) {
    const i0 = index ? index.getX(i) : i;
    const i1 = index ? index.getX(i + 1) : i + 1;
    const i2 = index ? index.getX(i + 2) : i + 2;
    _a.fromBufferAttribute(position, i0);
    _b.fromBufferAttribute(position, i1);
    _c.fromBufferAttribute(position, i2);
    _cb.copy(_b).sub(_a);
    const edge = new THREE.Vector3().copy(_c).sub(_a);
    area += _cb.cross(edge).length() / 2;
  }
  return area;
}

export function boundsOfGeometries(geometries) {
  const box = new THREE.Box3();
  for (const geometry of geometries) {
    if (!geometry) continue;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    box.union(geometry.boundingBox);
  }
  return box;
}

function vertexKey(x, y, z) {
  const precision = 1000000;
  return `${Math.round(x * precision)},${Math.round(y * precision)},${Math.round(z * precision)}`;
}

/**
 * Проверка «пригодности к печати»: открытые и неманифолдные рёбра,
 * количество оболочек, объём и площадь.
 */
export function inspectModel(geometries, limit = 250000) {
  const totalTriangles = geometries.reduce(
    (sum, g) => sum + triangleCount(g),
    0,
  );
  let volume = 0;
  let area = 0;
  for (const geometry of geometries) {
    volume += meshVolume(geometry);
    area += surfaceArea(geometry);
  }

  const result = {
    triangles: totalTriangles,
    volume,
    area,
    openEdges: 0,
    nonManifoldEdges: 0,
    degenerateTriangles: 0,
    shells: 0,
    skipped: false,
  };
  if (!totalTriangles) return result;
  if (totalTriangles > limit) {
    result.skipped = true;
    return result;
  }

  const edges = new Map();
  const parents = new Int32Array(totalTriangles);
  for (let i = 0; i < parents.length; i += 1) parents[i] = i;
  const find = (x) => {
    let root = x;
    while (parents[root] !== root) root = parents[root];
    while (parents[x] !== root) {
      const next = parents[x];
      parents[x] = root;
      x = next;
    }
    return root;
  };
  const union = (a, b) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parents[rb] = ra;
  };

  let tri = 0;
  for (const geometry of geometries) {
    const position = geometry.attributes.position;
    if (!position) continue;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3, tri += 1) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      const k0 = vertexKey(position.getX(i0), position.getY(i0), position.getZ(i0));
      const k1 = vertexKey(position.getX(i1), position.getY(i1), position.getZ(i1));
      const k2 = vertexKey(position.getX(i2), position.getY(i2), position.getZ(i2));
      if (k0 === k1 || k1 === k2 || k0 === k2) {
        result.degenerateTriangles += 1;
        continue;
      }
      for (const [ka, kb] of [[k0, k1], [k1, k2], [k2, k0]]) {
        const key = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        const record = edges.get(key);
        if (!record) {
          edges.set(key, { count: 1, tri });
        } else {
          record.count += 1;
          if (record.count === 2) union(record.tri, tri);
        }
      }
    }
  }

  for (const record of edges.values()) {
    if (record.count === 1) result.openEdges += 1;
    else if (record.count > 2) result.nonManifoldEdges += 1;
  }

  const roots = new Set();
  for (let i = 0; i < totalTriangles; i += 1) roots.add(find(i));
  result.shells = roots.size;
  return result;
}

export function formatVolume(cm) {
  return `${cm.toFixed(1).replace('.', ',')} см³`;
}
