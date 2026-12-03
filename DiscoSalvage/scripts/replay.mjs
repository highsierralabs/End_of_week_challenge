import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { flightPlan } from '../tests/flight-plan.js';

// Drive the production page through keyboard events. Only the seed and animation clock
// are fixed. The reference pilot never reads or writes the browser's game state.
export async function replay(browser, url, capture) {
  const plan = flightPlan(2);
  assert.equal(plan.g.status, 'won');
  const page = await browser.newPage({ viewport: { width: 1360, height: 840 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let render,
      clock = 0;
    window.requestAnimationFrame = (fn) => {
      render = fn;
      return 1;
    };
    window.paintTestFrame = () => {
      clock += 1000 / 60 + 0.0000001;
      render(clock);
    };
    localStorage.setItem('disco-salvage.sound', 'off');
  });
  await page.goto(url);
  const crop = { x: 40, y: 88, width: 1280, height: 720 };
  let frame = 0;
  if (capture) {
    await mkdir('shots/frames', { recursive: true });
    await page.screenshot({ path: 'shots/card.jpg', type: 'jpeg', quality: 94, clip: crop });
  }
  const captureFrame = async () =>
    page.screenshot({ path: 'shots/frames/' + String(frame++).padStart(4, '0') + '.png', clip: crop });
  if (capture)
    for (let i = 0; i < 12; i++) {
      await page.evaluate(() => {
        for (let j = 0; j < 5; j++) window.paintTestFrame();
      });
      await captureFrame();
    }
  await page.evaluate(() => {
    const original = Math.random;
    try {
      Math.random = () => 2.25 / 0xffffffff;
      document.querySelector('#launch').click();
    } finally {
      Math.random = original;
    }
    let held = {};
    window.runTestInputs = (seq) => {
      for (const next of seq) {
        if (next === 'advance') {
          if (document.querySelector('#signal').textContent !== 'SECTOR CLEAR')
            throw new Error('Sector handoff did not open');
          document.querySelector('#continue').click();
          held = {};
          continue;
        }
        for (const [key, code] of Object.entries({
          left: 'ArrowLeft',
          right: 'ArrowRight',
          up: 'ArrowUp',
          fire: 'Space',
        })) {
          if (!!held[key] !== !!next[key])
            window.dispatchEvent(
              new KeyboardEvent(next[key] ? 'keydown' : 'keyup', {
                code,
                bubbles: true,
                cancelable: true,
              }),
            );
        }
        held = next;
        window.paintTestFrame();
      }
    };
  });
  let cursor = 0;
  async function runTo(end) {
    while (cursor < end) {
      const stop = Math.min(end, cursor + 180);
      await page.evaluate((seq) => window.runTestInputs(seq), plan.seq.slice(cursor, stop));
      cursor = stop;
    }
  }
  if (capture) {
    // Real sweeps from one run. Start with a three-core delivery, then the rift and the live beams.
    for (const [start, frames] of [
      [50, 23],
      [1030, 19],
      [1520, 20],
      [4360, 8],
    ]) {
      await runTo(start);
      for (let i = 0; i < frames; i++) {
        await runTo(Math.min(plan.seq.length, cursor + 5));
        await captureFrame();
      }
    }
  }
  await runTo(plan.seq.length);
  assert.equal(await page.locator('#overlay-title').textContent(), 'Moon shattered');
  assert.equal(Number(await page.locator('#score').textContent()), plan.g.score);
  assert.equal(Number(await page.locator('#best').textContent()), plan.g.score);
  if (capture) await page.screenshot({ path: 'shots/ending.png', clip: crop });
  await page.reload();
  assert.equal(Number(await page.locator('#best').textContent()), plan.g.score);
  assert.deepEqual(errors, []);
  await page.close();
  console.log(
    'Seeded keyboard flight completed both cargo sectors, destroyed eight moon panels and persisted ' +
      plan.g.score +
      ' points.',
  );
}
