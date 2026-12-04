import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve(), browser=await chromium.launch();
try {
  const context=await browser.newContext({viewport:{width:320,height:704},hasTouch:true});
  const page=await context.newPage();
  const requests=[];
  page.on('request',req=>requests.push(req.url()));
  await page.goto(site.url);
  await page.getByRole('button',{name:'Logbook',exact:true}).click();
  await page.getByRole('button',{name:'Keep station offline'}).click();
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button',{name:'Field manual',exact:true}).click();
  await page.getByRole('tab',{name:'Signal paths'}).press('Enter');
  await page.getByText('Explorer I & III · When a counter went quiet',{exact:true}).press('Enter');
  await page.getByText('Read the orbit tape and bench report',{exact:true}).press('Enter');
  const input=page.getByRole('slider',{name:'Input counts per second'});
  const reading=page.locator('.history-reading');
  assert.match(await reading.innerText(),/2,130 .* 1,502 apparent/);
  await page.getByRole('button',{name:'Try 13,300'}).tap();
  assert.match(await reading.innerText(),/13,300 .* 1,502 apparent/);
  const highX=Number(await page.locator('.history-point').getAttribute('cx'));
  await page.getByRole('button',{name:'Try 2,130'}).press('Space');
  assert.ok(Number(await page.locator('.history-point').getAttribute('cx'))<highX);
  await input.press('End');
  assert.equal(await input.inputValue(),'25000');
  await input.press('Home');
  assert.match(await reading.innerText(),/^0 input counts\/s → 0 apparent/);
  await page.getByText('Equation and source',{exact:true}).press('Enter');
  assert.ok(await page.getByRole('link',{name:'Ludwig, 1961, p. iv, equation 1'}).isVisible());
  assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
  assert.ok(requests.every(url=>url.startsWith(site.url)));
  console.log('PASS both published examples, independent cursor positions, keyboard endpoints, citations and a disconnected 320 px manual.');
} finally {
  await browser.close();
  await site.close();
}
