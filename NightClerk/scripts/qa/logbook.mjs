import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';
import { linkForNight } from '../../src/logbook/shelf.js';
const station = await serve();
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
try {
  const a = await context.newPage();
  await a.goto(station.url);
  await a.getByText('Saved on this device',{exact:true}).waitFor();
  // Hold the seal until after navigation. The incoming link must respect a
  // journaled signature even while the archived active desk still looks blank.
  const guard=await context.newPage();
  await guard.goto(station.url+'desk/station-mark.svg');
  await guard.evaluate(()=>new Promise(held=>{
    navigator.locks.request('sable-ridge.night-clerk.seal.0000VSN',()=>new Promise(release=>{
      window.releaseTestLock=release;
      held();
    }));
  }));
  await a.locator('.order').first().click();
  await a.locator('#sign').click();
  assert.equal(await a.evaluate(()=>JSON.parse(localStorage.getItem('sable-ridge.night-clerk.v1')).calls.length),0);
  assert.equal(await a.evaluate(()=>JSON.parse(sessionStorage.getItem('sable-ridge.pending.v1.0000VSN')).call),'file');
  const linked = linkForNight(station.url, 27);
  await a.goto(linked,{waitUntil:'commit'});
  await a.locator('.status-id').filter({hasText:'0000VSN'}).waitFor({state:'attached'});
  await guard.evaluate(()=>window.releaseTestLock());
  await guard.close();
  await a.getByRole('button', { name: 'Stay on this shift' }).click();
  assert.equal(await a.locator('.docket .count').textContent(), '1 / 5 signed');
  await a.goto(linked);
  await a.getByRole('button', { name: 'Open the linked night' }).click();
  await a.waitForFunction(()=>document.querySelector('.status-id')?.textContent==='Night 000000R');
  assert.equal(await a.locator('.docket .count').textContent(), '0 / 5 signed');
  await a.getByRole('button', { name: 'Logbook', exact: true }).click();
  await a.getByRole('button', { name: /Open night 0000VSN/ }).click();
  await a.waitForURL(url=>url.searchParams.get('night')==='0000VSN');
  assert.equal(await a.locator('.docket .count').textContent(), '1 / 5 signed');
  for (let i = 1; i < 5; i++) {
    await a.locator('.order').first().click();
    await a.locator('#sign').click();
  }
  const pending = a.waitForEvent('download');
  await a.getByRole('button', { name: 'Save handover' }).click();
  const download = await pending;
  const report = await readFile(await download.path(), 'utf8');
  assert.equal(download.suggestedFilename(), 'sable-ridge-0000vsn.html');
  assert.equal(report.match(/<article>/g).length, 5);
  await a.getByRole('button', { name: 'Share this night' }).click();
  const url = await a.locator('#night-url').inputValue();
  assert.equal(url, linkForNight(station.url, 41207));
  const fresh = await browser.newContext();
  const b = await fresh.newPage();
  await b.goto(url);
  await b.getByRole('heading', { name: 'Three knocks', exact: true }).waitFor();
  assert.equal(await b.locator('.docket .count').textContent(), '0 / 5 signed');
  await fresh.close();
  await a.getByRole('button', { name: 'Close', exact: true }).click();
  await a.getByRole('button', { name: 'Start another night' }).click();
  await a.waitForURL(url=>url.searchParams.get('night')?.startsWith('D2-'));
  await a.getByRole('button', { name: 'Logbook', exact: true }).click();
  await a.getByRole('button', { name: /Open night 0000VSN, Dawn handover/ }).click();
  await a.getByRole('heading', { name: 'Dawn handover' }).waitFor();
  assert.equal(await a.locator('.dawn-list article').count(), 5);
  console.log(
    'PASS accepting and declining a shared night, resuming a paused shift, keeping handovers, fresh spoiler-free link, portable download.',
  );
} finally {
  await browser.close();
  await station.close();
}
