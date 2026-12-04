import assert from 'node:assert/strict';
import {mkdtemp, rmdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

// The live bench embeds its controller's function text in a downloaded HTML
// file. Exercise the actual production artifact after build-time optimization.
const site = await serve();
const folder = await mkdtemp(join(tmpdir(), 'night-clerk-bench-'));
const path = join(folder, 'bench.html');
let browser;
try {
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(site.url+'commission/index.html');
  await page.getByRole('tab', {name:'Gain stage'}).click();
  await page.getByRole('combobox').selectOption('loss');
  const expected = await page.getByRole('status').textContent();
  const pending = page.waitForEvent('download');
  await page.getByRole('button', {name:'Save offline bench'}).click();
  await (await pending).saveAs(path);

  const context = await browser.newContext({offline:true});
  const copy = await context.newPage();
  const errors = [];
  const requests=[];
  copy.on('pageerror', error => errors.push(error.message));
  copy.on('request', request => requests.push(request.url()));
  await copy.goto(pathToFileURL(path).href);
  assert.equal(await copy.getByRole('tab', {name:'Gain stage'}).getAttribute('aria-selected'), 'true');
  assert.equal(await copy.getByRole('combobox').inputValue(), 'loss');
  assert.equal(await copy.getByRole('status').textContent(), expected);
  assert.equal(await copy.getByRole('tab').count(),8);
  let checked=0;
  for (const tab of await copy.getByRole('tab').all()) {
    await tab.click();
    const panel = copy.getByRole('tabpanel');
    const select = panel.getByRole('combobox');
    for (const option of await select.locator('option').all()) {
      const value = await option.getAttribute('value');
      await select.selectOption(value);
      const visible = panel.locator('[data-condition]:visible');
      assert.equal(await visible.getAttribute('data-condition'), value);
      assert.equal(await panel.getByRole('status').textContent(), await visible.getAttribute('data-outcome'));
      const sectionId=await panel.getAttribute('id');
      const original=page.locator('#'+sectionId+' [data-condition="'+value+'"]');
      assert.equal(await visible.innerHTML(),await original.innerHTML());
      assert.equal(await visible.getAttribute('data-outcome'),await original.getAttribute('data-outcome'));
      checked++;
    }
  }
  assert.equal(checked,32);
  assert.match(await copy.locator('footer').textContent(),new RegExp('All '+checked+' readbacks'));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests,[pathToFileURL(path).href]);
  console.log('PASS downloaded file:// bench preserved the selected gain fault. All 32 conditions on eight instruments matched the live plates and sheets with zero requests beyond the local HTML document.');
} finally {
  await browser?.close();
  await site.close();
  await rm(path, {force:true});
  await rmdir(folder);
}
