import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';
import {drawSlips} from '../../src/roster/dispatch.js';
import {identify} from '../../src/roster/identity.js';
import {sampleCsv} from '../../src/samples/csv.js';

const site=await serve(),browser=await chromium.launch();
const axe=createRequire(import.meta.url).resolve('axe-core/axe.min.js');
async function audit(page,label) {
  await page.addScriptTag({path:axe});
  const violations=await page.evaluate(async()=>{
    const run=await window.axe.run();
    return run.violations.map(v=>[v.id,v.nodes.map(node=>node.target)]);
  });
  assert.deepEqual(violations,[],label);
}
async function tabTo(page,selector) {
  for(let i=0;i<170;i++) {
    if(await page.evaluate(s=>document.activeElement.matches(s),selector)) return;
    await page.keyboard.press('Tab');
  }
  throw Error('Could not reach '+selector+' by Tab');
}
async function jump(page,href) {
  await tabTo(page,'a[href="'+href+'"]');await page.keyboard.press('Enter');
  await page.waitForFunction(id=>document.activeElement.id===id,href.slice(1),{timeout:2500});
  assert.ok(await page.locator(href).evaluate(el=>el.matches(':focus-visible') && getComputedStyle(el).outlineStyle!=='none'));
}
async function checkPlotPixels(page) {
  for(const svg of (await page.locator('article').first().locator('figure svg').all())) {
    const png=await svg.screenshot();
    const counts=await page.evaluate(async encoded=>{
      const im=new Image();im.src='data:image/png;base64,'+encoded;await im.decode();
      const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(im,0,0);
      const data=ctx.getImageData(0,0,im.width,im.height).data;
      let white=0,black=0;
      for(let i=0;i<data.length;i+=4) {
        if(Math.max(data[i],data[i+1],data[i+2])<12) black++;
        if(Math.min(data[i],data[i+1],data[i+2])>243) white++;
      }
      return {white,black,pixels:im.width*im.height,dark:matchMedia('(prefers-color-scheme:dark)').matches};
    },png.toString('base64'));
    assert.ok((counts.dark?counts.black:counts.white)>counts.pixels/2);
    assert.ok((counts.dark?counts.white:counts.black)>=40);
  }
}

