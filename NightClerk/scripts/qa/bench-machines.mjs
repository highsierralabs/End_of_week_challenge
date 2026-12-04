import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const require=createRequire(import.meta.url);
const site=await serve(),browser=await chromium.launch();
const expected={paper:{nominal:0,edge:0,slip:2,drift:2},ring:{nominal:0,wrong:1,mixed:1,stale:2}};

async function measurements(page,touch) {
  const tabs=page.getByRole('tab');
  for(const [id,conditions] of Object.entries(expected)) {
    const tab=page.locator('#cb-tab-'+id);
    if(touch) await tab.tap();
    else {
      const start=id==='paper'?tabs.nth(2):tabs.nth(3);
      await start.focus();
      await start.press('ArrowRight');
      assert.equal(await tab.evaluate(el=>el===document.activeElement),true);
    }
    assert.equal(await tab.getAttribute('aria-selected'),'true');
    const panel=page.getByRole('tabpanel');
    for(const [key,misses] of Object.entries(conditions)) {
      await panel.getByRole('combobox').selectOption(key);
      const shown=panel.locator('[data-condition]:visible');
      assert.equal(await shown.getAttribute('data-condition'),key);
      assert.equal(await shown.locator('tr.cb-off').count(),misses);
      assert.equal(await shown.locator('tbody tr').count(),id==='paper'?4:5);
      const caption=shown.locator('figcaption');
      if(id==='paper') {
        assert.match(await caption.textContent(),/Capstan ruler/);
        assert.equal(await shown.locator('.cb-card-punch').count(),3);
        const wheel=await shown.locator('.cb-wheel-punch').evaluateAll(nodes=>nodes.map(n=>Number(n.getAttribute('cx'))));
        assert.deepEqual(wheel,[32,key==='edge'?120:key==='slip'?128:112,272]);
        assert.match(await shown.locator('figure').textContent(),/100 \/ 600 \/ 1100 ms/);
      } else {
        assert.match(await caption.textContent(),/Frozen drawer/);
        assert.deepEqual(await shown.locator('.cb-serial').allTextContents(),['108','109','110','107']);
        assert.match(await shown.locator('.cb-next-bay').textContent(),/SLOT 3107/);
        assert.match(await shown.locator('.cb-pulled-bay').textContent(),/SLOT 2110/);
        assert.equal(await shown.locator('.cb-stray-bay').count(),key==='wrong'?1:0);
        assert.match(await shown.locator('figure').textContent(),/frame 111 → slot 3/);
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    }
  }
}

try {
  for(const width of [1200,320]) {
    const touch=width===320;
    const context=await browser.newContext({viewport:{width,height:800},hasTouch:touch,isMobile:touch});
    try {
      const page=await context.newPage(),errors=[];
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(site.url+'commission/index.html');
      await measurements(page,touch);
      await page.addScriptTag({path:require.resolve('axe-core/axe.min.js')});
      const audit=await page.evaluate(async()=>window.axe.run(document,{runOnly:['wcag2a','wcag2aa','wcag21a','wcag21aa']}));
      assert.deepEqual(audit.violations.map(v=>v.id),[]);
      if(touch) {
        await page.goto(site.url);
        await page.getByRole('button',{name:'Logbook',exact:true}).tap();
        await page.getByRole('button',{name:'Keep station offline'}).tap();
        await page.getByText('Station saved for offline visits in this browser.').waitFor();
        await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
        await context.setOffline(true);
        await page.goto(site.url+'commission/index.html');
        await measurements(page,true);
      }
      assert.deepEqual(errors,[]);
    } finally {await context.close();}
  }
  console.log('PASS eight physical bench conditions at 320 and 1200 px, keyboard/touch, diagram quantities, scoped WCAG A/AA and installed offline bench.');
} finally {await browser.close();await site.close();}
