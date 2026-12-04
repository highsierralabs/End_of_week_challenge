// Supply dist from the historical station at 46727b2. Keep both builds unmodified.
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {extname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';

if(!process.argv[2]) throw Error('Pass the dist directory built from 46727b2.');
const previous=resolve(process.argv[2]), current=fileURLToPath(new URL('../../dist/',import.meta.url));
const prefix='/End_of_week_challenge/night-clerk/';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml',
  '.webp':'image/webp','.png':'image/png','.webmanifest':'application/manifest+json'};
const note='The earlier night clerk checked the reference clock.';
const editionMarker='link[rel="manifest"]';
const oldHTML=await readFile(join(previous,'index.html'),'utf8');
assert.doesNotMatch(oldHTML,/rel="manifest"/);
assert.match(await readFile(join(current,'index.html'),'utf8'),/rel="manifest"/);
let hostRoot=previous;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!hostRoot) {res.writeHead(503,{'Cache-Control':'no-store'}).end();return;}
  if(path==='/observer') {res.writeHead(200,{'Content-Type':'text/html'}).end('<title>Worker observer</title>');return;}
  const file=path.slice(prefix.length)||'index.html';
  if(!path.startsWith(prefix) || !/^[\w./-]+$/.test(file) || file.includes('..')) {
    res.writeHead(404).end();return;
  }
  try {
    const body=await readFile(join(hostRoot,file));
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+prefix;
const count=(page,n)=>page.locator('.docket .count').filter({hasText:n+' / 5 signed'}).waitFor();
async function test(engine) {
  const profile=await mkdtemp(join(tmpdir(),'clerk-installed-'));
  const launch=()=>engine.launchPersistentContext(profile,{headless:true,viewport:{width:390,height:844}});
  let context;
  try {
    hostRoot=previous;
    context=await launch();
    context.setDefaultTimeout(15000);
    const page=await context.newPage();
    await page.goto(url+'?night=0000VSN');
    assert.equal(await page.locator(editionMarker).count(),0);
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await page.keyboard.press('Escape');
    await page.locator('.reading[data-id=clock] > summary').click();
    await page.locator('.nc-margin > summary').click();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.locator('.nc-margin input[type=checkbox]').first().check();
    await page.locator('.order').last().click();
    await page.locator('#sign').click();
    await count(page,1);
    console.log(engine.name()+' signed the first event on the archived station.');
    const oldCache=await page.evaluate(async()=>(await caches.keys()).find(k=>k.startsWith('night-clerk:')));
    assert.ok(oldCache);
    hostRoot=current;
    await page.evaluate(async()=>{await (await navigator.serviceWorker.ready).update();});
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration()).waiting);
    console.log(engine.name()+' downloaded the new worker while the old station remained open.');
    const second=await context.newPage();
    await second.goto(url);
    assert.equal(await second.locator(editionMarker).count(),0);
    await count(second,1);
    await second.close();
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await count(page,2);
    const observer=await context.newPage();
    await observer.goto(new URL('/observer',url).href);
    await page.close();
    await observer.waitForFunction(async({url,oldCache})=>{
      const registration=await navigator.serviceWorker.getRegistration(url);
      return registration?.active?.state==='activated' && !registration.waiting && !await caches.has(oldCache);
    },{url,oldCache});
    await context.close();context=null;
    hostRoot=null;
    console.log(engine.name()+' closed the last old desk and activated the new worker.');
    context=await launch();
    context.setDefaultTimeout(15000);
    const reopened=await context.newPage();
    const response=await reopened.goto(url);
    assert.ok(response?.ok());
    assert.equal(await reopened.locator(editionMarker).count(),1);
    await count(reopened,2);
    await reopened.getByRole('button',{name:'Review event 01'}).click();
    const signed=reopened.locator('dialog');
    await signed.getByText(note,{exact:true}).waitFor();
    assert.match(await signed.locator('.signed-note').textContent(),/Wake scientist/);
    await reopened.keyboard.press('Escape');
    await reopened.getByRole('button',{name:'Logbook',exact:true}).click();
    await reopened.getByText('Station saved for offline visits in this browser.').waitFor();
    await reopened.getByText('Move your shift to another device',{exact:true}).click();
    const saving=reopened.waitForEvent('download');
    await reopened.getByRole('button',{name:'Save shift file'}).click();
    const raw=JSON.parse(await readFile(await (await saving).path(),'utf8'));
    assert.equal(raw.night,'0000VSN');
    assert.deepEqual(raw.calls,['wake','file']);
    assert.equal(raw.margins[0].note,note);
    assert.deepEqual(raw.margins[0].cited,['clock']);
    assert.deepEqual(raw.opened[0],['clock']);
    await reopened.keyboard.press('Escape');
    for(let i=2;i<5;i++) {
      await reopened.locator('.order').first().click();
      await reopened.locator('#sign').click();
      if(i<4) await count(reopened,i+1);
    }
    await reopened.getByRole('heading',{name:'Dawn handover'}).waitFor();
    console.log('PASS '+engine.name()+' migrated the real 46727b2 installation, retained both signatures, exported its private note and finished offline after process restart.');
  } finally {
    await context?.close();
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}
try {
  for(const engine of [chromium,firefox,webkit]) await test(engine);
} finally {await new Promise(resolve=>server.close(resolve));}
