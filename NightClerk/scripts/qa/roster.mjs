import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {dailyPosting,codeOf} from '../../src/roster/identity.js';
import {makeComparisonNight,comparisonReply} from '../../src/comparison/comparison.js';
import {ORDERS} from '../../src/core.js';
const local=await serve();
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:712},isMobile:true,hasTouch:true});
  await page.goto(local.url+'?night=C-0000VSN');
  const slips=makeComparisonNight(41207);
  for(const [i,slip] of slips.entries()) {
    await page.locator('#work-title').filter({hasText:slip.title}).waitFor();
    for(const id of slip.checks.map(c=>c.id)){
      const item=page.locator('.left-col .reading[data-id="'+id+'"]');
      await item.locator(':scope > summary').tap();await item.locator('.cp-ticket').waitFor();
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    const notes=await page.locator('.crew-letter').count();assert.equal(notes,0);
    if(i===1) await page.reload();
    await page.locator('.order').filter({hasText:ORDERS.find(o=>o.id===slip.expected).label}).tap();
    await page.locator('#sign').tap();
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await page.getByText(comparisonReply(slips[0],slips[0].expected).note,{exact:true}).waitFor();
  assert.equal(await page.locator('.verdict.agree').count(),5);
  const pending=page.waitForEvent('download');await page.locator('#export').tap();
  const download=await pending;
  assert.ok(download.suggestedFilename().includes('c-0000vsn'));
  assert.ok((await readFile(await download.path(),'utf8')).includes('C-0000VSN'));
  await page.locator('#share').tap();
  assert.equal(new URL(await page.locator('#night-url').inputValue()).searchParams.get('night'),'C-0000VSN');
  await page.locator('dialog .close').tap();
  await page.locator('#roster').tap();
  await page.locator('[data-posting=daily]').tap();
  await page.waitForURL(url=>url.searchParams.get('night')===codeOf(dailyPosting()));
  assert.equal(new URL(page.url()).searchParams.get('night'),codeOf(dailyPosting()));
  await page.getByRole('button',{name:'Logbook',exact:true}).tap();
  await page.locator('[data-night="C-0000VSN"]').tap();
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await page.locator('#roster').tap();await page.locator('[data-posting=comparison]').tap();
  await page.waitForURL(url=>url.searchParams.get('night')?.startsWith('C2-'));
  assert.match(page.url(),/night=C2-/);
  assert.notEqual(new URL(page.url()).searchParams.get('night'),'C-0000VSN');
  console.log('PASS all five comparison families, exposed instruments, calibrated rulings, phone layout, UTC duty roster, edition-preserving archive, export and links.');
} finally {await browser.close();await local.close();}
