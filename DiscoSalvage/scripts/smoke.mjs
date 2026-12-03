import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { extname } from 'node:path';
import assert from 'node:assert/strict';
import { replay } from './replay.mjs';

const prefix = '/End_of_week_challenge/disco-salvage/';
const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  const name = path.slice(prefix.length) || 'index.html';
  if (!path.startsWith(prefix) || !/^[a-z.]+$/.test(name)) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = await readFile(new URL('../dist/' + name, import.meta.url));
    res.writeHead(200, { 'Content-Type': mime[extname(name)] });
    res.end(file);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const url = 'http://127.0.0.1:' + server.address().port + prefix;
const capture = process.argv.includes('--capture');
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await page.addInitScript(() => {
    const create = AudioContext.prototype.createDynamicsCompressor;
    AudioContext.prototype.createDynamicsCompressor = function () {
      const limiter = create.call(this),
        meter = this.createAnalyser();
      limiter.connect(meter);
      window.readAudioPeak = () => {
        const data = new Float32Array(meter.fftSize);
        meter.getFloatTimeDomainData(data);
        return data.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
      };
      return limiter;
    };
  });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url());
  });
  await page.goto(url);
  await page.locator('#launch').waitFor();
  if (capture) {
    await mkdir('shots', { recursive: true });
    await page.screenshot({ path: 'shots/title.png' });
  }
  await page.getByRole('button', { name: 'Flight manual' }).click();
  assert.ok(await page.locator('#guide').isVisible());
  await page.keyboard.press('Escape');
  await page.locator('#launch').click();
  await page.waitForFunction(() => window.readAudioPeak?.() > 0.001);
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('Space');
  await page.waitForTimeout(720);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('Space');
  await page.waitForFunction(() => Number(document.querySelector('#cargo').textContent) > 0);
  await page.keyboard.press('p');
  assert.equal(await page.locator('#overlay-title').textContent(), 'Paused');
  await page.getByRole('button', { name: 'Resume flight' }).click();
  await page.locator('#manual').click();
  await page.getByRole('button', { name: 'Close manual', exact: true }).last().click();
  await page.waitForFunction(() => document.querySelector('#signal').textContent === 'FLIGHT ACTIVE');
  await page.locator('#sound').click();
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false');
  if (capture) await page.screenshot({ path: 'shots/flight.png' });
  await page.reload();
  assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false');
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 1,
  });
  phone.on('pageerror', (err) => errors.push(err.message));
  await phone.goto(url);
  await phone.locator('#launch').waitFor();
  if (capture) await phone.screenshot({ path: 'shots/phone.png' });
  assert.ok(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await phone.locator('#launch').tap();
  for (const k of ['left', 'right', 'up', 'fire'])
    assert.ok(await phone.locator('[data-control=' + k + ']').isVisible());
  const touch = await phone.context().newCDPSession(phone);
  const points = [];
  for (const key of ['up', 'fire']) {
    const box = await phone.locator('[data-control=' + key + ']').boundingBox();
    points.push({ x: box.x + box.width / 2, y: box.y + box.height / 2, id: points.length + 1 });
  }
  await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points });
  assert.equal(await phone.locator('.touch .held').count(), 2);
  await phone.waitForFunction(() => Number(document.querySelector('#cargo').textContent) > 0);
  await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await phone.locator('#pause').tap();
  assert.equal(await phone.locator('#signal').textContent(), 'FLIGHT PAUSED');
  assert.deepEqual(errors, []);
  console.log(
    'Desktop flight, magnetic pickup, pause, guide, audio preference and mobile controls passed under ' +
      prefix,
  );
  await replay(browser, url, capture);
} finally {
  await browser?.close();
  await new Promise((resolve) => server.close(resolve));
}
