import assert from 'node:assert/strict';
import {mkdtemp,mkdir,readFile,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const keep=process.argv.includes('--keep');
const root=keep?'shots/print':await mkdtemp(join(tmpdir(),'night-clerk-print-'));
await mkdir(root,{recursive:true});
const server=await serve(),browser=await chromium.launch();
try {
  for(const night of ['0000VSN','D2-00SABLE','C-00SABLE','C2-00SABLE','J-0000020']) {
    const player=await browser.newContext();
    const desk=await player.newPage();
    await desk.goto(server.url+'?night='+night);
    for(let i=0;i<5;i++) {
      if(i===4) {
        await desk.locator('.nc-margin summary').click();
        await desk.locator('.nc-margin textarea').fill('Last slip · pencil record ±1 ms');
      }
      await desk.locator('.reading > summary').first().click();
      await desk.locator('.order').nth(i%3).click();
      await desk.locator('#sign').click();
    }
    const pending=desk.waitForEvent('download');
    await desk.getByRole('button',{name:'Save handover'}).click();
    const file=join(root,night+'.html');
    await (await pending).saveAs(file);
    await player.close();
    const ctx=await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:320,height:720}});
    const page=await ctx.newPage();
    await page.goto(pathToFileURL(file).href);
    assert.equal(await page.locator('header tbody tr').count(),5);
    assert.equal(await page.locator('header tbody td').count(),10);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=320));
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('a[download]').first().isVisible(),false);
    for (const paper of ['A4','Letter']) {
      const path=join(root,night+'-'+paper+'.pdf');
      await page.pdf({format:paper,path,margin:{top:'14mm',bottom:'14mm',left:'14mm',right:'14mm'},printBackground:true});
      assert.match((await readFile(path)).subarray(0,8).toString(),/^%PDF-/);
    }
    await ctx.close();
  }
  console.log('PASS five offline handover covers, ten decision cells per night, 320px layout and ten browser prints.');
} finally {await browser.close();await server.close();if(!keep) await rm(root,{recursive:true,force:true});}
