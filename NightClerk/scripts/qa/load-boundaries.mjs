import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,readdir,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname,join} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium,firefox,webkit} from 'playwright';

// Serve two real module graphs at one nested scope. The successor has a new
// optional asset, a new main import and matching service-worker integrity.
const dist=new URL('../../dist/',import.meta.url);
const original=new Map();
for(const name of await readdir(dist,{recursive:true})) {
  if(extname(name)) original.set(name.replaceAll('\\','/'),await readFile(new URL(name.replaceAll('\\','/'),dist)));
}
const oldTools=original.get('index.html').toString().match(/data-tools="\.\/([^"]+)"/)[1];
const newTools='optional-test-revision.js';
const next=new Map(original);
next.set('index.html',Buffer.from(original.get('index.html').toString().replace(oldTools,newTools)
  .replace('<html lang="en">','<html lang="en" data-revision="two">')));
next.set('reader.html',Buffer.from(original.get('reader.html').toString().replace(oldTools,newTools)));
next.set('main.js',Buffer.from(original.get('main.js').toString().replaceAll(oldTools,newTools)));
next.delete(oldTools);
next.set(newTools,Buffer.concat([original.get(oldTools),Buffer.from('\n// second print run\n')]));
const integrity=b=>'sha256-'+createHash('sha256').update(b).digest('base64');
const catalogue=[...next].filter(([name])=>name!=='station-worker.js').map(([name,b])=>[name,integrity(b)]);
const worker=await readFile(new URL('../offline/worker.js',import.meta.url),'utf8');
next.set('station-worker.js',Buffer.from(worker.replace('__STATION_ASSETS__',JSON.stringify(catalogue))
  .replace('__STATION_REVISION__','"second-print"')));
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png'};
const prefix='/load-boundaries/night-clerk/';
let revision=original;
let disconnected=false;
const server=createServer((req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(disconnected) {res.writeHead(503).end();return;}
  if(path==='/activation') {res.writeHead(200,{'Content-Type':'text/html'}).end('<!doctype html><title>Activation observer</title>');return;}
  const name=path.slice(prefix.length)||'index.html';
  const body=path.startsWith(prefix) && revision.get(name);
  if(!body) {res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':mime[extname(name)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+prefix;
const manual=page=>page.getByRole('button',{name:'Field manual',exact:true}).click();
const shelf=page=>page.getByRole('button',{name:'Logbook',exact:true}).click();
const ready=page=>page.getByRole('heading',{name:'Standing orders'}).waitFor();

async function delayedRetry(browser) {
  const context=await browser.newContext(),page=await context.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  let send,requested;
  const waiting=new Promise(resolve=>send=resolve);
  const retryStarted=new Promise(resolve=>requested=resolve);
  let attempts=0;
  try {
    await context.route('**/optional-*.js*',async route=>{
      if(++attempts===1) {await route.fulfill({status:503,body:'Unavailable'});return;}
      requested();
      await waiting;
      await route.continue();
    });
    for(const code of ['0000VSN','C-00SABLE','C2-00SABLE']) {
      await page.goto(url+'?night='+code,{waitUntil:'networkidle'});
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
      await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
      assert.equal(attempts,0);
      assert.equal(await page.locator('link[rel=modulepreload]').count(),1);
      if(code!=='C2-00SABLE') await page.evaluate(()=>{localStorage.clear();sessionStorage.clear();});
    }
    await manual(page);
    await page.getByRole('button',{name:'Retry desk tools'}).click();
    await Promise.race([retryStarted,new Promise((_,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Retry did not issue a fresh module request')),8000);timeout.unref();
    })]);
    await page.keyboard.press('Escape');
    await shelf(page);
    // The shelf itself remains usable while its transfer control is pending.
    await page.locator('[data-posting=duty]').click();
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await manual(page);
    send();
    await ready(page);
    assert.equal(await page.getByText('Move your shift to another device',{exact:true}).count(),0);
    await page.keyboard.press('Escape');
    await shelf(page);
    await page.getByText('Move your shift to another device',{exact:true}).waitFor();
    assert.equal(attempts,2);
    assert.deepEqual(errors,[]);
  } finally {send();await context.close();}
}

async function offlineUpdate(engine) {
  revision=original;
  const profile=await mkdtemp(join(tmpdir(),'nc-optional-'));
  const launch=()=>engine.launchPersistentContext(profile,{headless:true});
  let context=await launch();
  try {
    context.setDefaultTimeout(10000);
    let page=await context.newPage();
    await page.goto(url);
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await shelf(page);
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.close();
    context=null;
    disconnected=true;
    context=await launch();
    context.setDefaultTimeout(10000);
    page=await context.newPage();
    await page.goto(url);
    await manual(page);
    await ready(page);
    await page.keyboard.press('Escape');
    disconnected=false;
    revision=next;
    await page.evaluate(async()=>{
      const reg=await navigator.serviceWorker.getRegistration();
      await reg.update();
    });
    await page.waitForFunction(async()=>!!(await navigator.serviceWorker.getRegistration())?.waiting);
    const observer=await context.newPage();
    // Return to the origin to observe activation before disconnecting. A
    // blank same-origin page outside the worker scope cannot hold it waiting.
    await observer.goto(url.replace(prefix,'/activation'));
    await page.close();
    await observer.waitForFunction(async()=>(await caches.keys()).some(k=>k.endsWith(':second-print')) &&
      !(await caches.keys()).some(k=>k.startsWith('night-clerk:') && !k.endsWith(':second-print')));
    await context.close();
    context=null;
    disconnected=true;
    context=await launch();
    context.setDefaultTimeout(10000);
    page=await context.newPage();
    await page.goto(url);
    assert.equal(await page.locator('html').getAttribute('data-revision'),'two');
    await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    await manual(page);
    await ready(page);
    await page.keyboard.press('Escape');
    for(let i=1;i<5;i++) {await page.locator('.order').first().click();await page.locator('#sign').click();}
    await page.getByText('Compare two desks',{exact:true}).waitFor();
    await page.getByRole('button',{name:/Open slip/}).first().click();
    await page.getByText('Dawn light table',{exact:true}).waitFor();
    const worksheet=await context.newPage();
    await worksheet.goto(url+'reader.html?night=J-0000020');
    await worksheet.locator('#receipt[data-night="J-0000020"]').waitFor();
    assert.equal(await worksheet.locator('article .paper').count(),20);
  } finally {
    disconnected=false;
    revision=original;
    await context?.close();
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}

try {
  for(const engine of [chromium,firefox,webkit].filter(e=>!process.argv[2] || e.name()===process.argv[2])) {
    const browser=await engine.launch();
    try {
      await delayedRetry(browser);
      console.log('PASS '+engine.name()+' cold duty/C/C2, failed request and retry, delayed close/switch/reopen.');
    } finally {await browser.close();}
    await offlineUpdate(engine);
    console.log('PASS '+engine.name()+' original and upgraded offline browser restarts, preserved signature and offline dawn.');
  }
} finally {await new Promise(resolve=>server.close(resolve));}
