import { chromium } from 'playwright-core';
import path from 'node:path';
const url='file:///'+path.resolve('dist/Kubik3D.html').replace(/\\/g,'/');
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const page=await browser.newPage({viewport:{width:1600,height:1000},deviceScaleFactor:1}); const errors=[]; page.on('pageerror',e=>errors.push(e.message));
await page.goto(url,{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(1000);
await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.evaluate(()=>{document.querySelector('.left-panel').scrollTop=0;}); await page.waitForTimeout(200);
await page.locator('.left-panel').screenshot({path:'docs/library.png'});
await page.evaluate(()=>{const p=document.querySelector('.left-panel');p.scrollTop=p.scrollHeight;}); await page.waitForTimeout(400);
await page.locator('.left-panel').screenshot({path:'docs/parts.png'});
// STL part with opacity
await page.evaluate(()=>{document.querySelector('.left-panel').scrollTop=0;});
await page.locator('[data-hose-part="hose-female-34"]').click(); await page.waitForTimeout(2200);
await page.locator('#opacity-slider').fill('45'); await page.waitForTimeout(300);
await page.evaluate(()=>{const a=window.kubik;a.viewer.setView('fit');}); await page.waitForTimeout(600);
await page.locator('.viewport').screenshot({path:'docs/hose.png'});
// Sketch editor modal with background, layers, Bezier
await page.evaluate(()=>window.kubik.resetProject()); await page.waitForTimeout(300);
await page.locator('.shape-tile[data-kind="sketch"]').click(); await page.waitForTimeout(400);
await page.locator('[data-open-sketch-editor]').first().click(); await page.waitForTimeout(500);
await page.locator('[data-sketch-preset="roundrect"]').click(); await page.waitForTimeout(200);
await page.locator('[data-sketch-preset="circle"]').click(); await page.waitForTimeout(200);
await page.locator('#sketch-layer-op').selectOption('subtract');
await page.locator('#sketch-grid-step').fill('0.25'); await page.locator('#sketch-grid-step').press('Tab');
await page.locator('#sketch-bg-file').setInputFiles('tests/fixtures/bg.png'); await page.waitForTimeout(400);
// round one corner a bit more
await page.locator('[data-sketch-radius="10"]').click(); await page.waitForTimeout(200);
await page.locator('.modal').screenshot({path:'docs/sketch-editor.png'});
await page.locator('#modal-foot .btn.ghost').click(); await page.waitForTimeout(300);
console.log('errors',errors);
await browser.close();
