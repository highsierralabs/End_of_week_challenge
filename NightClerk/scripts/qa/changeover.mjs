import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {makeChangeoverNight} from '../../src/changeover/records.js';
import {nightCode} from '../../src/core.js';
import {serve} from '../serve.mjs';

const server=await serve(),browser=await chromium.launch();
const seed=72,code=nightCode(seed,'changeover'),ordinary=nightCode(seed);
const slips=makeChangeoverNight(seed);
const memo='Check the carbon before assuming the plug moved.';

async function at(page,n) {
  if(n===5) await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  else await page.waitForFunction(n=>document.querySelector('.docket .count')?.textContent===n+' / 5 signed',n);
}
async function sign(page,index,call) {
  await page.locator('.order').filter({has:page.locator('input[value="'+call+'"]')}).click();
  await page.locator('#sign').click();
  await at(page,index+1);
}
async function book(page) {await page.getByRole('button',{name:'Logbook',exact:true}).click();}
async function readEvent(page,index) {
  const slip=slips[index];
  assert.equal(await page.locator('#work-title').textContent(),slip.title);
  assert.equal(await page.locator('.crew-letter,.switchboard').count(),0);
  for(const reading of slip.checks) {
    const source=page.locator('.left-col .reading[data-id="'+reading.id+'"]');
    await source.locator(':scope > summary').click();
    const rows=source.locator('table tbody tr');
    await rows.first().waitFor();
    assert.deepEqual(await rows.evaluateAll(rs=>rs.map(r=>Array.from(r.cells,cell=>cell.textContent))),reading.exhibit.rows.map(r=>r.map(String)));
  }
}

try {
  const desk=await browser.newPage();
  await desk.goto(server.url+'?night='+ordinary);
  await sign(desk,0,'watch');
  await desk.goto(server.url+'?night='+code);
  await desk.getByRole('button',{name:'Open the linked night'}).click();
  await at(desk,0);
  await readEvent(desk,0);
  await desk.locator('.nc-margin > summary').click();
  await desk.getByRole('textbox',{name:'Reason for this call'}).fill(memo);
  await sign(desk,0,'watch');
  await readEvent(desk,1);
  await sign(desk,1,'watch');
  await book(desk);
  await desk.getByText('Move your shift to another device',{exact:true}).click();
  const offer=desk.waitForEvent('download');
  await desk.getByRole('button',{name:'Save shift file'}).click();
  const file=await offer;
  const buffer=await readFile(await file.path());
  assert.equal(JSON.parse(buffer).night,code);
  assert.ok(!buffer.toString().includes('changeLog'));
  assert.ok(await desk.getByRole('button',{name:new RegExp('Open night '+ordinary)}).isVisible());
  await desk.close();

  const phone=await browser.newContext({viewport:{width:320,height:720},hasTouch:true,isMobile:true});
  const page=await phone.newPage();
  await page.goto(server.url);
  await book(page);
  await page.getByRole('button',{name:'Keep station offline'}).click();
  await page.getByText('Station saved for offline visits in this browser.').waitFor();
  await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
  await phone.setOffline(true);
  await page.getByText('Move your shift to another device',{exact:true}).click();
  await page.getByLabel('Choose a shift file').setInputFiles({name:file.suggestedFilename(),mimeType:'application/json',buffer});
  await page.getByRole('button',{name:'Open this shift'}).click();
  await at(page,2);
  await page.reload();
  await at(page,2);
  await page.getByRole('button',{name:'Review event 01'}).click();
  assert.equal(await page.locator('.nc-margin-quote').textContent(),memo);
  assert.equal(await page.locator('.crew-letter,.switchboard').count(),0);
  await page.getByRole('button',{name:'Close',exact:true}).press('Enter');
  for(let i=2;i<5;i++) {await readEvent(page,i);await sign(page,i,slips[i].expected);}
  const route=page.locator('.switchboard');
  await route.locator('summary').tap();
  assert.equal(await route.locator('.switchboard-stop').count(),5);
  assert.equal(await route.locator('.switchboard-stop ul li').count(),slips.at(-1).changeLog.length);
  await route.locator('button').nth(2).press('Enter');
  assert.equal(await page.getByRole('dialog').getByRole('heading',{level:2}).textContent(),slips[2].title);
  await page.getByRole('button',{name:'Close',exact:true}).tap();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));

  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save handover'}).tap();
  const report=await pending;
  const reader=await browser.newContext({javaScriptEnabled:false,offline:true,viewport:{width:320,height:640}});
  const copy=await reader.newPage();
  // Playwright's download path has no HTML extension, so load the local document body explicitly.
  await copy.setContent(await readFile(await report.path(),'utf8'));
  assert.equal(await copy.getByRole('heading',{name:'Juniper change log'}).count(),1);
  assert.equal(await copy.locator('.switchboard a').count(),5);
  assert.equal(await copy.locator('article table').count(),20);
  assert.ok((await copy.locator('body').textContent()).includes(memo));
  assert.ok(await copy.evaluate(()=>document.documentElement.scrollWidth<=320));
  await reader.close();
  await book(page);
  await page.getByRole('button',{name:/Juniper changeover/}).tap();
  await at(page,0);
  assert.match(new URL(page.url()).searchParams.get('night'),/^J-[0-9A-Z]{7}$/);
  await phone.close();
  console.log('PASS linked five-slip posting, native source tables, same-seed archive, offline phone transfer and replay, dawn route book and script-free handover.');
} finally {await browser.close();await server.close();}
