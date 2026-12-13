import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import { evaluateWorld, initCsg } from './src/core/csg.js';
import { createShapeNode, getBaseGeometry, metricThreadDimensions, THREAD_PRESETS } from './src/core/shapes.js';
import { inspectModel, meshVolume } from './src/core/analysis.js';
import { geometriesToBinarySTL, normalizeImportedGeometry } from './src/core/stl.js';
import { composeMatrix } from './src/core/util.js';

await initCsg(fs.readFileSync('node_modules/manifold-3d/manifold.wasm'));

const assets = new Map();
const geometry = (kind, params = {}) => getBaseGeometry(
  createShapeNode(kind, { params }),
  assets,
);
const bounds = (mesh) => {
  mesh.computeBoundingBox();
  return mesh.boundingBox.getSize(new THREE.Vector3());
};
const watertight = (mesh) => {
  const report = inspectModel([mesh]);
  assert.equal(report.openEdges, 0, `${report.openEdges} открытых рёбер`);
  assert.equal(report.nonManifoldEdges, 0, `${report.nonManifoldEdges} неманифолдных рёбер`);
  assert.equal(report.degenerateTriangles, 0, `${report.degenerateTriangles} вырожденных треугольников`);
};

const box = geometry('box', { width: 12, depth: 8, height: 3 });
assert.deepEqual(bounds(box).toArray(), [12, 8, 3], 'геометрия измеряется в миллиметрах');
const stl = geometriesToBinarySTL([box]);
const imported = new STLLoader().parse(stl);
assert.deepEqual(bounds(imported).toArray(), [12, 8, 3], 'STL экспортирует миллиметры без масштабирования');
imported.dispose();
assert.equal(meshVolume(box), 288, 'STL/сцена без скрытого коэффициента масштаба');

const rawMeterGeometry = new THREE.BoxGeometry(1, 2, 3);
const meterGeometry = normalizeImportedGeometry(rawMeterGeometry, { scale: 1000 });
rawMeterGeometry.dispose();
assert.deepEqual(bounds(meterGeometry).toArray(), [1000, 2000, 3000], 'импорт метров переводится в миллиметры');
meterGeometry.dispose();
const scaledWorld = evaluateWorld(
  createShapeNode('box', {
    pos: [0, 0, 0],
    scale: [2, 0.5, 3],
    params: { width: 12, depth: 8, height: 3 },
  }),
  assets,
  composeMatrix([0, 0, 0], [0, 0, 0], [2, 0.5, 3]),
);
assert.deepEqual(bounds(scaledWorld).toArray(), [24, 4, 9], 'STL получает масштаб объекта в миллиметрах');
const scaledExport = new STLLoader().parse(geometriesToBinarySTL([scaledWorld]));
assert.deepEqual(bounds(scaledExport).toArray(), [24, 4, 9], 'масштаб объекта сохраняется в экспортированном STL');
scaledWorld.dispose();
scaledExport.dispose();

const metric = THREAD_PRESETS.filter((preset) => preset.group === 'metric');
for (const preset of metric) {
  const expected = metricThreadDimensions(preset.diameter, preset.pitch);
  assert.equal(expected.profileAngle, 60);
  assert.ok(Math.abs(expected.pitchDiameter - (preset.diameter - 0.6495190528 * preset.pitch)) < 1e-8);
  assert.ok(Math.abs(expected.minorDiameter - (preset.diameter - 1.226869 * preset.pitch)) < 1e-8);
  const thread = geometry('thread', {
    diameter: preset.diameter,
    pitch: preset.pitch,
    length: Math.max(4, preset.pitch * 3),
    clearance: 0.2,
    fit: 'external',
    family: 'metric',
    segments: 48,
  });
  const size = bounds(thread);
  assert.ok(Math.abs(size.x - (preset.diameter - 0.2)) < 0.12, `${preset.label}: наружный диаметр ${size.x}`);
  assert.ok(Math.abs(size.y - size.x) < 1e-4);
  watertight(thread);
}
const internalThread = geometry('thread', {
  diameter: 8, pitch: 1.25, length: 10, clearance: 0.2,
  fit: 'internal', family: 'metric', segments: 48,
});
const internalDimensions = metricThreadDimensions(8.2, 1.25, 'internal');
const radialDistances = [];
for (let i = 0; i < internalThread.attributes.position.count; i += 1) {
  radialDistances.push(Math.hypot(
    internalThread.attributes.position.getX(i),
    internalThread.attributes.position.getY(i),
  ));
}
assert.ok(Math.abs(Math.max(...radialDistances) * 2 - internalDimensions.majorDiameter) < 0.02);
assert.ok(Math.abs(Math.min(...radialDistances.filter((radius) => radius > 0)) * 2 - internalDimensions.minorDiameter) < 0.08);
watertight(internalThread);

for (const [kind, params] of [
  ['gear', { teeth: 24, module: 1, thickness: 5, bore: 5 }],
  ['spring', { diameter: 18, wire: 1, pitch: 3, turns: 4, segments: 12 }],
  ['enclosure', { width: 28, depth: 22, height: 16, cornerRadius: 2, wall: 1.2 }],
  ['sketch', { operation: 'extrude', profile: 'rectangle', width: 18, depth: 9, height: 7 }],
  ['sketch', { operation: 'extrude', profile: 'circle', radius: 5, height: 7 }],
  ['sketch', { operation: 'extrude', profile: 'contour', points: '0,0\n12,0\n10,8\n3,11', height: 6 }],
  ['sketch', { operation: 'revolve', profile: 'rectangle', radius: 8, width: 16, depth: 3, angle: 360, axis: 'z' }],
  ['sketch', { operation: 'revolve', profile: 'circle', radius: 9, depth: 4, angle: 180, axis: 'z' }],
]) {
  const mesh = geometry(kind, params);
  assert.ok(mesh.attributes.position.count > 0, `${kind} создаёт геометрию`);
  assert.ok(meshVolume(mesh) > 0, `${kind} имеет положительный объём`);
  watertight(mesh);
}

for (const [kind, params] of [
  ['quickConnect', { diameter: 10, length: 26, barbCount: 4 }],
  ['bolt', { preset: 'M5', diameter: 5, length: 24 }],
  ['jar', { radius: 14, height: 30, lidSeparate: false }],
  ['jar', { radius: 14, height: 30, lidSeparate: true }],
  ['bracket', { holeCount: 3, holeSpacing: 10 }],
  ['flexHinge', { slotCount: 10 }],
  ['ventilation', { columns: 7, rows: 4 }],
  ['cableGland', { diameter: 14, length: 18 }],
  ['washer', { outerDiameter: 14, innerDiameter: 5, thickness: 2 }],
  ['knob', { radius: 14, bore: 4, ribs: 16 }],
  ['pipeClamp', { pipeDiameter: 18, wall: 3.5 }],
  ['enclosure', { width: 32, depth: 26, height: 18, lidSeparate: true, vents: 4 }],
  ['enclosureLid', { width: 32, depth: 26, vents: 4 }],
  ['jarLid', { radius: 14 }],
]) {
  const mesh = geometry(kind, params);
  assert.ok(meshVolume(mesh) > 0, `${kind} имеет положительный объём`);
  watertight(mesh);
}

assert.throws(
  () => geometry('sketch', { profile: 'contour', points: '0,0\n10,10\n0,10\n10,0' }),
  /пересекает сам себя/,
);

console.log('Инженерные тесты пройдены: масштаб, M3–M30, шестерня, пружина, корпус, Extrude и Revolve.');
