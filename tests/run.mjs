import fs from 'node:fs';
import * as THREE from 'three';
import { STLLoader } from 'three/addons/loaders/STLLoader.js';
import {
  SHAPE_LIBRARY,
  createShapeNode,
  getBaseGeometry,
} from '../src/core/shapes.js';
import {
  createProject,
  createGroupFromSelection,
  snapshotProject,
  restoreProject,
} from '../src/core/project.js';
import {
  initCsg,
  evaluateGroupResult,
  evaluateWorld,
  subtractSolids,
} from '../src/core/csg.js';
import { collectFace, buildChamferCutters } from '../src/core/faces.js';
import {
  geometriesToAsciiSTL,
  geometriesToBinarySTL,
} from '../src/core/stl.js';
import { inspectModel, meshVolume, triangleCount } from '../src/core/analysis.js';

let failures = 0;
function check(name, condition, detail = '') {
  console.log(`${condition ? 'OK  ' : 'FAIL'} ${name}${detail ? ` — ${detail}` : ''}`);
  if (!condition) failures += 1;
}

function bboxSize(geometry) {
  geometry.computeBoundingBox();
  return geometry.boundingBox.getSize(new THREE.Vector3());
}

const wasmBinary = fs.readFileSync('node_modules/manifold-3d/manifold.wasm');
await initCsg(wasmBinary);

const assets = new Map();

// Примитивы: корректный объём и центрирование.
for (const def of SHAPE_LIBRARY) {
  const node = createShapeNode(def.kind);
  const geometry = getBaseGeometry(node, assets);
  const size = bboxSize(geometry);
  check(
    `фигура «${def.name}» строится`,
    triangleCount(geometry) > 0 && size.length() > 0,
    `${triangleCount(geometry)} треуг., ${size.x.toFixed(1)}×${size.y.toFixed(1)}×${size.z.toFixed(1)} мм`,
  );
}

const box = createShapeNode('box', { params: { width: 20, depth: 20, height: 20 } });
check('объём кубика 20×20×20', Math.abs(meshVolume(getBaseGeometry(box, assets)) - 8000) < 0.01);

// Группа: куб минус цилиндр.
const project = createProject('Тест');
project.__assets = assets;
const base = createShapeNode('box', { pos: [0, 0, 10] });
const hole = createShapeNode('cylinder', {
  pos: [0, 0, 10],
  isHole: true,
  params: { radius: 5, height: 20, sides: 48 },
});
project.nodes.push(base, hole);
project.selection = [base.id, hole.id];
const group = createGroupFromSelection(project);
const result = evaluateGroupResult(group, assets);
const difference = result?.geometry;
check('булева операция «куб минус цилиндр»', Boolean(difference), difference ? `${triangleCount(difference)} треуг.` : 'нет геометрии');
if (difference) {
  const expected = 8000 - Math.PI * 25 * 20;
  check(
    'объём вычитания близок к аналитическому',
    Math.abs(meshVolume(difference) - expected) < 60,
    `${meshVolume(difference).toFixed(1)} при ожидании ${expected.toFixed(1)} мм³`,
  );
  const info = inspectModel([difference]);
  check('результат булевой операции замкнут', info.openEdges === 0 && info.nonManifoldEdges === 0, JSON.stringify({ open: info.openEdges, nm: info.nonManifoldEdges }));
}

// Текст с отверстиями в буквах должен быть водонепроницаемым.
const textNode = createShapeNode('text', {
  params: { text: 'КУБИК', size: 14, depth: 5, curveSegments: 8 },
});
const textInfo = inspectModel([getBaseGeometry(textNode, assets)]);
check('объёмный текст без открытых рёбер', textInfo.openEdges === 0, JSON.stringify({ open: textInfo.openEdges, shells: textInfo.shells }));

// Фаска по плоской грани: замкнутый результат и снятый объём.
const chamferGeometry = new THREE.BoxGeometry(20, 20, 20);
const chamferPosition = chamferGeometry.attributes.position;
const chamferIndex = chamferGeometry.index;
let topTriangle = -1;
for (let t = 0; t < chamferIndex.count / 3; t += 1) {
  const a = new THREE.Vector3().fromBufferAttribute(chamferPosition, chamferIndex.getX(t * 3));
  const b = new THREE.Vector3().fromBufferAttribute(chamferPosition, chamferIndex.getX(t * 3 + 1));
  const c = new THREE.Vector3().fromBufferAttribute(chamferPosition, chamferIndex.getX(t * 3 + 2));
  const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a)).normalize();
  if (n.z > 0.99) {
    topTriangle = t;
    break;
  }
}
const topFace = collectFace(chamferGeometry, new THREE.Matrix4(), topTriangle);
const chamferBuild = topFace ? buildChamferCutters(topFace, 2) : null;
const chamfered = chamferBuild ? subtractSolids(chamferGeometry, chamferBuild.cutters) : null;
const chamferInfo = chamfered ? inspectModel([chamfered]) : null;
check(
  'фаска по грани строит замкнутый меш',
  Boolean(chamfered) && chamferInfo.openEdges === 0 && chamferInfo.nonManifoldEdges === 0,
  JSON.stringify(chamferInfo),
);
check(
  'фаска снимает материал',
  chamferInfo && chamferInfo.volume < 7999 && chamferInfo.volume > 7500,
  chamferInfo ? chamferInfo.volume.toFixed(1) : '—',
);
if (chamfered) chamfered.dispose();
if (chamferBuild) chamferBuild.cutters.forEach((cutter) => cutter.dispose());

// STL: бинарный и ASCII, повторное чтение.
const world = new THREE.Matrix4();
const worldGeometry = evaluateWorld(group, assets, world);
const binary = geometriesToBinarySTL([worldGeometry], 'test');
const ascii = geometriesToAsciiSTL([worldGeometry], 'test');
check('бинарный STL содержит заголовок и треугольники', binary.byteLength === 84 + triangleCount(worldGeometry) * 50, `${binary.byteLength} байт`);
check('ASCII STL содержит solid и facet', ascii.startsWith('solid ') && ascii.includes('facet normal'), `${ascii.length} символов`);
const reloaded = new STLLoader().parse(binary);
check('STL читается обратно', triangleCount(reloaded) === triangleCount(worldGeometry), `${triangleCount(reloaded)} треуг.`);
check('объём STL совпадает', Math.abs(meshVolume(reloaded) - meshVolume(worldGeometry)) < 0.1);

// Снимок проекта.
const snapshot = snapshotProject(project);
const restored = createProject();
restored.__assets = assets;
restoreProject(restored, snapshot);
check('снимок проекта восстанавливается', restored.nodes.length === 1 && restored.nodes[0].type === 'group');

await import('../tests_engineering.mjs');

console.log(`\n${failures ? `Провалено проверок: ${failures}` : 'Все проверки пройдены'}`);
process.exit(failures ? 1 : 0);
