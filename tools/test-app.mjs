import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';

fs.mkdirSync('shots', { recursive: true });

const root = process.cwd();
const url = 'file:///' + path.resolve('dist/Kubik3D.html').replace(/\\/g, '/');
const browser = await chromium.launch({
  executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  headless: true,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'],
});
const context = await browser.newContext({
  viewport: { width: 1600, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [];
page.on('console', (message) => {
  if (message.type() === 'error') errors.push(`[console] ${message.text()}`);
});
page.on('pageerror', (error) => errors.push(`[pageerror] ${error.message}\n${error.stack}`));

const results = [];
const check = (name, condition, detail = '') => {
  results.push({ name, ok: Boolean(condition), detail });
  console.log(`${condition ? 'PASS' : 'FAIL'} — ${name}${detail ? ` (${detail})` : ''}`);
};

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.kubik && window.kubik.viewer, null, { timeout: 30000 });
await page.waitForTimeout(900);

check('приложение загрузилось', await page.evaluate(() => !!window.kubik));
check(
  'движок булевых операций — manifold',
  (await page.evaluate(() => window.kubik.csgEngine)) === 'manifold',
  await page.evaluate(() => window.kubik.csgEngine),
);
check('библиотека из 38 плиток', (await page.locator('.shape-tile').count()) === 38);

const layout = await page.evaluate(() => {
  const rects = {};
  for (const selector of ['.topbar', '.left-panel', '.viewport', '.right-panel', '.statusbar']) {
    const el = document.querySelector(selector);
    const r = el.getBoundingClientRect();
    rects[selector] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
  }
  return {
    rects,
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    overflowY: document.documentElement.scrollHeight - window.innerHeight,
  };
});
check('нет горизонтального переполнения', layout.overflowX <= 0, JSON.stringify(layout.overflowX));
check('нет вертикального переполнения', layout.overflowY <= 0, JSON.stringify(layout.overflowY));
check(
  'панели занимают всю ширину',
  layout.rects['.topbar'].w > 1500 && layout.rects['.viewport'].w > 800,
  JSON.stringify(layout.rects),
);

await page.screenshot({ path: 'shots/01-empty.png' });

await page.locator('.shape-tile[data-kind="box"]').click();
await page.waitForTimeout(500);
const boxState = await page.evaluate(() => {
  const app = window.kubik;
  return {
    nodes: app.project.nodes.length,
    selected: app.selected.length,
    kind: app.project.nodes[0]?.kind,
    inspector: !!document.querySelector('#obj-name'),
    tris: app.viewer.objects.get(app.project.nodes[0].id).geometry.index.count / 3,
  };
});
check('кубик добавлен', boxState.nodes === 1 && boxState.kind === 'box', JSON.stringify(boxState));
check('инспектор показывает объект', boxState.inspector);
check('кнопка «Объединить» заблокирована при одном объекте', (await page.locator('#btn-group').isDisabled()) === true);
await page.screenshot({ path: 'shots/02-box.png' });

await page.locator('[data-param="width"]').fill('30');
await page.locator('[data-param="width"]').press('Tab');
await page.waitForTimeout(400);
const widthState = await page.evaluate(() => {
  const app = window.kubik;
  const node = app.project.nodes[0];
  const geometry = app.viewer.objects.get(node.id).geometry;
  geometry.computeBoundingBox();
  return {
    params: node.params.width,
    size: [
      geometry.boundingBox.max.x - geometry.boundingBox.min.x,
      geometry.boundingBox.max.y - geometry.boundingBox.min.y,
      geometry.boundingBox.max.z - geometry.boundingBox.min.z,
    ],
  };
});
check('параметр ширины применяется', Math.abs(widthState.size[0] - 30) < 0.001, JSON.stringify(widthState));

await page.locator('.shape-tile[data-kind="cylinder"]').click();
await page.waitForTimeout(300);
await page.check('#hole-toggle');
await page.waitForTimeout(300);
const holeState = await page.evaluate(() => {
  const app = window.kubik;
  return app.project.nodes.map((node) => ({ kind: node.kind, isHole: node.isHole }));
});
check('цилиндр стал отверстием', holeState.length === 2 && holeState[1].isHole, JSON.stringify(holeState));

const selectedCount = await page.evaluate(() => {
  const app = window.kubik;
  app.select(app.project.nodes.map((node) => node.id));
  return app.selected.length;
});
check('выбрано два объекта', selectedCount === 2, String(selectedCount));
check('кнопка «Объединить» активна при двух объектах', (await page.locator('#btn-group').isEnabled()) === true);
await page.click('#btn-group');
await page.waitForTimeout(900);

const groupState = await page.evaluate(() => {
  const app = window.kubik;
  const group = app.project.nodes[0];
  const mesh = app.viewer.objects.get(group.id);
  const info = app.inspectScene(false);
  return {
    type: group?.type,
    children: group?.children?.length,
    meshTris: mesh ? mesh.geometry.attributes.position.count / 3 : 0,
    info,
  };
});
check('группировка создана кнопкой «Объединить»', groupState.type === 'group' && groupState.children === 2, JSON.stringify({ type: groupState.type, children: groupState.children }));
check('кнопка «Разъединить» активна для группы', (await page.locator('#btn-ungroup').isEnabled()) === true);
check('отверстие вычтено (нет открытых рёбер)', groupState.info && groupState.info.openEdges === 0, JSON.stringify(groupState.info));
check('треугольников после булевой операции > 0', groupState.meshTris > 0, String(groupState.meshTris));
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/03-group.png' });

await page.keyboard.press('Control+z');
await page.waitForTimeout(400);
check('отмена возвращает 2 объекта', (await page.evaluate(() => window.kubik.project.nodes.length)) === 2);
await page.keyboard.press('Control+y');
await page.waitForTimeout(600);
check('повтор возвращает группу', (await page.evaluate(() => window.kubik.project.nodes[0]?.type)) === 'group');

await page.click('#btn-check');
await page.waitForTimeout(1200);
const checkModal = await page.evaluate(() => ({
  visible: !document.getElementById('modal-root').classList.contains('hidden'),
  text: document.getElementById('modal-body').innerText,
}));
check('проверка модели открывается', checkModal.visible, checkModal.text.slice(0, 80).replace(/\n/g, ' '));
await page.screenshot({ path: 'shots/04-check.png' });
await page.click('#modal-close');

const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
await page.click('#btn-export');
await page.waitForTimeout(300);
const exportDialog = await page.evaluate(() => document.getElementById('modal-body').innerText);
check('диалог экспорта открыт', exportDialog.toLowerCase().includes('что экспортировать'), exportDialog.slice(0, 60));
await page.click('.modal-foot .btn.primary');
const download = await downloadPromise;
const stlPath = path.join(root, 'shots', 'test-export.stl');
await download.saveAs(stlPath);
const stlBytes = fs.statSync(stlPath).size;
check('STL скачан', stlBytes > 84, `${stlBytes} байт`);
await page.waitForTimeout(400);

const savePromise = page.waitForEvent('download', { timeout: 20000 });
await page.click('#btn-save');
const saved = await savePromise;
const projectPath = path.join(root, 'shots', 'test-project.kubik3d');
await saved.saveAs(projectPath);
const projectData = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
check(
  'проект сохраняется с ассетами и группой',
  projectData.format === 'kubik3d' && projectData.project.nodes[0].type === 'group',
  `${fs.statSync(projectPath).size} байт`,
);

await page.setInputFiles('#file-models', stlPath);
await page.waitForTimeout(1200);
const importModal = await page.evaluate(() => ({
  visible: !document.getElementById('modal-root').classList.contains('hidden'),
  text: document.getElementById('modal-body').innerText,
}));
check('диалог импорта STL открыт', importModal.visible && importModal.text.includes('Масштаб'), importModal.text.slice(0, 60).replace(/\n/g, ' '));
await page.screenshot({ path: 'shots/05-import.png' });
await page.click('.modal-foot .btn.primary');
await page.waitForTimeout(1800);
const importState = await page.evaluate(() => {
  const app = window.kubik;
  return {
    nodes: app.project.nodes.length,
    kinds: app.project.nodes.map((node) => (node.type === 'group' ? 'group' : node.kind)),
    selected: app.selected.length,
  };
});
check('STL импортирован', importState.nodes === 2 && importState.kinds.includes('mesh'), JSON.stringify(importState));
await page.screenshot({ path: 'shots/06-after-import.png' });

const textState = await page.evaluate(async () => {
  const app = window.kubik;
  app.addShape('text');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const info = app.inspectScene(false);
  app.deleteSelection();
  return { nodes: app.project.nodes.length, info };
});
check('объёмный текст создаётся и замкнут', textState.info && textState.info.openEdges === 0, JSON.stringify(textState.info));

await page.click('#btn-settings');
await page.waitForTimeout(250);
await page.locator('#bed-x').fill('250');
await page.locator('#bed-y').fill('240');
await page.locator('#bed-z').fill('260');
await page.click('.modal-foot .btn.primary');
await page.waitForTimeout(400);
const bedState = await page.evaluate(() => window.kubik.project.bed);
check('размер стола применяется', bedState.x === 250 && bedState.y === 240 && bedState.z === 260, JSON.stringify(bedState));

await page.locator('#workplane-input').fill('10');
await page.locator('#workplane-input').press('Tab');
await page.waitForTimeout(300);
const wpState = await page.evaluate(() => ({
  workplane: window.kubik.project.workplane,
  gridZ: window.kubik.viewer.grid.position.z,
}));
check('рабочая плоскость поднимается', wpState.workplane === 10 && Math.abs(wpState.gridZ - 10.03) < 0.01, JSON.stringify(wpState));
await page.locator('#workplane-input').fill('0');
await page.locator('#workplane-input').press('Tab');
await page.waitForTimeout(250);

await page.click('[data-view="ortho"]');
await page.waitForTimeout(300);
check('ортографическая проекция включается', (await page.evaluate(() => window.kubik.viewer.orthographic)) === true);
await page.screenshot({ path: 'shots/07-ortho.png' });
await page.click('[data-view="ortho"]');
await page.waitForTimeout(250);

await page.waitForTimeout(1600);
const beforeReload = await page.evaluate(() => window.kubik.project.nodes.length);
await page.reload({ waitUntil: 'load' });
await page.waitForFunction(() => window.kubik && window.kubik.viewer, null, { timeout: 30000 });
await page.waitForTimeout(1000);
const restored = await page.evaluate(() => ({
  nodes: window.kubik.project.nodes.length,
  name: window.kubik.project.name,
  bed: window.kubik.project.bed,
}));
check('автосохранение восстанавливает сессию', restored.nodes === beforeReload && restored.nodes > 0, JSON.stringify(restored));

await page.click('#btn-new');
await page.waitForTimeout(300);
const confirmVisible = await page.evaluate(() => !document.getElementById('modal-root').classList.contains('hidden'));
await page.click('.modal-foot .btn.danger');
await page.waitForTimeout(500);
check('новый проект очищает сцену', confirmVisible && (await page.evaluate(() => window.kubik.project.nodes.length)) === 0);
check('кнопки объединения сброшены', (await page.locator('#btn-group').isDisabled()) && (await page.locator('#btn-ungroup').isDisabled()));

await page.setInputFiles('#file-project', projectPath);
await page.waitForTimeout(1200);
const opened = await page.evaluate(() => ({
  nodes: window.kubik.project.nodes.length,
  kind: window.kubik.project.nodes[0]?.type,
  name: window.kubik.project.name,
}));
check('проект .kubik3d открывается', opened.nodes === 1 && opened.kind === 'group', JSON.stringify(opened));

await page.setViewportSize({ width: 1280, height: 820 });
await page.waitForTimeout(500);
const smallLayout = await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth - window.innerWidth,
  overflowY: document.documentElement.scrollHeight - window.innerHeight,
  topbar: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth,
}));
check('интерфейс помещается при 1280 px', smallLayout.overflowX <= 0 && smallLayout.overflowY <= 0, JSON.stringify(smallLayout));
await page.screenshot({ path: 'shots/08-1280.png' });

const finalLayout = await page.evaluate(() => {
  const inspector = document.getElementById('inspector');
  return {
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    inspectorOverflow: inspector.scrollWidth - inspector.clientWidth,
  };
});
check('интерфейс не сломан после операций', finalLayout.overflowX <= 0, JSON.stringify(finalLayout));

console.log('\nОшибки консоли:', errors.length ? `\n${errors.join('\n')}` : 'нет');
const failed = results.filter((r) => !r.ok);
console.log(`\nИтог: ${results.length - failed.length}/${results.length} проверок пройдено`);
await browser.close();
process.exit(failed.length ? 1 : 0);
