import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
const browser=await chromium.launch();
try {
  for(const width of [320,1200]) {
    const context=await browser.newContext({viewport:{width,height:740}});
    const page=await context.newPage();
    const requests=[];
    page.on('request',r=>requests.push(r.url()));
    await page.goto(site.url);
    if(width===320){
      await page.getByRole('button',{name:'Logbook',exact:true}).click();
      await page.getByRole('button',{name:'Keep station offline'}).click();
      await page.getByText('Station saved for offline visits in this browser.').waitFor();
      await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
      await context.setOffline(true);
      await page.reload();
    }
    await page.getByRole('button',{name:'Field manual',exact:true}).click();
    await page.getByRole('tab',{name:'Signal paths'}).press('Enter');
    await page.getByText('September 1859 · Two observers and a flash on the Sun',{exact:true}).press('Enter');
    const panel=page.locator('.solar-papers');
    const boxes=panel.getByRole('checkbox');
    const expected=[1,1,2,2,2,2,1,1,1,0];
    for(const [i,index] of [0,1,2,3,4,0,1,3,4,2].entries()) {
      await boxes.nth(index).press('Space');
      assert.ok((await panel.getByRole('status').innerText()).startsWith(String(expected[i])+' independent'));
    }
    assert.equal(await panel.getByRole('link').count(),2);
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.ok(requests.every(url=>url.startsWith(site.url)));
    await page.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(await page.locator('.crew-letter').count(),0);
    await context.close();
  }
  console.log('PASS historical witness provenance, keyboard selection in connected desktop and disconnected 320 px manual, two primary sources, no outbound requests or crew findings.');
} finally { await browser.close();await site.close(); }
