import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { serve } from './serve.mjs';

const local = await serve();
let browser;
const capture = process.argv.includes('--capture');
async function shot(page,name) {
  if (!capture) return;
  await mkdir('shots',{recursive:true});
  await page.screenshot({ path:'shots/' + name + '.png', animations:'disabled' });
}
const errors = [];
function observe(page) {
  page.on('pageerror',e => errors.push(e.message));
  page.on('response',r => { if(r.status() >= 400) errors.push(String(r.status())+' '+r.url()); });
}
async function click(page,name) { await page.getByRole('button',{name,exact:true}).click(); }
async function rub(page, manual = false) {
  await click(page,'Take a rubbing');
  const dialog = page.locator('#wax-dialog');
  assert.ok(await dialog.isVisible());
  if (manual) {
    const box = await page.locator('#wax').boundingBox();
    for(let y = .18; y < .9; y += .09) {
      await page.mouse.move(box.x+box.width*.12,box.y+box.height*y);
      await page.mouse.down();
      await page.mouse.move(box.x+box.width*.88,box.y+box.height*y,{steps:16});
      await page.mouse.up();
    }
    assert.ok(await dialog.locator('progress').evaluate(el => el.value) > 0);
  }
  if(await page.getByRole('button',{name:'Rub automatically'}).isVisible()) await click(page,'Rub automatically');
  await shot(page,'impression');
  await click(page,'Lift the paper');
  assert.equal(await page.locator('body').getAttribute('data-phase'),'found');
}
async function finish(page, route) {
  await click(page,route === 'orchard' ? 'Orchard stair' : 'Old slipway');
  await rub(page); await click(page,'Walk to the school');
  await rub(page); await click(page,'Return to the village');
  await click(page, 'Hold up the rubbing');
  if (route === 'orchard') {
    const slider=page.locator('#register'); await slider.focus(); await slider.press('End');
  } else await click(page,'Align the sheet');
  await click(page,'Lower the sheet');
  const title = await page.locator('h1').innerText();
  assert.equal(title,route === 'orchard' ? 'The pear is still in season' : 'The swallow still goes to sea');
}
try {
  browser = await chromium.launch();
  const desk = await browser.newPage({viewport:{width:1360,height:860},deviceScaleFactor:1});
  observe(desk);
  await desk.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(...args) {
      if (args[0] instanceof AudioDestinationNode) {
        const analyser = this.context.createAnalyser();
        connect.call(this,analyser);
        window.audioPeak = () => {
          const buffer = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(buffer);
          return buffer.reduce((m,v)=>Math.max(m, Math.abs(v)),0);
        };
      }
      return connect.apply(this,args);
    };
  });
  await desk.goto(local.url);
  await shot(desk,'cover');
  await click(desk,'Walk with sound');
  await desk.waitForFunction(()=>window.audioPeak?.() > .001);
  await click(desk,'Examine mooring ring');
  assert.ok(await desk.locator('#note-dialog').isVisible());
  await desk.keyboard.press('Escape');
  assert.equal(await desk.getByRole('button',{name:'Examine mooring ring'}).getAttribute('data-read'),'true');
  await click(desk,'Open fieldbook, 0 impressions');
  const notes = desk.locator('#book-dialog .observations');
  await notes.locator('summary').click();
  await notes.getByRole('heading',{name:'Mooring ring'}).waitFor();
  assert.equal(await notes.locator('article').count(),1);
  await click(desk,'Close fieldbook');
  await shot(desk,'quay');
  await rub(desk,true); await click(desk,'Follow the road');
  await desk.reload(); await desk.getByRole('heading',{name:'Two ways inland'}).waitFor();
  await click(desk,'Open fieldbook, 1 impression');
  assert.equal(await desk.locator('.observations summary').textContent(),'One field note');
  await click(desk,'Close fieldbook');
  await finish(desk,'orchard'); await shot(desk,'return-orchard');
  await click(desk,'Open fieldbook, 3 impressions');
  assert.equal(await desk.locator('.sheet').count(),3);
  await click(desk,'Close fieldbook');
  await click(desk,'Revisit the fork'); await finish(desk,'slipway');
  await shot(desk,'return-slipway');
  const phone = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  observe(phone); await phone.goto(local.url); await shot(phone,'phone');
  assert.ok(await phone.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
  await phone.getByRole('button',{name:'Walk in silence'}).tap();
  await rub(phone); await click(phone,'Follow the road'); await finish(phone,'slipway');
  await phone.reload(); await phone.getByRole('heading',{name:'The swallow still goes to sea'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS nested production navigation, two endings, audio signal, manual wax, accessible rub, fieldbook, resume, touch and reduced motion.');
} finally { await browser?.close(); await local.close(); }
