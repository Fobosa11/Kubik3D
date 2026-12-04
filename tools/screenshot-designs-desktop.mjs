import { _electron as electron } from 'playwright-core';
import path from 'node:path';
const app = await electron.launch({
  executablePath: path.resolve('release/Kubik3D-2.3.0-win64/Kubik3D-app.exe'),
  args: ['--no-sandbox'],
  env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
  timeout: 30000,
});
const page = await app.firstWindow();
await page.waitForFunction(() => window.kubik?.viewer, null, { timeout: 30000 });
await page.waitForTimeout(1200);
await page.evaluate(async () => {
  const a = window.kubik;
  a.resetProject();
  a.project.name = 'Подставка для телефона';
  a.addShape('box');
  const box = a.project.nodes[a.project.nodes.length - 1];
  Object.assign(box.params, { width: 70, depth: 45, height: 5, cornerRadius: 6 });
  box.pos = [0, 0, 2.5];
  box.color = '#6b9cf5';
  a.addShape('cylinder');
  const cyl = a.project.nodes[a.project.nodes.length - 1];
  Object.assign(cyl.params, { radius: 7, height: 22, sides: 64 });
  cyl.pos = [-18, 0, 11];
  cyl.color = '#f2a65a';
  a.viewer.setView('fit');
  a.viewer.sync();
  a.renderAll();
  await new Promise(r => setTimeout(r, 500));
  await a.performSaveDesign('Подставка для телефона', null);
});
await page.waitForTimeout(1000);
await page.click('#btn-open');
await page.waitForTimeout(1200);
await page.screenshot({ path: 'docs/designs-desktop.png' });
console.log('dir', await page.evaluate(async () => (await window.kubikDesktop.designs.list()).dir));
await app.close();
