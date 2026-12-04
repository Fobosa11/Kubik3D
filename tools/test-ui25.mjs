import { chromium } from 'playwright-core';
import path from 'node:path';
const url = 'file:///' + path.resolve('dist/Kubik3D.html').replace(/\\/g, '/');
const browser = await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const checks=[]; const check=(name,ok,detail='')=>{checks.push(!!ok); console.log(`${ok?'PASS':'FAIL'} — ${name}${detail?` (${detail})`:''}`);};
const page=await browser.newPage({viewport:{width:1600,height:1000}});
const errors=[]; page.on('pageerror',e=>errors.push(e.message));
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(700);
await page.evaluate(()=>{window.kubik.addShape('box'); window.kubik.viewer.setView('fit');}); await page.waitForTimeout(500);
await page.locator('.viewcube-face[data-view="top"]').click(); await page.waitForTimeout(500);
const cam=await page.evaluate(()=>window.kubik.viewer.camera.position.toArray());
check('куб видов: сверху', cam[2] > 90 && Math.abs(cam[0]) < 20, JSON.stringify(cam.map(Math.round)));
await page.evaluate(()=>window.kubik.viewer.setView('iso')); await page.waitForTimeout(500);
const viewUi=await page.evaluate(()=>{
  const iso=document.getElementById('btn-iso');
  const ortho=document.getElementById('btn-ortho');
  return {
    adjacent: iso?.parentElement===ortho?.parentElement,
    bottomShortcut: !!document.querySelector('.viewcube-bottom-shortcut'),
    faces: document.querySelectorAll('.viewcube-face').length,
  };
});
check('куб: 6 граней', viewUi.faces===6, String(viewUi.faces));
check('куб: «Изо» и «Орто» рядом', viewUi.adjacent);
check('куб: отдельной кнопки «Снизу» нет', !viewUi.bottomShortcut);
await page.evaluate(()=>window.kubik.viewer.setView('bottom')); await page.waitForTimeout(500);
const bottom=await page.evaluate(()=>({z:window.kubik.viewer.camera.position.z,face:getComputedStyle(document.querySelector('.viewcube-face[data-view="bottom"]')).display}));
check('куб: вид снизу', bottom.z < -20 && bottom.face !== 'none', JSON.stringify(bottom));
await page.evaluate(()=>window.kubik.viewer.setView('iso')); await page.waitForTimeout(400);
const transparency=await page.evaluate(()=>{const app=window.kubik;const n=app.project.nodes.find(x=>x.type==='box')||app.project.nodes[0];n.opacity=.35;app.viewer.sync();const mesh=app.viewer.objects.get(n.id);return {gridOrder:app.viewer.grid.renderOrder,depth:mesh.material.depthWrite,transparent:mesh.material.transparent};});
check('прозрачность: сетка не рисуется поверх', transparency.gridOrder>0 && transparency.depth===true, JSON.stringify(transparency));
await page.locator('#btn-measure').click(); await page.waitForTimeout(200);
const pt=await page.evaluate(()=>{const app=window.kubik;const V=app.viewer.camera.position.constructor;const v=new V(10,10,20).project(app.viewer.camera);const r=app.viewer.canvas.getBoundingClientRect();return {x:(v.x*.5+.5)*r.width+r.left,y:(-v.y*.5+.5)*r.height+r.top};});
await page.mouse.click(pt.x,pt.y); await page.mouse.click(pt.x+80,pt.y+40); await page.waitForTimeout(300);
const measure=await page.locator('#measure-label').textContent(); check('линейка прилипает к вершине', /вершина/.test(measure), measure);
await page.evaluate(()=>window.kubik.addShape('sketch')); await page.waitForTimeout(300);
await page.evaluate(()=>window.kubik.selected=[window.kubik.project.selection[0]]);
await page.evaluate(()=>window.kubik.openSketchEditor()); await page.waitForTimeout(500);
const sketch=await page.evaluate(()=>{const body=document.querySelector('.modal-body');const modal=document.querySelector('.modal').getBoundingClientRect();const canvas=document.getElementById('sketch-editor-canvas').getBoundingClientRect();return {w:Math.round(modal.width),overflow:body.scrollHeight>body.clientHeight,cw:Math.round(canvas.width),presets:document.querySelectorAll('.sketch-preview-pane .sketch-preset-bar').length,bg:document.querySelectorAll('.sketch-preview-pane .sketch-bg-row').length};});
check('окно скетча шире 1200 px', sketch.w>1200, String(sketch.w));
check('инструменты скетча помещаются', !sketch.overflow, JSON.stringify(sketch));
check('пресеты и фон перенесены вправо', sketch.presets===1 && sketch.bg===1);
await page.close();
const tablet=await browser.newPage({viewport:{width:768,height:1024},hasTouch:true});
await tablet.goto(url,{waitUntil:'load'}); await tablet.waitForFunction(()=>window.kubik?.viewer); await tablet.waitForTimeout(600);
const tb=await tablet.evaluate(()=>({sw:document.documentElement.scrollWidth,vw:document.documentElement.clientWidth,projects:getComputedStyle(document.getElementById('btn-open')).display,toggles:getComputedStyle(document.querySelector('.tablet-panel-toggles')).display}));
check('планшет: нет горизонтального скролла', tb.sw<=tb.vw, JSON.stringify(tb));
check('планшет: «Проекты» доступны', tb.projects!=='none', tb.projects);
check('планшет: кнопки панелей показаны', tb.toggles!=='none', tb.toggles);
await tablet.locator('[data-panel-toggle="left"]').click(); await tablet.waitForTimeout(250);
check('планшет: панель фигур открывается', await tablet.evaluate(()=>document.getElementById('left-panel').classList.contains('open')));
await tablet.locator('[data-panel-close="left"]').click(); await tablet.waitForTimeout(250);
check('планшет: панель закрывается', !(await tablet.evaluate(()=>document.getElementById('left-panel').classList.contains('open'))));
await tablet.close();
console.log('errors:', errors.length?errors:'none');
await browser.close();
const failed=checks.filter(x=>!x).length; console.log(`Итог ${checks.length-failed}/${checks.length}`); process.exit(failed?1:0);
