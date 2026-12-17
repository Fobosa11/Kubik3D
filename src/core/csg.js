import * as THREE from 'three';
import { ADDITION, Brush, Evaluator, SUBTRACTION } from 'three-bvh-csg';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { computeCreaseNormals } from './normals.js';
import { getBaseGeometry } from './shapes.js';
import { nodeMatrix } from './util.js';

let manifoldApi = null;
let manifoldReady = false;
let initPromise = null;
let lastError = null;

const evaluator = new Evaluator();
evaluator.useGroups = false;
evaluator.attributes = ['position', 'normal'];

let epoch = 0;
const groupCache = new Map();

/**
 * Инициализация WASM-движка manifold-3d. Если не вызвана (или не удалась),
 * булевы операции выполняются резервным BSP-движком three-bvh-csg.
 */
export async function initCsg(wasmBinary = null) {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    try {
      const Module = (await import('manifold-3d')).default;
      const config = {
        locateFile: (file) => file,
      };
      if (wasmBinary) config.wasmBinary = wasmBinary;
      manifoldApi = await Module(config);
      manifoldApi.setup();
      manifoldReady = true;
    } catch (error) {
      console.warn('manifold-3d недоступен, используется резервный CSG', error);
      manifoldReady = false;
    }
  })();
  return initPromise;
}

export function isManifoldReady() {
  return manifoldReady;
}

export function bumpCsg() {
  epoch += 1;
  for (const entry of groupCache.values()) {
    if (entry.result && entry.result.geometry) entry.result.geometry.dispose();
  }
  groupCache.clear();
}

function flipWinding(geometry) {
  const index = geometry.index;
  if (index) {
    const array = index.array;
    for (let i = 0; i + 2 < array.length; i += 3) {
      const tmp = array[i + 1];
      array[i + 1] = array[i + 2];
      array[i + 2] = tmp;
    }
    index.needsUpdate = true;
    return;
  }
  const position = geometry.attributes.position;
  if (!position) return;
  for (let t = 0; t + 2 < position.count; t += 3) {
    for (let k = 0; k < 3; k += 1) {
      const a = t * 3 + k;
      const b = (t + 1) * 3 + k;
      const tmp = position.array[a];
      position.array[a] = position.array[b];
      position.array[b] = tmp;
    }
  }
  position.needsUpdate = true;
}

function signedVolumeOf(geometry) {
  const position = geometry.attributes.position;
  if (!position) return 0;
  const index = geometry.index;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const count = index ? index.count : position.count;
  let volume = 0;
  for (let i = 0; i + 2 < count; i += 3) {
    const ia = index ? index.getX(i) : i;
    const ib = index ? index.getX(i + 1) : i + 1;
    const ic = index ? index.getX(i + 2) : i + 2;
    a.fromBufferAttribute(position, ia);
    b.fromBufferAttribute(position, ib);
    c.fromBufferAttribute(position, ic);
    volume += a.dot(b.clone().cross(c)) / 6;
  }
  return volume;
}

function stripAndWeld(geometry, matrix = null) {
  let result = geometry.clone();
  if (matrix) result.applyMatrix4(matrix);
  // Отрицательный масштаб (например, после «Отразить X/Y») меняет ориентацию
  // треугольников. Если этого не учесть, Manifold получает вывернутое тело
  // и булева операция рвёт углы.
  if (matrix && matrix.determinant() < 0) flipWinding(result);
  for (const name of Object.keys(result.attributes)) {
    if (name !== 'position') result.deleteAttribute(name);
  }
  result.clearGroups();
  const welded = mergeVertices(result, 1e-4);
  result.dispose();
  return welded;
}

function prepareGeometry(geometry, matrix = null) {
  const result = stripAndWeld(geometry, matrix);
  if (!result.index) {
    const indices = new Uint32Array(result.attributes.position.count);
    for (let i = 0; i < indices.length; i += 1) indices[i] = i;
    result.setIndex(new THREE.BufferAttribute(indices, 1));
  }
  // Если геометрия уже была запечена с отрицательным масштабом (мир для
  // фаски/выдавливания), определяем ориентацию по знаку объёма.
  if (signedVolumeOf(result) < 0) flipWinding(result);
  result.computeVertexNormals();
  result.computeBoundingBox();
  result.computeBoundingSphere();
  return result;
}

function toManifold(geometry) {
  const position = geometry.attributes.position;
  let index = geometry.index;
  if (!position) throw new Error('Геометрия без вершин');
  if (!index) {
    const indices = new Uint32Array(position.count);
    for (let i = 0; i < position.count; i += 1) indices[i] = i;
    index = new THREE.BufferAttribute(indices, 1);
  }
  const mesh = new manifoldApi.Mesh({
    numProp: 3,
    vertProperties: new Float32Array(position.array),
    triVerts: new Uint32Array(index.array),
  });
  return new manifoldApi.Manifold(mesh);
}

