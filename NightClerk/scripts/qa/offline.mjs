import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, readdir} from 'node:fs/promises';
import {relative,sep,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const server=await serve();
const browser=await chromium.launch();
try {
  const ctx=await browser.newContext();
  const p=await ctx.newPage();
  await p.goto(server.url);
  assert.equal(await p.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
  await p.evaluate(async()=>{await caches.open('neighbour-site');});
  await p.getByRole('button',{name:'Logbook',exact:true}).click();
  await p.getByRole('button',{name:'Keep station offline'}).click();
  await p.getByText('Station saved for offline visits in this browser.').waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  const stored=await p.evaluate(async()=>{
    const names=await caches.keys();
    const cache=await caches.open(names.find(name=>name.startsWith('night-clerk:')));
    const registration=await navigator.serviceWorker.getRegistration();
    return {names,scope:registration.scope,keys:(await cache.keys()).map(key=>key.url)};
  });
  assert.equal(stored.scope,server.url);
  assert.ok(stored.names.includes('neighbour-site'));
  const dist=fileURLToPath(new URL('../../dist/',import.meta.url));
  const entries=await readdir(dist,{recursive:true,withFileTypes:true});
  const expected=entries.filter(entry=>entry.isFile() && entry.name!=='station-worker.js').map(entry=>{
    const path=relative(dist,join(entry.parentPath,entry.name)).split(sep).join('/');
    return new URL(path,server.url).href;
  });
  assert.deepEqual(stored.keys.toSorted(),expected.toSorted());
  await ctx.setOffline(true);
  await p.goto(server.url+'?night=C-0000VSN');
  const confirm=p.getByRole('button',{name:'Open the linked night'});
  if(await confirm.isVisible()) await confirm.click();
  for(let i=0;i<5;i++) {
    await p.locator('.reading summary').first().click();
    await p.locator('.order').first().click();
    await p.locator('#sign').click();
  }
  await p.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await p.reload();
  await p.getByRole('heading',{name:'Dawn handover'}).waitFor();
  if(stored.keys.includes(server.url+'commission/index.html')){
    await p.goto(server.url+'commission/index.html');
    assert.ok((await p.locator('h1').textContent()).trim());
  }
  await ctx.setOffline(false);
  await ctx.close();

  const blocked=await browser.newPage();
  await blocked.goto(server.url);
  await blocked.evaluate(()=>{navigator.serviceWorker.register=async()=>{throw Error('unavailable');};});
  await blocked.getByRole('button',{name:'Logbook',exact:true}).click();
  await blocked.getByRole('button',{name:'Keep station offline'}).click();
  await blocked.getByText(/Could not save/).waitFor();
  await blocked.keyboard.press('Escape');
  await blocked.locator('.order').first().click();
  await blocked.locator('#sign').click();
  await blocked.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
  const worker=await readFile(new URL('../../dist/station-worker.js',import.meta.url));
  console.log('PASS opt-in scoped offline installation, disconnected full comparison duty, reload, neighbour cache and unavailable storage. Worker SHA-256 '+createHash('sha256').update(worker).digest('hex'));
} finally {await browser.close();await server.close();}
