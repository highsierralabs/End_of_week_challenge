import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {ORDERS,nightCode} from '../../src/core.js';
import {makeComparisonNight} from '../../src/comparison/comparison.js';
import {makeReliefNight} from '../../src/relief/relief.js';
import {rehearingsFor} from '../../src/rehearing/records.js';
import {serve} from '../serve.mjs';

async function handover(page) {
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save handover'}).click();
  const stream=await (await pending).createReadStream(),chunks=[];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

const server=await serve(),browser=await chromium.launch();
const families=new Set(),errors=[];
try {
  const seed=41207;
  for (const edition of ['comparison','relief']) {
    const page=await browser.newPage({viewport:{width:320,height:720},hasTouch:true,isMobile:true});
    page.setDefaultTimeout(9000);
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(server.url+'?night='+nightCode(seed,edition));
    const slips=edition==='relief'?makeReliefNight(seed):makeComparisonNight(seed);
    for (let i=0;i<5;i++) {
      assert.equal(await page.locator('.nc-rehearing').count(),0);
      await page.locator('.reading > summary').first().click();
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
      if (i===0) {
        await page.getByRole('button',{name:'Review event 01'}).click();
        assert.equal(await page.getByText('Dawn light table',{exact:true}).count(),0);
        await page.keyboard.press('Escape');
      }
    }
    await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
    const snapshot=()=>page.evaluate(()=>JSON.stringify({...localStorage}));
    const saved=await snapshot();
    const report=await handover(page);
    for (const [i,slip] of slips.entries()) {
      if (families.has(slip.family)) continue;
      families.add(slip.family);
      await page.getByRole('button',{name:/Open slip/}).nth(i).click();
      const dialog=page.getByRole('dialog');
      const signed=await dialog.locator('.follow').textContent();
      const crew=await dialog.locator('.crew-letter').textContent();
      const panel=dialog.locator('.nc-rehearing');
      assert.equal(await panel.locator('table').count(),0);
      await panel.locator('summary').press('Enter');
      const sets=rehearingsFor(slip).sets;
      for (const [b,set] of sets.entries()) {
        await panel.getByRole('combobox',{name:'Hypothetical set'}).selectOption(String(b));
        for (const check of set.checks) {
          await panel.getByRole('combobox',{name:'Evidence to compare'}).selectOption(check.id);
          const cards=panel.locator('.lt-cards table');
          for (const [side,expected] of [slip.checks.find(r=>r.id===check.id),check].entries()) {
            const rows=await cards.nth(side).locator('tbody tr').evaluateAll(trs=>
              trs.map(tr=>[...tr.cells].map(c=>c.textContent)));
            assert.deepEqual(rows,expected.exhibit.rows.map(row=>row.map(String)));
          }
          assert.ok(await dialog.evaluate(el=>{
            const edge=el.getBoundingClientRect().right;
            return el.scrollWidth<=el.clientWidth && [...el.querySelectorAll('.nc-rehearing td')].every(c=>c.getBoundingClientRect().right<=edge);
          }),'320 px overflow in '+slip.family+' / '+check.id);
        }
        const call=ORDERS.find(o=>b===0?o.id===set.expected:o.id!==set.expected);
        await panel.getByRole('radio',{name:call.label}).press('Space');
        await panel.getByRole('button',{name:'Check this call'}).press('Enter');
        const result=panel.locator('.lt-result');
        assert.ok(await result.evaluate(el=>el===document.activeElement));
        assert.ok((await result.textContent()).includes(set.decisive));
      }
      await panel.getByRole('combobox',{name:'Hypothetical set'}).selectOption('0');
      assert.ok((await panel.locator('.lt-result').textContent()).includes(sets[0].decisive));
      if (i===0 || slip.family==='ring') {
        await page.addScriptTag({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
        const issues=await page.evaluate(async()=> (await window.axe.run('.nc-rehearing',{runOnly:{type:'tag',
          values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));
        assert.deepEqual(issues,[]);
      }
      assert.equal(await dialog.locator('.follow').textContent(),signed);
      assert.equal(await dialog.locator('.crew-letter').textContent(),crew);
      await page.keyboard.press('Escape');
    }
    assert.equal(await snapshot(),saved);
    assert.equal(await handover(page),report);
    assert.ok(!report.includes('Hypothetical set'));
    await page.close();
  }
  assert.equal(families.size,7);
  assert.deepEqual(errors,[]);
  console.log('PASS all seven dawn-only measurement families, 14 rehearings, 112 printed receipt comparisons, keyboard/320 px, scoped axe, unchanged signed evidence, local logbook and downloaded handovers.');
} finally {await browser.close();await server.close();}
