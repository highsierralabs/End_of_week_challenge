import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {nightCode,ORDERS,SAVE_KEY} from '../../src/core.js';
import {drawSlips} from '../../src/roster/dispatch.js';
import {practiceFor,practiceFragment} from '../../src/desk/practice.js';

const site=await serve(),browser=await chromium.launch();
const context=await browser.newContext({viewport:{width:320,height:710},hasTouch:true,isMobile:true});
const page=await context.newPage();
const night={seed:14,edition:'relief'},code=nightCode(night.seed,night.edition);
const slips=drawSlips(night);
const errors=[],outbound=[];
context.on('request',r=>{if(/^https?:/.test(r.url())&&!r.url().startsWith(site.url)) outbound.push(r.url());});
page.on('pageerror',e=>errors.push(e.message));
const dialog=page.getByRole('dialog');
const review=i=>page.locator('[data-review="'+i+'"]');
const bench=()=>dialog.getByRole('link',{name:/Practice on the bench/});
const back=()=>page.locator('#cb-back');
const note=i=>'Private pencil '+(i+1)+' <marked> & retained.';
const state=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),SAVE_KEY);
async function inspect(i,returning=false) {
  await dialog.getByRole('heading',{name:slips[i].title,exact:true}).waitFor();
  assert.equal(await dialog.locator('.compare strong').first().textContent(),ORDERS[i%3].label);
  assert.equal(await dialog.locator('.nc-margin-quote').textContent(),note(i));
  assert.equal(await dialog.locator('.follow .count').textContent(),(1+i%2)+' / 4 read before signing');
  assert.equal(await dialog.locator('.nc-margin-cites li').count(),1);
  if(returning) assert.ok(await dialog.locator('#book-title').evaluate(el=>el===document.activeElement));
}
async function fixture(id,expectFocus=true) {
  const tab=page.locator('#cb-tab-'+id),panel=page.getByRole('tabpanel');
  await panel.waitFor();
  assert.equal(await tab.getAttribute('aria-selected'),'true');
  assert.equal(await panel.getAttribute('id'),'cb-panel-'+id);
  if(expectFocus) assert.ok(await tab.evaluate(el=>el===document.activeElement));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  return panel;
}
async function navigate(url) {
  // Force a new arrival even when only the desk fragment changes.
  await page.goto('about:blank');
  await page.goto(url);
}

