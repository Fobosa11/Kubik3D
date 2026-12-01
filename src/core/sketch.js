import * as THREE from 'three';
import polygonClipping from 'polygon-clipping';

const BOOLEAN_OPS = new Set(['union', 'subtract', 'intersect', 'outer', 'inner']);

function finitePoint(point) {
  return Array.isArray(point)
    && point.length >= 2
    && Number.isFinite(Number(point[0]))
    && Number.isFinite(Number(point[1]));
}

export function parseSketchPoints(value) {
  const rows = Array.isArray(value) ? value : String(value ?? '').split(/[\n;]+/);
  return rows
    .map((row) => {
      if (Array.isArray(row)) return row;
      return String(row).trim().split(/[,\s]+/).map(Number);
    })
    .filter(finitePoint)
    .map((point) => [Number(point[0]), Number(point[1])]);
}

export function roundedContour(points, radii = [], steps = 6) {
  if (!Array.isArray(points) || points.length < 3) return [];
  const count = points.length;
  const result = [];
  const curveSteps = Math.max(2, Math.min(24, Math.round(steps)));
  for (let index = 0; index < count; index += 1) {
    const current = points[index];
    const previous = points[(index - 1 + count) % count];
    const next = points[(index + 1) % count];
    const radius = Math.max(0, Number(radii[index]) || 0);
    const lengthPrev = Math.hypot(previous[0] - current[0], previous[1] - current[1]);
    const lengthNext = Math.hypot(next[0] - current[0], next[1] - current[1]);
    if (radius < 1e-6 || lengthPrev < 1e-6 || lengthNext < 1e-6) {
      result.push([current[0], current[1]]);
      continue;
    }
    const offset = Math.min(radius, lengthPrev * 0.45, lengthNext * 0.45);
    const from = [
      current[0] + ((previous[0] - current[0]) / lengthPrev) * offset,
      current[1] + ((previous[1] - current[1]) / lengthPrev) * offset,
    ];
    const to = [
      current[0] + ((next[0] - current[0]) / lengthNext) * offset,
      current[1] + ((next[1] - current[1]) / lengthNext) * offset,
    ];
    // Квадратичная кривая Безье с контрольной точкой в самом углу.
    for (let step = 0; step <= curveSteps; step += 1) {
      const t = step / curveSteps;
      const one = 1 - t;
      result.push([
        one * one * from[0] + 2 * one * t * current[0] + t * t * to[0],
        one * one * from[1] + 2 * one * t * current[1] + t * t * to[1],
      ]);
    }
  }
  const cleaned = [];
  for (const point of result) {
    const last = cleaned[cleaned.length - 1];
    if (!last || Math.hypot(last[0] - point[0], last[1] - point[1]) > 1e-4) {
      cleaned.push(point);
    }
  }
  if (cleaned.length > 3) {
    const first = cleaned[0];
    const last = cleaned[cleaned.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) < 1e-4) cleaned.pop();
  }
  return cleaned;
}

function circlePoints(radius, segments = 40, centerX = 0, centerY = 0) {
  return Array.from({ length: segments }, (_, index) => {
    const angle = (index / segments) * Math.PI * 2;
    return [centerX + radius * Math.cos(angle), centerY + radius * Math.sin(angle)];
  });
}

