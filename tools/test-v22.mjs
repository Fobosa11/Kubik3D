import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
fs.mkdirSync('shots',{recursive:true});
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const context=await browser.newContext({viewport:{width:1600,height:1000}});
const page=await context.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.message)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
const checks=[]; const check=(n,c,d='')=>{checks.push({n,ok:!!c});console.log(`${c?'PASS':'FAIL'} — ${n}${d?` (${d})`:''}`)};
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(1000);

check('быстросъём переименован в ёлочку', (await page.locator('[data-kind="quickConnect"] span').textContent())==='Ёлочка для шланга');
check('в готовых деталях 6 STL-быстросъёмов', (await page.locator('[data-hose-part]').count())===6);

await page.locator('[data-hose-part="hose-female-12"]').click(); await page.waitForTimeout(2200);
const hose=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const info=a.inspectScene(false);return {kind:n?.kind,name:n?.name,tris:info?.triangles,size:info?.size};});
check('STL-муфта добавляется в сцену', hose.kind==='mesh' && hose.tris>20000, JSON.stringify(hose));
check('габарит муфты 1/2" — 27×27×40', hose.size && Math.abs(hose.size.x-27)<0.5 && Math.abs(hose.size.z-40)<0.5, JSON.stringify(hose.size));

await page.locator('#opacity-slider').fill('50'); await page.waitForTimeout(250);
const opacity=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const m=a.viewer.objects.get(n.id);return {node:n.opacity,mat:m?.material.opacity,transparent:m?.material.transparent};});
check('ползунок прозрачности меняет материал', Math.abs(opacity.node-0.5)<0.01 && Math.abs(opacity.mat-0.5)<0.01 && opacity.transparent, JSON.stringify(opacity));

await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.locator('.shape-tile[data-kind="box"]').click(); await page.waitForTimeout(400);
await page.evaluate(()=>window.kubik.viewer.setView('fit')); await page.waitForTimeout(500);
await page.locator('#btn-measure').click(); await page.waitForTimeout(250);
const mpts=await page.evaluate(()=>{const a=window.kubik;const V=a.viewer.camera.position.constructor;const r=a.viewer.canvas.getBoundingClientRect();return [[-6,-6,10],[6,6,10]].map(([x,y,z])=>{const v=new V(x,y,z);v.project(a.viewer.camera);return {x:(v.x*.5+.5)*r.width+r.left,y:(-v.y*.5+.5)*r.height+r.top};});});
await page.mouse.click(mpts[0].x,mpts[0].y); await page.waitForTimeout(150); await page.mouse.click(mpts[1].x,mpts[1].y); await page.waitForTimeout(300);
check('линейка в основном окне показывает расстояние', /мм/.test(await page.locator('#measure-label').textContent()), await page.locator('#measure-label').textContent());
await page.screenshot({path:'shots/24-measure-v22.png'});

await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.locator('.shape-tile[data-kind="sketch"]').click(); await page.waitForTimeout(350);
await page.locator('[data-open-sketch-editor]').first().click(); await page.waitForTimeout(450);
check('в скетче есть привязка к сетке', (await page.locator('#sketch-snap').count())===1 && (await page.locator('#sketch-snap').isChecked()));
check('шаг сетки 0.01–1 мм', (await page.locator('#sketch-grid-step').getAttribute('min'))==='0.01' && (await page.locator('#sketch-grid-step').getAttribute('max'))==='1');
check('8 пресетов 2D-фигур', (await page.locator('[data-sketch-preset]').count())>=8);
check('есть инструмент линейки в скетче', (await page.locator('#sketch-measure').count())===1);
await page.locator('#sketch-measure').click();
const sr=await page.locator('#sketch-editor-canvas').boundingBox();
await page.mouse.click(sr.x+sr.width*0.35, sr.y+sr.height*0.4); await page.waitForTimeout(100); await page.mouse.click(sr.x+sr.width*0.65, sr.y+sr.height*0.6); await page.waitForTimeout(200);
check('линейка в скетче показывает расстояние', /мм/.test(await page.locator('#sketch-measure-label').textContent()), await page.locator('#sketch-measure-label').textContent());
await page.locator('[data-sketch-preset="rect"]').click(); await page.waitForTimeout(200);
await page.locator('[data-sketch-preset="circle"]').click(); await page.waitForTimeout(200);
await page.locator('#sketch-layer-op').selectOption('subtract');
await page.locator('#sketch-grid-step').fill('0.25'); await page.locator('#sketch-grid-step').press('Tab');
await page.locator('#sketch-bg-file').setInputFiles('tests/fixtures/bg.png'); await page.waitForTimeout(450);
await page.screenshot({path:'shots/25-sketch-v22.png'});
await page.locator('#modal-foot .btn.primary').click(); await page.waitForTimeout(1300);
const sketch=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const info=a.inspectScene(false);return {profile:n?.params?.profile,layers:n?.params?.layers?.length,grid:n?.params?.gridStep,bg:!!n?.params?.background?.data,open:info?.openEdges,vol:info?.volume};});
check('скетч с двумя слоями и фоном применяется', sketch.profile==='layers' && sketch.layers>=3 && Math.abs(sketch.grid-0.25)<0.001 && sketch.bg && sketch.open===0, JSON.stringify(sketch));
await page.screenshot({path:'shots/26-sketch-applied.png'});

await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.locator('.shape-tile[data-kind="bracket"]').click(); await page.waitForTimeout(700);
const bracket=await page.evaluate(()=>{const a=window.kubik;const i=a.inspectScene(false);return {open:i?.openEdges,nm:i?.nonManifoldEdges,shells:i?.shells,size:i?.size};});
check('уголок — единый водонепроницаемый меш', bracket.open===0 && bracket.nm===0 && bracket.shells===1, JSON.stringify(bracket));
await page.screenshot({path:'shots/27-bracket.png'});
await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.locator('.shape-tile[data-kind="bolt"]').click(); await page.waitForTimeout(500);
const bolt=await page.evaluate(()=>{const a=window.kubik;const i=a.inspectScene(false);return {open:i?.openEdges,nm:i?.nonManifoldEdges,vol:i?.volume,size:i?.size};});
check('болт сплошной и замкнутый', bolt.open===0 && bolt.nm===0 && bolt.vol>300, JSON.stringify(bolt));
await page.screenshot({path:'shots/28-bolt.png'});

console.log('errors:',errors.length?errors:'none');
await browser.close();
const failed=checks.filter(c=>!c.ok); console.log(`Итог ${checks.length-failed.length}/${checks.length}`); process.exit(failed.length?1:0);


