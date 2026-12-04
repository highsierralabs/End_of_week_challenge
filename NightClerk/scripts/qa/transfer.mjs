import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {parseTransfer} from '../../src/transfer/file.js';

const site=await serve();
let browser;
const code='C2-00SABLE', oldCode='0000VSN';
const signedNote='A private sealed observation.';
const draftNote='Private draft: check the second return.';
const pencil=p=>p.getByRole('textbox',{name:'Reason for this call'});
const choose=p=>p.getByLabel('Choose a shift file');
const open=p=>p.getByRole('button',{name:'Open this shift'});

async function at(page,count) {
  if(count===5) await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  else await page.waitForFunction(n=>document.querySelector('.docket .count')?.textContent===n+' / 5 signed',count);
}
async function sign(page,choice) {
  await page.getByRole('radio',{name:choice,exact:true}).check();
  await page.locator('#sign').click();
}
async function transferPanel(p) {
  await p.getByRole('button',{name:'Logbook',exact:true}).click();
  await p.getByText('Move your shift to another device',{exact:true}).click();
}
async function exported(p) {
  const wait=p.waitForEvent('download');
  await p.getByRole('button',{name:'Save shift file'}).click();
  const download=await wait;
  return {name:download.suggestedFilename(),mimeType:'application/json',buffer:await readFile(await download.path())};
}
async function select(p,file) {
  await choose(p).setInputFiles(file);
  await open(p).waitFor();
}
async function preview(p,file) {
  await transferPanel(p);
  await select(p,file);
}
async function writeNote(page,text,id) {
  await page.locator('.reading[data-id="'+id+'"] > summary').click();
  await page.locator('.nc-margin > summary').click();
  await pencil(page).fill(text);
  await page.locator('.nc-margin input[value="'+id+'"]').check();
}

try {
  browser=await chromium.launch();
  const phone=await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
  await phone.goto(site.url+'?night='+code);
  await writeNote(phone,signedNote,'clock');
  await sign(phone,'Dawn watchlist');
  await at(phone,1);
  await writeNote(phone,draftNote,'health');
  await transferPanel(phone);
  const file=await exported(phone);
  const incoming=parseTransfer(file.buffer.toString());
  assert.deepEqual(incoming.calls,['watch']);
  assert.equal(incoming.margins[0].note,signedNote);
  assert.equal(incoming.margins[1].note,draftNote);
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  const dest=await browser.newContext();
  const stale=await dest.newPage();
  await stale.goto(site.url+'?night='+code);
  await at(stale,0);
  const desktop=await dest.newPage();
  await desktop.goto(site.url+'?night='+oldCode);
  await sign(desktop,'File event');
  await at(desktop,1);
  await transferPanel(desktop);
  const prior=await exported(desktop);
  await desktop.waitForLoadState('networkidle');
  const requests=[];
  const observe=r=>requests.push(r.url());
  desktop.on('request',observe);
  for(const [buffer,error] of [[Buffer.from('{"bad":1}'),/saved from the logbook/],[Buffer.alloc(17000),/16 KiB/]]) {
    await choose(desktop).setInputFiles({...file,buffer});
    await desktop.getByText(error).waitFor();
    assert.equal(await open(desktop).isVisible(),false);
  }
  await select(desktop,file);
  assert.match(await desktop.locator('.transfer-preview').textContent(),/C2-00SABLE · 1 of 5 signed/);
  await desktop.getByRole('button',{name:'Cancel',exact:true}).click();
  assert.equal(await open(desktop).isVisible(),false);
  assert.equal(new URL(desktop.url()).searchParams.get('night'),oldCode);
  await select(desktop,file);
  assert.deepEqual(requests,[]);
  desktop.off('request',observe);
  await open(desktop).click();
  await desktop.waitForURL('**/?night='+code);
  await at(desktop,1);
  assert.equal(await pencil(desktop).inputValue(),draftNote);
  await desktop.reload();
  await at(desktop,1);
  assert.equal(await pencil(desktop).inputValue(),draftNote);
  assert.ok(await desktop.locator('.nc-margin input[value=health]').isChecked());
  await desktop.getByRole('button',{name:'Review event 01'}).click();
  assert.equal(await desktop.locator('dialog .nc-margin-quote').textContent(),signedNote);
  assert.match(await desktop.locator('dialog .nc-margin-cites').textContent(),/Clock|Range|clock|meter|tim/i);
  await desktop.getByRole('button',{name:'Close',exact:true}).click();
  await sign(stale,'Wake scientist');
  await at(stale,1);
  assert.equal(await pencil(stale).inputValue(),draftNote);
  await preview(desktop,file);
  await open(desktop).click();
  await desktop.getByRole('dialog').waitFor({state:'hidden'});
  await transferPanel(desktop);
  assert.deepEqual((await exported(desktop)).buffer,file.buffer);
  await desktop.getByRole('button',{name:'Get a link to this night'}).click();
  assert.equal(await desktop.locator('#night-url').inputValue(),site.url+'?night='+code);
  await desktop.locator('[data-night="'+oldCode+'"]').click();
  await at(desktop,1);
  await transferPanel(desktop);
  assert.deepEqual((await exported(desktop)).buffer,prior.buffer);

  // A sibling signs after preview. Confirmation must re-read the destination
  // under the same guard used to sign instead of trusting the earlier preview.
  await select(desktop,file);
  await sign(stale,'File event');
  await at(stale,2);
  await open(desktop).click();
  await desktop.getByText(/different history or later progress/).waitFor();
  assert.equal(new URL(desktop.url()).searchParams.get('night'),oldCode);
  await desktop.locator('[data-night="'+code+'"]').click();
  await at(desktop,2);
  for(let i=2;i<5;i++) {await sign(desktop,'File event');await at(desktop,i+1);}
  await transferPanel(desktop);
  const completed=await exported(desktop);
  assert.equal(parseTransfer(completed.buffer.toString()).calls.length,5);

  const privateContext=await browser.newContext();
  await privateContext.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw Error('Storage unavailable');}}));
  const privatePage=await privateContext.newPage();
  await privatePage.goto(site.url);
  await preview(privatePage,file);
  await open(privatePage).click();
  await at(privatePage,1);
  await privatePage.getByText('This visit only',{exact:true}).waitFor();
  assert.equal(await pencil(privatePage).inputValue(),draftNote);
  await preview(privatePage,completed);
  await open(privatePage).click();
  await at(privatePage,5);
  await privatePage.getByText('This visit only',{exact:true}).waitFor();
  console.log('PASS independent 320px touch and desktop contexts, local file download/preview/open, private signed and draft notes, cancel/retry, malformed/oversize, idempotence, seed-only link, prior shift shelf, actual stale-tab signature and preview race, reload and blocked-storage dawn.');
} finally {await browser?.close();await site.close();}
