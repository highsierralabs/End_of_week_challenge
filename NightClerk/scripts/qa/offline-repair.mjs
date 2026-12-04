import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const baseline=process.argv.includes('--baseline');
const base=await serve();
const origin=new URL(base.url).origin;
const prefix=new URL(base.url).pathname;
let serving=true,damaged='';
const requests=[];
const proxy=createServer(async(req,res)=>{
  const path=new URL(req.url,origin).pathname;
  if(!path.startsWith(prefix)) {res.writeHead(404).end();return;}
  if(!serving) {res.writeHead(503).end();return;}
  if(path===prefix+'old-worker.js') {res.writeHead(200,{'content-type':'text/javascript'}).end("self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));");return;}
  try {
    const upstream=await fetch(origin+path);
    const bytes=path===damaged?Buffer.from('Incomplete plate'):Buffer.from(await upstream.arrayBuffer());
    requests.push({path,bytes:bytes.length});
    res.writeHead(upstream.status,{'content-type':upstream.headers.get('content-type'),'cache-control':'no-store'}).end(bytes);
  } catch {res.writeHead(503).end();}
});
await new Promise(resolve=>proxy.listen(0,'127.0.0.1',resolve));
const site={url:'http://127.0.0.1:'+proxy.address().port+prefix};
try {
  for(const engine of baseline?[chromium]:[chromium,firefox,webkit]) {
    serving=true;
    const browser=await engine.launch();
    try {
      const context=await browser.newContext();
      const page=await context.newPage();
      const shelf=()=>page.getByRole('button',{name:'Logbook',exact:true}).click();
      const close=()=>page.getByRole('button',{name:'Close',exact:true}).click();
      const ok=()=>page.getByText('Station saved for offline visits in this browser.').waitFor();
      await page.goto(site.url);
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
      await page.getByRole('button',{name:'Review event 01'}).waitFor();
      await shelf();
      await page.getByRole('button',{name:'Keep station offline'}).click();
      await ok();
      await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
      const name=await page.evaluate(async url=>(await caches.keys()).find(n=>n.startsWith('night-clerk:'+url+':')),site.url);
      assert.ok(name);
      const files=await page.evaluate(async n=>(await (await caches.open(n)).keys()).map(r=>r.url),name);
      const plate=files.find(file=>file.endsWith('wwv-wheel.webp'));
      assert.ok(plate);
      await page.evaluate(async({name,plate})=>{
        await (await caches.open('neighbor-test')).put('/neighbor-fixture',new Response('retained'));
        if(!await (await caches.open(name)).delete(plate)) throw Error('Fixture was not removed');
      },{name,plate});
      await close();await shelf();
      if(baseline) {
        await ok();
        console.log('Reproduced a saved-offline label with the WWV source plate missing from the active cache.');
        continue;
      }
      const repair=page.getByRole('button',{name:'Repair offline copy'});
      await repair.waitFor();
      assert.match(await page.getByRole('status',{name:'Offline files'}).textContent(),/1 file/);
      serving=false;
      await repair.click();
      await page.getByText('Reconnect to restore the missing station files.').waitFor();
      assert.equal(await page.evaluate(async n=>(await (await caches.open(n)).keys()).length,name),files.length-1);
      serving=true;
      damaged=new URL(plate).pathname;
      await repair.click();
      await repair.waitFor({state:'visible'});
      await page.waitForFunction(()=>!document.querySelector('.offline-slot button').disabled);
      assert.ok(!await page.evaluate(async({name,plate})=>!!(await (await caches.open(name)).match(plate)),{name,plate}));
      damaged='';
      requests.length=0;
      await repair.click();
      await ok();
      assert.ok(await page.evaluate(async({name,plate})=>!!(await (await caches.open(name)).match(plate)),{name,plate}));
      const restored=requests.filter(req=>files.includes(new URL(req.path,site.url).href));
      assert.deepEqual(restored.map(req=>req.path),[new URL(plate).pathname]);
      assert.ok(restored[0].bytes>1000);
      await page.evaluate(n=>caches.delete(n),name);
      await close();await shelf();
      await repair.waitFor();
      assert.match(await page.getByRole('status',{name:'Offline files'}).textContent(),new RegExp(files.length+' files'));
      await repair.click();await ok();
      assert.equal(await page.evaluate(async n=>(await (await caches.open(n)).keys()).length,name),files.length);
      assert.equal(await page.evaluate(async()=>await (await (await caches.open('neighbor-test')).match('/neighbor-fixture')).text()),'retained');
      serving=false;
      await context.setOffline(true);
      await page.goto(site.url+'?night=0000VSN&restored=1');
      await page.getByRole('button',{name:'Review event 01'}).waitFor();
      await shelf();await ok();
      await context.close();
      if(engine===chromium) {
        serving=true;
        const prior=await browser.newContext();
        const old=await prior.newPage();
        await old.goto(site.url);
        await old.evaluate(()=>navigator.serviceWorker.register('./old-worker.js'));
        await old.waitForFunction(()=>!!navigator.serviceWorker.controller);
        await old.getByRole('button',{name:'Logbook',exact:true}).click();
        await old.getByRole('button',{name:'Check offline copy again'}).waitFor();
        assert.match(await old.getByRole('status',{name:'Offline files'}).textContent(),/could not confirm/);
        await prior.close();
      }
      console.log('PASS '+engine.name()+' repaired one missing asset and an empty station cache, retained neighbor and signature, and reopened disconnected.');
    } finally {await browser.close();}
  }
} finally {await new Promise(resolve=>proxy.close(resolve));await base.close();}
