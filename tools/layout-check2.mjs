import { chromium } from 'playwright-core';
import path from 'node:path';
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1600,height:1000}}); await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(800);
console.log(await page.evaluate(()=>{
 const lib=document.getElementById('shape-grid'); const grids=[...lib.querySelectorAll('.shape-grid')];
 return {tiles:document.querySelectorAll('.shape-tile').length,grids:grids.length,outerW:lib.clientWidth,outerScroll:lib.scrollWidth,gridWidths:grids.map(g=>[g.clientWidth,g.scrollWidth,g.children.length]),firstRects:[...document.querySelectorAll('.shape-tile')].slice(0,4).map(e=>{const r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width)]}),leftScroll:document.querySelector('.left-panel').scrollHeight,leftClient:document.querySelector('.left-panel').clientHeight};
}));
await page.screenshot({path:'docs/library.png'});
await browser.close();
