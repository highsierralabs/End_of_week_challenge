import assert from 'node:assert/strict';
import {mkdtemp,readFile,rmdir,unlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
let browser;
const directory=await mkdtemp(join(tmpdir(),'night-clerk-samples-'));
const files=[];
const linkName='Download trace samples (CSV)';

async function download(page,control) {
  const pending=page.waitForEvent('download');
  await control.click();
  return await pending;
}

async function run(code) {
  const context=await browser.newContext({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
  const page=await context.newPage();
  await page.goto(site.url+'?night='+code);
  const live=[];
  for(let i=0;i<5;i++) {
    await page.waitForFunction(index=>document.querySelector('.docket .count')?.textContent===index+' / 5 signed',i);
    const recorder=page.locator('#recorder');
    await recorder.getByText('Read traces as text',{exact:true}).tap();
    const link=recorder.getByRole('link',{name:linkName});
    await link.waitFor();
    assert.equal(await page.getByRole('link',{name:linkName}).count(),1);
    assert.ok(await link.evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
    const file=await download(page,link);
    const raw=await readFile(await file.path());
    assert.ok(file.suggestedFilename().includes(code+'-'));
    live.push({name:file.suggestedFilename(),raw});
    if(i===0) {
      const rows=raw.toString().trimEnd().split('\n').slice(1).map(row=>row.split(','));
      const a=rows.filter(row=>row[0]==='A');
      const b=rows.filter(row=>row[0]==='B');
      const cursor=recorder.getByRole('slider');
      await cursor.press('Home');
      await cursor.press('ArrowRight');
      await recorder.getByText('Compare traces',{exact:true}).tap();
      await recorder.getByRole('button',{name:'Pin cursor'}).tap();
      await cursor.press('ArrowRight');
      const shown=parseFloat(await recorder.locator('.nc-rec-clock').textContent());
      const pin=parseFloat((await recorder.locator('.nc-rec-ref-time').textContent()).replace('Pin ',''));
      const interval=parseFloat((await recorder.locator('.nc-rec-interval').textContent()).replace('Interval ',''));
      const nativeDelta=Number(a[2][4])-Number(a[1][4]);
      // The paper keeps the original time; only the physical readout rounds it.
      const decimals=Math.max(0,Math.ceil(-Math.log10(Number(a[1][4])))+1);
      assert.equal(pin,Number(Number(a[1][4]).toFixed(decimals)));
      assert.equal(shown,Number(Number(a[2][4]).toFixed(decimals)));
      assert.equal(interval,Number(nativeDelta.toFixed(decimals)));
      assert.deepEqual(await recorder.locator('.nc-rec-reading span').allTextContents(),
        [a[2],b[2]].map(row=>Number(row[5]).toFixed(3)));
    }
    await page.locator('.order').first().tap();
    await page.locator('#sign').tap();
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  const report=await download(page,page.getByRole('button',{name:'Save handover'}));
  const path=join(directory,report.suggestedFilename());
  await report.saveAs(path);
  files.push(path);
  const offline=await browser.newContext({javaScriptEnabled:false,offline:true});
  const paper=await offline.newPage();
  const remote=[];
  paper.on('request',r=>{if(/^https?:/.test(r.url())) remote.push(r.url());});
  await paper.goto(pathToFileURL(path).href);
  assert.equal(await paper.locator('script').count(),0);
  const links=paper.getByRole('link',{name:linkName});
  assert.equal(await links.count(),5);
  for(const [i,expected] of live.entries()) {
    const file=await download(paper,links.nth(i));
    assert.equal(file.suggestedFilename(),expected.name);
    assert.deepEqual(await readFile(await file.path()),expected.raw);
  }
  assert.deepEqual(remote,[]);
  await offline.close();
  console.log(code,'five byte-identical recordings, pinned readout verified; handover', (await readFile(path)).length,'bytes; CSV payloads',live.reduce((n,f)=>n+f.raw.length,0),'bytes');
  if(code==='0000VSN') {
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    const totals=await page.evaluate(async()=>{
      const cache=await caches.open((await caches.keys()).find(key=>key.startsWith('night-clerk:')));
      const keys=await cache.keys();
      const lengths=await Promise.all(keys.map(async key=>(await (await cache.match(key)).arrayBuffer()).byteLength));
      return {files:keys.length,bodyBytes:lengths.reduce((n,size)=>n+size,0)};
    });
    assert.ok(totals.files>0 && totals.bodyBytes>0);
    console.log('Prepared station cache',JSON.stringify(totals));
  }
  await context.close();
}

try {
  browser=await chromium.launch();
  for(const code of ['0000VSN','C-00SABLE','C2-00SABLE']) await run(code);
} finally {
  await browser?.close();
  await site.close();
  for(const path of files) await unlink(path);
  await rmdir(directory);
}
