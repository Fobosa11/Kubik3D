import { chromium } from 'playwright-core';
import path from 'node:path';
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1600,height:1000}}); await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(800);
await page.locator('.shape-tile[data-kind="box"]').click(); await page.waitForTimeout(400);
await page.evaluate(()=>{const a=window.kubik;a.viewer.setView('fit');a.setFaceMode(true);}); await page.waitForTimeout(700);
const points=[[0,0,10],[5,0,10],[-5,0,10],[0,5,10],[0,-5,10],[10,0,5],[10,0,-5],[10,5,0],[0,0,-10]];
for(const p of points){
  await page.evaluate(()=>window.kubik.clearFaceSelection());
  const pt=await page.evaluate(([x,y,z])=>{const app=window.kubik;const V=app.viewer.camera.position.constructor;const v=new V(x,y,z);v.project(app.viewer.camera);const r=app.viewer.canvas.getBoundingClientRect();return {x:(v.x*.5+.5)*r.width+r.left,y:(-v.y*.5+.5)*r.height+r.top};},p);
  await page.mouse.click(pt.x,pt.y); await page.waitForTimeout(350);
  const res=await page.evaluate(()=>{const a=window.kubik;const f=a.faceSelections[0];return f?{n:f.normal.toArray().map(v=>Math.round(v)),area:Math.round(f.area)}:null;});
  console.log(p.join(','),pt,res);
}
await browser.close();
