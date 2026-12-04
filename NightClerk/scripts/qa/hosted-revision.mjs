import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const upstream=await serve();
const homepage=await(await fetch(upstream.url)).text();
const original=homepage.match(/data-tools="\.\/([^"]+)"/)[1],successor='optional-new-publication.js';
const prefix=new URL(upstream.url).pathname,code='J-0000020',note='Read the independent pencil log.';
let newer=false,oldReaderOnce=false,retiredRequests=0;
const host=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(!path.startsWith(prefix)) {res.writeHead(404).end();return;}
  const name=path.slice(prefix.length)||'index.html';
  if(newer && name===original) {retiredRequests++;res.writeHead(404,{'Cache-Control':'no-store'}).end();return;}
  const source=await fetch(new URL(name===successor?original:name,upstream.url));
  let body=Buffer.from(await source.arrayBuffer());
  if(newer && ['index.html','main.js','reader.html'].includes(name)) {
    if(name==='reader.html' && oldReaderOnce) oldReaderOnce=false;
    else body=Buffer.from(body.toString().replaceAll(original,successor));
  }
  res.writeHead(source.status,{'Content-Type':source.headers.get('content-type')||'text/plain','Cache-Control':'no-store'}).end(body);
});
await new Promise(resolve=>host.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+host.address().port+prefix;
const before=process.argv.includes('--baseline');
try {
  for(const engine of before?[chromium]:[chromium,firefox,webkit]) {
    const browser=await engine.launch();
    try {
      newer=false;retiredRequests=0;
      const context=await browser.newContext({serviceWorkers:'block'});
      context.setDefaultTimeout(12000);
      await context.addInitScript(()=>{Storage.prototype.setItem=()=>{throw new DOMException('Read only','QuotaExceededError');};});
      const desk=await context.newPage();
      await desk.goto(base+'?night='+code);
      await desk.locator('.order').last().click();
      await desk.locator('#sign').click();
      await desk.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
      await desk.locator('.nc-margin > summary').click();
      await desk.getByRole('textbox',{name:'Reason for this call'}).fill(note);
      newer=true;
      await desk.getByRole('button',{name:'Field manual',exact:true}).click();
      const retry=desk.getByRole('button',{name:'Retry desk tools'});
      await retry.click();
      if(before) {await retry.waitFor();assert.ok(retiredRequests>=2);}
      else {
        await desk.getByText('A newer station is available.',{exact:false}).waitFor();
        const downloading=desk.waitForEvent('download');
        await desk.getByRole('button',{name:'Save current shift file'}).click();
        const download=await downloading;
        const file=await readFile(await download.path());
        const shift=JSON.parse(file);
        assert.equal(shift.night,code);
        assert.deepEqual(shift.calls,['wake']);
        assert.equal(shift.margins[1].note,note);
        const [updated]=await Promise.all([context.waitForEvent('page'),desk.getByRole('link',{name:'Open updated desk'}).click()]);
        await updated.getByRole('button',{name:'Logbook',exact:true}).click();
        await updated.getByText('Move your shift to another device',{exact:true}).click();
        await updated.getByLabel('Choose a shift file').setInputFiles({name:download.suggestedFilename(),mimeType:'application/json',buffer:file});
        await updated.getByRole('button',{name:'Open this shift'}).click();
        await updated.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
        assert.equal(await updated.getByRole('textbox',{name:'Reason for this call'}).inputValue(),note);
        await desk.keyboard.press('Escape');
        assert.equal(await desk.getByRole('textbox',{name:'Reason for this call'}).inputValue(),note);
        await desk.locator('.order').first().click();await desk.locator('#sign').click();
        await desk.locator('.docket .count').filter({hasText:'2 / 5 signed'}).waitFor();
      }
      oldReaderOnce=true;
      const reader=await context.newPage();
      await reader.goto(base+'reader.html?night='+code);
      await reader.getByRole('button',{name:'Retry worksheet'}).click();
      if(before) {
        await reader.getByText('The station is still unreachable.',{exact:false}).waitFor();
        console.log('REPRODUCED: the old optional path remained retired with a healthy successor; both desk tool and public-reader retries stayed on the old identity.');
      } else {
        await reader.locator('#receipt[data-night="'+code+'"]').waitFor();
        assert.equal(await reader.locator('input:checked').count(),0);
        assert.equal(await reader.locator('fieldset').count(),5);
        assert.equal(reader.url(),base+'reader.html?night='+code);
        console.log('PASS '+engine.name()+' retired module, preserved memory-only desk, private transfer, separate updated desk and same-address reader recovery.');
      }
    } finally {await browser.close();}
  }
} finally {await new Promise(resolve=>host.close(resolve));await upstream.close();}
