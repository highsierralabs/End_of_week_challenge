import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
const baseline=process.argv.includes('--baseline');
try {
  for(const [engine,width] of baseline?[[chromium,320]]:[[chromium,320],[webkit,390],[firefox,1100]]) {
    const browser=await engine.launch();
    try {
      const page=await browser.newPage({viewport:{width,height:700},hasTouch:width<500});
      await page.goto(site.url+'?night=C-000000E');
      for(let i=0;i<5;i++){await page.locator('.order').first().click();await page.locator('#sign').click();}
      await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
      const titles=await page.locator('[data-review]').evaluateAll(buttons=>buttons.map(b=>b.getAttribute('aria-label')));
      async function replaceOpen(selector) {
        await page.evaluate(selector=>new Promise(resolve=>{
          const old=document.querySelector('#book');
          old.addEventListener('close',()=>requestAnimationFrame(()=>resolve(null)),{once:true});
          old.querySelector('.close').click();
          const opener=document.querySelector(selector);
          opener.focus();
          opener.click();
        }),selector);
      }
      await page.getByRole('button',{name:'Logbook',exact:true}).click();
      await replaceOpen('[data-review="0"]');
      if(baseline){
        assert.ok(await page.locator('#book').evaluate(el=>el.open && el.childElementCount===0));
        console.log('OBSERVED empty open review after an earlier dialog close.');
        continue;
      }
      for(const i of [0,1,2,1]) {
        if(i!==0) await replaceOpen('[data-review="'+i+'"]');
        const heading=await page.locator('#book-title').textContent();
        assert.ok(titles[i].includes(heading));
        const play=page.locator('#book').getByRole('button',{name:'Play capture',exact:true});
        await play.click();
        await page.locator('#book').getByRole('button',{name:'Pause capture',exact:true}).waitFor();
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!document.querySelector('#book').open);
      await page.locator('[data-review="3"]').press('Enter');
      await page.getByRole('dialog').getByRole('heading',{name:await page.locator('#book-title').textContent(),exact:true}).first().waitFor();
      await replaceOpen('#roster');
      await page.getByRole('heading',{name:'Station logbook'}).waitFor();
      assert.equal(new URL(page.url()).hash,'');
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>document.activeElement?.id==='roster' && !document.querySelector('#book').childElementCount);
      await page.getByRole('button',{name:'Field manual',exact:true}).click();
      await page.getByRole('heading',{name:'Standing orders'}).waitFor();
      await replaceOpen('[data-review="4"]');
      assert.ok(titles[4].includes(await page.locator('#book-title').textContent()));
      assert.equal(await page.locator('dialog').count(),1);
      console.log('PASS '+engine.name()+' rapid dismiss/reopen, four playing sealed sheets, native keyboard dismissal, clean sheet history, current focus and manual replacement.');
    } finally {await browser.close();}
  }
} finally {await site.close();}
