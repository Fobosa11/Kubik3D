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
  console.log(`${condition ? 'PASS' : 'FAIL'} вЂ” ${name}${detail ? ` (${detail})` : ''}`);
};

await page.goto(url, { waitUntil: 'load', timeout: 60000 });
await page.waitForFunction(() => window.kubik && window.kubik.viewer, null, { timeout: 30000 });
await page.waitForTimeout(900);

check('РїСЂРёР»РѕР¶РµРЅРёРµ Р·Р°РіСЂСѓР·РёР»РѕСЃСЊ', await page.evaluate(() => !!window.kubik));
check(
  'РґРІРёР¶РѕРє Р±СѓР»РµРІС‹С… РѕРїРµСЂР°С†РёР№ вЂ” manifold',
  (await page.evaluate(() => window.kubik.csgEngine)) === 'manifold',
  await page.evaluate(() => window.kubik.csgEngine),
);
check('Р±РёР±Р»РёРѕС‚РµРєР° РёР· 38 РїР»РёС‚РѕРє', (await page.locator('.shape-tile').count()) === 38);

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
check('РЅРµС‚ РіРѕСЂРёР·РѕРЅС‚Р°Р»СЊРЅРѕРіРѕ РїРµСЂРµРїРѕР»РЅРµРЅРёСЏ', layout.overflowX <= 0, JSON.stringify(layout.overflowX));
check('РЅРµС‚ РІРµСЂС‚РёРєР°Р»СЊРЅРѕРіРѕ РїРµСЂРµРїРѕР»РЅРµРЅРёСЏ', layout.overflowY <= 0, JSON.stringify(layout.overflowY));
check(
  'РїР°РЅРµР»Рё Р·Р°РЅРёРјР°СЋС‚ РІСЃСЋ С€РёСЂРёРЅСѓ',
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
check('РєСѓР±РёРє РґРѕР±Р°РІР»РµРЅ', boxState.nodes === 1 && boxState.kind === 'box', JSON.stringify(boxState));
check('РёРЅСЃРїРµРєС‚РѕСЂ РїРѕРєР°Р·С‹РІР°РµС‚ РѕР±СЉРµРєС‚', boxState.inspector);
check('РєРЅРѕРїРєР° В«РћР±СЉРµРґРёРЅРёС‚СЊВ» Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅР° РїСЂРё РѕРґРЅРѕРј РѕР±СЉРµРєС‚Рµ', (await page.locator('#btn-group').isDisabled()) === true);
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
check('РїР°СЂР°РјРµС‚СЂ С€РёСЂРёРЅС‹ РїСЂРёРјРµРЅСЏРµС‚СЃСЏ', Math.abs(widthState.size[0] - 30) < 0.001, JSON.stringify(widthState));

await page.locator('.shape-tile[data-kind="cylinder"]').click();
await page.waitForTimeout(300);
await page.check('#hole-toggle');
await page.waitForTimeout(300);
const holeState = await page.evaluate(() => {
  const app = window.kubik;
  return app.project.nodes.map((node) => ({ kind: node.kind, isHole: node.isHole }));
});
check('С†РёР»РёРЅРґСЂ СЃС‚Р°Р» РѕС‚РІРµСЂСЃС‚РёРµРј', holeState.length === 2 && holeState[1].isHole, JSON.stringify(holeState));

const selectedCount = await page.evaluate(() => {
  const app = window.kubik;
  app.select(app.project.nodes.map((node) => node.id));
  return app.selected.length;
});
check('РІС‹Р±СЂР°РЅРѕ РґРІР° РѕР±СЉРµРєС‚Р°', selectedCount === 2, String(selectedCount));
check('РєРЅРѕРїРєР° В«РћР±СЉРµРґРёРЅРёС‚СЊВ» Р°РєС‚РёРІРЅР° РїСЂРё РґРІСѓС… РѕР±СЉРµРєС‚Р°С…', (await page.locator('#btn-group').isEnabled()) === true);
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
check('РіСЂСѓРїРїРёСЂРѕРІРєР° СЃРѕР·РґР°РЅР° РєРЅРѕРїРєРѕР№ В«РћР±СЉРµРґРёРЅРёС‚СЊВ»', groupState.type === 'group' && groupState.children === 2, JSON.stringify({ type: groupState.type, children: groupState.children }));
check('РєРЅРѕРїРєР° В«Р Р°Р·СЉРµРґРёРЅРёС‚СЊВ» Р°РєС‚РёРІРЅР° РґР»СЏ РіСЂСѓРїРїС‹', (await page.locator('#btn-ungroup').isEnabled()) === true);
check('РѕС‚РІРµСЂСЃС‚РёРµ РІС‹С‡С‚РµРЅРѕ (РЅРµС‚ РѕС‚РєСЂС‹С‚С‹С… СЂС‘Р±РµСЂ)', groupState.info && groupState.info.openEdges === 0, JSON.stringify(groupState.info));
check('С‚СЂРµСѓРіРѕР»СЊРЅРёРєРѕРІ РїРѕСЃР»Рµ Р±СѓР»РµРІРѕР№ РѕРїРµСЂР°С†РёРё > 0', groupState.meshTris > 0, String(groupState.meshTris));
await page.waitForTimeout(500);
await page.screenshot({ path: 'shots/03-group.png' });

await page.keyboard.press('Control+z');
await page.waitForTimeout(400);
check('РѕС‚РјРµРЅР° РІРѕР·РІСЂР°С‰Р°РµС‚ 2 РѕР±СЉРµРєС‚Р°', (await page.evaluate(() => window.kubik.project.nodes.length)) === 2);
await page.keyboard.press('Control+y');
await page.waitForTimeout(600);
check('РїРѕРІС‚РѕСЂ РІРѕР·РІСЂР°С‰Р°РµС‚ РіСЂСѓРїРїСѓ', (await page.evaluate(() => window.kubik.project.nodes[0]?.type)) === 'group');

await page.click('#btn-check');
await page.waitForTimeout(1200);
const checkModal = await page.evaluate(() => ({
  visible: !document.getElementById('modal-root').classList.contains('hidden'),
  text: document.getElementById('modal-body').innerText,
}));
check('РїСЂРѕРІРµСЂРєР° РјРѕРґРµР»Рё РѕС‚РєСЂС‹РІР°РµС‚СЃСЏ', checkModal.visible, checkModal.text.slice(0, 80).replace(/\n/g, ' '));
await page.screenshot({ path: 'shots/04-check.png' });
await page.click('#modal-close');

const downloadPromise = page.waitForEvent('download', { timeout: 20000 });
await page.click('#btn-export');
await page.waitForTimeout(300);
const exportUI = await page.evaluate(() => ({
  name: Boolean(document.querySelector('#export-name')),
  rows: document.querySelectorAll('.radio-row').length,
}));
check('export dialog opens', exportUI.name && exportUI.rows >= 2, JSON.stringify(exportUI));
await page.click('.modal-foot .btn.primary');
const download = await downloadPromise;
const stlPath = path.join(root, 'shots', 'test-export.stl');
await download.saveAs(stlPath);
const stlBytes = fs.statSync(stlPath).size;
check('STL СЃРєР°С‡Р°РЅ', stlBytes > 84, `${stlBytes} Р±Р°Р№С‚`);
await page.waitForTimeout(400);

await page.click('#btn-save');
await page.waitForTimeout(400);
const designDialog = await page.locator('#design-name').count();
check('РґРёР°Р»РѕРі СЃРѕС…СЂР°РЅРµРЅРёСЏ РґРёР·Р°Р№РЅР° РѕС‚РєСЂС‹РІР°РµС‚СЃСЏ', designDialog === 1);
if (designDialog) {
  await page.locator('#design-name').fill('РўРµСЃС‚РѕРІС‹Р№ РїСЂРѕРµРєС‚');
  await page.click('.modal-foot .btn.primary');
  await page.waitForTimeout(2600);
}
const designState = await page.evaluate(() => ({
  id: window.kubik.project.designId,
  name: window.kubik.project.name,
}));
check('РїСЂРѕРµРєС‚ СЃРѕС…СЂР°РЅС‘РЅ РІ Р»РѕРєР°Р»СЊРЅСѓСЋ Р±РёР±Р»РёРѕС‚РµРєСѓ', Boolean(designState.id) && designState.name === 'РўРµСЃС‚РѕРІС‹Р№ РїСЂРѕРµРєС‚', JSON.stringify(designState));
await page.click('#btn-open');
await page.waitForTimeout(1000);
const designCards = await page.locator('.design-card').count();
check('РїСЂРѕРµРєС‚ РІРёРґРµРЅ РІ РњРѕРёС… РїСЂРѕРµРєС‚Р°С…', designCards >= 1, `${designCards} РєР°СЂС‚РѕС‡РµРє`);
const savePromise = page.waitForEvent('download', { timeout: 20000 });
await page.locator('[data-designs-download]').click();
const saved = await savePromise;
const projectPath = path.join(root, 'shots', 'test-project.kubik3d');
await saved.saveAs(projectPath);
const projectData = JSON.parse(fs.readFileSync(projectPath, 'utf8'));
check(
  'РїСЂРѕРµРєС‚ СЃРєР°С‡РёРІР°РµС‚СЃСЏ СЃ Р°СЃСЃРµС‚Р°РјРё Рё РіСЂСѓРїРїРѕР№',
  projectData.format === 'kubik3d' && projectData.project.nodes[0].type === 'group',
  `${fs.statSync(projectPath).size} Р±Р°Р№С‚`,
);
await page.click('#modal-close');
await page.waitForTimeout(300);

await page.setInputFiles('#file-models', stlPath);
await page.waitForTimeout(1200);
const importUI = await page.evaluate(() => ({
  visible: !document.getElementById('modal-root').classList.contains('hidden'),
  scale: Boolean(document.querySelector('#import-scale')),
  orientation: Boolean(document.querySelector('#import-orientation')),
}));
check('STL import dialog opens', importUI.visible && importUI.scale && importUI.orientation, JSON.stringify(importUI));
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
check('STL РёРјРїРѕСЂС‚РёСЂРѕРІР°РЅ', importState.nodes === 2 && importState.kinds.includes('mesh'), JSON.stringify(importState));
await page.screenshot({ path: 'shots/06-after-import.png' });

const textState = await page.evaluate(async () => {
  const app = window.kubik;
  app.addShape('text');
  await new Promise((resolve) => setTimeout(resolve, 250));
  const info = app.inspectScene(false);
  app.deleteSelection();
  return { nodes: app.project.nodes.length, info };
});
check('РѕР±СЉС‘РјРЅС‹Р№ С‚РµРєСЃС‚ СЃРѕР·РґР°С‘С‚СЃСЏ Рё Р·Р°РјРєРЅСѓС‚', textState.info && textState.info.openEdges === 0, JSON.stringify(textState.info));

await page.click('#btn-settings');
await page.waitForTimeout(250);
await page.locator('#bed-x').fill('250');
await page.locator('#bed-y').fill('240');
await page.locator('#bed-z').fill('260');
await page.click('.modal-foot .btn.primary');
await page.waitForTimeout(400);
const bedState = await page.evaluate(() => window.kubik.project.bed);
check('СЂР°Р·РјРµСЂ СЃС‚РѕР»Р° РїСЂРёРјРµРЅСЏРµС‚СЃСЏ', bedState.x === 250 && bedState.y === 240 && bedState.z === 260, JSON.stringify(bedState));

await page.locator('#workplane-input').fill('10');
await page.locator('#workplane-input').press('Tab');
await page.waitForTimeout(300);
const wpState = await page.evaluate(() => ({
  workplane: window.kubik.project.workplane,
  gridZ: window.kubik.viewer.grid.position.z,
}));
check('СЂР°Р±РѕС‡Р°СЏ РїР»РѕСЃРєРѕСЃС‚СЊ РїРѕРґРЅРёРјР°РµС‚СЃСЏ', wpState.workplane === 10 && Math.abs(wpState.gridZ - 10.03) < 0.01, JSON.stringify(wpState));
await page.locator('#workplane-input').fill('0');
await page.locator('#workplane-input').press('Tab');
await page.waitForTimeout(250);

await page.click('[data-view="ortho"]');
await page.waitForTimeout(300);
check('РѕСЂС‚РѕРіСЂР°С„РёС‡РµСЃРєР°СЏ РїСЂРѕРµРєС†РёСЏ РІРєР»СЋС‡Р°РµС‚СЃСЏ', (await page.evaluate(() => window.kubik.viewer.orthographic)) === true);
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
check('Р°РІС‚РѕСЃРѕС…СЂР°РЅРµРЅРёРµ РІРѕСЃСЃС‚Р°РЅР°РІР»РёРІР°РµС‚ СЃРµСЃСЃРёСЋ', restored.nodes === beforeReload && restored.nodes > 0, JSON.stringify(restored));

await page.click('#btn-new');
await page.waitForTimeout(300);
const confirmVisible = await page.evaluate(() => !document.getElementById('modal-root').classList.contains('hidden'));
await page.click('.modal-foot .btn.danger');
await page.waitForTimeout(500);
check('РЅРѕРІС‹Р№ РїСЂРѕРµРєС‚ РѕС‡РёС‰Р°РµС‚ СЃС†РµРЅСѓ', confirmVisible && (await page.evaluate(() => window.kubik.project.nodes.length)) === 0);
check('РєРЅРѕРїРєРё РѕР±СЉРµРґРёРЅРµРЅРёСЏ СЃР±СЂРѕС€РµРЅС‹', (await page.locator('#btn-group').isDisabled()) && (await page.locator('#btn-ungroup').isDisabled()));

await page.setInputFiles('#file-project', projectPath);
await page.waitForTimeout(1200);
const opened = await page.evaluate(() => ({
  nodes: window.kubik.project.nodes.length,
  kind: window.kubik.project.nodes[0]?.type,
  name: window.kubik.project.name,
}));
check('РїСЂРѕРµРєС‚ .kubik3d РѕС‚РєСЂС‹РІР°РµС‚СЃСЏ', opened.nodes === 1 && opened.kind === 'group', JSON.stringify(opened));

await page.setViewportSize({ width: 1280, height: 820 });
await page.waitForTimeout(500);
const smallLayout = await page.evaluate(() => ({
  overflowX: document.documentElement.scrollWidth - window.innerWidth,
  overflowY: document.documentElement.scrollHeight - window.innerHeight,
  topbar: document.querySelector('.topbar').scrollWidth - document.querySelector('.topbar').clientWidth,
}));
check('РёРЅС‚РµСЂС„РµР№СЃ РїРѕРјРµС‰Р°РµС‚СЃСЏ РїСЂРё 1280 px', smallLayout.overflowX <= 0 && smallLayout.overflowY <= 0, JSON.stringify(smallLayout));
await page.screenshot({ path: 'shots/08-1280.png' });

const finalLayout = await page.evaluate(() => {
  const inspector = document.getElementById('inspector');
  return {
    overflowX: document.documentElement.scrollWidth - window.innerWidth,
    inspectorOverflow: inspector.scrollWidth - inspector.clientWidth,
  };
});
check('РёРЅС‚РµСЂС„РµР№СЃ РЅРµ СЃР»РѕРјР°РЅ РїРѕСЃР»Рµ РѕРїРµСЂР°С†РёР№', finalLayout.overflowX <= 0, JSON.stringify(finalLayout));

console.log('\nРћС€РёР±РєРё РєРѕРЅСЃРѕР»Рё:', errors.length ? `\n${errors.join('\n')}` : 'РЅРµС‚');
const failed = results.filter((r) => !r.ok);
console.log(`\nРС‚РѕРі: ${results.length - failed.length}/${results.length} РїСЂРѕРІРµСЂРѕРє РїСЂРѕР№РґРµРЅРѕ`);
await browser.close();
process.exit(failed.length ? 1 : 0);

