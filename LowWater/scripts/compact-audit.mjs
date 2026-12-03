import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const capture = process.argv.includes('--capture');
if (capture) await mkdir('shots',{recursive:true});
const service = await serve();
let browser;

async function checkFrame(page,dialog,selectors) {
  const report = await page.locator(dialog).evaluate((el,targets)=>{
    const bounds=el.getBoundingClientRect();
    const misses=targets.filter(selector=>{
      const r=el.querySelector(selector).getBoundingClientRect();
      return r.width<1 || r.height<1 || r.left<bounds.left-1 || r.right>bounds.right+1 ||
        r.top<bounds.top-1 || r.bottom>bounds.bottom+1;
    });
    return {misses,inside:bounds.top>=0 && bounds.bottom<=innerHeight+1,
      horizontal:el.scrollWidth-el.clientWidth};
  },selectors);
  assert.deepEqual(report,{misses:[],inside:true,horizontal:0},dialog+' first frame');
  if(capture) {
    // Wait for Chromium's tap highlight to clear before taking a visitor-facing still.
    await page.waitForTimeout(300);
    await page.screenshot({path:'shots/compact-'+page.viewportSize().width+dialog.slice(1)+'.png'});
  }
}

async function enlargedAccess(page,dialog,selector) {
  const sheet=page.locator(dialog),button=sheet.locator(selector);
  await sheet.evaluate(el=>{
    // Take the original computed values before changing inherited sizes.
    const elements=[...el.querySelectorAll('p,label,button,h2,.eyebrow,#wax-bottom span')];
    const sizes=elements.map(node=>parseFloat(getComputedStyle(node).fontSize));
    elements.forEach((node,i)=>node.style.fontSize=sizes[i]*2+'px');
  });
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'enlarged type stays inside '+dialog);
  await button.focus();
  await button.scrollIntoViewIfNeeded();
  const reach=await button.evaluate(el=>{
    const r=el.getBoundingClientRect(),d=el.closest('dialog').getBoundingClientRect();
    return document.activeElement===el && r.top>=d.top-1 && r.bottom<=d.bottom+1;
  });
  assert.ok(reach,'focused enlarged action can be scrolled fully into view');
}

try {
  browser=await chromium.launch();
  for(const [width,height] of [[667,375],[568,320]]) {
    const ctx=await browser.newContext({viewport:{width,height},deviceScaleFactor:1,isMobile:true,hasTouch:true,reducedMotion:'reduce'});
    try {
      const page=await ctx.newPage();
      const button=name=>page.getByRole('button',{name,exact:true});
      await page.goto(service.url);
      await button('Walk in silence').tap();
      await button('Examine mooring ring').tap();
      await checkFrame(page,'#note-dialog',['#note-title','#note-text','#detail-art','.done','.close']);
      await enlargedAccess(page,'#note-dialog','.done');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#note-dialog').isVisible(),false);
      await button('Take a rubbing').tap();
      await checkFrame(page,'#wax-dialog',['#wax','#wax-lead','progress','#finish-wax','#leave-wax']);
      await button('Rub automatically').tap();
      await enlargedAccess(page,'#wax-dialog','#finish-wax');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('body').getAttribute('data-phase'),'found');

      // The shore is independently addressable through a valid saved crossing.
      await page.evaluate(()=>localStorage.setItem('low-water.walk.v1',JSON.stringify({
        version:1,phase:'shore',index:2,route:'slipway'
      })));
      await page.reload();
      await button('Hold up the rubbing').tap();
      await checkFrame(page,'#compare-dialog',['#tracing','label','#register','#compare-status','#compare-action','.close']);
      await enlargedAccess(page,'#compare-dialog','#compare-action');
      await page.keyboard.press('Enter');
      assert.equal(await button('Lower the sheet').count(),1);

      // Browser magnification is a separate check from enlarging only the type.
      const cdp=await ctx.newCDPSession(page);
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
      assert.equal(await page.evaluate(()=>visualViewport.scale),2);
      await page.locator('#register').focus();
      await page.keyboard.press('Home');
      assert.equal(await page.locator('#register').inputValue(),'0');
      await page.keyboard.press('End');
      await button('Lower the sheet').focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('body').getAttribute('data-phase'),'ending');
      console.log(width+'x'+height+': three first-frame tools, touch and keyboard, enlarged type and 2x browser magnification passed.');
    } finally { await ctx.close(); }
  }
} finally {
  await browser?.close();
  await service.close();
}
