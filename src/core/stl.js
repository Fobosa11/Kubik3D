import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';
import {
  mergeGeometries,
  mergeVertices,
} from 'three/addons/utils/BufferGeometryUtils.js';

function stripGeometry(geometry) {
  const copy = geometry.clone();
  for (const name of Object.keys(copy.attributes)) {
    if (name !== 'position') copy.deleteAttribute(name);
  }
  copy.clearGroups();
  return copy;
}

export function normalizeImportedGeometry(geometry, options = {}) {
  const scale = Number(options.scale) || 1;
  const yUp = Boolean(options.yUp);
  let result = stripGeometry(geometry);
  const welded = mergeVertices(result, 1e-4);
  result.dispose();
  result = welded;
  if (yUp) result.rotateX(Math.PI / 2);
  if (scale !== 1) result.scale(scale, scale, scale);
  result.computeVertexNormals();
  result.computeBoundingBox();
  result.computeBoundingSphere();
  result.clearGroups();
  return result;
}

export async function parseModelFile(file) {
  const name = file.name || 'model';
  const lower = name.toLowerCase();
  const isObj = lower.endsWith('.obj');
  if (isObj) {
    const text = await file.text();
    const group = new OBJLoader().parse(text);
    const parts = [];
    group.updateMatrixWorld(true);
    group.traverse((object) => {
      if (!object.isMesh || !object.geometry) return;
      const geometry = stripGeometry(object.geometry);
      geometry.applyMatrix4(object.matrixWorld);
      if (geometry.index) {
        parts.push(geometry.toNonIndexed());
        geometry.dispose();
      } else {
        parts.push(geometry);
      }
    });
    if (!parts.length) throw new Error('В OBJ не найдено полигонов');
    let merged = parts.length === 1 ? parts[0] : mergeGeometries(parts, false);
    if (!merged) throw new Error('Не удалось объединить меши OBJ');
    if (parts.length > 1) parts.forEach((part) => part.dispose());
    merged.computeBoundingBox();
    return { geometry: merged, name, yUpDefault: true };
  }

  const buffer = await file.arrayBuffer();
  const loader = new STLLoader();
  let geometry;
  try {
    geometry = loader.parse(buffer);
  } catch (error) {
    throw new Error(`Не удалось прочитать STL: ${error.message}`);
  }
  if (!geometry || !geometry.attributes.position) {
    throw new Error('Файл STL пуст или повреждён');
  }
  geometry.computeBoundingBox();
  return { geometry, name, yUpDefault: false };
}

export function createAsset(geometry, name) {
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return {
    id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name,
    geometry,
    triangles: Math.floor((geometry.index ? geometry.index.count : geometry.attributes.position.count) / 3),
    createdAt: new Date().toISOString(),
  };
}

export function geometriesToBinarySTL(geometries, header = 'Kubik3D') {
  let triangleTotal = 0;
  for (const geometry of geometries) {
    if (!geometry) continue;
    const position = geometry.attributes.position;
    if (!position) continue;
    triangleTotal += geometry.index
      ? Math.floor(geometry.index.count / 3)
      : Math.floor(position.count / 3);
  }
  const buffer = new ArrayBuffer(84 + triangleTotal * 50);
  const view = new DataView(buffer);
  const headerBytes = new Uint8Array(buffer, 0, 80);
  const text = header.replace(/[^\x20-\x7E]/g, ' ').slice(0, 79);
  for (let i = 0; i < text.length; i += 1) headerBytes[i] = text.charCodeAt(i);
  view.setUint32(80, triangleTotal, true);

  const normal = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let offset = 84;

  for (const geometry of geometries) {
    if (!geometry) continue;
    const position = geometry.attributes.position;
    if (!position) continue;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(position, i0);
      b.fromBufferAttribute(position, i1);
      c.fromBufferAttribute(position, i2);
      ab.copy(b).sub(a);
      ac.copy(c).sub(a);
      normal.copy(ab).cross(ac).normalize();
      if (!Number.isFinite(normal.x)) normal.set(0, 0, 0);
      for (const vector of [normal, a, b, c]) {
        view.setFloat32(offset, vector.x, true);
        view.setFloat32(offset + 4, vector.y, true);
        view.setFloat32(offset + 8, vector.z, true);
        offset += 12;
      }
      view.setUint16(offset, 0, true);
      offset += 2;
    }
  }
  return buffer;
}

export function geometriesToAsciiSTL(geometries, name = 'model') {
  const chunks = [`solid ${name.replace(/\s+/g, '_')}\n`];
  const normal = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const f = (value) => value.toFixed(5);
  for (const geometry of geometries) {
    if (!geometry) continue;
    const position = geometry.attributes.position;
    if (!position) continue;
    const index = geometry.index;
    const count = index ? index.count : position.count;
    for (let i = 0; i < count; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(position, i0);
      b.fromBufferAttribute(position, i1);
      c.fromBufferAttribute(position, i2);
      ab.copy(b).sub(a);
      ac.copy(c).sub(a);
      normal.copy(ab).cross(ac).normalize();
      if (!Number.isFinite(normal.x)) normal.set(0, 0, 0);
      chunks.push(`  facet normal ${f(normal.x)} ${f(normal.y)} ${f(normal.z)}\n    outer loop\n`);
      chunks.push(`      vertex ${f(a.x)} ${f(a.y)} ${f(a.z)}\n`);
      chunks.push(`      vertex ${f(b.x)} ${f(b.y)} ${f(b.z)}\n`);
      chunks.push(`      vertex ${f(c.x)} ${f(c.y)} ${f(c.z)}\n`);
      chunks.push('    endloop\n  endfacet\n');
    }
  }
  chunks.push(`endsolid ${name.replace(/\s+/g, '_')}\n`);
  return chunks.join('');
}
