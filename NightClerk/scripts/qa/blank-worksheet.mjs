import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {drawSlips} from '../../src/roster/dispatch.js';
import {identify} from '../../src/roster/identity.js';
import {sampleCsv} from '../../src/samples/csv.js';

const site=await serve(),browser=await chromium.launch();
const dir=await mkdtemp(join(tmpdir(),'nc-second-reader-'));
const codes=['0000VSN','D2-0000VSN','C-0000VSN','C2-0000VSN','J-0000VSN'];
const calls=['watch','file','wake','watch','file'];

async function issue(code,alternate=false) {
  const context=await browser.newContext();
  const desk=await context.newPage();
  await desk.goto(site.url+'?night='+code);
  assert.equal(await desk.getByRole('button',{name:'Save blank worksheet'}).count(),0);
  for(let i=0;i<5;i++) {
    if(!alternate && i===0) {
      await desk.locator('.reading[data-id=clock] > summary').click();
      await desk.locator('details.nc-margin > summary').click();
      await desk.getByLabel('Reason for this call').fill('Private test note 71BH — never put on the reader’s copy.');
      await desk.locator('.nc-margin input[type=checkbox]').check();
    }
    await desk.locator('.order').nth(alternate?0:2).click();
    await desk.locator('#sign').click();
  }
  await desk.getByText('Compare two desks',{exact:true}).click();
  const pending=desk.waitForEvent('download');
  await desk.getByRole('button',{name:'Save blank worksheet'}).click();
  const file=join(dir,code+(alternate?'-other':'')+'.html');
  const download=await pending;
  assert.equal(download.suggestedFilename(),'sable-ridge-'+code.toLowerCase()+'-blank-worksheet.html');
  await download.saveAs(file);
  return {context,desk,file};
}

async function inspectDownloaded(file,code,slips,author) {
  const context=await browser.newContext({offline:true,viewport:{width:320,height:700},hasTouch:true,isMobile:true});
  const reader=await context.newPage(),requests=[],errors=[];
  reader.on('request',r=>requests.push(r.url()));
  reader.on('pageerror',error=>errors.push(error.message));
  const url=pathToFileURL(file).href;
  try {
    await reader.goto(url);
    assert.equal(await reader.locator('input:checked').count(),0);
    assert.equal(await reader.getByRole('radio').count(),15);
    assert.equal(await reader.locator('article .paper').count(),20);
    assert.equal(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    for(const [i,s] of slips.entries()) {
      const article=reader.locator('article').nth(i);
      assert.equal(await article.getByRole('heading',{level:2}).textContent(),s.title);
      assert.equal(await article.locator('header > p').last().textContent(),s.entry);
      assert.equal(await article.locator('svg polyline').count(),2);
      assert.equal(await article.locator('.peaks li').count(),2);
      const csv=await article.locator('a[download]').getAttribute('href');
      assert.equal(decodeURIComponent(csv.split(',').slice(1).join(',')),sampleCsv(s));
      for(const [j,reading] of s.checks.entries()) {
        const paper=article.locator('.paper').nth(j);
        assert.equal(await paper.locator('h4').textContent(),reading.label);
        assert.equal(await paper.locator('.instrument').textContent(),reading.instrument);
        assert.equal(await paper.locator('strong').first().textContent(),reading.value);
        assert.ok(await paper.locator('table').count()>=1);
        if(reading.exhibit) {
          assert.deepEqual(await paper.locator('table').first().locator('tbody tr').evaluateAll(rows=>rows.map(row=>[...row.cells].map(c=>c.textContent))),
            reading.exhibit.rows.map(row=>row.map(String)));
        }
      }
      const radio=article.locator('input[value="'+calls[i]+'"]');
      if(i===0) await radio.press('Space');else await radio.tap();
      assert.equal(await reader.locator('input:checked').count(),i+1);
      assert.equal(await reader.locator('#receipt textarea').isVisible(),i===4);
      if(i<4) assert.equal(await reader.locator('#receipt textarea').inputValue(),'');
    }
    const expected=code+' / WATCH FILE WAKE WATCH FILE';
    assert.equal(await reader.getByLabel('Your receipt').inputValue(),expected);
    await reader.locator('article').nth(2).locator('input[value="file"]').tap();
    const edited=await reader.getByLabel('Your receipt').inputValue();
    assert.equal(edited,code+' / WATCH FILE FILE WATCH FILE');
    await author.getByRole('textbox',{name:'Other desk’s receipt'}).fill(edited);
    await author.getByRole('button',{name:'Compare calls'}).click();
    await author.getByText('0 of 5 calls match.').waitFor();
    assert.equal(await reader.evaluate(()=>localStorage.length),0);
    assert.deepEqual(requests,[url]);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

async function printed(file) {
  const context=await browser.newContext({offline:true,javaScriptEnabled:false,viewport:{width:320,height:700}});
  try {
    const page=await context.newPage(),requests=[];
    page.on('request',r=>requests.push(r.url()));
    const url=pathToFileURL(file).href;
    await page.goto(url);
    assert.equal(await page.locator('article table:visible').count()>=20,true);
    assert.equal(await page.locator('input:checked').count(),0);
    assert.equal(await page.locator('.pencil-copy:visible').count(),0);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.signing-paper .pencil-copy:visible').count(),5);
    const box=await page.locator('.print-box').first().boundingBox();
    assert.ok(box.width>=13 && box.height>=13);
    const seals=await page.locator('.signing-paper').evaluateAll(groups=>groups.map(group=>({
        id:group.querySelector('.print-id')?.textContent, paper:group.querySelector('.paper')!==null,
        keep:getComputedStyle(group).breakInside
      })));
    assert.equal(seals.length,5);
    assert.ok(seals.every(s=>s.paper && s.keep==='avoid' && /[0-9A-Z]{7} · \d\d:\d\d local/.test(s.id)));
    assert.equal(await page.locator('.print-box:visible').count(),15);
    assert.equal(await page.locator('.paper-receipt:visible').count(),1);
    assert.ok(await page.locator('.cover-receipt').isVisible());
    assert.equal(await page.locator('a[download]:visible').count(),0);
    for(const format of ['A4','Letter']) assert.ok((await page.pdf({format})).length>30000);
    assert.deepEqual(requests,[url]);
  } finally {await context.close();}
}

try {
  for(const code of codes) {
    const state=await issue(code);
    try {
      const file=await readFile(state.file,'utf8');
      assert.doesNotMatch(file,/Private test note|Read before signing|Unread at signing|WAKE WAKE WAKE WAKE WAKE/);
      if(code===codes[0]) {
        const other=await issue(code,true);
        try {assert.equal(await readFile(other.file,'utf8'),file);}
        finally {await other.context.close();}
      }
      await inspectDownloaded(state.file,code,drawSlips(identify(code)),state.desk);
      await printed(state.file);
    } finally {await state.context.close();}
  }
  console.log('PASS five real edition downloads, 25 events and 100 source papers, full native CSV, two authors with byte-identical output, blank print in A4/Letter, independent receipt round-trip and local-document-only requests.');
} finally {await browser.close();await site.close();await rm(dir,{recursive:true,force:true});}