function meshToGeometry(mesh) {
  const propCount = mesh.numProp;
  let positions;
  if (propCount === 3) {
    positions = new Float32Array(mesh.vertProperties);
  } else {
    const vertices = Math.floor(mesh.vertProperties.length / propCount);
    positions = new Float32Array(vertices * 3);
    for (let i = 0; i < vertices; i += 1) {
      positions[i * 3] = mesh.vertProperties[i * propCount];
      positions[i * 3 + 1] = mesh.vertProperties[i * propCount + 1];
      positions[i * 3 + 2] = mesh.vertProperties[i * propCount + 2];
    }
  }
  const indices = new Uint32Array(mesh.triVerts);
  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  raw.setIndex(new THREE.BufferAttribute(indices, 1));
  const smoothed = computeCreaseNormals(raw, 34);
  if (smoothed) {
    raw.dispose();
    return smoothed;
  }
  raw.computeVertexNormals();
  return raw;
}

function manifoldBoolean(a, b, operation) {
  let manifoldA = null;
  let manifoldB = null;
  let result = null;
  try {
    manifoldA = toManifold(a);
    manifoldB = toManifold(b);
    result = operation === 'union'
      ? manifoldApi.Manifold.union(manifoldA, manifoldB)
      : manifoldApi.Manifold.difference(manifoldA, manifoldB);
    const status = result.status();
    if (status && status !== 'NoError') {
      throw new Error(`manifold: ${status}`);
    }
    return meshToGeometry(result.getMesh());
  } finally {
    if (result) result.delete();
    if (manifoldA) manifoldA.delete();
    if (manifoldB) manifoldB.delete();
  }
}

