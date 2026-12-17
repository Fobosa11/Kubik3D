import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PLANE_EPS = 0.015;
const NORMAL_EPS = 0.999;
const KEY_PRECISION = 10000;

function vertexKey(x, y, z) {
  return `${Math.round(x * KEY_PRECISION)},${Math.round(y * KEY_PRECISION)},${Math.round(z * KEY_PRECISION)}`;
}

function triangleNormal(a, b, c, target = new THREE.Vector3()) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  return target.crossVectors(ab, ac).normalize();
}

/**
 * Собирает плоскую грань, содержащую указанный треугольник.
 * Геометрия и матрица — исходные (локальные), результат — в мировых
 * координатах, пригодный для подсветки и построения фаски.
 */
export function collectFace(geometry, matrixWorld, triangleIndex) {
  const position = geometry.attributes.position;
  if (!position) return null;
  const index = geometry.index;
  const triangleCount = index
    ? Math.floor(index.count / 3)
    : Math.floor(position.count / 3);
  if (triangleIndex < 0 || triangleIndex >= triangleCount) return null;

  const world = new THREE.Matrix4().copy(matrixWorld);
  const getVertex = (vertexIndex, target = new THREE.Vector3()) => {
    return target.fromBufferAttribute(position, vertexIndex).applyMatrix4(world);
  };

  const ia = index ? index.getX(triangleIndex * 3) : triangleIndex * 3;
  const ib = index ? index.getX(triangleIndex * 3 + 1) : triangleIndex * 3 + 1;
  const ic = index ? index.getX(triangleIndex * 3 + 2) : triangleIndex * 3 + 2;
  const a = getVertex(ia);
  const b = getVertex(ib);
  const c = getVertex(ic);
  const mirrored = matrixWorld.determinant() < 0;
  const normal = triangleNormal(a, b, c);
  // Отрицательный масштаб (отражение) переворачивает обход вершин.
  // Возвращаем нормаль наружу, иначе фаска режет не в ту сторону.
  if (mirrored) normal.negate();
  const planeD = normal.dot(a);

  const triangles = [];
  const edgeMap = new Map();
  const centroid = new THREE.Vector3();
  let area = 0;

  const edgeKeys = (v0, v1) => {
    const k0 = vertexKey(v0.x, v0.y, v0.z);
    const k1 = vertexKey(v1.x, v1.y, v1.z);
    return k0 < k1 ? { key: `${k0}|${k1}`, a: k0, b: k1 } : { key: `${k1}|${k0}`, a: k1, b: k0 };
  };

  for (let t = 0; t < triangleCount; t += 1) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    const p0 = getVertex(i0);
    const p1 = getVertex(i1);
    const p2 = getVertex(i2);
    const n = triangleNormal(p0, p1, p2);
    if (mirrored) n.negate();
    if (n.dot(normal) < NORMAL_EPS) continue;
    if (Math.abs(n.dot(p0) - planeD) > PLANE_EPS) continue;

    const triArea = new THREE.Vector3()
      .subVectors(p1, p0)
      .cross(new THREE.Vector3().subVectors(p2, p0))
      .length() / 2;
    if (triArea < 1e-8) continue;
    area += triArea;
    centroid.addScaledVector(new THREE.Vector3().addVectors(p0, p1).add(p2).multiplyScalar(1 / 3), triArea);
    triangles.push([p0, p1, p2]);

    const pairs = [
      [p0, p1, p2],
      [p1, p2, p0],
      [p2, p0, p1],
    ];
    for (const [v0, v1, third] of pairs) {
      const keys = edgeKeys(v0, v1);
      const existing = edgeMap.get(keys.key);
      if (existing) {
        existing.count += 1;
      } else {
        edgeMap.set(keys.key, {
          count: 1,
          a: v0.clone(),
          b: v1.clone(),
          third: third.clone(),
          length: v0.distanceTo(v1),
        });
      }
    }
  }

  if (!triangles.length || area < 1e-8) return null;
  centroid.multiplyScalar(1 / area);

  const bounds = new THREE.Box3();
  for (const triangle of triangles) {
    for (const vertex of triangle) bounds.expandByPoint(vertex);
  }
  const size = bounds.getSize(new THREE.Vector3());
  const extents = [size.x, size.y, size.z].filter((value) => value > 0.001).sort((a, b) => a - b);
  const minExtent = extents.length ? extents[0] : 1;
  const boundary = [];
  let perimeter = 0;
  for (const record of edgeMap.values()) {
    if (record.count === 1) {
      boundary.push(record);
      perimeter += record.length;
    }
  }

  // Ширина фаски не должна превышать половину узкой части грани.
  // area/perimeter даёт характерную «толщину» даже для грани с отверстием,
  // а minExtent — защита для очень вытянутых контуров.
  const spanLimit = perimeter > 1e-6 ? (area / perimeter) * 1.15 : Infinity;
  const maxWidth = Math.max(
    0.05,
    Math.min(0.45 * minExtent, Math.sqrt(area) * 0.32, spanLimit),
  );

  return {
    normal: normal.clone(),
    point: a.clone(),
    planeD,
    centroid,
    area,
    triangles,
    boundary,
    triangleIndex,
    maxWidth,
    perimeter,
    bounds,
  };
}

