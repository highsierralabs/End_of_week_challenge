import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve(),browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  await page.goto(site.url+'?night=C2-0000011');
  const snapshot=()=>page.evaluate(()=>({
    durable:JSON.stringify(Object.entries(localStorage).sort()),journal:JSON.stringify(Object.entries(sessionStorage).sort()),
    address:location.href,depth:history.length
  }));
  const saved=()=>page.getByText('Saved on this device',{exact:true}).waitFor();
  const slipPapers=[];
  await page.locator('.nc-margin > summary').tap();
  for(const id of ['clock','service']) {
    const drawer=page.locator('.left-col .reading[data-id="'+id+'"]');
    await drawer.locator(':scope > summary').tap();
    await drawer.locator('.exhibit-slot').waitFor();
    slipPapers.push({id,label:await drawer.locator('.check-name strong').textContent(),
      value:await drawer.locator('.reading-value').textContent(),observation:await drawer.locator('.reading-body > p').textContent()});
    await page.locator('.nc-margin-options input[value="'+id+'"]').check();
  }
  await page.getByLabel('Reason for this call').fill('Read both original returns.');
  await page.locator('.order').first().click();await page.locator('#sign').click();
  const first=page.locator('[data-review="0"]');
  await first.waitFor();
  await page.locator('.nc-margin > summary').tap();
  await page.getByLabel('Reason for this call').fill('Separate unsigned draft.');
  await saved();

  async function reviewPapers() {
    await first.press('Enter');
    const dialog=page.getByRole('dialog');
    const before=await snapshot();
    assert.equal(await dialog.locator('.nc-margin-cites button').count(),2);
    assert.equal(await dialog.locator('.reading[open]').count(),0);
    assert.equal(await dialog.locator('.follow .count').textContent(),'2 / 4 read before signing');
    for(const [i,paper] of slipPapers.entries()) {
      const citation=dialog.getByRole('button',{name:'Open '+paper.label,exact:true});
      assert.equal(await citation.count(),1);
      assert.equal(await citation.locator('..').locator('span').textContent(),paper.value);
      if(i===0) await citation.press('Enter'); else await citation.tap();
      const drawer=dialog.locator('.reading[data-id="'+paper.id+'"]');
      await drawer.locator('.exhibit-slot').waitFor();
      assert.ok(await drawer.evaluate(el=>el.open && el.querySelector(':scope > summary')===document.activeElement));
      assert.ok(await drawer.locator(':scope > summary').evaluate(el=>{
        const rect=el.getBoundingClientRect(),sheet=el.closest('dialog').getBoundingClientRect();
        return rect.top>=sheet.top-1 && rect.bottom<=Math.min(sheet.bottom,innerHeight)+1;
      }));
      assert.equal(await drawer.locator('.reading-value').textContent(),paper.value);
      assert.equal(await drawer.locator('.reading-body > p').textContent(),paper.observation);
      assert.ok((await drawer.locator('.exhibit-slot').textContent()).trim());
      const back=drawer.getByRole('button',{name:'Return to citation',exact:true});
      assert.equal(await dialog.getByRole('button',{name:'Return to citation',exact:true}).count(),1);
      await back.press('Space');
      assert.ok(await citation.evaluate(el=>document.activeElement===el));
    }
    assert.equal(await dialog.locator('.reading[data-seen=true]').count(),2);
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.deepEqual(await snapshot(),before);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await first.evaluate(el=>el===document.activeElement));
  }
  await reviewPapers();
  assert.equal(await page.getByLabel('Reason for this call').inputValue(),'Separate unsigned draft.');
  assert.equal(await page.locator('.left-col .reading[open],.left-col .reading[data-seen=true]').count(),0);
  for(let i=1;i<5;i++) {await page.locator('.order').first().click();await page.locator('#sign').click();}
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await page.setViewportSize({width:1100,height:800});
  await reviewPapers();
  await reviewPapers();
  const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Save handover'}).click()]);
  const report=await readFile(await file.path(),'utf8');
  const staticCites=await page.evaluate(markup=>{
    const list=new DOMParser().parseFromString(markup,'text/html').querySelector('.nc-margin-cites');
    return {text:[...list.querySelectorAll('li')].map(li=>li.textContent),live:list.querySelectorAll('button.nc-citation').length};
  },report);
  assert.deepEqual(staticCites,{text:slipPapers.map(p=>p.label+' · '+p.value),live:0});
  console.log('PASS original cited papers before and after dawn, keyboard/touch focus and return, 320 px fit, unchanged desk, shelf, journal and history, and standalone citation text.');
} finally {await browser.close();await site.close();}
