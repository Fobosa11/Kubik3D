import { chromium } from 'playwright-core';
import path from 'node:path';
import fs from 'node:fs';
fs.mkdirSync('shots', { recursive: true });
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const context=await browser.newContext({viewport:{width:1600,height:1000},acceptDownloads:true});
const page=await context.newPage();
const errors=[]; page.on('console',m=>{if(m.type()==='error')errors.push(m.text())}); page.on('pageerror',e=>errors.push(e.message));
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(900);
const checks=[]; const check=(n,c,d='')=>{checks.push({n,ok:!!c,d});console.log(`${c?'PASS':'FAIL'} — ${n}${d?` (${d})`:''}`)};

check('кнопка «Грани» есть в панели вида', await page.locator('#btn-face-mode').count()===1);
await page.locator('.shape-tile[data-kind="box"]').click();
await page.waitForTimeout(500);
await page.click('[data-view="fit"]');
await page.waitForTimeout(500);
await page.evaluate(()=>window.kubik.setFaceMode(true));
await page.waitForTimeout(300);
check('режим граней включается', await page.evaluate(()=>window.kubik.faceMode) === true);
check('инспектор предлагает выбрать грань', (await page.locator('#inspector').innerText()).includes('Режим граней'));
const pt=await page.evaluate(()=>{
  const app=window.kubik; const V=app.viewer.camera.position.constructor;
  const v=new V(0,0,10); v.project(app.viewer.camera);
  const r=app.viewer.canvas.getBoundingClientRect();
  return {x:(v.x*0.5+0.5)*r.width+r.left, y:(-v.y*0.5+0.5)*r.height+r.top};
});
await page.mouse.click(pt.x, pt.y);
await page.waitForTimeout(500);
const faceState=await page.evaluate(()=>{const a=window.kubik;const f=a.faceSelections[0];return {face:a.faceSelections.length>0,area:f?.area,norm:f?.normal?.toArray(),boundary:f?.boundary?.length,sel:a.project.selection.length};});
check('грань выбирается кликом', faceState.face && faceState.area>300, JSON.stringify(faceState));
check('в инспекторе есть кнопка фаски', (await page.locator('[data-action="apply-chamfer"]').count())===1);
check('панель «Грани» активна', (await page.locator('#btn-face-mode').getAttribute('class')).includes('active'));
await page.screenshot({path:'shots/09-face-mode.png'});
await page.locator('#chamfer-width').fill('2');
await page.locator('#chamfer-width').press('Tab');
await page.waitForTimeout(250);
await page.click('[data-action="apply-chamfer"]');
await page.waitForTimeout(1600);
const chamferState=await page.evaluate(()=>{const a=window.kubik;return {kind:a.project.nodes[0]?.kind,type:a.project.nodes[0]?.type,faceMode:a.faceMode,info:a.inspectScene(false)};});
check('фаска превращает объект в меш', chamferState.kind==='mesh' && chamferState.faceMode===false, JSON.stringify(chamferState));
check('после фаски меш замкнут', chamferState.info && chamferState.info.openEdges===0, JSON.stringify(chamferState.info));
check('фаска уменьшила объём', chamferState.info && chamferState.info.volume < 8000 && chamferState.info.volume > 7600, chamferState.info?.volume?.toFixed(1));
await page.screenshot({path:'shots/10-chamfered.png'});
await page.evaluate(()=>window.kubik.undo());
await page.waitForTimeout(900);
const undoState=await page.evaluate(()=>({kind:window.kubik.project.nodes[0]?.kind,info:window.kubik.inspectScene(false)}));
check('отмена возвращает параметрический кубик', undoState.kind==='box' && undoState.info.volume>7999, JSON.stringify({kind:undoState.kind,vol:undoState.info?.volume}));

await page.evaluate(()=>window.kubik.resetProject());
await page.waitForTimeout(400);
await page.locator('.shape-tile[data-kind="thread"]').click();
await page.waitForTimeout(900);
const threadState=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const info=a.inspectScene(false);return {kind:n.kind,params:n.params,info,tris:info?.triangles};});
check('резьба добавляется', threadState.kind==='thread' && threadState.tris>10000, `tris=${threadState.tris}`);
check('резьба замкнута', threadState.info?.openEdges===0 && threadState.info?.nonManifoldEdges===0, JSON.stringify({open:threadState.info?.openEdges,nm:threadState.info?.nonManifoldEdges}));
check('есть пресеты резьбы', (await page.locator('[data-thread-preset]').count())>=10);
await page.locator('[data-thread-preset="M12"]').click();
await page.waitForTimeout(500);
const presetState=await page.evaluate(()=>{const n=window.kubik.project.nodes[0];return {d:n.params.diameter,p:n.params.pitch,size:window.kubik.inspectScene(false)?.size};});
check('пресет M12 применяется', Math.abs(presetState.d-12)<0.01 && Math.abs(presetState.p-1.75)<0.01, JSON.stringify(presetState));
check('M12 даёт диаметр около 12 мм', presetState.size && Math.abs(presetState.size.x-12)<0.5 && Math.abs(presetState.size.z-20)<0.5, JSON.stringify(presetState.size));
await page.waitForTimeout(300);
await page.screenshot({path:'shots/11-thread.png'});