function bvhBoolean(a, b, operation) {
  const brushA = new Brush(a);
  const brushB = new Brush(b);
  brushA.updateMatrixWorld();
  brushB.updateMatrixWorld();
  const result = evaluator.evaluate(
    brushA,
    brushB,
    operation === 'union' ? ADDITION : SUBTRACTION,
  );
  const geometry = result.geometry;
  for (const name of ['uv', 'uv1', 'uv2', 'color', 'tangent']) {
    if (geometry.attributes[name]) geometry.deleteAttribute(name);
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  geometry.clearGroups();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function booleanOp(a, b, operation) {
  if (manifoldReady) {
    try {
      return manifoldBoolean(a, b, operation);
    } catch (error) {
      lastError = error;
      console.warn('manifold не справился, резервный CSG', error);
    }
  }
  return bvhBoolean(a, b, operation);
}

function manifoldBatch(geometries, operation) {
  const manifolds = [];
  const prepared = [];
  let result = null;
  try {
    for (const geometry of geometries) {
      // Результат meshToGeometry — с развёрнутыми нормалями (non-indexed).
      // Manifold принимает только индексный меш: перед каждой операцией
      // пересобираем вершины, иначе он вернёт ошибку, а резервный BSP
      // порвёт рёбра (именно это ломало углы после union + вычитания).
      const ready = prepareGeometry(geometry);
      prepared.push(ready);
      manifolds.push(toManifold(ready));
    }
    result = operation === 'union'
      ? manifoldApi.Manifold.union(manifolds)
      : manifoldApi.Manifold.difference(manifolds);
    const status = result.status();
    if (status && status !== 'NoError') throw new Error(`manifold: ${status}`);
    return meshToGeometry(result.getMesh());
  } finally {
    if (result) result.delete();
    for (const manifold of manifolds) manifold.delete();
    for (const geometry of prepared) geometry.dispose();
  }
}

function batchOp(geometries, operation) {
  if (!geometries.length) return null;
  if (geometries.length === 1) return geometries[0];
  if (manifoldReady) {
    try {
      return manifoldBatch(geometries, operation);
    } catch (error) {
      lastError = error;
      console.warn('manifold batch не справился, резервный CSG', error);
    }
  }
  let result = geometries[0];
  for (let i = 1; i < geometries.length; i += 1) {
    const merged = bvhBoolean(result, geometries[i], operation);
    if (result !== geometries[0]) result.dispose();
    result = merged;
  }
  return result;
}

function unionAll(geometries) {
  return batchOp(geometries, 'union');
}

function subtractAll(solid, holeGeometries) {
  if (!solid) return null;
  if (!holeGeometries.length) return solid;
  return batchOp([solid, ...holeGeometries], 'difference');
}

function childResult(child, assets) {
  if (child.type === 'group') {
    const result = evaluateGroupResult(child, assets);
    if (!result) return null;
    return {
      geometry: result.geometry,
      hasSolid: result.hasSolid,
      hasHole: result.hasHole,
      owned: false,
    };
  }
  const geometry = getBaseGeometry(child, assets);
  if (!geometry) return null;
  return {
    geometry: prepareGeometry(geometry),
    hasSolid: true,
    hasHole: false,
    owned: true,
  };
}

/**
 * Вычисляет геометрию группы в её локальных координатах.
 * Возвращает { geometry, hasSolid, hasHole } или null.
 */
export function evaluateGroupResult(group, assets) {
  const cached = groupCache.get(group.id);
  if (cached && cached.epoch === epoch) return cached.result;

  const solidGeometries = [];
  const holeGeometries = [];
  let hasHole = false;
  let hasSolid = false;

  for (const child of group.children || []) {
    if (child.visible === false) continue;
    const evaluated = childResult(child, assets);
    if (!evaluated || !evaluated.geometry) continue;
    const matrix = nodeMatrix(child, new THREE.Matrix4());
    const prepared = prepareGeometry(evaluated.geometry, matrix);
    if (evaluated.owned) evaluated.geometry.dispose();

    const childIsHole =
      Boolean(child.isHole) || (child.type === 'group' && !evaluated.hasSolid);
    if (childIsHole) {
      holeGeometries.push(prepared);
      hasHole = true;
    } else if (evaluated.hasSolid) {
      solidGeometries.push(prepared);
      hasSolid = true;
    } else {
      prepared.dispose();
    }
  }

  let geometry = null;
  if (hasSolid) {
    const solid = solidGeometries.length === 1
      ? solidGeometries[0]
      : unionAll(solidGeometries);
    if (solidGeometries.length > 1) {
      for (const item of solidGeometries) {
        if (item !== solid) item.dispose();
      }
    }
    geometry = subtractAll(solid, holeGeometries);
    if (geometry !== solid) solid.dispose();
    for (const hole of holeGeometries) hole.dispose();
  } else if (holeGeometries.length) {
    geometry = holeGeometries.length === 1
      ? holeGeometries[0]
      : unionAll(holeGeometries);
    hasSolid = false;
    hasHole = true;
  }

  const result = geometry ? { geometry, hasSolid, hasHole } : null;
  groupCache.set(group.id, { epoch, result });
  return result;
}

/**
 * Геометрия узла в локальной системе координат (без собственной матрицы).
 */
export function evaluateLocal(node, assets) {
  if (node.type === 'group') {
    const result = evaluateGroupResult(node, assets);
    return result ? result.geometry.clone() : null;
  }
  const geometry = getBaseGeometry(node, assets);
  return geometry ? geometry.clone() : null;
}

/**
 * Геометрия узла с мировой матрицей — для экспорта, анализа и STL.
 */
export function evaluateWorld(node, assets, world) {
  if (node.type === 'group') {
    const result = evaluateGroupResult(node, assets);
    if (!result || !result.hasSolid) return null;
    const geometry = result.geometry.clone().applyMatrix4(world);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
  const geometry = getBaseGeometry(node, assets);
  if (!geometry) return null;
  const baked = geometry.clone().applyMatrix4(world);
  baked.computeBoundingBox();
  baked.computeBoundingSphere();
  return baked;
}

/**
 * Вычитает из готовой геометрии набор режущих тел (например, призмы
 * фаски). Все тела должны быть замкнутыми; возвращает новую геометрию.
 */
export function subtractSolids(baseGeometry, cutterGeometries) {
  if (!baseGeometry) return null;
  if (!cutterGeometries || !cutterGeometries.length) {
    return baseGeometry.clone();
  }
  const base = prepareGeometry(baseGeometry);
  const cutters = cutterGeometries.map((geometry) => prepareGeometry(geometry));
  try {
    const result = subtractAll(base, cutters);
    if (!result) return null;
    result.computeBoundingBox();
    result.computeBoundingSphere();
    return result;
  } finally {
    base.dispose();
    for (const cutter of cutters) cutter.dispose();
  }
}

/**
 * Объединяет готовую геометрию с добавочными телами (например,
 * выдавленной гранью). Все тела должны быть замкнутыми.
 */
export function unionSolids(baseGeometry, additionGeometries) {
  if (!baseGeometry) return null;
  if (!additionGeometries || !additionGeometries.length) {
    return baseGeometry.clone();
  }
  const base = prepareGeometry(baseGeometry);
  const additions = additionGeometries.map((geometry) => prepareGeometry(geometry));
  try {
    const result = unionAll([base, ...additions]);
    if (!result) return null;
    result.computeBoundingBox();
    result.computeBoundingSphere();
    return result;
  } finally {
    base.dispose();
    for (const addition of additions) addition.dispose();
  }
}

export function getLastCsgError() {
  return lastError;
}

export function clearCsgCache() {
  bumpCsg();
}
