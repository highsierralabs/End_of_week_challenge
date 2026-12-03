// Visitor-facing regression checks. Serve the built pages under their public
// path and use the controls a visitor has. Run with one browser name to repeat
// a single engine, or no arguments to cover Chromium, Firefox and WebKit.
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { serve } from '../scripts/serve.mjs';

const engines = { chromium, firefox, webkit };
const names = process.argv.slice(2);
if (names.some(name => !Object.hasOwn(engines, name))) {
  throw new Error('Choose chromium, firefox or webkit.');
}
const server = await serve();
const failures = [];

async function newVisitor(browser, options) {
  const context = await browser.newContext({ reducedMotion: 'reduce', ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', error => problems.push(error.message));
  page.on('response', response => {
    if (response.status() >= 400) problems.push(response.status() + ' ' + response.url());
  });
  return {
    page,
    async close() {
      await context.close();
      assert.deepEqual(problems, [], 'uncaught errors or failed requests');
    }
  };
}

function control(page, name) {
  return page.getByRole('button', { name, exact: true });
}

async function keyPress(page, name) {
  const target = control(page, name);
  await target.waitFor();
  for (const direction of ['Tab', 'Shift+Tab']) {
    for (let tries = 0; tries < 16; tries++) {
      if (await target.evaluate(button => button === document.activeElement)) {
        await page.keyboard.press('Enter');
        return;
      }
      await page.keyboard.press(direction);
    }
  }
  throw new Error('Unable to reach "' + name + '" by Tab.');
}

async function noSideScroll(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  assert.ok(overflow <= 1, 'page overflows horizontally by ' + overflow + 'px');
}

async function keyboardRub(page) {
  await keyPress(page, 'Take a rubbing');
  await page.locator('#wax-dialog[open]').waitFor();
  await noSideScroll(page);
  await keyPress(page, 'Rub automatically');
  await keyPress(page, 'Lift the paper');
  assert.equal(await page.locator('body').getAttribute('data-phase'), 'found');
}

async function enterQuietly(page) {
  const label = await control(page, 'Walk in silence').isVisible() ? 'Walk in silence' : 'Walk the causeway';
  await keyPress(page, label);
}

async function keyboardWalk(browser) {
  const visitor = await newVisitor(browser, { viewport: { width: 320, height: 568 } });
  const { page } = visitor;
  try {
    await page.goto(server.url);
    await noSideScroll(page);
    await enterQuietly(page);
    await keyPress(page, 'Examine mooring ring');
    await page.locator('#note-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await keyPress(page, 'Take a rubbing');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('body').getAttribute('data-phase'), 'arrival');
    await keyboardRub(page);
    await keyPress(page, 'Follow the road');
    await page.reload();
    await page.getByRole('heading', { name: 'Two ways inland' }).waitFor();
    for (const [route, ending] of [
      ['Orchard stair', 'The pear is still in season'],
      ['Old slipway', 'The swallow still goes to sea']
    ]) {
      await keyPress(page, route);
      await keyboardRub(page);
      await keyPress(page, 'Walk to the school');
      await keyboardRub(page);
      await keyPress(page, 'Return to the village');
      await keyPress(page, 'Read the ending');
      await page.getByRole('heading', { name: ending }).waitFor();
      await noSideScroll(page);
      await keyPress(page, 'Open fieldbook, 3 impressions');
      const book = page.locator('#book-dialog[open]');
      assert.equal(await book.locator('.sheet').count(), 3);
      const names = await book.ariaSnapshot();
      const identifier = route === 'Orchard stair' ? /bite|notch/i : /longer|unequal|uneven/i;
      assert.ok(identifier.test(names), 'fieldbook should describe the route mark for a nonvisual reader');
      await keyPress(page, 'Close fieldbook');
      if (route === 'Orchard stair') {
        await page.setViewportSize({width: 640, height: 320});
        await keyPress(page, 'Revisit the fork');
      }
    }
    await page.reload();
    await page.getByRole('heading', { name: 'The swallow still goes to sea' }).waitFor();
  } finally { await visitor.close(); }
}

async function soundReload(browser) {
  const visitor = await newVisitor(browser, { viewport: {width: 1100, height: 700} });
  const { page } = visitor;
  try {
    await page.goto(server.url);
    const supportsAudio = await page.evaluate(() => Boolean(window.AudioContext || window.webkitAudioContext));
    if (!supportsAudio) {
      const entry = control(page, 'Walk with sound');
      if (await entry.isVisible()) await keyPress(page, 'Walk with sound');
      else await enterQuietly(page);
      await page.getByRole('heading', {name:'The first stone'}).waitFor();
      assert.equal(await page.locator('#sound').getAttribute('aria-pressed'), 'false');
      return 'Web Audio unavailable; silent fallback reached the first stop';
    }
    await keyPress(page, 'Walk with sound');
    await page.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'true');
    await page.reload();
    const sound = page.locator('#sound');
    await sound.waitFor();
    const wanted = (await sound.getAttribute('aria-pressed')) !== 'true';
    await sound.click();
    await page.waitForFunction(value => document.getElementById('sound').getAttribute('aria-pressed') === value, String(wanted));
    // Establish explicit sound-on preference before the keyboard-only revisit.
    if (!wanted) await sound.click();
    await page.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'true');
    await page.reload();
    await keyPress(page, 'Take a rubbing');
    await page.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'true');
  } finally { await visitor.close(); }
}