for (const kind of ['pyramid','hemisphere','capsule','prism']) {
  await page.locator(`.shape-tile[data-kind="${kind}"]`).click();
  await page.waitForTimeout(500);
}
const extra=await page.evaluate(()=>{const a=window.kubik;return {nodes:a.project.nodes.length,kinds:a.project.nodes.map(n=>n.kind),info:a.inspectScene(false)};});
check('новые примитивы добавляются', extra.nodes===5 && ['pyramid','hemisphere','capsule','prism'].every(k=>extra.kinds.includes(k)), JSON.stringify(extra.kinds));
check('сцена с новыми примитивами замкнута', extra.info?.openEdges===0, JSON.stringify({open:extra.info?.openEdges,nm:extra.info?.nonManifoldEdges}));

await page.evaluate(()=>window.kubik.resetProject());
await page.waitForTimeout(400);
await page.locator('[data-model-preset="stud-m8"]').click();
await page.waitForTimeout(800);
const stud=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];return {kind:n?.kind,length:n?.params?.length,tris:a.inspectScene(false)?.triangles,open:a.inspectScene(false)?.openEdges};});
check('пресет «Шпилька M8×30»', stud.kind==='thread' && Math.abs(stud.length-30)<0.01 && stud.open===0, JSON.stringify(stud));

await page.evaluate(()=>window.kubik.resetProject());
await page.waitForTimeout(300);
await page.locator('[data-model-preset="nut-m8"]').click();
await page.waitForTimeout(1600);
const nut=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const info=a.inspectScene(false);return {type:n?.type,name:n?.name,objects:info?.objects,open:info?.openEdges,nm:info?.nonManifoldEdges,vol:info?.volume,tris:info?.triangles};});
check('пресет «Гайка M8» с резьбой', nut.type==='group' && nut.objects===1 && nut.open===0 && nut.vol>500, JSON.stringify(nut));
await page.screenshot({path:'shots/12-nut.png'});

await page.evaluate(()=>{const a=window.kubik;a.setFaceMode(true);a.viewer.setView('fit');});
await page.waitForTimeout(700);
const nutPoint=await page.evaluate(()=>{const app=window.kubik;const V=app.viewer.camera.position.constructor;const v=new V(5.3,0,6.5);v.project(app.viewer.camera);const r=app.viewer.canvas.getBoundingClientRect();return {x:(v.x*.5+.5)*r.width+r.left,y:(-v.y*.5+.5)*r.height+r.top};});
await page.mouse.click(nutPoint.x,nutPoint.y);
await page.waitForTimeout(600);
const nutFace=await page.evaluate(()=>{const a=window.kubik;const f=a.faceSelections[0];return {face:a.faceSelections.length>0,area:f?.area,loops:f?.boundary?.length};});
check('грань гайки с отверстием выбирается', nutFace.face===true && nutFace.area>50, JSON.stringify(nutFace));
if (nutFace.face) {
  await page.locator('#chamfer-width').fill('0.8');
  await page.locator('#chamfer-width').press('Tab');
  await page.waitForTimeout(200);
  await page.click('[data-action="apply-chamfer"]');
  await page.waitForTimeout(1600);
}
const nutChamfer=await page.evaluate(()=>{const a=window.kubik;const n=a.project.nodes[0];const info=a.inspectScene(false);return {type:n?.type,kind:n?.kind,open:info?.openEdges,vol:info?.volume,faceMode:a.faceMode};});
check('фаска на гайке превращает группу в тело', nutChamfer.kind==='mesh' && nutChamfer.faceMode===false, JSON.stringify(nutChamfer));
check('фаска на гайке замкнута', nutChamfer.open===0, JSON.stringify({open:nutChamfer.open,vol:nutChamfer.vol}));
await page.screenshot({path:'shots/13-nut-chamfer.png'});

for (const w of [1440,1280,1100]) {
  await page.setViewportSize({width:w,height:900}); await page.waitForTimeout(300);
  const layout=await page.evaluate(()=>({doc:document.documentElement.scrollWidth-window.innerWidth,top:document.querySelector('.topbar').scrollWidth-document.querySelector('.topbar').clientWidth,face:document.getElementById('btn-face-mode').getBoundingClientRect().width}));
  check(`интерфейс помещается при ${w}px`, layout.doc<=0 && layout.top<=0, JSON.stringify(layout));
}
console.log('errors:', errors.length?errors:'none');
await browser.close();
const failed=checks.filter(c=>!c.ok);
console.log(`Итог ${checks.length-failed.length}/${checks.length}`);
process.exit(failed.length?1:0);