try {
  await page.goto(site.url+'?night='+code);
  for(let i=0;i<5;i++) {
    const sources=page.locator('.reading > summary');
    for(let j=0;j<=i%2;j++) await sources.nth(j).tap();
    await page.locator('.nc-margin > summary').tap();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note(i));
    await page.locator('.nc-margin-options input').first().check();
    await page.locator('.order').nth(i%3).tap();
    await page.locator('#sign').tap();
    if(i<4) {
      await review(i).click();
      assert.equal(await bench().count(),0);
      await dialog.getByRole('button',{name:'Close',exact:true}).click();
    }
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  const signed=await state();
  assert.equal(signed.calls.length,5);
  for(let i=0;i<slips.length;i++) {
    await review(i).press('Enter');
    await inspect(i);
    const match=practiceFor(slips[i]);
    if(!match) {assert.equal(await bench().count(),0);await page.keyboard.press('Escape');continue;}
    const hash=practiceFragment(code,i,match.id);
    assert.equal(await bench().getAttribute('href'),'./commission/index.html'+hash);
    assert.equal(new URL(page.url()).hash,hash);
    await bench().press('Enter');
    let panel=await fixture(match.id);
    assert.equal(await back().getAttribute('href'),'../'+hash);
    assert.equal(new URL(page.url()).search,'');
    if(i===0) {
      await page.goBack();
      await inspect(i);
      await page.goForward();
      panel=await fixture(match.id,false);
      const pending=page.waitForEvent('download');
      await page.getByRole('button',{name:'Save offline bench'}).tap();
      const file=await readFile(await (await pending).path(),'utf8');
      for(const privateField of [code,note(i),'#night=','id="cb-back"']) assert.ok(!file.includes(privateField));
    }
    const condition=panel.getByRole('combobox');
    await condition.selectOption({index:1});
    assert.ok((await panel.getByRole('status').textContent()).length>0);
    await back().press('Enter');
    await inspect(i,true);
    assert.deepEqual(await state(),signed);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.waitForURL(url=>!url.hash);
    assert.ok(await review(i).evaluate(el=>el===document.activeElement));
    assert.equal(new URL(page.url()).hash,'');
  }

  const ring=slips.findIndex(s=>s.family==='ring');
  const hash=practiceFragment(code,ring,'ring'),target=site.url+hash;
  await navigate(site.url+'#night='+code+'&slip=0&fixture=ring');
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.equal(await dialog.count(),0);
  await navigate(site.url+practiceFragment(code,ring,'paper'));
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.equal(await dialog.count(),0);
  await page.evaluate(h=>{location.hash=h;},hash);
  await inspect(ring,true);
  const gain=slips.findIndex(s=>s.family==='gain');
  await page.evaluate(h=>{location.hash=h;},practiceFragment(code,gain,'gain'));
  await inspect(gain,true);
  await page.goBack();
  await inspect(ring,true);
  await navigate(site.url+'commission/index.html#night='+code+'&slip=3&fixture=unknown');
  await fixture('time',false);
  assert.equal(await back().getAttribute('href'),'../');

  // A context opened by another browser carries only public coordinates.
  const fresh=await browser.newContext(),newPage=await fresh.newPage();
  try {
    await newPage.goto(site.url+'commission/index.html'+hash);
    await newPage.locator('#cb-back').click();
    await newPage.locator('#sign').waitFor();
    assert.equal(await newPage.getByRole('dialog').count(),0);
    assert.equal(await newPage.locator('.status-id').textContent(),'Night '+code);
    const shown=await newPage.locator('body').textContent();
    for(const field of [note(ring),slips[ring].finding,'What the crew found']) assert.ok(!shown.includes(field));
    assert.equal(new URL(newPage.url()).hash,'');
  } finally {await fresh.close();}

  // A different unfinished desk keeps its incoming-night decision. Exercise
  // both closing the switch dialog and accepting it after a fresh deep entry.
  await navigate(site.url+'?night=0000VSN');
  await page.locator('.order').first().click();
  await page.locator('#sign').click();
  await page.getByRole('button',{name:'Review event 01'}).waitFor();
  const other=await state();
  for(const choice of ['escape','stay','open']) {
    await navigate(target);
    await page.getByRole('button',{name:'Open the linked night'}).waitFor();
    if(choice==='escape') await page.keyboard.press('Escape');
    else await page.getByRole('button',{name:choice==='open'?'Open the linked night':'Stay on this shift'}).click();
    if(choice==='open') {await inspect(ring,true);assert.deepEqual(await state(),signed);}
    else {
      await dialog.waitFor({state:'hidden'});
      await page.waitForURL(url=>!url.hash);
      assert.equal(new URL(page.url()).hash,'');
      assert.deepEqual(await state(),other);
    }
  }
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Logbook',exact:true}).click();
  await page.getByRole('button',{name:'Keep station offline'}).click();
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await navigate(site.url+'commission/index.html'+hash);
  await fixture('ring');
  await back().tap();
  await inspect(ring,true);
  assert.deepEqual(await state(),signed);
  // Both storage surfaces denied: an auxiliary tab keeps the only signed
  // copy in its live duty desk; the return action goes back to that window.
  const memory=await browser.newContext();
  try {
    await memory.addInitScript(()=>{
      for(const key of ['localStorage','sessionStorage'])
        Object.defineProperty(window,key,{get(){throw new DOMException('Blocked','SecurityError');}});
    });
    const resident=await memory.newPage();
    await resident.goto(site.url+'?night='+code);
    await resident.locator('.reading > summary').first().click();
    await resident.locator('.nc-margin > summary').click();
    await resident.getByRole('textbox',{name:'Reason for this call'}).fill(note(0));
    for(let i=0;i<5;i++) {await resident.locator('.order').first().click();await resident.locator('#sign').click();}
    await resident.locator('[data-review="0"]').click();
    const link=resident.getByRole('link',{name:/Practice on the bench.*another tab/});
    const [practice]=await Promise.all([resident.waitForEvent('popup'),link.click()]);
    await practice.getByRole('tabpanel',{name:'Paper transport'}).waitFor();
    const closed=practice.waitForEvent('close');
    // Firefox can close the popup before Playwright receives its click reply.
    await practice.locator('#cb-back').click().catch(error=>{if(!practice.isClosed()) throw error;});
    await closed;
    const sealed=resident.getByRole('dialog');
    assert.equal(await sealed.locator('.nc-margin-quote').textContent(),note(0));
    assert.equal(await sealed.locator('.follow .count').textContent(),'1 / 4 read before signing');
    assert.equal(await sealed.locator('.compare strong').first().textContent(),ORDERS[0].label);
  } finally {await memory.close();}
  assert.deepEqual(outbound,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS four matched fixtures and an unmapped case, five signed notes/calls/reading counts, keyboard return focus, cross-document and fragment history, standalone bench privacy, invalid/fresh links, unrelated active identity with three switch outcomes, fully blocked storage and installed offline return at 320 px.');
} finally {await browser.close();await site.close();}
