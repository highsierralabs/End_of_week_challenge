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
  await a.locator('.order').first().click();
  await a.locator('#sign').click();
  const linked = linkForNight(station.url, 27);
  await a.goto(linked);
  await a.getByRole('button', { name: 'Stay on this shift' }).click();
  assert.equal(await a.locator('.docket .count').textContent(), '1 / 5 signed');
  await a.goto(linked);
  await a.getByRole('button', { name: 'Open the linked night' }).click();
  assert.equal(await a.locator('.docket .count').textContent(), '0 / 5 signed');
  await a.getByRole('button', { name: 'Logbook', exact: true }).click();
  await a.getByRole('button', { name: /Open night 0000VSN/ }).click();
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
