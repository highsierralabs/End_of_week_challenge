import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site = await serve();
let browser;
try {
  browser = await chromium.launch();
  const context = await browser.newContext({viewport:{width:320,height:700},hasTouch:true,isMobile:true});
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const requests = [];
  const errors = [];
  page.on('request',r=>requests.push(r.url()));
  page.on('pageerror',e=>errors.push(e.message));
  const plate = site.url+'field-guide/archive/wwv-wheel.webp';
  async function enterClock() {
    await page.getByRole('button',{name:'Field manual',exact:true}).click();
    await page.getByRole('tab',{name:'Clock practice'}).click();
  }
  async function openSource() {
    await page.getByText('About the time mark',{exact:true}).press('Enter');
    await page.locator('.fg-nist-plate img').evaluate(img=>img.decode());
    assert.equal(await page.locator('.fg-nist-plate img').evaluate(img=>img.naturalWidth),656);
  }

  await page.goto(site.url, {waitUntil:'networkidle'});
  await page.locator('.reading summary').first().click();
  await enterClock();
  assert.ok(!requests.includes(plate),'The ordinary desk and clock practice should not fetch the plate.');
  await openSource();
  assert.equal(requests.filter(url=>url===plate).length,1);
  const status = page.locator('.fg-mark-answer');
  assert.match(await status.textContent(),/12 min 00 s · 800 ms · 1,000 Hz/);
  await page.getByRole('button',{name:'29 s',exact:true}).tap();
  assert.match(await status.textContent(),/29 s · No seconds pulse/);
  const second = page.getByRole('slider',{name:'Second in the minute'});
  await second.press('ArrowRight');
  assert.match(await status.textContent(),/30 s · 5 ms · 1,000 Hz/);
  await second.press('End');
  assert.match(await status.textContent(),/59 s · No seconds pulse/);
  await page.getByRole('combobox',{name:'Example minute'}).selectOption('0');
  assert.match(await status.textContent(),/00 min 00 s · 800 ms · 1,500 Hz/);
  const size = await page.locator('dialog').evaluate(el=>({client:el.clientWidth,scroll:el.scrollWidth,
    document:document.documentElement.scrollWidth,viewport:innerWidth}));
  assert.ok(size.scroll<=size.client && size.document<=size.viewport,JSON.stringify(size));
  await page.addScriptTag({path:createRequire(import.meta.url).resolve('axe-core/axe.min.js')});
  const issues = await page.evaluate(async()=> (await window.axe.run('.fg-archive',
    {runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations.map(v=>v.id));
  assert.deepEqual(issues,[]);
  await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'Logbook',exact:true}).click();
  await page.getByRole('button',{name:'Keep station offline'}).click();
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await context.setOffline(true);
  await page.reload();
  await enterClock();
  await openSource();
  const popup = page.waitForEvent('popup');
  await page.getByRole('link',{name:'Open full-size plate',exact:true}).click();
  const original = await popup;
  await original.waitForLoadState();
  assert.equal(original.url(),plate);
  assert.equal(await original.locator('img').evaluate(img=>img.naturalWidth),656);
  assert.ok(requests.every(url=>url.startsWith(site.url)));
  assert.deepEqual(errors,[]);
  console.log('PASS constrained 320 px, source-only plate fetch, keyboard/touch minute controls, scoped WCAG A/AA, disconnected source and original-size wheel.');
} finally {
  await browser?.close();
  await site.close();
}
