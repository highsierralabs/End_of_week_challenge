import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {ORDERS} from '../../src/core.js';
import {identify} from '../../src/roster/identity.js';
import {drawSlips,replyFor} from '../../src/roster/dispatch.js';
import {serve} from '../serve.mjs';

const server=await serve();
const browser=await chromium.launch();
const dir=await mkdtemp(join(tmpdir(),'night-clerk-handover-'));
const formats={A4:[595.28,841.89],Letter:[612,792]};

try {
  for(const code of ['0000VSN','C-0000VSN','J-0000VSN']) {
    const slips=drawSlips(identify(code));
    const gameplay=await browser.newContext();
    const page=await gameplay.newPage();
    await page.goto(server.url+'?night='+code);
    for(let i=0;i<5;i++) {
      await page.locator('.left-col .reading').nth(i%4).locator('summary').first().click();
      await page.locator('#margin details > summary').click();
      await page.getByLabel('Reason for this call').fill('Clerk pencil '+(i+1));
      await page.locator('#margin input[type=checkbox]').first().check();
      await page.locator('.order').nth(i%3).click();
      await page.locator('#sign').click();
    }
    const pending=page.waitForEvent('download');
    await page.getByRole('button',{name:'Save handover'}).click();
    const file=join(dir,code+'.html');
    await (await pending).saveAs(file);
    await gameplay.close();
    const context=await browser.newContext({offline:true,javaScriptEnabled:false});
    const report=await context.newPage(),requests=[];
    report.on('request',request=>requests.push(request.url()));
    const url=pathToFileURL(file).href;
    await report.goto(url);
    assert.equal(await report.locator('article').count(),5);
    assert.equal(await report.locator('.receipt').count(),20);
    assert.ok(await report.locator('table').count()>=20);
    assert.equal(await report.locator('nav a').count(),5);
    for(const [i,slip] of slips.entries()) {
      const event=report.locator('article').nth(i),call=ORDERS[i%3];
      assert.equal(await event.locator('.clerk-decision > p > strong').textContent(),call.label);
      assert.equal(await event.locator('.clerk-decision .nc-margin-quote').textContent(),'Clerk pencil '+(i+1));
      assert.equal(await event.locator('.clerk-decision .nc-margin-cites li').count(),1);
      const crew=event.locator('.clerk-decision + .crew-decision');
      assert.equal(await crew.locator('strong').textContent(),ORDERS.find(order=>order.id===slip.expected).label);
      assert.ok((await crew.locator('blockquote').textContent()).includes(replyFor(slip,call.id).author));
    }
    for(const width of [320,1200]) {
      await report.setViewportSize({width,height:740});
      await report.emulateMedia({media:'screen'});
      assert.ok(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await report.emulateMedia({media:'print'});
      const print=await report.evaluate(()=>{
        const rules=Array.from(document.styleSheets[0].cssRules);
        const page=rules.find(rule=>rule instanceof CSSPageRule && !rule.selectorText);
        return {
          margins:['marginTop','marginRight','marginBottom','marginLeft'].map(key=>page.style[key]),
          running:page.cssText,
          events:Array.from(document.querySelectorAll('article'),event=>getComputedStyle(event).page),
          footer:getComputedStyle(document.querySelector('footer')).page
        };
      });
      assert.deepEqual(print.margins,['16mm','13mm','15mm','13mm']);
      assert.ok(print.running.includes('DAWN HANDOVER · NIGHT '+code));
      assert.match(print.running,/counter\(page\).*counter\(pages\)/s);
      assert.deepEqual(print.events,slips.map((_,i)=>'handover-event-0'+(i+1)));
      assert.equal(print.footer,code.startsWith('J-')?'handover-change-log':print.events.at(-1));
      for(const [format,expected] of Object.entries(formats)) {
        const bytes=await report.pdf({format,printBackground:false});
        assert.ok(bytes.length>30000);
        const match=/\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)\]/.exec(bytes.toString('latin1'));
        assert.ok(match && expected.every((size,i)=>Math.abs(size-Number(match[i+1]))<1.1),format+' physical size');
      }
    }
    assert.deepEqual(requests,[url]);
    await context.close();
  }
  console.log('PASS three signed file handovers offline with scripts disabled, clerk/crew attribution, 320/1200 px, A4/Letter print identity and physical paper sizes.');
} finally {
  await browser.close();
  await server.close();
  await rm(dir,{recursive:true,force:true});
}

