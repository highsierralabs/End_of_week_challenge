import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from './serve.mjs';
import {makeNight} from '../src/cases.js';

const station=await serve();
const browser=await chromium.launch();
const errors=[];
const names={watch:'Dawn watchlist',wake:'Wake scientist',file:'File event'};
async function exercise(viewport,mobile) {
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,reducedMotion:mobile?'reduce':'no-preference'});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await page.goto(station.url);
  await page.getByRole('heading',{name:'Night Clerk',exact:true}).waitFor();
  await page.getByRole('button',{name:'Field manual',exact:true}).click();
  await page.getByRole('heading',{name:'Standing orders'}).waitFor();
  await page.keyboard.press('Escape');
  const night=makeNight(41207);
  for(const [i,slip] of night.entries()) {
    await page.locator('#work-title').filter({hasText:slip.title}).waitFor();
    assert.equal(await page.locator('#sign').isDisabled(),true);
    assert.equal(await page.getByText(slip.finding,{exact:true}).count(),0);
    const checks=page.locator('.left-col details.reading');
    for(const el of await checks.all()) await el.locator(':scope > summary').click();
    await page.waitForFunction(()=>[...document.querySelectorAll('.left-col details.reading')].every(el=>el.dataset.seen==='true'));
    await page.getByRole('button',{name:'Zoom 2 times'}).click();
    await page.getByRole('slider').focus();
    await page.keyboard.press('End');
    if(i===0){
      await page.reload();
      await page.locator('#work-title').waitFor();
      assert.equal(await page.locator('#read-count').textContent(),slip.checks.length+' / '+slip.checks.length+' read');
      assert.equal(await page.locator('.work').evaluate(el=>document.documentElement.scrollWidth>innerWidth || el.getBoundingClientRect().right>innerWidth),false);
    }
    const decision=mobile?'file':slip.expected;
    const label=page.locator('label.order').filter({hasText:names[decision]});
    if(mobile) await label.tap();else await label.click();
    await page.locator('#sign').click();
    if(i===0){
      await page.getByRole('button',{name:'Review event 01'}).click();
      await page.getByRole('dialog').waitFor();
      assert.equal(await page.getByText(slip.decisive,{exact:true}).count(),0);
      await page.getByRole('button',{name:'Close',exact:true}).click();
    }
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.equal(await page.locator('.dawn-list article').count(),5);
  await page.getByRole('button',{name:'Open slip'}).first().click();
  await page.getByText(night[0].decisive,{exact:true}).waitFor();
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.reload();
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await page.getByRole('button',{name:'Start another night'}).click();
  await page.waitForURL(url=>url.searchParams.get('night')?.startsWith('D2-'));
  assert.notEqual(await page.locator('.status-id').textContent(),'Night '+(41207).toString(36).toUpperCase().padStart(7,'0'));
  assert.equal(await page.locator('.docket .count').textContent(),'0 / 5 signed');
  await context.close();
}
try {
  await exercise({width:1440,height:960},false);
  await exercise({width:390,height:844},true);
  assert.deepEqual(errors,[]);
  console.log('PASS production prefix: desktop and touch shifts, unlimited checks, recorder, manual, sealed review, persistence, dawn and another night.');
} finally { await browser.close(); await station.close(); }
