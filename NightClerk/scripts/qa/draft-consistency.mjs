import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve(),browser=await chromium.launch();
const saved=p=>p.getByText('Saved on this device',{exact:true}).waitFor();
const paper=p=>p.locator('.reading[data-id=clock] > summary');
const editor=p=>p.getByLabel('Reason for this call');
async function transferPanel(p) {
  await p.locator('#shelf').click();
  await p.getByText('Move your shift to another device',{exact:true}).click();
}
async function download(p,button) {
  const [file]=await Promise.all([p.waitForEvent('download'),p.getByRole('button',{name:button,exact:true}).click()]);
  return JSON.parse(await readFile(await file.path(),'utf8'));
}
async function openMargin(p) {
  if(!await editor(p).isVisible()) await p.locator('.nc-margin > summary').click();
}
async function queuedTyping() {
  const context=await browser.newContext();
  try {
    const p=await context.newPage(),guard=await context.newPage();
    await p.goto(site.url);await saved(p);await openMargin(p);
    await guard.goto(site.url+'desk/station-mark.svg');
    const lock='sable-ridge.night-clerk.seal.0000VSN';
    await guard.evaluate(lock=>new Promise(held=>navigator.locks.request(lock,
      ()=>new Promise(release=>{window.releaseFirst=release;held();}))),lock);
    await editor(p).fill('First');
    await guard.evaluate(lock=>{
      window.between=new Promise(held=>navigator.locks.request(lock,
        ()=>new Promise(release=>{window.releaseSecond=release;held();})));
    },lock);
    await editor(p).fill('First revised');
    await guard.evaluate(()=>{window.releaseFirst();return window.between;});
    await p.reload({waitUntil:'commit'});await p.locator('.status-id').waitFor();
    await guard.evaluate(()=>window.releaseSecond());
    await saved(p);
    assert.equal(await editor(p).inputValue(),'First revised');
  } finally {await context.close();}
}
async function archivedRecovery(checkImport) {
  const context=await browser.newContext();
  try {
    const p=await context.newPage();
    const first='0000VSN';
    async function select(code) {
      await p.locator('#shelf').click();
      await p.locator('[data-night="'+code+'"]').click();
      await p.locator('dialog').waitFor({state:'hidden'});
    }
    await p.goto(site.url);await saved(p);
    await p.locator('#shelf').click();await p.locator('[data-posting=comparison]').click();
    await p.locator('dialog').waitFor({state:'hidden'});await saved(p);
    const other=new URL(p.url()).searchParams.get('night');
    await select(first);await saved(p);
    await openMargin(p);await editor(p).fill('Draft before quota');await saved(p);
    await transferPanel(p);const older=await download(p,'Save shift file');await p.locator('dialog .close').click();
    await p.evaluate(()=>{
      let lo=0,hi=10*1024*1024;
      while(lo<hi) {
        const mid=Math.ceil((lo+hi)/2);
        try {localStorage.setItem('qa.review.filler','x'.repeat(mid));lo=mid;}
        catch(error) {if(error.name!=='QuotaExceededError') throw error;hi=mid-1;}
      }
    });
    const revised='Keep the revised pencil entry for the next shift. '.repeat(5);
    await editor(p).fill(revised);await p.getByText('This visit only',{exact:true}).waitFor();
    await select(other);await saved(p);await p.reload();await saved(p);
    await transferPanel(p);
    const copy=await download(p,'Save private logbook');
    assert.equal(copy.shifts.find(s=>s.night===first).margins[0].note,revised);
    if(checkImport) {
      await p.getByLabel('Choose a shift file').setInputFiles({name:'earlier.shift.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(older))});
      await p.getByRole('button',{name:'Open this shift'}).click();
      await p.getByText(/different history or later progress/).waitFor();
      assert.equal(new URL(p.url()).searchParams.get('night'),other);
    }
    await p.locator('dialog .close').click();
    await p.evaluate(()=>localStorage.removeItem('qa.review.filler'));
    await select(first);
    assert.equal(await editor(p).inputValue(),revised);
    await p.locator('.order').first().click();await p.locator('#sign').click();
    await p.locator('[data-review="0"]').click();
    assert.equal(await p.locator('.nc-margin-quote').textContent(),revised);
    await p.reload();await p.locator('[data-review="0"]').click();
    assert.equal(await p.locator('.nc-margin-quote').textContent(),revised);
  } finally {await context.close();}
}
try {
  const context=await browser.newContext();
  const a=await context.newPage(),b=await context.newPage();
  await a.goto(site.url);await saved(a);
  await a.locator('#shelf').click();await a.locator('[data-posting=comparison]').click();
  await a.locator('dialog').waitFor({state:'hidden'});await saved(a);
  const code=new URL(a.url()).searchParams.get('night');
  const disk=()=>a.evaluate(code=>JSON.parse(localStorage.getItem('sable-ridge.night-clerk.shelf.v1.'+code)).shift,code);
  await b.goto(a.url());await saved(b);
  await openMargin(b);await editor(b).fill('Confirm clocks before dawn');await saved(b);
  await paper(b).click();await b.locator('.nc-margin-options input[value=clock]').check();await saved(b);
  const shared=(await disk()).margins[0];
  assert.deepEqual(shared,{note:'Confirm clocks before dawn',cited:['clock']});

  await transferPanel(a);
  const book=await download(a,'Save private logbook');
  assert.equal(book.shifts.length,2);
  assert.deepEqual(book.shifts.find(s=>s.night===code).margins[0],shared);
  await a.locator('dialog .close').click();
  await paper(a).click();await a.waitForFunction(()=>document.querySelector('.reading[data-id=clock]').dataset.seen==='true');await saved(a);
  await openMargin(a);
  assert.equal(await editor(a).inputValue(),shared.note);
  assert.equal(await a.locator('.nc-margin-count').textContent(),(280-shared.note.length)+' characters left');
  assert.equal(await a.locator('.nc-margin-options input[value=clock]').isChecked(),true);
  await editor(a).fill(shared.note+'; confirm the return');await saved(a);
  const amended=(await disk()).margins[0].note;
  assert.equal(amended,'Confirm clocks before dawn; confirm the return');

  // A second editor started from the old note. Its independent replacement
  // must leave the newly saved text intact and display the accepted result.
  await editor(b).fill('Independent replacement');await saved(b);
  await b.waitForFunction(()=>document.querySelector('#announcer').textContent.includes('Another desk'));
  assert.equal(await editor(b).inputValue(),amended);
  assert.equal((await disk()).margins[0].note,amended);

  // Suspend the guard while an older tab reloads immediately after typing.
  // This makes the journal recovery path deterministic.
  const stale=await context.newPage();
  await stale.goto(a.url());await saved(stale);
  await editor(b).fill('Confirmed by the other desk');await saved(b);
  await a.evaluate(code=>new Promise(held=>navigator.locks.request('sable-ridge.night-clerk.seal.'+code,
    ()=>new Promise(release=>{window.releaseReviewGuard=release;held();}))),code);
  await Promise.all([stale.waitForEvent('domcontentloaded'),stale.evaluate(()=>{
    const text=document.querySelector('textarea');
    text.value='Separate pending replacement';
    text.dispatchEvent(new Event('input',{bubbles:true}));
    location.reload();
  })]);
  await a.evaluate(()=>window.releaseReviewGuard());
  await saved(stale);
  assert.equal(await editor(stale).inputValue(),'Confirmed by the other desk');
  assert.equal((await disk()).margins[0].note,'Confirmed by the other desk');
  await stale.close();
  await a.reload();await saved(a);

  // Keep one private draft in A while B can continue writing the shared shelf.
  await a.evaluate(()=>{
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value) {
      if(this===localStorage) throw new DOMException('Full','QuotaExceededError');
      return write.call(this,key,value);
    };
  });
  await editor(a).fill('Private branch');await a.getByText('This visit only',{exact:true}).waitFor();
  await transferPanel(a);
  const privateBook=await download(a,'Save private logbook');
  assert.equal(privateBook.shifts[0].margins[0].note,'Private branch');
  await editor(b).fill('Shared branch');await saved(b);
  assert.equal((await disk()).margins[0].note,'Shared branch');
  const downloads=[];a.on('download',file=>downloads.push(file));
  await a.getByRole('button',{name:'Save private logbook'}).click();
  await a.getByText(/different histories/).waitFor();
  assert.equal(downloads.length,0);
  assert.equal((await download(a,'Save shift file')).margins[0].note,'Private branch');
  assert.equal((await disk()).margins[0].note,'Shared branch');
  await archivedRecovery(false);
  await archivedRecovery(true);
  await queuedTyping();
  console.log('PASS stale-tab logbook, synchronized controls, competing notes across immediate reload, private quota export, divergent-branch refusal, archived recovery and stale transfer under real quota.');
} finally {await browser.close();await site.close();}