async function noStorage(browser) {
  const visitor = await newVisitor(browser, { viewport: {width: 360, height: 640} });
  const { page } = visitor;
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() { throw new DOMException('Storage denied by visitor', 'SecurityError'); }
      });
    });
    await page.goto(server.url);
    await enterQuietly(page);
    await keyboardRub(page);
    await keyPress(page, 'Follow the road');
    await keyPress(page, 'Old slipway');
    await keyPress(page, 'Open fieldbook, 1 impressions');
    assert.equal(await page.locator('#book-dialog .sheet').count(), 1);
    await keyPress(page, 'Close fieldbook');
    await page.reload();
    await page.getByRole('heading', {name: 'Low Water'}).waitFor();
  } finally { await visitor.close(); }
}

async function touchRub(browser) {
  const visitor = await newVisitor(browser, {
    viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true
  });
  const { page } = visitor;
  try {
    const session = await page.context().newCDPSession(page);
    await page.goto(server.url);
    await control(page, 'Walk in silence').tap();
    await control(page, 'Take a rubbing').tap();
    const canvas = page.locator('#wax');
    await canvas.scrollIntoViewIfNeeded();
    let box = await canvas.boundingBox();
    assert.ok(box);
    // Physical pointer events emitted by the browser, including capture and
    // coalescing. This checks the mobile path separately from desktop mouse.
    let partial = false;
    for (let row = 0; row < 12; row++) {
      const y = box.y + box.height * (0.1 + row * 0.072);
      const left = box.x + box.width * 0.08;
      await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{x:left, y}] });
      for (let j = 1; j <= 10; j++) {
        const x = left + box.width * 0.084 * j;
        await session.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x, y}] });
      }
      await session.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
      const value = await page.locator('#wax-dialog progress').evaluate(p => p.value);
      if (!partial && value > 0 && value < 1) {
        partial = true;
        await page.reload();
        await page.locator('#wax-dialog[open]').waitFor();
        const restored = await page.locator('#wax-dialog progress').evaluate(p => p.value);
        assert.equal(restored, value, 'partial touch impression survives reload');
        await canvas.scrollIntoViewIfNeeded();
        box = await canvas.boundingBox();
        assert.ok(box);
      }
      if (value === 1) break;
    }
    assert.ok(partial, 'a partial impression appeared between touches');
    await control(page, 'Lift the paper').tap();
    await page.locator('body[data-phase="found"]').waitFor();
    await control(page, 'Open fieldbook, 1 impressions').tap();
    assert.equal(await page.locator('#book-dialog .sheet').count(), 1);
  } finally { await visitor.close(); }
}

try {
  for (const name of names.length ? names : Object.keys(engines)) {
    const browser = await engines[name].launch();
    try {
      const cases = [['keyboard routes and fieldbook', keyboardWalk], ['sound preference after reload', soundReload], ['storage denial', noStorage]];
      if (name === 'chromium') cases.push(['touch-only impression', touchRub]);
      for (const [label, run] of cases) {
        try {
          const detail = await run(browser);
          console.log('PASS ' + name + ' · ' + label + (detail ? ' (' + detail + ')' : ''));
        } catch (error) {
          const detail = name + ' · ' + label + ': ' + error.message;
          failures.push(detail);
          console.error('FAIL ' + detail);
        }
      }
    } finally { await browser.close(); }
  }
} finally { await server.close(); }
if (failures.length) process.exitCode = 1;
