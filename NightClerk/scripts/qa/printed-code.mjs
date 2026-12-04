import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {drawSlips} from '../../src/roster/dispatch.js';
import {identify} from '../../src/roster/identity.js';

const site=await serve(),browser=await chromium.launch();
const printed='J-0000020',privateNote='The desk retained the clock comparison.';
const logbook=page=>page.getByRole('button',{name:'Logbook',exact:true});
async function form(page) {
  await logbook(page).click();
  await page.getByText('Open a night by code',{exact:true}).click();
  return page.getByRole('textbox',{name:'Night code',exact:true});
}
async function submit(page,code) {
  const input=await form(page);
  await input.fill('  '+code.toLowerCase()+'  ');
  await input.press('Enter');
  await page.waitForFunction(code=>!document.querySelector('dialog[open]') &&
    new URL(location.href).searchParams.get('night')===code,code);
}
try {
  const issuer=await browser.newPage();
  await issuer.goto(site.url+'?night='+printed);
  const initialTitle=await issuer.locator('#work-title').innerText();
  for(let i=0;i<5;i++) {
    await issuer.locator('.order').first().click();
    await issuer.locator('#sign').click();
  }
  await issuer.getByText('Compare two desks',{exact:true}).click();
  const download=issuer.waitForEvent('download');
  await issuer.getByRole('button',{name:'Save blank worksheet'}).click();
  const paper=await readFile(await (await download).path(),'utf8');
  const code=paper.match(/id="receipt" data-night="([^"]+)"/)?.[1];
  assert.equal(code,printed);
  const receiver=await browser.newPage({viewport:{width:320,height:640},hasTouch:true});
  await receiver.goto(site.url);
  const incorrect=await form(receiver);
  const oldUrl=receiver.url();
  for(const bad of ['','C2-000020','J-00000200','X-0000020','ZZZZZZZ']) {
    await incorrect.fill(bad);
    await incorrect.press('Enter');
    assert.equal(await incorrect.getAttribute('aria-invalid'),'true');
    assert.equal(await incorrect.evaluate(el=>el===document.activeElement),true);
    assert.equal(receiver.url(),oldUrl);
    assert.match(await receiver.locator('#code-error').innerText(),/seven/);
  }
  assert.ok(await receiver.evaluate(()=>document.querySelector('dialog').scrollWidth<=document.querySelector('dialog').clientWidth));
  await receiver.keyboard.press('Escape');
  await submit(receiver,code);
  assert.equal(await receiver.locator('#work-title').innerText(),initialTitle);
  await receiver.locator('.docket .count').filter({hasText:'0 / 5 signed'}).waitFor();
  await receiver.locator('.nc-margin > summary').click();
  await receiver.getByRole('textbox',{name:'Reason for this call'}).fill(privateNote);
  await receiver.locator('.order').last().click();
  await receiver.locator('#sign').click();
  await receiver.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
  for(const edition of ['','D2-','C-','C2-']) {
    const next=edition+'0000020';
    await submit(receiver,next);
    assert.equal(await receiver.locator('#work-title').textContent(),drawSlips(identify(next))[0].title);
    await receiver.locator('.docket .count').filter({hasText:'0 / 5 signed'}).waitFor();
  }
  await submit(receiver,code);
  await receiver.goto(site.url);
  await receiver.getByRole('button',{name:'Review event 01'}).click();
  await receiver.getByText(privateNote,{exact:true}).waitFor();
  assert.match(await receiver.locator('dialog .signed-note').textContent(),/Wake scientist/);
  console.log('PASS printed worksheet to fresh desk, five editions on the same seed, invalid transcription, 320px keyboard and signed shelf recovery.');
} finally {await browser.close();await site.close();}
