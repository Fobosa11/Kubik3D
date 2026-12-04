import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';
const root=process.cwd();
const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(path.join(root,'dist','Kubik3D.html')).pipe(res);});
await new Promise(r=>server.listen(8766,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-sandbox']});
const context=await browser.newContext({viewport:{width:1600,height:1000}});
await context.addInitScript(()=>{
  localStorage.setItem('kubik3d.google.clientId','1234567890-test.apps.googleusercontent.com');
  window.google={accounts:{oauth2:{initTokenClient:(config)=>({requestAccessToken:()=>setTimeout(()=>config.callback({access_token:'mock-token',expires_in:3600,scope:'openid email profile https://www.googleapis.com/auth/drive.file'}),10)})}}};
  window.__driveFiles=[];
  let nextId=1;
  const realFetch=window.fetch.bind(window);
  window.fetch=async (input, init={})=>{
    const url=String(input);
    if(url.startsWith('data:')) return realFetch(input, init);
    if(url.includes('oauth2/v3/userinfo')) return new Response(JSON.stringify({email:'test@example.com',name:'Тестовый пользователь',picture:''}),{status:200,headers:{'Content-Type':'application/json'}});
    if(url.includes('googleapis.com/drive/v3/files') || url.includes('googleapis.com/upload/drive/v3/files')){
      const u=new URL(url); const method=(init.method||'GET').toUpperCase();
      if(method==='GET' && u.pathname.endsWith('/files')){
        const q=u.searchParams.get('q')||'';
        if(q.includes("mimeType = 'application/vnd.google-apps.folder'")){
          const folders=window.__driveFiles.filter(f=>f.mimeType==='application/vnd.google-apps.folder');
          return new Response(JSON.stringify({files:folders.map(f=>({id:f.id,name:f.name}))}),{status:200,headers:{'Content-Type':'application/json'}});
        }
        const m=q.match(/^'(.+)' in parents/); const parent=m?m[1]:null;
        const files=window.__driveFiles.filter(f=>f.parents?.includes(parent) && !f.trashed).map(f=>({id:f.id,name:f.name,mimeType:f.mimeType,size:f.size||0,createdTime:f.createdTime,modifiedTime:f.modifiedTime,appProperties:f.appProperties}));
        return new Response(JSON.stringify({files}),{status:200,headers:{'Content-Type':'application/json'}});
      }
      if(method==='POST' && u.pathname.endsWith('/files')){
        const meta=JSON.parse(init.body||'{}'); const id='f'+(nextId++); const now=new Date().toISOString();
        window.__driveFiles.push({id,name:meta.name,mimeType:meta.mimeType,parents:meta.parents||[],appProperties:meta.appProperties||{},createdTime:now,modifiedTime:now,body:null});
        return new Response(JSON.stringify({id}),{status:200,headers:{'Content-Type':'application/json'}});
      }
      const id=(u.pathname.match(/\/files\/([^/]+)$/)||[])[1];
      const file=window.__driveFiles.find(f=>f.id===id);
      if(method==='GET' && file && u.searchParams.get('alt')==='media'){
        return new Response(file.body,{status:200,headers:{'Content-Type':file.mimeType||'application/octet-stream'}});
      }
      if(method==='PATCH'){
        if(u.pathname.includes('/upload/')){
          if(file){file.body=init.body; file.size=typeof init.body==='string'?init.body.length:0; file.modifiedTime=new Date().toISOString();}
        } else {
          const meta=JSON.parse(init.body||'{}'); if(file){Object.assign(file,{name:meta.name??file.name,appProperties:meta.appProperties??file.appProperties,modifiedTime:new Date().toISOString()});}
        }
        return new Response(JSON.stringify({id}),{status:200,headers:{'Content-Type':'application/json'}});
      }
      if(method==='DELETE'){
        const i=window.__driveFiles.findIndex(f=>f.id===id); if(i>=0)window.__driveFiles.splice(i,1);
        return new Response(null,{status:204});
      }
    }
    return realFetch(input,init);
  };
});
const page=await context.newPage(); const errors=[]; page.on('pageerror',e=>errors.push(e.stack)); page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
await page.goto('http://127.0.0.1:8766/',{waitUntil:'load'}); await page.waitForFunction(()=>window.kubik?.viewer); await page.waitForTimeout(900);
await page.locator('.shape-tile[data-kind="box"]').click(); await page.waitForTimeout(300);
await page.locator('#project-name').fill('Облачный проект'); await page.locator('#project-name').press('Enter');
await page.click('#btn-save'); await page.waitForTimeout(300); await page.locator('#design-name').fill('Облачный проект'); await page.locator('#modal-foot .btn.primary').click(); await page.waitForTimeout(1800);
console.log('local design',await page.evaluate(()=>window.kubik.project.designId));
await page.click('#btn-open'); await page.waitForTimeout(900);
console.log('bar',await page.locator('.google-identity strong').textContent(), 'signin',await page.locator('[data-google-action="signin"]').count());
await page.locator('[data-google-action="signin"]').click(); await page.waitForTimeout(3500);
console.log('bar after',await page.locator('.google-identity strong').textContent(),await page.locator('.google-identity small').textContent());
console.log('drive files',await page.evaluate(()=>window.__driveFiles.map(f=>({name:f.name,type:f.appProperties?.kubik3dType,body:typeof f.body,size:f.size}))));
console.log('signed session',await page.evaluate(()=>!!sessionStorage.getItem('kubik3d.google.session')));
// Симулируем второе устройство: локальная база пуста, облако осталось.
await page.click('#modal-close');
await page.waitForTimeout(200);
await page.evaluate(async()=>{
  localStorage.removeItem('kubik3d.autosave.v1');
  localStorage.removeItem('kubik3d.autosave.v1.meta');
  window.kubik.project.designId=null;
  await new Promise((resolve)=>{const r=indexedDB.deleteDatabase('kubik3d-designs');r.onsuccess=r.onerror=r.onblocked=()=>resolve();});
});
await page.click('#btn-open'); await page.waitForTimeout(900);
await page.locator('[data-google-action="sync"]').click(); await page.waitForTimeout(3000);
console.log('after remote sync cards',await page.locator('.design-card').count());
console.log('names',await page.locator('.design-card-body strong').allTextContents());
await page.locator('[data-design-delete]').first().click(); await page.waitForTimeout(350);
await page.locator('#modal-foot .btn.danger').click(); await page.waitForTimeout(1800);
console.log('after delete cards',await page.locator('.design-card').count());
console.log('cloud after delete',await page.evaluate(()=>window.__driveFiles.map(f=>({name:f.name,type:f.appProperties?.kubik3dType,designId:f.appProperties?.designId}))));
console.log('errors',errors.slice(0,5));
await page.screenshot({path:'shots/33-google-signed.png'});
await browser.close(); server.close();
