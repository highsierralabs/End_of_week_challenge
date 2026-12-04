import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { serve } from '../serve.mjs';

const require = createRequire(import.meta.url);
const axePath = require.resolve('axe-core/axe.min.js');
const server = await serve();
const browser = await chromium.launch();
async function audit(page, label) {
  await page.addScriptTag({ path: axePath });
  const issues = await page.evaluate(async () => {
    const report = await window.axe.run();
    return report.violations.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) }));
  });
  assert.deepEqual(issues, [], label + ' ' + JSON.stringify(issues));
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    label + ' must fit the screen',
  );
}
try {
  const page = await browser.newPage({
    viewport: { width: 320, height: 640 },
    hasTouch: true,
    isMobile: true,
    reducedMotion: 'reduce',
  });
  await page.goto(server.url);
  await audit(page, 'phone duty desk');
  await page.locator('.reading > summary').first().tap();
  await page.waitForFunction(() => document.querySelector('details.reading').dataset.seen);
  const read = page.locator('.reading-state').first();
  assert.equal(await read.isVisible(), true);
  assert.equal(await read.textContent(), 'Read');
  // The native radio determines the Android screen reader's focus bounds.
  for (const name of [/^File event/, /^Dawn watchlist/, /^Wake scientist/]) {
    const radio = page.getByRole('radio', { name });
    const row = radio.locator('..');
    const control = await radio.boundingBox();
    const label = await row.boundingBox();
    for (const size of ['width', 'height']) {
      assert.ok(Math.abs(control[size] - label[size]) <= 2, 'Radio must cover its visible order');
    }
    await row.tap({ position: { x: label.width - 5, y: label.height / 2 } });
    assert.equal(await radio.isChecked(), true);
  }
  await page.locator('.order').first().tap({ position: { x: 5, y: 10 } });
  assert.equal(await page.getByRole('radio', { name: /^File event/ }).isChecked(), true);
  await page.locator('#sign').tap();
  await page.getByRole('button', { name: /Review event 01/ }).waitFor();
  await audit(page, 'next slip with signed docket entry');
  await page.getByRole('button', { name: 'Review event 01' }).tap();
  const dialog = page.getByRole('dialog');
  await dialog.getByText('Read traces as text').tap();
  await dialog.locator('.reading > summary').nth(1).tap();
  assert.equal(await dialog.locator('.follow .count').textContent(), '1 / 4 read before signing');
  await audit(page, 'sealed slip');
  await page.getByRole('button', { name: 'Close', exact: true }).tap();
  await page.getByRole('button', { name: 'Field manual', exact: true }).tap();
  await audit(page, 'field manual');
  await page.keyboard.press('Escape');
  for (let i = 1; i < 5; i++) {
    await page.locator('.order').nth(1).tap();
    await page.locator('#sign').tap();
  }
  await page.getByRole('heading', { name: 'Dawn handover' }).waitFor();
  await audit(page, 'dawn');
  await page.getByRole('button', { name: /Open slip 01/ }).tap();
  assert.equal(await page.locator('dialog .follow .count').textContent(), '1 / 4 read before signing');
  await audit(page, 'dawn evidence');
  console.log(
    'PASS axe and 320-pixel layout on duty desk, signed review, field manual, dawn and opened handover; evidence frozen at signing.',
  );
} finally {
  await browser.close();
  await server.close();
}
