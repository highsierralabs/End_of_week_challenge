import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname} from 'node:path';
import {chromium,firefox,webkit} from 'playwright';

const dist=new URL('../../dist/',import.meta.url);
const original=await readFile(new URL('index.html',dist),'utf8');
const revised=original.replace('<html lang="en">','<html lang="en" data-print-run="second">');
assert.notEqual(original,revised);
const template=await readFile(new URL('station-worker.js',dist),'utf8');
const digest=text=>'sha256-'+createHash('sha256').update(text).digest('base64');
const prefix='/gallery/night-clerk/';
const mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.webp':'image/webp','.svg':'image/svg+xml'};
let edition='original';
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(edition==='disconnected') {res.writeHead(503).end();return;}
  if(path==='/gallery/') {res.writeHead(200,{'Content-Type':'text/html'}).end('<title>Worker observer</title>');return;}
  if(!path.startsWith(prefix)) {res.writeHead(404).end();return;}
  const file=path.slice(prefix.length)||'index.html';
  if(file.includes('..') || !/^[\w./-]+$/.test(file)) {res.writeHead(404).end();return;}
  try {
    let body;
    if(file==='index.html') body=edition==='good'?revised:original;
    else if(file==='station-worker.js' && edition!=='original') {
      // Both successors expect the new index. Only the complete deploy serves it.
      body=template.replace(digest(original),digest(revised))
        .replace(/const current = namespace \+ "[^"]+";/,'const current = namespace + "'+edition+'";');
      assert.ok(body.includes(digest(revised)) && body.includes('namespace + "'+edition+'"'));
    } else body=await readFile(new URL(file,dist));
    res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+prefix;
async function visit(engine) {
  edition='original';
  const browser=await engine.launch();
  try {
    const context=await browser.newContext();
    const page=await context.newPage();
    page.setDefaultTimeout(15000);
    const check=page.getByRole('button',{name:'Check for station update'});
    await page.goto(url);
    await page.evaluate(()=>caches.open('neighbor').then(()=>true));
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    assert.equal(await check.count(),0);
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await check.click();
    await page.getByText('The installed station is up to date.').waitFor();
    edition='disconnected';
    await check.click();
    await page.getByText('Could not complete the update check.',{exact:false}).waitFor();
    edition='original';
    await page.keyboard.press('Escape');
    await page.locator('.nc-margin > summary').click();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill('Kept the first clock paper.');
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    const cacheNames=()=>page.evaluate(()=>caches.keys());
    const before=(await cacheNames()).sort();

    edition='broken';
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await check.click();
    await page.getByText('Could not complete the update check.',{exact:false}).waitFor();
    assert.deepEqual((await cacheNames()).sort(),before);
    await context.setOffline(true);
    await page.reload();
    await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    assert.equal(await page.locator('html').getAttribute('data-print-run'),null);
    await context.setOffline(false);

    edition='good';
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await check.click();
    await page.getByText('A station update is ready.',{exact:false}).waitFor();
    const second=await context.newPage();
    await second.goto(url);
    assert.equal(await second.locator('html').getAttribute('data-print-run'),null);
    await second.getByRole('button',{name:'Logbook',exact:true}).click();
    await second.getByText('A station update is ready.',{exact:false}).waitFor();
    await second.close();
    // Keep an out-of-scope blank page to inspect the registration after all client desks close.
    const observer=await context.newPage();
    await observer.goto(url+'../');
    await page.close();
    await observer.waitForFunction(async target=>{
      const registration=await navigator.serviceWorker.getRegistration(target);
      return registration && !registration.waiting && registration.active?.state==='activated'
        && !(await caches.keys()).some(key=>key.includes('night-clerk:') && !key.endsWith(':good'));
    },url);
    await context.setOffline(true);
    const reopened=await context.newPage();
    await reopened.goto(url);
    assert.equal(await reopened.locator('html').getAttribute('data-print-run'),'second');
    await reopened.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    assert.ok(await reopened.evaluate(()=>caches.has('neighbor')));
    await reopened.getByRole('button',{name:'Review event 01'}).click();
    await reopened.getByText('Kept the first clock paper.',{exact:true}).waitFor();
    console.log('PASS '+engine.name()+' update control, current and unreachable origin, real worker integrity failure, live old desk, waiting upgrade, offline new revision, preserved signature and neighbor cache.');
  } finally {await browser.close();}
}
try {
  for(const engine of [chromium,firefox,webkit]) await visit(engine);
} finally {
  await new Promise(resolve=>server.close(resolve));
}
