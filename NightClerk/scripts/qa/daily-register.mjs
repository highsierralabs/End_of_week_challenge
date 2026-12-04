import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';
import {codeOf,dailyPosting} from '../../src/roster/identity.js';

const site=await serve();
const code=day=>codeOf(dailyPosting(new Date(day+'T12:00:00Z')));
try {
  for(const engine of [chromium,firefox,webkit]) {
    const browser=await engine.launch();
    try {
      const page=await browser.newPage({viewport:{width:320,height:710},timezoneId:'Pacific/Kiritimati'});
      const log=()=>page.getByRole('button',{name:'Logbook',exact:true}).click();
      const book=page.getByRole('dialog');
      await page.clock.setFixedTime(new Date('2028-02-29T23:59:58Z'));
      await page.goto(site.url);
      await log();
      const today=book.getByRole('button',{name:/Daily duty/});
      assert.match(await today.innerText(),/2028-02-29 UTC/);
      await page.clock.setFixedTime(new Date('2028-03-01T00:00:02Z'));
      await today.click();
      await page.waitForURL(url=>url.searchParams.get('night')===code('2028-02-29'));
      const title=await page.locator('#work-title').textContent();
      await page.locator('.order').first().click();
      await page.locator('#sign').click();
      await page.getByRole('button',{name:'Review event 01'}).waitFor();
      await log();
      assert.match(await today.innerText(),/2028-03-01 UTC/);
      await today.click();
      await page.waitForURL(url=>url.searchParams.get('night')===code('2028-03-01'));
      await log();
      const register=book.getByText('Previous six daily postings');
      await register.focus();
      await page.keyboard.press('Enter');
      const date=book.getByLabel('Duty date (UTC)');
      await date.focus();
      assert.equal(await date.inputValue(),code('2028-02-29'));
      assert.equal(await date.locator('option').count(),6);
      const action=book.getByRole('button',{name:'Open selected night'});
      await action.focus();
      await page.keyboard.press('Enter');
      await page.waitForURL(url=>url.searchParams.get('night')===code('2028-02-29'));
      await page.getByRole('button',{name:'Review event 01'}).waitFor();
      const other=await browser.newPage({timezoneId:'America/Adak'});
      await other.goto(page.url());
      assert.equal(await other.locator('#work-title').textContent(),title);
      assert.equal(await other.locator('.crew-letter').count(),0);
      console.log('PASS '+engine.name()+' leap-day roster held over midnight, new UTC date on reopen, keyboard register, signed progress and fresh independent link.');
    } finally { await browser.close(); }
  }
} finally { await site.close(); }
