import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {makeNight} from '../../src/cases.js';

async function displayedProbe(recorder) {
  const parts=['Probe '+await recorder.locator('.nc-rec-clock').innerText(),
    ...await recorder.locator('.nc-rec-reading').allTextContents()];
  if(await recorder.locator('.nc-rec-pin-readout').isVisible()) {
    parts.push(await recorder.locator('.nc-rec-ref-time').innerText(),await recorder.locator('.nc-rec-interval').innerText());
  }
  return parts.join(' · ');
}

const local=await serve();
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true,reducedMotion:'reduce'});
  await page.goto(local.url);
  const recorder=page.locator('#recorder');
  const cursor=recorder.getByRole('slider',{name:'Inspect recording time'});
  const add=page.getByRole('button',{name:'Add probe reading',exact:true});
  const pencil=page.getByRole('textbox',{name:'Reason for this call'});
  await page.locator('.nc-margin > summary').tap();
  const note='I checked the scope <before> waking anyone.';
  await pencil.fill(note);
  await page.locator('.reading[data-id=clock] > summary').click();
  await page.locator('.nc-margin input[type=checkbox]').first().check();
  const first=makeNight(41207)[0];
  const entries=[note];
  for(const key of ['Home','End']) {
    await cursor.press(key);
    const pos=key==='Home'?0:-1;
    const stamp=await displayedProbe(recorder);
    assert.equal(stamp,'Probe '+(pos===0?0:first.durationMs)+' ms · A '+first.channels[0].samples.at(pos).toFixed(3)
      +' · B '+first.channels[1].samples.at(pos).toFixed(3));
    await add.press('Enter');
    assert.ok(await add.evaluate(el=>el===document.activeElement && el.matches(':focus-visible')));
    entries.push(stamp);
    assert.equal(await pencil.inputValue(),entries.join('\n'));
  }
  await recorder.getByText('Compare traces',{exact:true}).tap();
  await recorder.getByRole('button',{name:'Pin cursor'}).tap();
  await recorder.getByRole('button',{name:'Zoom 4 times'}).tap();
  await cursor.press('Home');
  const reverse=await displayedProbe(recorder);
  assert.ok(reverse.includes('Pin '+first.durationMs+' ms · after window · Interval −'+first.durationMs+' ms'));
  entries.push(reverse);
  const sealed=entries.join('\n');
  await add.tap();
  // Reload immediately after the action, before awaiting any save feedback.
  await page.reload();
  if(!await page.locator('.nc-margin').evaluate(el=>el.open)) await page.locator('.nc-margin > summary').click();
  assert.equal(await pencil.inputValue(),sealed);
  assert.equal(await page.locator('.nc-margin input[type=checkbox]:checked').count(),1);
  await page.locator('.order').first().click();await page.locator('#sign').click();
  await page.getByRole('button',{name:'Review event 01'}).waitFor();

  // A sealed review has its own instrument. The draft continues to cite event two.
  await cursor.press('Home');
  await recorder.getByText('Compare traces',{exact:true}).tap();
  await recorder.getByRole('button',{name:'Pin cursor'}).tap();
  await recorder.getByRole('button',{name:'Zoom 4 times'}).tap();
  await cursor.press('End');
  const forward=await displayedProbe(recorder);
  assert.match(forward,/Pin 0 ms · before window · Interval \+/);
  await page.getByRole('button',{name:'Review event 01'}).click();
  assert.equal(await page.locator('dialog .nc-margin-quote').textContent(),sealed);
  assert.match(await page.locator('dialog .nc-margin-cites').textContent(),/Clock ledger/);
  await page.getByRole('dialog').getByRole('slider').press('Home');
  assert.notEqual(await displayedProbe(page.locator('#review-recorder')),forward);
  assert.equal(await displayedProbe(recorder),forward);
  assert.equal(await page.locator('dialog textarea').count(),0);
  assert.equal(await page.getByRole('dialog').getByRole('button',{name:'Add probe reading'}).count(),0);
  await page.getByRole('button',{name:'Close',exact:true}).click();
  await page.locator('.nc-margin > summary').tap();
  const full='x'.repeat(280);
  await pencil.fill(full);
  await add.tap();
  await page.getByRole('status').filter({hasText:'Shorten the note'}).waitFor();
  assert.equal(await pencil.inputValue(),full);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await pencil.fill('');
  await add.tap();
  await page.getByRole('status').filter({hasText:'Probe reading added.'}).waitFor();
  assert.equal(await pencil.inputValue(),forward);
  for(let i=1;i<5;i++){await page.locator('.order').first().click();await page.locator('#sign').click();}
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save handover'}).click();
  const download=await pending;
  const text=await readFile(await download.path(),'utf8');
  assert.ok(text.includes('scope &lt;before&gt;'));assert.ok(!text.includes('scope <before>'));
  assert.ok(text.includes(reverse) && text.includes(forward));
  const paper=await browser.newPage();
  await paper.context().setOffline(true);
  await paper.emulateMedia({media:'print'});
  await paper.setContent(text);
  assert.equal(await paper.locator('article').first().locator('.nc-margin-quote').textContent(),sealed);
  assert.match(await paper.locator('article').first().locator('.nc-margin-cites').textContent(),/Clock ledger/);
  await paper.close();
  assert.equal(await page.getByRole('button',{name:'Add probe reading'}).count(),0);
  await page.getByRole('button',{name:'Share this night'}).click();
  assert.deepEqual([...new URL(await page.locator('#night-url').inputValue()).searchParams.keys()],['night']);
  console.log('PASS actual first/last samples, probe with reversed and forward offscreen pins, separate recorders, 280-character bound, 320px touch and keyboard feedback, immediate reload, signed citations and printable export.');
} finally {await browser.close();await local.close();}
