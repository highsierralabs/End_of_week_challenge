import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {codeOf} from '../../src/roster/identity.js';
import {drawSlips} from '../../src/roster/dispatch.js';
import {practiceFor,practiceFragment} from '../../src/desk/practice.js';
import {SAVE_KEY} from '../../src/core.js';

const counts={offset:4,gate:5,counter:5};
const require=createRequire(import.meta.url);
const site=await serve(),browser=await chromium.launch(),seen=new Set();
async function dismiss(page) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(()=>{const dialog=document.querySelector('dialog');return !dialog.open && !dialog.childElementCount;});
}
async function roundTrip(edition) {
  const context=await browser.newContext({viewport:{width:320,height:700},isMobile:true,hasTouch:true});
  try {
    const page=await context.newPage();
    const night={edition,seed:14},code=codeOf(night),slips=drawSlips(night);
    await page.goto(site.url+'?night='+code);
    for(let i=0;i<5;i++) {
      await page.locator('.reading > summary').nth(i%4).tap();
      await page.locator('.order').nth(i%3).tap();
      await page.locator('#sign').tap();
    }
    await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    const frozen=await page.evaluate(key=>localStorage.getItem(key),SAVE_KEY);
    await page.getByRole('button',{name:'Logbook',exact:true}).tap();
    await page.getByRole('button',{name:'Keep station offline'}).tap();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await dismiss(page);
    await context.setOffline(true);
    for(const [i,s] of slips.entries()) {
      if(seen.has(s.family)) continue;
      seen.add(s.family);
      await page.locator('[data-review="'+i+'"]').press('Enter');
      const match=practiceFor(s),hash=practiceFragment(code,i,match.id);
      const link=page.getByRole('link',{name:/Practice on the bench/});
      assert.equal(await link.getAttribute('href'),'./commission/index.html'+hash);
      await link.press('Enter');
      const panel=page.getByRole('tabpanel'),select=panel.getByRole('combobox');
      assert.equal(await panel.getAttribute('id'),'cb-panel-'+match.id);
      assert.ok(await page.locator('#cb-tab-'+match.id).evaluate(el=>el===document.activeElement));
      if(counts[match.id]) {
        assert.equal(await select.locator('option').count(),counts[match.id]);
        for(let n=0;n<counts[match.id];n++) {
          if(n) await select.press('ArrowDown');
          const active=panel.locator('[data-condition]:visible');
          assert.equal(await active.getAttribute('data-condition'),await select.locator('option').nth(n).getAttribute('value'));
          assert.equal(await panel.getByRole('status').textContent(),await active.getAttribute('data-outcome'));
          if(match.id==='counter') {
            assert.equal(await active.locator('.cb-beat-row span').count(),32);
            assert.equal(await active.locator('.cb-beat-row').nth(2).locator('span').allTextContents().then(values=>values.filter(v=>v==='—').length),2);
          } else {
            assert.equal(await active.locator('.cb-band-point').count(),match.id==='offset'?2:4);
            assert.equal(await active.locator('.cb-band-error').count(),match.id==='offset'?2:0);
          }
          assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        }
        await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
        const issues=await page.evaluate(async()=>(await window.axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']})).violations.map(v=>v.id));
        assert.deepEqual(issues,[]);
      }
      assert.equal(await page.locator('#cb-back').getAttribute('href'),'../'+hash);
      await page.locator('#cb-back').press('Enter');
      await page.getByRole('dialog').getByRole('heading',{name:s.title,exact:true}).waitFor();
      assert.equal(await page.locator('dialog .follow .count').textContent(),'1 / 4 read before signing');
      assert.equal(await page.evaluate(key=>localStorage.getItem(key),SAVE_KEY),frozen);
      await dismiss(page);
    }
  } finally {await context.close();}
}

try {
  await roundTrip('comparison');
  await roundTrip('relief');
  assert.deepEqual([...seen].sort(),['clock','counter','coverage','gain','gate','paper','ring']);
  console.log('PASS all seven signed families returned offline to the same 320 px desk and issued reading, fourteen new diagram settings by keyboard, scoped WCAG A/AA.');
} finally {await browser.close();await site.close();}
