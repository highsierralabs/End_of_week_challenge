import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve(),browser=await chromium.launch();
try {
  for(const blocked of [false,true]) {
    const context=await browser.newContext({viewport:{width:320,height:720},hasTouch:true});
    if(blocked) await context.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked for test');}}));
    const page=await context.newPage();
    const note='Café <meter> from south hut';
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(site.url+'?night=0000VSN');
    const logbook=page.getByRole('button',{name:'Logbook',exact:true});
    await logbook.click();
    assert.equal(await page.getByText('Find a signed slip',{exact:true}).count(),0);
    await page.keyboard.press('Escape');
    await page.locator('.reading[data-id=clock] > summary').click();
    await page.locator('.nc-margin > summary').click();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.locator('.nc-margin-options input[type=checkbox]').first().check();
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await page.getByRole('button',{name:'Review event 01'}).waitFor();
    const secondTitle=await page.locator('#work-title').textContent();
    const href=page.url();
    await logbook.click();
    const drawer=page.locator('.filing-drawer');
    assert.equal(await drawer.locator('input').count(),0);
    await drawer.locator('summary').press('Enter');
    const search=drawer.getByRole('searchbox');
    await search.fill('south CAFE');
    const results=drawer.getByRole('list',{name:'Signed slips'});
    const match=results.locator('li');
    assert.equal(await match.count(),1);
    await match.locator('summary').tap();
    assert.equal(await match.locator('blockquote').textContent(),note);
    assert.equal(await match.locator('meter').count(),0);
    assert.match(await match.innerText(),/Cited · Clock ledger/);
    assert.ok(!(await drawer.innerText()).includes(secondTitle));
    await search.fill('never written');
    assert.equal(await results.locator('li').count(),0);
    assert.equal(await drawer.getByRole('status').innerText(),'0 signed slips found.');
    assert.ok(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth));
    assert.equal(page.url(),href);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#work-title').textContent(),secondTitle);
    assert.deepEqual(errors,[]);
    await context.close();
  }
  console.log('PASS collapsed shelf, keyboard/touch search, signed citation and literal margin text at 320 px with persistent and refused storage.');
} finally {
  await browser.close();await site.close();
}
