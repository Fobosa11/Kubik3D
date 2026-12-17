import { chromium } from 'playwright-core';
import path from 'node:path';

const url = 'file:///' + path.resolve('dist/Kubik3D.html').replace(/\\/g, '/');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
await page.goto(url, { waitUntil: 'load' });
await page.waitForFunction(() => window.kubik?.viewer);
await page.waitForTimeout(600);

// 1. Скриншот группы с вырезом: центр и габариты считаются по оставшейся детали.
await page.evaluate(() => {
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
  app.viewer.setView('iso');
  app.renderAll();
});
await page.waitForTimeout(800);
const cutoutInfo = await page.evaluate(() => ({
  inspector: window.kubik.dom.inspector.innerText,
  nodes: window.kubik.project.nodes.length,
  kind: window.kubik.project.nodes[0].type,
}));
await page.screenshot({ path: 'docs/union-cutout.png' });
console.log('cutout', cutoutInfo.kind, 'center shown:', /-3, 0, 10/.test(cutoutInfo.inspector));

// 2. Скриншот фаски на объединённой группе.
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
await page.waitForFunction(() => !window.kubik.viewer.tween);
await page.waitForTimeout(300);
const point = await page.evaluate(() => {
  const app = window.kubik;
  const V = app.viewer.camera.position.constructor;
  const projected = new V(0, 0, 20).project(app.viewer.camera);
  const rect = app.viewer.canvas.getBoundingClientRect();
  return {
    x: (projected.x * 0.5 + 0.5) * rect.width + rect.left,
    y: (-projected.y * 0.5 + 0.5) * rect.height + rect.top,
  };
});
await page.mouse.click(point.x, point.y);
await page.waitForTimeout(400);
await page.locator('#chamfer-width').fill('1');
await page.locator('#chamfer-width').press('Tab');
await page.waitForTimeout(200);
await page.screenshot({ path: 'docs/chamfer-before.png' });
await page.locator('[data-action="apply-chamfer"]').click();
await page.waitForTimeout(1500);
await page.evaluate(() => {
  window.kubik.viewer.setView('iso');
  window.kubik.renderAll();
});
await page.waitForTimeout(600);
const chamferInfo = await page.evaluate(() => ({
  kind: window.kubik.project.nodes[0]?.kind,
  info: window.kubik.inspectScene(false),
  toast: [...document.querySelectorAll('.toast')].map((node) => node.textContent).pop(),
}));
await page.screenshot({ path: 'docs/chamfer.png' });
console.log('chamfer', JSON.stringify({
  kind: chamferInfo.kind,
  open: chamferInfo.info.openEdges,
  nonManifold: chamferInfo.info.nonManifoldEdges,
  volume: Math.round(chamferInfo.info.volume),
  toast: chamferInfo.toast,
}));

await browser.close();
