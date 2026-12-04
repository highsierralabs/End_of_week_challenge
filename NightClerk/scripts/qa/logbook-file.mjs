import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {blankShift,SAVE_KEY} from '../../src/core.js';
import {codeOf} from '../../src/roster/identity.js';
import {readTransferFile} from '../../src/transfer/logbook.js';
import {transferText} from '../../src/transfer/file.js';

const site=await serve(),browser=await chromium.launch();
const prefix='sable-ridge.night-clerk.shelf.v1.',editions=['duty','extended','comparison','relief','changeover'];
const dataset=Array.from({length:12},(_,i)=>{
  const s=blankShift(i<5?1049:1049+i,editions[i%5]);
  s.calls=Array(i%6).fill(['file','watch','wake'][i%3]);
  s.margins=s.opened.map((_,j)=>{
    if(j>s.calls.length)return {note:'',cited:[]};
    s.opened[j]=['clock'];
    return {note:'夜🌘'.repeat(92)+' '+String(i).padStart(2,'0')+j,cited:['clock']};
  });
  return s;
});
const file=(data,name='night-clerk-private-logbook.json')=>({name,mimeType:'application/json',buffer:Buffer.from(data)});
const choose=p=>p.getByLabel('Choose a shift file');
const open=p=>p.getByRole('button',{name:'Open this shift'});
const book=p=>p.getByRole('button',{name:'Save private logbook'});
const stored=p=>p.evaluate(()=>JSON.stringify(Object.fromEntries(Object.entries(localStorage).sort())));
const journal=p=>p.evaluate(()=>JSON.stringify(Object.entries(sessionStorage).sort()));
async function panel(p) {
  await p.getByRole('button',{name:'Logbook',exact:true}).click();
  await p.getByText('Move your shift to another device',{exact:true}).click();
}
async function fetchBook(p) {
  const pending=p.waitForEvent('download');
  await book(p).click();
  const saved=await pending;
  assert.equal(saved.suggestedFilename(),'night-clerk-private-logbook.json');
  return readFile(await saved.path());
}
async function selectNight(p,shift) {
  await p.locator('.transfer-nights input[value="'+codeOf(shift)+'"]').check();
  await open(p).click();
}
async function preview(p,payload) {
  await choose(p).setInputFiles(payload);
  await p.locator('.transfer-nights').waitFor();
}
async function seedDesk(p) {
  await p.goto(site.url+'?night='+codeOf(dataset[0]));
  await p.evaluate(({src,active,prefix})=>{
    localStorage.clear();sessionStorage.clear();
    for(const [i,{night,shift}] of src.entries()) {
      localStorage.setItem(prefix+night,JSON.stringify({shift,updated:new Date(Date.UTC(2025,0,20)-i*1000).toISOString()}));
    }
    localStorage.setItem(active,JSON.stringify(src[0].shift));
  },{src:dataset.map(shift=>({night:codeOf(shift),shift})),active:SAVE_KEY,prefix});
  await p.reload();
  await p.locator('.nc-margin-text').waitFor();
}

async function origin() {
  const context=await browser.newContext();
  try {
    const p=await context.newPage();
    await seedDesk(p);
    // Emulate quota after the shelf has been installed. The new draft exists
    // in the active tab while its old persistent record remains on disk.
    await p.evaluate(()=>{
      const original=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v) {
        if(this===localStorage) throw new DOMException('Full','QuotaExceededError');
        return original.call(this,k,v);
      };
    });
    const fresh='Ω🌘'.repeat(93)+'Z';
    assert.equal(fresh.length,280);
    await p.getByLabel('Reason for this call').fill(fresh);
    await p.waitForFunction(()=>!document.querySelector('#save-state')?.textContent.includes('Saving'));
    await panel(p);
    const before=await stored(p),pending=await journal(p),bytes=await fetchBook(p);
    assert.equal(await stored(p),before);
    assert.equal(await journal(p),pending);
    assert.notEqual(JSON.parse(JSON.parse(before)[prefix+codeOf(dataset[0])]).shift.margins[0].note,fresh);
    const expected=structuredClone(dataset);expected[0].margins[0].note=fresh;
    assert.deepEqual(readTransferFile(bytes.toString()).shifts,expected);
    return {payload:file(bytes),expected};
  } finally {await context.close();}
}

