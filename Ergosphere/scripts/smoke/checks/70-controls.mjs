// PURPOSE: Smoke check: every control a visitor can reach has a name a screen reader can say.
//          Opens each panel the page offers (the rail's "Show ..." buttons) and the settings
//          dialog, and lists every visible button, link, field and widget with no accessible
//          name (architecture.md section 8; AGENTS.md, "Every control has an accessible name").
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only controls`.
// OUTPUT:  how many controls were looked at in each view, and the markup of any without a name.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//
// The one thing to know before changing anything: the panels are found from the page's own
// "Show <title>" buttons, so a panel added by a build-out plan is covered without a change here.
import { unnamedControls } from '../harness.mjs';

export const check = {
  id: 'controls',
  where: ['desktop'],
  needs: [],
  async run(t) {
    const { page, hook } = t;
    await hook.load('solar-system');
    const shows = page.getByRole('button', { name: /^Show / });
    const titles = [];
    for (let i = 0; i < (await shows.count()); i++) titles.push(((await shows.nth(i).getAttribute('aria-label')) ?? (await shows.nth(i).textContent()) ?? '').replace(/^Show /, '').trim());
    const views = [];
    const look = async (what) => {
      const missing = await unnamedControls(page);
      const total = await page.evaluate(() => document.querySelectorAll('button, a[href], input, select, textarea, [role="slider"], [role="switch"], [role="tab"]').length);
      views.push(what);
      t.check(missing.length === 0, `every control has a name with ${what} open (${total} controls${missing.length ? `; ${missing.length} without: ${missing.slice(0, 3).join(' | ')}` : ''})`);
    };
    for (const title of titles.filter(Boolean)) {
      const show = page.getByRole('button', { name: `Show ${title}`, exact: true }).first();
      if (await show.count()) await show.click();
      await page.waitForTimeout(150);
      await look(title);
    }
    await page.getByRole('button', { name: 'Settings', exact: true }).first().click();
    await page.waitForTimeout(150);
    await look('the settings');
    await page.keyboard.press('Escape');
  },
};