async function visit(code,colorScheme,checkSigned) {
  const ctx=await browser.newContext({viewport:{width:320,height:640},forcedColors:'active',colorScheme,reducedMotion:'reduce'});
  try {
    await ctx.addInitScript(()=>{
      window.storageCalls=[];
      for(const method of ['getItem','setItem','removeItem','clear','key']) {
        const original=Storage.prototype[method];
        Storage.prototype[method]=function(...args){window.storageCalls.push(method);return original.apply(this,args);};
      }
    });
    const reader=await ctx.newPage(),requests=[];
    reader.on('request',r=>requests.push(r.url()));
    const slips=drawSlips(identify(code));
    await reader.goto(site.url+'reader.html?night='+code);
    await reader.locator('article').last().waitFor();
    assert.equal(await reader.getByRole('heading',{level:1}).textContent(),'Second-reader worksheet');
    const index=reader.getByRole('navigation',{name:'Event index'});
    assert.equal(await index.getByRole('link').count(),6);
    assert.equal(await reader.getByRole('main').count(),1);
    assert.equal(await reader.getByRole('radio').count(),15);
    assert.equal(await reader.locator('input:checked').count(),0);
    assert.ok(await reader.evaluate(()=>document.documentElement.scrollWidth<=innerWidth &&
      matchMedia('(forced-colors:active)').matches && matchMedia('(prefers-reduced-motion:reduce)').matches));
    const issuedRequests=[...requests];
    assert.ok(issuedRequests.every(url=>new URL(url).origin===new URL(site.url).origin));
    const choices=['watch','file','wake','wake','watch'];
    for(const [i,slip] of slips.entries()) {
      const id='#event-'+String(i+1).padStart(2,'0');
      await jump(reader,id);
      const event=reader.getByRole('article',{name:slip.title,exact:true});
      assert.equal(await event.getByRole('heading',{level:2}).textContent(),slip.title);
      assert.equal(await event.getByRole('heading',{level:4}).count(),4);
      const chart=event.getByRole('img');
      for(const channel of slip.channels) assert.ok((await chart.getAttribute('aria-label')).includes(channel.label));
      assert.ok((await chart.getAttribute('aria-label')).includes(slip.durationMs+' milliseconds'));
      assert.equal(await event.locator('figcaption').textContent(),slip.traceNote);
      const firstTable=event.getByRole('table').first();
      for(let step=0;step<8;step++) {
        const box=await firstTable.boundingBox();
        if(box.y<610 && box.y+box.height>24) break;
        const before=await reader.evaluate(()=>scrollY);
        await reader.keyboard.press(box.y+box.height<24?'PageUp':'PageDown');
        await reader.waitForFunction(y=>scrollY!==y,before,{timeout:2500});
        // The native PageDown movement can continue across several animation
        // frames even with reduced motion. Wait before issuing another key.
        await reader.evaluate(()=>new Promise(resolve=>{
          let previous=scrollY,stable=0;
          function frame() {
            stable=scrollY===previous?stable+1:0;previous=scrollY;
            if(stable===3) resolve();else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }));
      }
      const tableBox=await firstTable.boundingBox();assert.ok(tableBox.y<610 && tableBox.y+tableBox.height>24);
      for(const table of await event.getByRole('table').all()) {
        const caption=await table.locator('caption').textContent();
        assert.ok(caption.trim() && (await table.ariaSnapshot()).includes('table "'));
        assert.ok(await table.getByRole('columnheader').count()>=2 && await table.getByRole('rowheader').count()>0);
      }
      if(i===0) {
        await tabTo(reader,id+' a[download]');
        const [file]=await Promise.all([reader.waitForEvent('download'),reader.keyboard.press('Enter')]);
        assert.equal(await readFile(await file.path(),'utf8'),sampleCsv(slip));
      }
      await tabTo(reader,id+' input[type=radio]');
      await reader.keyboard.press('Space');
      for(let n=0;n<['file','watch','wake'].indexOf(choices[i]);n++) await reader.keyboard.press('ArrowRight');
      assert.deepEqual(await reader.locator('input:checked').evaluateAll(radios=>radios.map(r=>r.value)),choices.slice(0,i+1));
      assert.equal(await reader.getByRole('textbox',{name:'Your receipt'}).count(),i===4?1:0);
      if(i===4) {
        await reader.keyboard.press('ArrowLeft');
        assert.equal(await reader.getByRole('textbox',{name:'Your receipt'}).inputValue(),code+' / WATCH FILE WAKE WAKE FILE');
        await reader.keyboard.press('ArrowRight');
      }
      await jump(reader,'#event-index');
    }
    await jump(reader,'#receipt');
    await tabTo(reader,'#receipt textarea');
    assert.equal(await reader.getByRole('textbox',{name:'Your receipt'}).inputValue(),code+' / WATCH FILE WAKE WAKE WATCH');
    await reader.keyboard.press('Control+a');
    assert.equal(await reader.locator('#receipt textarea').evaluate(t=>t.value.slice(t.selectionStart,t.selectionEnd)),code+' / WATCH FILE WAKE WAKE WATCH');
    assert.deepEqual(await reader.evaluate(()=>[window.storageCalls,localStorage.length,sessionStorage.length]),[[],0,0]);
    assert.deepEqual(requests,issuedRequests);
    assert.equal(new URL(reader.url()).search,'?night='+code);
    assert.ok(!await reader.getByRole('heading',{name:'Day crew review'}).count());
    await audit(reader,'public '+code+' '+colorScheme);
    await tabTo(reader,'#receipt a');
    assert.match(await reader.locator('#receipt a').textContent(),/opens in a new tab/);
    const [desk]=await Promise.all([reader.waitForEvent('popup'),reader.keyboard.press('Enter')]);
    await desk.locator('.docket .count').waitFor();
    assert.equal(new URL(desk.url()).search,'?night='+code);
    assert.equal(await desk.locator('.docket .count').textContent(),'0 / 5 signed');
    assert.equal(await desk.evaluate(()=>window.opener),null);
    assert.equal(await reader.getByRole('textbox',{name:'Your receipt'}).inputValue(),code+' / WATCH FILE WAKE WAKE WATCH');
    await checkPlotPixels(reader);
    if(checkSigned) {
      const note='Private note for the signed summary.';
      await tabTo(desk,'.reading[data-id=clock] > summary');await desk.keyboard.press('Enter');
      await tabTo(desk,'.nc-margin > summary');await desk.keyboard.press('Enter');
      await tabTo(desk,'textarea.nc-margin-text');await desk.keyboard.type(note);
      await tabTo(desk,'.nc-margin-options input[value=clock]');await desk.keyboard.press('Space');
      for(let i=0;i<5;i++) {
        await tabTo(desk,'input[name=call]');await desk.keyboard.press('Space');
        await tabTo(desk,'#sign');await desk.keyboard.press('Enter');
        await desk.waitForFunction(n=>n===5?!!document.querySelector('.handover'):
          document.querySelector('.docket .count')?.textContent===n+' / 5 signed',i+1);
      }
      await tabTo(desk,'#export');
      const [download]=await Promise.all([desk.waitForEvent('download'),desk.keyboard.press('Enter')]);
      const signed=await browser.newPage({viewport:{width:320,height:640},reducedMotion:'reduce'});
      try {
        await signed.setContent(await readFile(await download.path(),'utf8'));
        const reading=slips[0].checks.find(r=>r.id==='clock');
        assert.equal(await signed.getByRole('list',{name:'Cited readings'}).textContent(),reading.label+' · '+reading.value);
        assert.equal(await signed.locator('.nc-margin-quote').textContent(),note);
        await audit(signed,'downloaded signed summary');
      } finally {await signed.close();}
      const clean=await ctx.newPage();
      await clean.goto(site.url+'reader.html?night='+code);await clean.locator('article').last().waitFor();
      assert.equal(await clean.locator('input:checked').count(),0);
      assert.equal(await clean.getByText(note,{exact:true}).count(),0);
      assert.deepEqual(await clean.evaluate(()=>window.storageCalls),[]);
      await clean.close();
    }
    console.log('PASS '+code+' '+colorScheme+' forced palette, '+await reader.getByRole('table').count()+' accessible source tables, five keyboard calls and private receipt.');
  } finally {await ctx.close();}
}
async function linkStops(engine) {
  const extra=await engine.launch();
  try {
    const page=await extra.newPage({viewport:{width:320,height:640},forcedColors:'active',reducedMotion:'reduce'});
    await page.goto(site.url+'reader.html?night=J-0000020');
    await page.locator('article').last().waitFor();
    await jump(page,'#event-01');await tabTo(page,'#event-01 a[download]');
    const [file]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('Enter')]);
    assert.ok(file.suggestedFilename().endsWith('.csv'));
    await jump(page,'#event-index');await jump(page,'#receipt');await tabTo(page,'#receipt a');
    const [desk]=await Promise.all([page.waitForEvent('popup'),page.keyboard.press('Enter')]);
    await desk.locator('.docket .count').waitFor();
    assert.equal(new URL(desk.url()).search,'?night=J-0000020');
    console.log('PASS '+engine.name()+' native Tab and Enter through event, samples, index, receipt and duty-desk link.');
  } finally {await extra.close();}
}
try {
  for(const [i,prefix] of ['J-','','C-','D2-','C2-'].entries()) await visit(prefix+'0000020',i%2?'light':'dark',i===0);
  if(process.argv.includes('--keyboard-engines')) for(const engine of [firefox,webkit]) await linkStops(engine);
} finally {await browser.close();await site.close();}