async function destination({payload,expected}) {
  const context=await browser.newContext({viewport:{width:320,height:640},hasTouch:true,isMobile:true});
  try {
    const p=await context.newPage();
    await p.goto(site.url+'?night='+codeOf(expected[0]));
    await panel(p);
    assert.equal(await book(p).isVisible(),false);
    await p.getByRole('button',{name:'Keep station offline'}).click();
    await p.getByText('Station saved for offline visits in this browser.').waitFor();
    await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await p.reload();
    for(const [i,s] of expected.entries()) {
      await panel(p);
      const before=await stored(p),pending=await journal(p);
      await preview(p,payload);
      assert.ok(await open(p).isDisabled());
      const options=await p.locator('.transfer-nights label').allTextContents();
      assert.deepEqual(options,expected.map(record=>codeOf(record)+' · '+record.calls.length+' of 5 signed'));
      assert.equal(await p.locator('.transfer-nights input:checked').count(),0);
      assert.equal(await stored(p),before);
      assert.equal(await journal(p),pending);
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.querySelector('dialog').scrollWidth<=innerWidth));
      if(i===0) {
        await p.locator('.transfer-nights input').last().check();
        await p.getByRole('button',{name:'Cancel',exact:true}).click();
        assert.equal(await stored(p),before);
        assert.equal(await journal(p),pending);
        assert.equal(await p.locator('.transfer-nights input').count(),0);
        const malformed=JSON.parse(payload.buffer.toString());
        malformed.shifts[4]=malformed.shifts[0];
        await choose(p).setInputFiles(file(JSON.stringify(malformed)));
        await p.getByText(/2 to 12 distinct nights/).waitFor();
        assert.ok(!await open(p).isVisible());
        assert.equal(await stored(p),before);
        assert.equal(await journal(p),pending);
        await preview(p,payload);
      }
      await selectNight(p,s);
      await p.locator('dialog').waitFor({state:'hidden'});
      const disk=JSON.parse(await stored(p));
      assert.deepEqual(JSON.parse(disk[SAVE_KEY]),s);
      assert.equal(Object.keys(disk).filter(k=>k.startsWith(prefix)).length,i+1);
      for(const prior of expected.slice(0,i+1)) assert.deepEqual(JSON.parse(disk[prefix+codeOf(prior)]).shift,prior);
    }
    // A compatible file can extend the selected night's frozen prefix. A
    // subsequent local signature makes the old file stale.
    const target=expected[1];
    await panel(p);
    const extension=JSON.parse(payload.buffer.toString());
    extension.shifts[1].calls.push('file');
    await preview(p,file(JSON.stringify(extension)));
    await selectNight(p,target);
    await p.locator('.docket .count').filter({hasText:'2 / 5 signed'}).waitFor();
    await p.locator('.order').first().click();await p.locator('#sign').click();
    await p.locator('.docket .count').filter({hasText:'3 / 5 signed'}).waitFor();
    await panel(p);
    const before=await stored(p);
    for(const disagree of [false,true]) {
      const copy=JSON.parse(payload.buffer.toString());
      if(disagree) {copy.shifts[1].calls=['wake','watch','file'];}
      await preview(p,file(JSON.stringify(copy)));
      await selectNight(p,target);
      await p.getByText(/different history or later progress/).waitFor();
      assert.equal(await stored(p),before);
    }
  } finally {await context.close();}
}

async function blocked() {
  const context=await browser.newContext();
  await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Blocked','SecurityError');}}));
  try {
    const p=await context.newPage();const s=dataset[1];
    await p.goto(site.url+'?night='+codeOf(dataset[0]));
    await p.locator('details.nc-margin > summary').click();
    await p.getByLabel('Reason for this call').fill('Available only in this tab.');
    await panel(p);
    assert.equal(await book(p).isVisible(),false);
    await choose(p).setInputFiles(file(transferText(s),'legacy.shift.json'));
    await open(p).click();
    await p.locator('dialog').waitFor({state:'hidden'});
    await panel(p);
    const saved=readTransferFile((await fetchBook(p)).toString()).shifts;
    assert.deepEqual(saved[0],s);
    assert.equal(saved[1].margins[0].note,'Available only in this tab.');
    assert.equal(saved.length,2);
  } finally {await context.close();}
}
try {
  await destination(await origin());
  await blocked();
  console.log('PASS twelve individual offline restores at 320 px, all five editions, private 280-unit Unicode notes, quota and blocked-storage drafts, unchanged preview/cancel, invalid collection, conflicts and later seals.');
} finally {await browser.close();await site.close();}
