import { chromium } from 'playwright-core';
import path from 'node:path';

const url = 'file:///' + path.resolve('dist/Kubik3D.html').replace(/\\/g, '/');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.kubik?.viewer);
await page.waitForTimeout(600);

const checks = [];
const check = (name, ok, detail = '') => {
  checks.push(Boolean(ok));
  console.log(`${ok ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

const snapshot = await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  app.addShape('box');
  app.addShape('box');
  const [a, b] = app.project.nodes;
  a.pos = [-6, 0, 10];
  b.pos = [6, 0, 10];
  app.project.selection = [a.id, b.id];
  app.viewer.sync();
  app.groupSelection();
  const info = app.inspectScene(false);
  const group = app.project.nodes[0];
  return {
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    volume: info.volume,
    shells: info.shells,
    size: info.size,
    pos: group?.pos,
    type: group?.type,
  };
});
check(
  'union двух пересекающихся кубов замкнут и сохраняет объём',
  snapshot.open === 0 &&
    snapshot.nonManifold === 0 &&
    snapshot.shells === 1 &&
    Math.abs(snapshot.volume - 12800) < 1,
  JSON.stringify({ open: snapshot.open, nm: snapshot.nonManifold, vol: snapshot.volume, size: snapshot.size }),
);

const mirrored = await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  app.addShape('box');
  app.addShape('box');
  const [a, b] = app.project.nodes;
  a.pos = [-6, 0, 10];
  b.pos = [6, 0, 10];
  app.project.selection = [b.id];
  app.viewer.sync();
  app.mirrorSelection(0);
  app.project.selection = [a.id, b.id];
  app.groupSelection();
  const info = app.inspectScene(false);
  const group = app.project.nodes[0];
  return {
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    shells: info.shells,
    volume: info.volume,
    mirroredScale: group.children[1].scale,
  };
});
check(
  'union с отражённым объектом не рвёт углы',
  mirrored.open === 0 &&
    mirrored.nonManifold === 0 &&
    mirrored.shells === 1 &&
    Math.abs(mirrored.volume - 12800) < 1,
  JSON.stringify(mirrored),
);

const cutout = await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  app.addShape('box');
  app.addShape('box');
  const [solid, hole] = app.project.nodes;
  solid.pos = [0, 0, 10];
  hole.pos = [14, 0, 10];
  hole.isHole = true;
  app.project.selection = [solid.id, hole.id];
  app.viewer.sync();
  app.groupSelection();
  const group = app.project.nodes[0];
  const info = app.inspectScene(false);
  const box = app.viewer.sceneBounds();
  const center = box.getCenter(new app.viewer.camera.position.constructor());
  return {
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    volume: info.volume,
    size: info.size,
    groupPos: group.pos,
    center: center.toArray(),
    inspector: app.dom.inspector.innerText,
  };
});
check(
  'вырез: габариты и центр считаются по оставшейся детали',
  cutout.open === 0 &&
    Math.abs(cutout.volume - 5600) < 1 &&
    Math.abs(cutout.size.x - 14) < 0.01 &&
    Math.abs(cutout.groupPos[0] + 3) < 0.01 &&
    Math.abs(cutout.center[0] + 3) < 0.01,
  JSON.stringify({
    vol: cutout.volume,
    size: cutout.size,
    groupPos: cutout.groupPos,
    center: cutout.center,
  }),
);
check(
  'вырез: в инспекторе показан центр остатка, а не суммарный',
  /ПОЗИЦИЯ ЦЕНТРА/.test(cutout.inspector) && /-3, 0, 10/.test(cutout.inspector),
  cutout.inspector.split('\n').filter((line) => line.includes('3,')).join(' | '),
);

const centered = await page.evaluate(() => {
  const app = window.kubik;
  app.centerSelection();
  const group = app.project.nodes[0];
  const info = app.inspectScene(false);
  return { pos: group.pos, size: info.size };
});
check(
  '«Центрировать» ставит в центр стола именно оставшуюся деталь',
  Math.abs(centered.pos[0]) < 0.01 && Math.abs(centered.size.x - 14) < 0.01,
  JSON.stringify(centered),
);

const tricky = await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  const items = [
    { pos: [-7.6, -4, 10], rot: [12, 60, 1], scale: [-1, 1, 1], isHole: false },
    { pos: [-1.3, -4.5, 10], rot: [72, 43, 97], scale: [1, 1, 1], isHole: false },
    { pos: [3.2, -7.7, 10], rot: [50, 40, 92], scale: [1, 1, 1], isHole: true },
  ];
  for (const item of items) {
    app.addShape('box');
    const node = app.project.nodes[app.project.nodes.length - 1];
    node.pos = item.pos;
    node.rot = item.rot;
    node.scale = item.scale;
    node.isHole = item.isHole;
    app.viewer.sync();
  }
  app.project.selection = app.project.nodes.map((node) => node.id);
  app.groupSelection();
  const info = app.inspectScene(false);
  return {
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    volume: info.volume,
    triangles: info.triangles,
  };
});
check(
  'union трёх повёрнутых тел + вычитание: нет открытых и нестыкующихся рёбер',
  tricky.open === 0 &&
    tricky.nonManifold === 0 &&
    Math.abs(tricky.volume - 6248.17) < 2,
  JSON.stringify(tricky),
);

const chamfer = await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  app.addShape('box');
  const node = app.project.nodes[0];
  node.pos = [5, 0, 10];
  app.project.selection = [node.id];
  app.viewer.sync();
  app.mirrorSelection(0);
  app.project.selection = [];
  app.viewer.sync();
  app.viewer.setView('iso');
  app.setFaceMode(true);
  return { scale: app.project.nodes[0].scale };
});
await page.waitForTimeout(600);
const mirroredPoint = await page.evaluate(() => {
  const app = window.kubik;
  const V = app.viewer.camera.position.constructor;
  const point = new V(5, 0, 20).project(app.viewer.camera);
  const rect = app.viewer.canvas.getBoundingClientRect();
  return {
    x: (point.x * 0.5 + 0.5) * rect.width + rect.left,
    y: (-point.y * 0.5 + 0.5) * rect.height + rect.top,
  };
});
await page.mouse.click(mirroredPoint.x, mirroredPoint.y);
await page.waitForTimeout(400);
const pickedMirrored = await page.evaluate(() => {
  const face = window.kubik.faceSelections[0];
  return face ? { normal: face.normal.toArray(), area: face.area } : null;
});
check(
  'у отражённого объекта выбирается видимая верхняя грань с нормалью наружу',
  pickedMirrored && pickedMirrored.normal[2] > 0.99 && pickedMirrored.area > 350,
  JSON.stringify(pickedMirrored),
);
await page.locator('#chamfer-width').fill('2');
await page.locator('#chamfer-width').press('Tab');
await page.locator('[data-action="apply-chamfer"]').click();
await page.waitForTimeout(1400);
const mirroredChamfer = await page.evaluate(() => {
  const app = window.kubik;
  const node = app.project.nodes[0];
  const info = app.inspectScene(false);
  return {
    kind: node?.kind,
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    volume: info.volume,
    triangles: info.triangles,
    toasts: [...document.querySelectorAll('.toast')].map((node) => node.textContent),
  };
});
check(
  'фаска отражённого объекта снимается корректно и тело остаётся замкнутым',
  mirroredChamfer.kind === 'mesh' &&
    mirroredChamfer.open === 0 &&
    mirroredChamfer.nonManifold === 0 &&
    Math.abs(mirroredChamfer.volume - 7923.9) < 2,
  JSON.stringify(mirroredChamfer),
);

await page.evaluate(() => {
  const app = window.kubik;
  app.resetProject();
  app.addShape('box');
  app.addShape('box');
  const [a, b] = app.project.nodes;
  a.pos = [-6, 0, 10];
  b.pos = [6, 0, 10];
  app.project.selection = [a.id, b.id];
  app.viewer.sync();
  app.groupSelection();
  app.project.selection = [];
  app.viewer.sync();
  app.viewer.setView('iso');
  app.setFaceMode(true);
});
await page.waitForTimeout(600);
const unionPoint = await page.evaluate(() => {
  const app = window.kubik;
  const V = app.viewer.camera.position.constructor;
  const point = new V(0, 0, 20).project(app.viewer.camera);
  const rect = app.viewer.canvas.getBoundingClientRect();
  return {
    x: (point.x * 0.5 + 0.5) * rect.width + rect.left,
    y: (-point.y * 0.5 + 0.5) * rect.height + rect.top,
  };
});
await page.mouse.click(unionPoint.x, unionPoint.y);
await page.waitForTimeout(400);
await page.locator('#chamfer-width').fill('1');
await page.locator('#chamfer-width').press('Tab');
await page.locator('[data-action="apply-chamfer"]').click();
await page.waitForTimeout(1500);
const unionChamfer = await page.evaluate(() => {
  const app = window.kubik;
  const node = app.project.nodes[0];
  const info = app.inspectScene(false);
  return {
    kind: node?.kind,
    open: info.openEdges,
    nonManifold: info.nonManifoldEdges,
    volume: info.volume,
    toasts: [...document.querySelectorAll('.toast')].map((node) => node.textContent),
  };
});
check(
  'фаска объединённой группы: контур углов корректен, тело замкнуто',
  unionChamfer.kind === 'mesh' &&
    unionChamfer.open === 0 &&
    unionChamfer.nonManifold === 0 &&
    unionChamfer.volume < 12800 &&
    unionChamfer.volume > 12700,
  JSON.stringify(unionChamfer),
);

console.log('errors:', errors.length ? errors : 'none');
await browser.close();
const failed = checks.filter((value) => !value).length;
console.log(`Итог ${checks.length - failed}/${checks.length}`);
process.exit(failed ? 1 : 0);
