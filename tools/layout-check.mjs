import { chromium } from 'playwright-core';
import path from 'node:path';
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1600,height:1000}});
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(800);
for (const w of [1920,1600,1440,1366,1280,1200,1100]) {
  await page.setViewportSize({width:w,height:900}); await page.waitForTimeout(250);
  const r=await page.evaluate(()=>{const t=document.querySelector('.topbar');return {doc:document.documentElement.scrollWidth-window.innerWidth,top:t.scrollWidth-t.clientWidth,combine:document.getElementById('btn-group').getBoundingClientRect().width,display:getComputedStyle(document.getElementById('btn-group')).display}});
  console.log(w, JSON.stringify(r));
}
await browser.close();
