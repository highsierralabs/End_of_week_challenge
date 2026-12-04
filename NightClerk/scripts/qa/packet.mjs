import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const server=await serve();
const browser=await chromium.launch();
const dir=await mkdtemp(join(tmpdir(),'night-clerk-handover-'));
try {
  for(const code of ['0000VSN','C-0000VSN']) {
    const gameplay=await browser.newContext();
    const page=await gameplay.newPage();
    await page.goto(server.url+'?night='+code);
    for(let i=0;i<5;i++) {
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
    }
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save handover'}).click();
    const file=join(dir,code+'.html');
    await (await pending).saveAs(file);
    await gameplay.close();
    const context=await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:320,height:700}});
    const report=await context.newPage(),remote=[];
    report.on('request',request=>{if(/^https?:/.test(request.url())) remote.push(request.url());});
    await report.goto(pathToFileURL(file).href);
    assert.equal(await report.locator('article').count(),5);
    assert.equal(await report.locator('section.receipt').count(),20);
    assert.ok(await report.locator('table').count()>=20);
    assert.equal(await report.locator('nav a').count(),5);
    assert.ok(await report.evaluate(()=>document.documentElement.scrollWidth<=320));
    await report.emulateMedia({media:'print'});
    for(const format of ['A4','Letter']) {
      const bytes=await report.pdf({format,margin:{top:'14mm',bottom:'14mm',left:'14mm',right:'14mm'}});
      assert.ok(bytes.length>30000);
      assert.ok(await report.locator('article:last-child table:last-of-type').last().isVisible());
    }
    assert.deepEqual(remote,[]);
    await context.close();
  }
  console.log('PASS two downloaded handovers, offline with scripts disabled, narrow screen, A4 and Letter.');
} finally {
  await browser.close();
  await server.close();
  await rm(dir,{recursive:true,force:true});
}
