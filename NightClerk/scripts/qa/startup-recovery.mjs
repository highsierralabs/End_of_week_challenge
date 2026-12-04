import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
const before=process.argv.includes('--baseline');
const deskURL=site.url+'?night=C2-0000VSN#work';
const benchURL=site.url+'commission/index.html#night=C2-0000VSN&slip=1&fixture=ring';
try {
  for(const engine of before?[chromium]:[chromium,firefox,webkit]){
    const browser=await engine.launch();
    try {
      const setup=await browser.newPage({viewport:{width:320,height:680},serviceWorkers:'block'});
      await setup.goto(deskURL);
      await setup.locator('.order').first().click();
      await setup.locator('#sign').click();
      await setup.getByRole('button',{name:'Review event 01'}).waitFor();
      const heading=await setup.locator('#work-title').textContent();
      await setup.locator('.nc-margin > summary').click();
      const note='Inspect the independent copy before signing.';
      await setup.getByRole('textbox',{name:'Reason for this call'}).fill(note);
      await setup.waitForFunction(text=>Object.values(localStorage).some(value=>value.includes(text)),note);
      const saved=await setup.context().storageState();
      for(const [url,pattern,button] of [
        [deskURL,'**/main.js','Retry duty desk'],
        [deskURL,'**/chunk-*.js','Retry duty desk'],
        [benchURL,'**/commission/page.js','Retry instruments']
      ]){
        const page=await browser.newPage({viewport:{width:320,height:680},serviceWorkers:'block',storageState:saved});
        const pencil=page.getByRole('textbox',{name:'Reason for this call'});
        console.log('Checking '+engine.name()+' cold response '+pattern);
        await page.route(pattern,route=>route.fulfill({status:503,contentType:'text/plain',body:'Station unavailable'}));
        await page.goto('about:blank');
        await page.goto(url);
        if(before) {
          assert.equal(await page.getByRole('button',{name:button}).count(),0);
          if(url===deskURL) assert.equal(await page.locator('#app').innerText(),'');
        } else {
          const retry=page.getByRole('button',{name:button});
          await retry.waitFor({timeout:12000});
          assert.equal(page.url(),url);
          await page.unroute(pattern);
          await retry.press('Enter');
          if(url===deskURL) {
            await page.getByRole('button',{name:'Review event 01'}).waitFor();
            assert.equal(await page.locator('#work-title').textContent(),heading);
            if(!await pencil.isVisible()) await page.locator('.nc-margin > summary').click();
            assert.equal(await pencil.inputValue(),'Inspect the independent copy before signing.');
          } else await page.getByRole('tab',{name:'Frame drawer'}).waitFor();
          assert.equal(await retry.count(),0);
          assert.equal(page.url(),url);
          await page.close();
          continue;
        }
        await page.unroute(pattern);
        await page.close();
      }
      const disabled=await browser.newPage({javaScriptEnabled:false});
      await disabled.goto(deskURL);
      assert.equal(await disabled.getByText(/Turn on JavaScript/).count(),before?0:1);
      await disabled.goto(benchURL);
      assert.match(await disabled.locator('body').innerText(),/needs JavaScript/);
      console.log((before?'OBSERVED original empty duty shell and absent retry':'PASS same-address recovery, signed slip and pencil draft, no-script entries')+' in '+engine.name());
    } finally {await browser.close();}
  }
} finally {await site.close();}
