import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import fontData from '../assets/font-data.js';
import { computeCreaseNormals } from './normals.js';

const font = new Font(fontData);

const SIDES = { key: 'sides', label: 'Граней', kind: 'range', min: 3, max: 128, step: 1 };

export const SHAPE_LIBRARY = [
  {
    kind: 'box',
    name: 'Кубик',
    hint: 'Параллелепипед',
    defaults: { width: 20, depth: 20, height: 20, cornerRadius: 0 },    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      { key: 'cornerRadius', label: 'Скругление', unit: 'мм', min: 0, step: 0.5 },
    ],
  },
  {
    kind: 'cylinder',
    name: 'Цилиндр',
    hint: 'Круглая стойка',
    defaults: { radius: 8, height: 20, sides: 48 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'sphere',
    name: 'Сфера',
    hint: 'Шар',
    defaults: { radius: 12, segments: 32 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'cone',
    name: 'Конус',
    hint: 'Усечённый конус',
    defaults: { radius: 12, topRadius: 0, height: 25, sides: 48 },
    fields: [
      { key: 'radius', label: 'Нижний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'topRadius', label: 'Верхний радиус', unit: 'мм', min: 0, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'torus',
    name: 'Тор',
    hint: 'Кольцо-бублик',
    defaults: { radius: 14, tube: 4, radialSegments: 16, tubularSegments: 48 },
    fields: [
      { key: 'radius', label: 'Радиус кольца', unit: 'мм', min: 0.1, step: 1 },
      { key: 'tube', label: 'Толщина', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'radialSegments', label: 'Сечение', kind: 'range', min: 4, max: 48, step: 1 },
      { key: 'tubularSegments', label: 'Сглаженность', kind: 'range', min: 8, max: 128, step: 4 },
    ],
  },
  {
    kind: 'tube',
    name: 'Труба',
    hint: 'Полый цилиндр',
    defaults: { outerRadius: 12, innerRadius: 8, height: 20, sides: 48 },
    fields: [
      { key: 'outerRadius', label: 'Внешний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'innerRadius', label: 'Внутренний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
      SIDES,
    ],
  },
  {
    kind: 'wedge',
    name: 'Клин',
    hint: 'Подставка-горка',
    defaults: { width: 20, depth: 20, height: 15 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.1, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
    ],
  },
  {
    kind: 'text',
    name: 'Текст',
    hint: 'Объёмная надпись',
    defaults: { text: 'Кубик', size: 14, depth: 5, curveSegments: 8 },
    fields: [
      { key: 'text', label: 'Надпись', kind: 'text' },
      { key: 'size', label: 'Размер', unit: 'мм', min: 1, step: 1 },
      { key: 'depth', label: 'Толщина', unit: 'мм', min: 0.2, step: 0.5 },
      { key: 'curveSegments', label: 'Сглаженность', kind: 'range', min: 1, max: 24, step: 1 },
    ],
  },
  {
    kind: 'pyramid',
    name: 'Пирамида',
    hint: 'Четырёхгранная',
    group: 'engineering',
    defaults: { width: 20, height: 16 },
    fields: [
      { key: 'width', label: 'Сторона основания', unit: 'мм', min: 0.5, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.5, step: 1 },
    ],
  },
  {
    kind: 'hemisphere',
    name: 'Полусфера',
    hint: 'Купол',
    group: 'engineering',
    defaults: { radius: 12, segments: 32 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'capsule',
    name: 'Капсула',
    hint: 'Цилиндр со сферами',
    group: 'engineering',
    defaults: { radius: 6, length: 20, segments: 24 },
    fields: [
      { key: 'radius', label: 'Радиус', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'length', label: 'Длина серединки', unit: 'мм', min: 0, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'prism',
    name: 'Призма',
    hint: 'Шестигранник под ключ',
    group: 'engineering',
    defaults: { width: 13, height: 6, sides: 6 },
    fields: [
      { key: 'width', label: 'Размер под ключ', unit: 'мм', min: 0.5, step: 0.5 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 0.5 },
      { key: 'sides', label: 'Граней', kind: 'range', min: 3, max: 12, step: 1 },
    ],
  },
  {
    kind: 'star',
    name: 'Звезда',
    hint: 'Звёздная призма',
    group: 'engineering',
    defaults: { outerRadius: 14, innerRadius: 6, points: 5, height: 8 },
    fields: [
      { key: 'outerRadius', label: 'Внешний радиус', unit: 'мм', min: 0.5, step: 1 },
      { key: 'innerRadius', label: 'Внутренний радиус', unit: 'мм', min: 0.1, step: 1 },
      { key: 'points', label: 'Лучей', kind: 'range', min: 3, max: 16, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.1, step: 1 },
    ],
  },
  {
    kind: 'roof',
    name: 'Крыша',
    hint: 'Двускатная крыша',
    group: 'engineering',
    defaults: { width: 24, depth: 20, height: 12 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'height', label: 'Высота', unit: 'мм', min: 0.5, step: 1 },
    ],
  },
  {
    kind: 'roundroof',
    name: 'Круглая крыша',
    hint: 'Полуцилиндр',
    group: 'engineering',
    defaults: { width: 24, depth: 20, segments: 32 },
    fields: [
      { key: 'width', label: 'Ширина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'depth', label: 'Глубина', unit: 'мм', min: 0.5, step: 1 },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 8, max: 64, step: 4 },
    ],
  },
  {
    kind: 'thread',
    name: 'Резьба',
    hint: 'Метрическая и трубная',
    group: 'engineering',
    defaults: {
      diameter: 8,
      pitch: 1.25,
      length: 20,
      segments: 48,
      family: 'metric',
      fit: 'external',
      allowance: 0,
    },
    presets: 'thread',
    fields: [
      {
        key: 'family',
        label: 'Профиль',
        kind: 'select',
        options: [
          { value: 'metric', label: 'Метрическая 60°' },
          { value: 'pipe', label: 'Трубная BSPP 55°' },
        ],
      },
      { key: 'diameter', label: 'Диаметр', unit: 'мм', min: 1, step: 0.5 },
      { key: 'pitch', label: 'Шаг резьбы', unit: 'мм', min: 0.2, step: 0.05 },
      { key: 'length', label: 'Длина', unit: 'мм', min: 1, step: 1 },
      {
        key: 'fit',
        label: 'Тип резьбы',
        kind: 'select',
        options: [
          { value: 'external', label: 'Наружная' },
          { value: 'internal', label: 'Внутренняя' },
        ],
      },
      {
        key: 'allowance',
        label: 'Припуск',
        unit: 'мм',
        min: -1,
        max: 1,
        step: 0.05,
      },
      { key: 'segments', label: 'Гладкость', kind: 'range', min: 24, max: 96, step: 8 },
    ],
  },
];

export const THREAD_PRESETS = [
  { group: 'metric', label: 'M2', diameter: 2, pitch: 0.4, family: 'metric' },
  { group: 'metric', label: 'M2.5', diameter: 2.5, pitch: 0.45, family: 'metric' },
  { group: 'metric', label: 'M3', diameter: 3, pitch: 0.5, family: 'metric' },
  { group: 'metric', label: 'M4', diameter: 4, pitch: 0.7, family: 'metric' },
  { group: 'metric', label: 'M5', diameter: 5, pitch: 0.8, family: 'metric' },
  { group: 'metric', label: 'M6', diameter: 6, pitch: 1.0, family: 'metric' },
  { group: 'metric', label: 'M8', diameter: 8, pitch: 1.25, family: 'metric' },
  { group: 'metric', label: 'M10', diameter: 10, pitch: 1.5, family: 'metric' },
  { group: 'metric', label: 'M12', diameter: 12, pitch: 1.75, family: 'metric' },
  { group: 'metric', label: 'M16', diameter: 16, pitch: 2.0, family: 'metric' },
  { group: 'metric', label: 'M20', diameter: 20, pitch: 2.5, family: 'metric' },
  { group: 'pipe', label: 'G1/8"', diameter: 9.728, pitch: 0.907, family: 'pipe' },
  { group: 'pipe', label: 'G1/4"', diameter: 13.157, pitch: 1.337, family: 'pipe' },
  { group: 'pipe', label: 'G3/8"', diameter: 16.662, pitch: 1.337, family: 'pipe' },
  { group: 'pipe', label: 'G1/2"', diameter: 20.955, pitch: 1.814, family: 'pipe' },
  { group: 'pipe', label: 'G3/4"', diameter: 26.441, pitch: 1.814, family: 'pipe' },
  { group: 'pipe', label: 'G1"', diameter: 33.249, pitch: 2.309, family: 'pipe' },
];

export const SHAPE_DEFS = Object.fromEntries(SHAPE_LIBRARY.map((d) => [d.kind, d]));

function normalizeGeometry(geometry) {
  for (const name of ['uv', 'uv1', 'uv2', 'color', 'tangent']) {
    if (geometry.attributes[name]) geometry.deleteAttribute(name);
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  geometry.clearGroups();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function num(params, key, fallback, min = 0.001) {
  const value = Number(params[key]);
  return Number.isFinite(value) ? Math.max(min, value) : fallback;
}

function buildBox(p) {
  const width = num(p, 'width', 20);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 20);
  const radius = Math.max(0, Number(p.cornerRadius) || 0);
  if (radius > 0.02) {
    const clamped = Math.min(radius, Math.min(width, depth, height) / 2 - 0.001);
    return new RoundedBoxGeometry(width, depth, height, 4, clamped);
  }
  return new THREE.BoxGeometry(width, depth, height);
}

function buildCylinder(p) {
  const geometry = new THREE.CylinderGeometry(
    num(p, 'radius', 8),
    num(p, 'radius', 8),
    num(p, 'height', 20),
    Math.round(num(p, 'sides', 48, 3)),
    1,
    false,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildSphere(p) {
  const segments = Math.round(num(p, 'segments', 32, 3));
  return new THREE.SphereGeometry(
    num(p, 'radius', 12),
    segments,
    Math.max(6, Math.round(segments / 2)),
  );
}

function buildCone(p) {
  const bottom = num(p, 'radius', 12);
  const top = Math.max(0, Number(p.topRadius) || 0);
  const geometry = new THREE.CylinderGeometry(
    Math.min(top, bottom),
    bottom,
    num(p, 'height', 25),
    Math.round(num(p, 'sides', 48, 3)),
    1,
    false,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildTorus(p) {
  return new THREE.TorusGeometry(
    num(p, 'radius', 14),
    Math.min(num(p, 'tube', 4), num(p, 'radius', 14) - 0.001),
    Math.round(num(p, 'radialSegments', 16, 3)),
    Math.round(num(p, 'tubularSegments', 48, 3)),
  );
}

function buildTube(p) {
  const outer = num(p, 'outerRadius', 12);
  const inner = Math.min(num(p, 'innerRadius', 8), outer - 0.001);
  const height = num(p, 'height', 20);
  const sides = Math.round(num(p, 'sides', 48, 3));
  const shape = new THREE.Shape();
  shape.absarc(0, 0, outer, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, inner, 0, Math.PI * 2, true);
  shape.holes.push(hole);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: Math.max(16, sides),
    steps: 1,
  });
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildWedge(p) {
  const width = num(p, 'width', 20);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 15);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(-width / 2, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

/**
 * Собственная экструзия текста. Встроенный ExtrudeGeometry оставляет
 * несшитые рёбра на стыке крышек и стенок отверстий у букв вроде «О»,
 * а для 3D-печати нужен гарантированно замкнутый меш. Здесь крышки и
 * стенки строятся по одним и тем же точкам контуров.
 */
function buildText(p) {
  const text = String(p.text ?? 'Кубик').slice(0, 120) || ' ';
  const size = num(p, 'size', 14, 0.5);
  const depth = num(p, 'depth', 5, 0.05);
  const curveSegments = Math.round(num(p, 'curveSegments', 8, 1));
  const shapes = font.generateShapes(text, size);
  const positions = [];
  const zTop = depth / 2;
  const zBottom = -depth / 2;

  const dedupe = (points) => {
    const result = [];
    const seen = new Set();
    for (const point of points) {
      const key = `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const previous = result[result.length - 1];
      if (previous && previous.distanceToSquared(point) < 1e-12) continue;
      result.push(point);
    }
    if (result.length > 2 && result[result.length - 1].distanceTo(result[0]) < 1e-9) {
      result.pop();
    }
    return result;
  };

  const pushVertex = (point, z) => {
    positions.push(point.x, point.y, z);
  };
  const pushTriangle = (a, b, c, z) => {
    pushVertex(a, z);
    pushVertex(b, z);
    pushVertex(c, z);
  };
  const area2 = (a, b, c) =>
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

  for (const shape of shapes) {
    const extracted = shape.extractPoints(curveSegments);
    const outer = dedupe(extracted.shape);
    const holes = extracted.holes.map(dedupe).filter((points) => points.length >= 3);
    if (outer.length < 3) continue;

    // Для наружного контура — CCW, для отверстий — CW. Так нормали стенок
    // смотрят наружу от материала.
    if (THREE.ShapeUtils.isClockWise(outer)) outer.reverse();
    for (const hole of holes) {
      if (!THREE.ShapeUtils.isClockWise(hole)) hole.reverse();
    }

    const faces = THREE.ShapeUtils.triangulateShape(outer, holes);
    const allPoints = [...outer, ...holes.flat()];
    const boundary = new Map();
    const pointKey = (index) => {
      const point = allPoints[index];
      return `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
    };
    const edgeKey = (a, b) => {
      const ka = pointKey(a);
      const kb = pointKey(b);
      return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
    };

    for (const face of faces) {
      const a = allPoints[face[0]];
      const b = allPoints[face[1]];
      const c = allPoints[face[2]];
      if (!a || !b || !c) continue;
      if (Math.abs(area2(a, b, c)) < 1e-9) continue;
      const ccw = area2(a, b, c) > 0;
      const top = ccw ? [a, b, c] : [a, c, b];
      const oriented = ccw
        ? [face[0], face[1], face[2]]
        : [face[0], face[2], face[1]];
      pushTriangle(top[0], top[1], top[2], zTop);
      pushTriangle(top[2], top[1], top[0], zBottom);

      // Границы крышки — это и есть контур для стенок. Строим стенки
      // ровно по ним, поэтому стык всегда сшит, даже если триангулятор
      // выбросил коллинеарные точки.
      for (let i = 0; i < 3; i += 1) {
        const ia = oriented[i];
        const ib = oriented[(i + 1) % 3];
        const key = edgeKey(ia, ib);
        const existing = boundary.get(key);
        if (existing) existing.count += 1;
        else boundary.set(key, { a: ia, b: ib, count: 1 });
      }
    }

    for (const edge of boundary.values()) {
      if (edge.count !== 1) continue;
      const a = allPoints[edge.a];
      const b = allPoints[edge.b];
      if (!a || !b) continue;
      positions.push(
        a.x, a.y, zBottom,
        b.x, b.y, zBottom,
        b.x, b.y, zTop,
        a.x, a.y, zBottom,
        b.x, b.y, zTop,
        a.x, a.y, zTop,
      );
    }
  }

  if (!positions.length) {
    return new THREE.BoxGeometry(0.1, 0.1, depth);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  const center = new THREE.Vector3();
  geometry.boundingBox.getCenter(center);
  geometry.translate(-center.x, -center.y, 0);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function buildPyramid(p) {
  const width = num(p, 'width', 20);
  const height = num(p, 'height', 16);
  const radius = width / Math.SQRT2;
  const geometry = new THREE.ConeGeometry(radius, height, 4, 1, false);
  geometry.rotateX(Math.PI / 2);
  geometry.rotateZ(Math.PI / 4);
  return geometry;
}

function buildHemisphere(p) {
  const radius = num(p, 'radius', 12);
  const segments = Math.round(num(p, 'segments', 32, 8));
  const dome = new THREE.SphereGeometry(
    radius,
    segments,
    Math.max(4, Math.round(segments / 2)),
    0,
    Math.PI * 2,
    0,
    Math.PI / 2,
  );
  dome.rotateX(Math.PI / 2);
  dome.translate(0, 0, -radius / 2);
  const cap = new THREE.CircleGeometry(radius, segments);
  cap.rotateX(Math.PI);
  cap.translate(0, 0, -radius / 2);
  const domeFlat = dome.toNonIndexed();
  const capFlat = cap.toNonIndexed();
  const merged = mergeGeometries([domeFlat, capFlat], false);
  dome.dispose();
  cap.dispose();
  domeFlat.dispose();
  capFlat.dispose();
  return merged || new THREE.SphereGeometry(radius, segments, segments / 2);
}

function buildCapsule(p) {
  const radius = num(p, 'radius', 6);
  const length = Math.max(0, Number(p.length) || 0);
  const segments = Math.round(num(p, 'segments', 24, 8));
  const geometry = new THREE.CapsuleGeometry(
    radius,
    length,
    Math.max(4, Math.round(segments / 3)),
    segments,
  );
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

function buildPrism(p) {
  const width = num(p, 'width', 13);
  const height = num(p, 'height', 6);
  const sides = Math.max(3, Math.min(12, Math.round(num(p, 'sides', 6, 3))));
  const radius = width / (2 * Math.cos(Math.PI / sides));
  const geometry = new THREE.CylinderGeometry(radius, radius, height, sides, 1, false);
  geometry.rotateX(Math.PI / 2);
  return geometry;
}

/**
 * Метрическая резьба: тело вращения с винтовым выступом. Поперечное
 * сечение — окружность с одним треугольным гребнем, который поворачивается
 * вдоль оси по закону z/pitch. Получается замкнутый винт, пригодный для
 * булевых операций и печати.
 */
function buildStar(p) {
  const outer = num(p, 'outerRadius', 14);
  const inner = Math.min(num(p, 'innerRadius', 6), outer - 0.01);
  const points = Math.max(3, Math.min(16, Math.round(num(p, 'points', 5, 3))));
  const height = num(p, 'height', 8);
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i += 1) {
    const radius = i % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (i * Math.PI) / points;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildRoof(p) {
  const width = num(p, 'width', 24);
  const depth = num(p, 'depth', 20);
  const height = num(p, 'height', 12);
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, height);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: 1,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -height / 2);
  return geometry;
}

function buildRoundRoof(p) {
  const width = num(p, 'width', 24);
  const depth = num(p, 'depth', 20);
  const segments = Math.round(num(p, 'segments', 32, 8));
  const radius = width / 2;
  const shape = new THREE.Shape();
  for (let i = 0; i <= segments; i += 1) {
    const angle = Math.PI - (Math.PI * i) / segments;
    const x = radius * Math.cos(angle);
    const y = radius * Math.sin(angle);
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: false,
    curveSegments: segments,
    steps: 1,
  });
  geometry.translate(0, 0, -depth / 2);
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0, -radius / 2);
  return geometry;
}

function buildThread(p) {
  const family = p.family === 'pipe' ? 'pipe' : 'metric';
  const fit = p.fit === 'internal' ? 'internal' : 'external';
  const allowance = Math.max(-1.5, Math.min(1.5, Number(p.allowance) || 0));
  const nominalDiameter = num(p, 'diameter', 8, 1);
  const pitch = Math.min(
    num(p, 'pitch', family === 'pipe' ? 1.814 : 1.25, 0.2),
    nominalDiameter * 0.5,
  );
  const length = num(p, 'length', 20, 1);
  const segments = Math.max(16, Math.round(num(p, 'segments', 48, 16)));
  const effectiveDiameter = Math.max(
    1,
    nominalDiameter + (fit === 'internal' ? allowance : -allowance),
  );
  const rMajor = effectiveDiameter / 2;
  const depthFactor = family === 'pipe' ? 0.6403 : 0.6134;
  const rMinor = Math.max(
    rMajor - Math.min(depthFactor * pitch, rMajor * 0.45),
    rMajor * 0.3,
  );
  const threadDepth = rMajor - rMinor;
  // Гребень занимает почти половину окружности на срезе — так винт
  // выглядит как спираль, а не как набор квадратных колец.
  const halfSpan = Math.PI * (family === 'pipe' ? 0.94 : 0.9);
  const crestFraction = family === 'pipe' ? 0.26 : 0.2;
  const rootFraction = 0.92;
  const turns = length / pitch;
  const slices = Math.max(8, Math.min(1600, Math.round(turns * 16)));
  const n = Math.max(16, segments);
  const stepZ = length / slices;
  const positions = [];
  const indices = [];

  for (let s = 0; s <= slices; s += 1) {
    const z = -length / 2 + s * stepZ;
    const twist = (2 * Math.PI * z) / pitch;
    for (let j = 0; j < n; j += 1) {
      const angle = (2 * Math.PI * j) / n;
      let delta = angle - twist;
      delta = ((delta + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      const t = Math.abs(delta) / halfSpan;
      let lift = 0;
      if (t <= crestFraction) {
        lift = 1;
      } else if (t < rootFraction) {
        lift = (rootFraction - t) / (rootFraction - crestFraction);
      }
      const r = rMinor + threadDepth * lift;
      positions.push(r * Math.cos(angle), r * Math.sin(angle), z);
    }
  }

  for (let s = 0; s < slices; s += 1) {
    for (let j = 0; j < n; j += 1) {
      const jNext = (j + 1) % n;
      const a = s * n + j;
      const b = s * n + jNext;
      const c = (s + 1) * n + jNext;
      const d = (s + 1) * n + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  const topCenter = positions.length / 3;
  positions.push(0, 0, length / 2);
  const bottomCenter = positions.length / 3;
  positions.push(0, 0, -length / 2);
  const topStart = slices * n;
  for (let j = 0; j < n; j += 1) {
    const jNext = (j + 1) % n;
    indices.push(topCenter, topStart + j, topStart + jNext);
    indices.push(bottomCenter, jNext, j);
  }

  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  raw.setIndex(indices);
  raw.computeVertexNormals();
  const smooth = computeCreaseNormals(raw, 32);
  raw.dispose();
  if (smooth) return smooth;
  const fallback = new THREE.BufferGeometry();
  fallback.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  fallback.setIndex(indices);
  fallback.computeVertexNormals();
  return fallback;
}

const BUILDERS = {
  box: buildBox,
  cylinder: buildCylinder,
  sphere: buildSphere,
  cone: buildCone,
  torus: buildTorus,
  tube: buildTube,
  wedge: buildWedge,
  text: buildText,
  pyramid: buildPyramid,
  hemisphere: buildHemisphere,
  capsule: buildCapsule,
  prism: buildPrism,
  star: buildStar,
  roof: buildRoof,
  roundroof: buildRoundRoof,
  thread: buildThread,
};

export function createShapeNode(kind, overrides = {}) {
  const def = SHAPE_DEFS[kind];
  if (!def) throw new Error(`Неизвестная фигура: ${kind}`);
  return {
    id: overrides.id || `s${Math.random().toString(36).slice(2, 9)}`,
    type: 'shape',
    kind,
    name: overrides.name || def.name,
    params: { ...def.defaults, ...(overrides.params || {}) },
    pos: overrides.pos || [0, 0, 0],
    rot: overrides.rot || [0, 0, 0],
    scale: overrides.scale || [1, 1, 1],
    color: overrides.color || '#f2a65a',
    isHole: Boolean(overrides.isHole),
    visible: overrides.visible !== false,
  };
}

export function createMeshNode(assetId, name, overrides = {}) {
  return {
    id: overrides.id || `m${Math.random().toString(36).slice(2, 9)}`,
    type: 'shape',
    kind: 'mesh',
    name: name || 'Импорт',
    params: {},
    assetId,
    pos: overrides.pos || [0, 0, 0],
    rot: overrides.rot || [0, 0, 0],
    scale: overrides.scale || [1, 1, 1],
    color: overrides.color || '#9fb4cf',
    isHole: Boolean(overrides.isHole),
    visible: overrides.visible !== false,
  };
}

const geometryCache = new Map();

export function getBaseGeometry(node, assets) {
  if (node.kind === 'mesh') {
    const asset = assets && assets.get(node.assetId);
    return asset ? asset.geometry : null;
  }
  const signature = JSON.stringify(node.params || {});
  const cached = geometryCache.get(node.id);
  if (cached && cached.signature === signature && cached.kind === node.kind) {
    return cached.geometry;
  }
  const builder = BUILDERS[node.kind];
  if (!builder) return null;
  if (cached) cached.geometry.dispose();
  const geometry = normalizeGeometry(builder(node.params || {}));
  geometryCache.set(node.id, {
    signature,
    kind: node.kind,
    geometry,
  });
  return geometry;
}

export function disposeGeometry(nodeId) {
  const cached = geometryCache.get(nodeId);
  if (cached) {
    cached.geometry.dispose();
    geometryCache.delete(nodeId);
  }
}

export function clearGeometryCache() {
  for (const cached of geometryCache.values()) cached.geometry.dispose();
  geometryCache.clear();
}
