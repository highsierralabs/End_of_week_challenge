import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
const local=await serve();
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:360,height:800},hasTouch:true});
  await page.goto(local.url);
  await page.locator('.nc-margin > summary').click();
  const note='I checked the scope <before> waking anyone.';
  await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
  await page.locator('.reading[data-id=clock] > summary').click();
  await page.locator('.nc-margin input[type=checkbox]').first().check();
  await page.reload();
  if(!await page.locator('.nc-margin').evaluate(el=>el.open)) await page.locator('.nc-margin > summary').click();
  assert.equal(await page.getByRole('textbox',{name:'Reason for this call'}).inputValue(),note);
  assert.equal(await page.locator('.nc-margin input[type=checkbox]:checked').count(),1);
  await page.locator('.order').first().click();await page.locator('#sign').click();
  await page.getByRole('button',{name:'Review event 01'}).click();
  await page.getByText(note,{exact:true}).waitFor();
  assert.equal(await page.locator('dialog textarea').count(),0);
  await page.getByRole('button',{name:'Close',exact:true}).click();
  for(let i=1;i<5;i++){await page.locator('.order').first().click();await page.locator('#sign').click();}
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save handover'}).click();
  const download=await pending;
  const text=await readFile(await download.path(),'utf8');
  assert.ok(text.includes('scope &lt;before&gt;'));assert.ok(!text.includes('scope <before>'));
  await page.getByRole('button',{name:'Share this night'}).click();
  assert.deepEqual([...new URL(await page.locator('#night-url').inputValue()).searchParams.keys()],['night']);
  console.log('PASS draft note and citations, reload, signing freeze, safe annotated export and annotation-free shared URL.');
} finally {await browser.close();await local.close();}