export function faceHighlightGeometry(face) {
  const positions = new Float32Array(face.triangles.length * 9);
  const offset = face.normal.clone().multiplyScalar(0.035);
  let offsetIndex = 0;
  for (const triangle of face.triangles) {
    for (const vertex of triangle) {
      positions[offsetIndex] = vertex.x + offset.x;
      positions[offsetIndex + 1] = vertex.y + offset.y;
      positions[offsetIndex + 2] = vertex.z + offset.z;
      offsetIndex += 3;
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function faceEdgesGeometry(face) {
  const positions = new Float32Array(face.boundary.length * 6);
  const offset = face.normal.clone().multiplyScalar(0.06);
  let cursor = 0;
  for (const edge of face.boundary) {
    positions[cursor] = edge.a.x + offset.x;
    positions[cursor + 1] = edge.a.y + offset.y;
    positions[cursor + 2] = edge.a.z + offset.z;
    positions[cursor + 3] = edge.b.x + offset.x;
    positions[cursor + 4] = edge.b.y + offset.y;
    positions[cursor + 5] = edge.b.z + offset.z;
    cursor += 6;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildBoundaryLoops(face) {
  if (!face.boundary.length) return [];
  const key = (point) => vertexKey(point.x, point.y, point.z);
  const byStart = new Map();
  for (const edge of face.boundary) {
    const start = key(edge.a);
    if (!byStart.has(start)) byStart.set(start, []);
    byStart.get(start).push(edge);
  }

  const used = new Set();
  const loops = [];
  for (const first of face.boundary) {
    if (used.has(first)) continue;
    const loop = [];
    let edge = first;
    let guard = 0;
    while (edge && !used.has(edge) && guard < face.boundary.length + 2) {
      used.add(edge);
      loop.push(edge);
      const candidates = byStart.get(key(edge.b)) || [];
      edge = candidates.find((candidate) => !used.has(candidate));
      guard += 1;
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

function mergeCollinearLoop(loop) {
  if (!loop || loop.length < 4) return loop || [];
  const merged = [];
  for (const edge of loop) {
    const last = merged[merged.length - 1];
    if (last) {
      const previousDir = new THREE.Vector3().subVectors(last.b, last.a).normalize();
      const nextDir = new THREE.Vector3().subVectors(edge.b, edge.a).normalize();
      if (previousDir.dot(nextDir) > 0.99995) {
        last.b = edge.b.clone();
        last.length = last.a.distanceTo(last.b);
        continue;
      }
    }
    merged.push({
      a: edge.a.clone(),
      b: edge.b.clone(),
      third: edge.third.clone(),
      length: edge.length,
    });
  }
  // Иногда T-образный стык даёт лишнюю точку на замыкании цикла.
  if (merged.length > 3) {
    const first = merged[0];
    const last = merged[merged.length - 1];
    const previousDir = new THREE.Vector3().subVectors(last.b, last.a).normalize();
    const nextDir = new THREE.Vector3().subVectors(first.b, first.a).normalize();
    if (previousDir.dot(nextDir) > 0.99995) {
      first.a = last.a.clone();
      first.length = first.a.distanceTo(first.b);
      merged.pop();
    }
  }
  return merged;
}

function signedVolume(positions) {
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  let volume = 0;
  for (let i = 0; i < positions.length; i += 9) {
    a.fromArray(positions, i);
    b.fromArray(positions, i + 3);
    c.fromArray(positions, i + 6);
    volume += a.dot(b.clone().cross(c)) / 6;
  }
  return volume;
}

function flipTriangles(positions) {
  for (let i = 0; i < positions.length; i += 9) {
    for (let k = 0; k < 3; k += 1) {
      const tmp = positions[i + 3 + k];
      positions[i + 3 + k] = positions[i + 6 + k];
      positions[i + 6 + k] = tmp;
    }
  }
}

function buildLoopCutter(loop, face, width, smoothSegments = 1) {
  const n = loop.length;
  const points = loop.map((edge) => edge.a);
  const normals = [];
  for (let i = 0; i < n; i += 1) {
    const edge = loop[i];
    const edgeDir = new THREE.Vector3().subVectors(edge.b, edge.a).normalize();
    const inward = new THREE.Vector3().crossVectors(face.normal, edgeDir);
    if (inward.dot(new THREE.Vector3().subVectors(edge.third, edge.a)) < 0) inward.negate();
    normals.push(inward.normalize());
  }

  const steps = Math.max(1, Math.round(smoothSegments));
  const profiles = [];
  for (let i = 0; i < n; i += 1) {
    const previous = normals[(i - 1 + n) % n];
    const next = normals[i];
    const bisector = new THREE.Vector3().addVectors(previous, next);
    if (bisector.lengthSq() < 1e-6) bisector.copy(next);
    bisector.normalize();
    const denominator = Math.max(0.35, bisector.dot(next));
    const inward = bisector.multiplyScalar(1 / denominator);

    // Профиль сечения: исходная кромка P, дуга от верхней точки I до
    // нижней точки B. Один сегмент — классическая 45° фаска, больше —
    // скругление с плавным переходом к граням.
    const profile = [points[i].clone()];
    for (let k = 0; k <= steps; k += 1) {
      const theta = Math.PI / 2 + (Math.PI / 2) * (k / steps);
      const localX = width + width * Math.cos(theta);
      const localZ = -width + width * Math.sin(theta);
      profile.push(
        points[i]
          .clone()
          .addScaledVector(inward, localX)
          .addScaledVector(face.normal, localZ),
      );
    }
    profiles.push(profile);
  }

  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };

  for (let i = 0; i < n; i += 1) {
    const next = (i + 1) % n;
    const current = profiles[i];
    const following = profiles[next];
    for (let k = 0; k < current.length; k += 1) {
      const kNext = (k + 1) % current.length;
      pushTri(current[k], following[k], following[kNext]);
      pushTri(current[k], following[kNext], current[kNext]);
    }
  }

  if (signedVolume(positions) < 0) flipTriangles(positions);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/**
 * Строит вычитаемые тела-«рамки» вдоль контуров грани. Одна рамка на
 * каждый контур (внешний и отверстия), поэтому стыки на углах получаются
 * митрованными и меш остаётся замкнутым даже на сложных гранях.
 * smoothSegments: 1 — острая фаска, больше — скруглённая кромка.
 */
export function buildChamferCutters(face, width, smoothSegments = 1) {
  const safeWidth = Math.max(0.005, Math.min(width, face.maxWidth));
  const loops = buildBoundaryLoops(face);
  const loopGeometries = [];
  let appliedWidth = safeWidth;
  for (const rawLoop of loops) {
    const loop = mergeCollinearLoop(rawLoop);
    let minEdge = Infinity;
    for (const edge of loop) minEdge = Math.min(minEdge, edge.a.distanceTo(edge.b));
    if (!Number.isFinite(minEdge) || minEdge < 1e-4) continue;
    // На резьбовой кромке шаг сегментов меньше миллиметра. Если резать её
    // общей шириной фаски, соседние профили самопересекаются и тело рвётся.
    const loopWidth = Math.min(safeWidth, minEdge * 0.42);
    if (loopWidth < 0.01) continue;
    appliedWidth = Math.min(appliedWidth, loopWidth);
    loopGeometries.push(buildLoopCutter(loop, face, loopWidth, smoothSegments));
  }
  if (!loopGeometries.length) return { cutters: [], width: safeWidth, loops: 0 };
  if (loopGeometries.length === 1) {
    return { cutters: loopGeometries, width: appliedWidth, loops: 1 };
  }
  const merged = mergeGeometries(loopGeometries, false);
  for (const geometry of loopGeometries) geometry.dispose();
  return {
    cutters: merged ? [merged] : [],
    width: appliedWidth,
    loops: loops.length,
  };
}

/**
 * Выдавливает выбранную грань вдоль нормали. depth > 0 — наружу
 * (объединение), depth < 0 — внутрь (вычитание). Крышки используют
 * триангуляцию самой грани, поэтому отверстия и сложные контуры
 * сохраняются без перетриангуляции.
 */
export function buildFacePrism(face, depth, epsilon = 0.02) {
  if (!face || Math.abs(depth) < 0.01) return null;
  const normal = face.normal.clone();
  const positive = depth > 0;
  const baseOffset = positive ? -Math.min(epsilon, Math.abs(depth) * 0.25) : epsilon;
  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  const addOffset = (point, offset) =>
    new THREE.Vector3(
      point.x + normal.x * offset,
      point.y + normal.y * offset,
      point.z + normal.z * offset,
    );

  for (const triangle of face.triangles) {
    const a = triangle[0];
    const b = triangle[1];
    const c = triangle[2];
    const bottomA = addOffset(a, baseOffset);
    const bottomB = addOffset(b, baseOffset);
    const bottomC = addOffset(c, baseOffset);
    const topA = addOffset(a, depth);
    const topB = addOffset(b, depth);
    const topC = addOffset(c, depth);
    pushTri(bottomA, bottomC, bottomB);
    pushTri(topA, topB, topC);
  }

  for (const edge of face.boundary) {
    const bottomA = addOffset(edge.a, baseOffset);
    const bottomB = addOffset(edge.b, baseOffset);
    const topA = addOffset(edge.a, depth);
    const topB = addOffset(edge.b, depth);
    pushTri(bottomA, bottomB, topB);
    pushTri(bottomA, topB, topA);
  }

  if (signedVolume(positions) < 0) flipTriangles(positions);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export { PLANE_EPS, NORMAL_EPS };
