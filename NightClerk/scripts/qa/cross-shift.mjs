import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {drawSlips,replyFor} from '../../src/roster/dispatch.js';
import {codeOf} from '../../src/roster/identity.js';
import {serve} from '../serve.mjs';

const require=createRequire(import.meta.url);
const site=await serve(),browser=await chromium.launch();
try {
  const context=await browser.newContext({viewport:{width:320,height:720},reducedMotion:'reduce'});
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(8000);
  page.on('pageerror',e=>errors.push(e.message));
  const shelf=()=>page.getByRole('button',{name:'Logbook',exact:true}).click();
  const filing=page.locator('.filing-drawer');
  const comparison=filing.locator('.filing-debrief');
  const table=comparison.getByRole('table');
  const counts=comparison.getByRole('button');
  const pair=comparison.getByRole('button',{name:'8 slips · Your call File · Day crew Watchlist',exact:true});
  const closed=()=>page.keyboard.press('Escape');
  const gotoNight=async edition=>{
    const code=codeOf({edition,seed:72});
    await page.goto(site.url+'?night='+code);
    await page.locator('.status-id').filter({hasText:code}).waitFor({state:'attached'});
  };
  const sign=async index=>{
    await page.locator('.order').first().click();await page.locator('#sign').click();
    if(index===4) await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    else await page.locator('.docket .count').filter({hasText:(index+1)+' / 5 signed'}).waitFor();
  };
  const openFiling=async()=>{
    await shelf();await filing.locator(':scope > summary').press('Enter');
    await filing.getByRole('searchbox').waitFor();
  };
  const storage=()=>page.evaluate(()=>Object.fromEntries(Object.entries(localStorage).sort()));
  const shifts=['comparison','relief'].map(edition=>({seed:72,edition}));
  for(const [i,shift] of shifts.entries()) {
    await gotoNight(shift.edition);
    for(let n=0;n<4;n++) await sign(n);
    await openFiling();assert.equal(await comparison.count(),0);await closed();
    await sign(4);
    if(i===0) {
      await openFiling();assert.equal(await comparison.count(),0);await closed();
    }
  }
  await gotoNight('changeover');
  const literal='Partial <mark>Juniper</mark> note';
  await page.locator('.nc-margin > summary').click();
  await page.getByRole('textbox',{name:'Reason for this call'}).fill(literal);
  await sign(0);
  const active=page.url();
  const saved=await storage();
  const check=async()=>{
    await openFiling();
    assert.equal(await comparison.locator('table').count(),0);
    await comparison.locator(':scope > summary').press('Enter');
    await table.waitFor();
    assert.equal(await comparison.locator('caption').innerText(),'2 completed nights · 10 slips');
    assert.equal(await counts.count(),2);
    await pair.press('Enter');
    assert.equal(await pair.getAttribute('aria-pressed'),'true');
    assert.equal(await pair.evaluate(el=>document.activeElement===el),true);
    const rows=comparison.locator('#filing-call-results > li');
    assert.equal(await rows.count(),8);
    const text=await rows.allTextContents();
    for(const shift of shifts) for(const [i,slip] of drawSlips(shift).entries()) {
      if(slip.expected!=='watch') continue;
      const row=text.find(t=>t.includes(codeOf(shift)+' · Slip '+(i+1)+' · '+slip.time+' station time'));
      assert.ok(row.includes(slip.title) && row.includes('Saved ') && row.includes(slip.decisive));
      assert.ok(row.includes(replyFor(slip,'file').note));
    }
    assert.equal(await rows.filter({has:page.getByRole('heading',{name:'The held contact',exact:true})}).count(),2);
    assert.ok(!text.join(' ').includes('J-0000020'));
    assert.ok(!text.join(' ').includes(literal));
    const regular=comparison.getByRole('button',{name:'2 slips · Your call File · Day crew File',exact:true});
    await regular.press('Space');
    assert.equal(await rows.count(),2);assert.equal(await pair.getAttribute('aria-pressed'),'false');
    assert.ok(await table.evaluate(el=>el.getBoundingClientRect().width<=el.closest('dialog').clientWidth));
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.equal(page.url(),active);
  };
  await check();
  await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
  const issues=await page.evaluate(async()=>(await window.axe.run('.filing-debrief',{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>v.id));
  assert.deepEqual(issues,[]);
  await filing.getByRole('searchbox').fill('Partial Juniper');
  const ordinary=filing.getByRole('list',{name:'Signed slips'});
  await ordinary.locator('summary').click();
  assert.equal(await ordinary.locator('blockquote').textContent(),literal);
  assert.equal(await ordinary.locator('mark').count(),0);
  assert.deepEqual(await storage(),saved);
  await page.getByRole('button',{name:'Keep station offline'}).click();
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload();await check();await closed();
  assert.equal(await page.locator('.docket .count').textContent(),'1 / 5 signed');
  assert.deepEqual(errors,[]);
  console.log('PASS two same-seed postings, duplicate titles, exact call-pair counts and source letters, active partial secrecy, literal note, keyboard, WCAG A/AA, unchanged save and 320 px offline return.');
} finally {await browser.close();await site.close();}