function regularPoints(radius, sides) {
  return Array.from({ length: sides }, (_, index) => {
    const angle = -Math.PI / 2 + (index / sides) * Math.PI * 2;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}

function starPoints(outer, inner, points) {
  return Array.from({ length: points * 2 }, (_, index) => {
    const radius = index % 2 === 0 ? outer : inner;
    const angle = -Math.PI / 2 + (index / (points * 2)) * Math.PI * 2;
    return [radius * Math.cos(angle), radius * Math.sin(angle)];
  });
}

function slotPoints(length, width) {
  const radius = width / 2;
  const straight = Math.max(0, length / 2 - radius);
  const points = [];
  for (let index = 0; index <= 16; index += 1) {
    const angle = -Math.PI / 2 + (index / 16) * Math.PI;
    points.push([straight + radius * Math.cos(angle), radius * Math.sin(angle)]);
  }
  for (let index = 0; index <= 16; index += 1) {
    const angle = Math.PI / 2 + (index / 16) * Math.PI;
    points.push([-straight + radius * Math.cos(angle), radius * Math.sin(angle)]);
  }
  return points;
}

export const SKETCH_PRESETS = [
  { id: 'rect', label: 'Прямоугольник', make: () => [[-20, -12], [20, -12], [20, 12], [-20, 12]], radii: [] },
  { id: 'circle', label: 'Круг', make: () => circlePoints(12, 40), radii: [] },
  { id: 'roundrect', label: 'Скруглённый прямоугольник', make: () => [[-20, -12], [20, -12], [20, 12], [-20, 12]], radii: [7, 7, 7, 7] },
  { id: 'triangle', label: 'Треугольник', make: () => [[0, 14], [-14, -10], [14, -10]], radii: [] },
  { id: 'hex', label: 'Шестигранник', make: () => regularPoints(13, 6), radii: [] },
  { id: 'star', label: 'Звезда', make: () => starPoints(15, 6.5, 5), radii: [] },
  { id: 'slot', label: 'Слот', make: () => slotPoints(40, 16), radii: [] },
  { id: 'lshape', label: 'L-образный контур', make: () => [[-20, -14], [12, -14], [12, -2], [-8, -2], [-8, 14], [-20, 14]], radii: [] },
];

export function createSketchPreset(id) {
  const preset = SKETCH_PRESETS.find((item) => item.id === id);
  if (!preset) return null;
  return {
    op: 'union',
    points: preset.make(),
    radii: preset.radii.slice(),
  };
}

/**
 * Приводит параметры скетча к массиву слоёв. Старые проекты без layers
 * превращаются в один слой, поэтому совместимость сохраняется.
 */
export function sketchLayers(params = {}) {
  const raw = Array.isArray(params.layers) ? params.layers : [];
  const layers = raw
    .map((layer) => ({
      op: BOOLEAN_OPS.has(layer?.op) ? layer.op : 'union',
      points: parseSketchPoints(layer?.points),
      radii: Array.isArray(layer?.radii) ? layer.radii.map((value) => Math.max(0, Number(value) || 0)) : [],
    }))
    .filter((layer) => layer.points.length >= 3);
  if (layers.length) return layers;

  const profile = params.profile || 'rectangle';
  let points = [];
  if (profile === 'contour' || profile === 'layers') {
    points = parseSketchPoints(params.points);
  } else if (profile === 'circle') {
    const radius = Number(params.radius) || 8;
    const centerX = params.operation === 'revolve' ? Number(params.radius) || 8 : 0;
    const r = params.operation === 'revolve' ? (Number(params.depth) || 12) / 2 : radius;
    points = circlePoints(r, 40, centerX, 0);
  } else if (profile === 'polygon') {
    const sides = Math.max(3, Math.min(64, Math.round(Number(params.sides) || 6)));
    const radius = params.operation === 'revolve'
      ? (Number(params.depth) || 12) / 2
      : Number(params.radius) || 8;
    const centerX = params.operation === 'revolve' ? (Number(params.radius) || 8) + radius : 0;
    points = regularPoints(radius, sides).map(([x, y]) => [x + centerX, y]);
  } else if (profile === 'rectangle') {
    const width = Number(params.width) || 20;
    const depth = Number(params.depth) || 12;
    if (params.operation === 'revolve') {
      const inner = Number(params.radius) || 8;
      const outer = inner + (Number(params.depth) || 12);
      const half = width / 2;
      points = [[inner, -half], [outer, -half], [outer, half], [inner, half]];
    } else {
      points = [[-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2]];
    }
  }
  return points.length >= 3 ? [{ op: 'union', points, radii: [] }] : [];
}

function polygonFromLayer(layer) {
  const ring = roundedContour(layer.points, layer.radii, 6);
  return ring.length >= 3 ? [[ring]] : null;
}

function ringArea(ring) {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const a = ring[index];
    const b = ring[(index + 1) % ring.length];
    area += a[0] * b[1] - b[0] * a[1];
  }
  return area / 2;
}

function orientRing(ring, clockwise = false) {
  if (!ring || ring.length < 3) return ring;
  const area = ringArea(ring);
  const shouldReverse = clockwise ? area > 0 : area < 0;
  return shouldReverse ? [...ring].reverse() : ring;
}

function stripHoles(polygons) {
  return polygons.map((polygon) => [polygon[0]]).filter((polygon) => polygon[0]?.length >= 3);
}

function holesAsSolids(polygons) {
  const holes = [];
  for (const polygon of polygons) {
    for (let index = 1; index < polygon.length; index += 1) {
      if (polygon[index]?.length >= 3) holes.push([[orientRing(polygon[index], false)]]);
    }
  }
  if (!holes.length) return [];
  let result = holes[0];
  for (let index = 1; index < holes.length; index += 1) {
    result = polygonClipping.union(result, holes[index]);
  }
  return result;
}

/**
 * Выполняет 2D-булевы операции над слоями скетча.
 * Возвращает MultiPolygon: [ [ внешний контур, ...отверстия ], ... ].
 */
export function resolveSketchPolygons(layers) {
  let current = [];
  for (const layer of layers) {
    const polygon = polygonFromLayer(layer);
    if (!polygon) continue;
    const op = layer.op || 'union';
    try {
      if (!current.length) {
        current = op === 'inner' ? [] : polygon;
        continue;
      }
      if (op === 'subtract') {
        current = polygonClipping.difference(current, polygon);
      } else if (op === 'intersect') {
        current = polygonClipping.intersection(current, polygon);
      } else if (op === 'inner') {
        // «Внутренний контур» превращает отверстия текущего профиля
        // в самостоятельные тела; геометрия нового слоя не используется.
        current = holesAsSolids(current);
      } else {
        current = polygonClipping.union(current, polygon);
        if (op === 'outer') current = stripHoles(current);
      }
    } catch (error) {
      throw new Error(`Булева операция скетча: ${error.message}`);
    }
  }
  return current.filter((polygon) => polygon[0]?.length >= 3);
}

export function polygonsToShapes(polygons) {
  return polygons.map((polygon) => {
    const outer = orientRing(polygon[0], false);
    const shape = new THREE.Shape();
    shape.moveTo(outer[0][0], outer[0][1]);
    for (let index = 1; index < outer.length; index += 1) {
      shape.lineTo(outer[index][0], outer[index][1]);
    }
    shape.closePath();
    for (let holeIndex = 1; holeIndex < polygon.length; holeIndex += 1) {
      const ring = orientRing(polygon[holeIndex], true);
      if (!ring || ring.length < 3) continue;
      const hole = new THREE.Path();
      hole.moveTo(ring[0][0], ring[0][1]);
      for (let index = 1; index < ring.length; index += 1) {
        hole.lineTo(ring[index][0], ring[index][1]);
      }
      hole.closePath();
      shape.holes.push(hole);
    }
    return shape;
  });
}

export function polygonBounds(polygons) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [x, y] of ring) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
      }
    }
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export { BOOLEAN_OPS };
