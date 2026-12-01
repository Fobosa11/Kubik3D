import { chromium } from 'playwright-core';
import path from 'node:path';
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const context=await browser.newContext({viewport:{width:1600,height:1000},deviceScaleFactor:1});
const page=await context.newPage();
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(1200);
const setup = async (groupIt) => {
  await page.evaluate(async (groupIt) => {
    const app = window.kubik;
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));
    app.resetProject();
    app.project.name = 'Подставка для телефона';
    app.renderControls();
    const add = (kind, setup) => { app.addShape(kind); const n = app.project.nodes[app.project.nodes.length-1]; setup(n); return n; };
    const base = add('box', n => { n.name='Основание'; Object.assign(n.params,{width:72,depth:46,height:6,cornerRadius:4}); n.pos=[0,0,3]; n.color='#6b9cf5'; });
    const hole = add('cylinder', n => { n.name='Отверстие под кабель'; Object.assign(n.params,{radius:5,height:30,sides:64}); n.pos=[0,4,12]; n.isHole=true; });
    if (groupIt) {
      app.select([base.id, hole.id]); app.groupSelection();
      const group = app.project.nodes[0]; group.name='Основание';
      add('cylinder', n => { n.name='Стойка'; Object.assign(n.params,{radius:8,height:16,sides:64}); n.pos=[-20,0,14]; n.color='#f2a65a'; });
      add('torus', n => { n.name='Кольцо'; Object.assign(n.params,{radius:10,tube:3,radialSegments:20,tubularSegments:64}); n.pos=[20,0,9]; n.color='#56c7b4'; });
      add('text', n => { n.name='Надпись'; Object.assign(n.params,{text:'КУБИК',size:11,depth:3,curveSegments:10}); n.pos=[0,16.5,7.5]; n.color='#f3ede1'; });
      app.select([group.id]);
    } else {
      app.select([base.id, hole.id]);
    }
    app.setMode('translate');
    app.viewer.setView('fit');
    app.commit('Демо');
    app.viewer.sync();
    app.renderAll();
    await sleep(1000);
  }, groupIt);
  await page.waitForTimeout(900);
};
await setup(true);
await page.screenshot({path:'docs/preview.png'});
await setup(false);
await page.screenshot({path:'docs/combine.png'});
console.log('screenshots written');
await browser.close();
