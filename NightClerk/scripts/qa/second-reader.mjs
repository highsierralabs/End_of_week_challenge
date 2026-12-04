import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
let browser;
const firstNote='Private note from the first desk.';
const secondNote='Private note from the second desk.';

async function play(page,code,choices,note) {
  await page.goto(site.url+'?night='+code);
  await page.locator('.nc-margin > summary').click();
  await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
  const titles=[];
  for(const [i,call] of choices.entries()) {
    await page.waitForFunction(i=>document.querySelector('.docket .count')?.textContent===i+' / 5 signed',i);
    titles.push(await page.locator('#work-title').textContent());
    assert.equal(await page.locator('.second-reader').count(),0,'Receipt remains sealed until dawn');
    await page.getByRole('radio',{name:call,exact:true}).check();
    await page.getByRole('button',{name:'Sign & continue'}).click();
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await page.waitForLoadState('networkidle');
  const panel=page.locator('details.second-reader');
  assert.equal(await panel.evaluate(el=>el.open),false);
  return {panel,titles};
}

async function exercise(code) {
  const a=await browser.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true});
  const b=await browser.newPage({viewport:{width:1280,height:800}});
  await a.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:undefined}));
  const choices=['File event','Dawn watchlist','Wake scientist','File event','Dawn watchlist'];
  const otherCalls=[...choices];
  otherCalls[3]='Wake scientist';
  const {panel:mine,titles}=await play(a,code,choices,firstNote);
  const {panel:theirs}=await play(b,code,otherCalls,secondNote);
  await theirs.locator('summary').press('Enter');
  const theirReceipt=await theirs.getByRole('textbox',{name:'Your receipt'}).inputValue();
  const before=await a.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)]));
  const requests=[];
  a.on('request',r=>requests.push(r.url()));
  await mine.locator('summary').tap();
  const ownReceipt=await mine.getByRole('textbox',{name:'Your receipt'}).inputValue();
  assert.equal(ownReceipt,code+' / FILE WATCH WAKE FILE WATCH');
  assert.equal(theirReceipt,code+' / FILE WATCH WAKE WAKE WATCH');
  await mine.getByRole('button',{name:'Copy your receipt'}).tap();
  await mine.getByText(/Receipt selected/).waitFor();
  assert.ok(await mine.getByRole('textbox',{name:'Your receipt'}).evaluate(el=>el.selectionStart===0 && el.selectionEnd===el.value.length));
  const input=mine.getByRole('textbox',{name:'Other desk’s receipt'});
  const submit=mine.getByRole('button',{name:'Compare calls'});
  for(const [value,message] of [
    [code.startsWith('C-')?theirReceipt.slice(2):'C-'+theirReceipt,/Your desk worked/],
    [theirReceipt.replace('SABLE','SABLF'),/Your desk worked/],
    ['<script>bad receipt</script>',/Enter the night code/]
  ]) {
    await input.fill(value);
    await submit.tap();
    await mine.getByText(message).waitFor();
    assert.equal(await input.getAttribute('aria-invalid'),'true');
    assert.equal(await mine.locator('table').count(),0);
  }
  await input.fill(ownReceipt);
  await submit.tap();
  await mine.getByText('5 of 5 calls match.').waitFor();
  assert.equal(await mine.locator('tbody tr').count(),5);
  await input.fill(theirReceipt);
  assert.equal(await mine.locator('table').count(),0,'Editing an input clears stale results');
  await input.press('Tab');
  assert.ok(await submit.evaluate(el=>el===document.activeElement));
  await a.keyboard.press('Enter');
  await mine.getByText('4 of 5 calls match.').waitFor();
  const difference=mine.locator('tbody tr').filter({hasText:'Different call'});
  assert.equal(await difference.count(),1);
  assert.ok((await difference.innerText()).includes(titles[3]));
  assert.equal(await difference.locator('td').first().textContent(),'File event');
  assert.match(await difference.locator('td').last().textContent(),/Wake scientist/);
  assert.ok(await a.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  assert.equal(await a.evaluate(()=>JSON.stringify([Object.entries(localStorage),Object.entries(sessionStorage)])),before);
  assert.deepEqual(requests,[],'Reading and comparing receipts needs no network');
  await a.getByRole('button',{name:'Share this night'}).tap();
  assert.equal(await a.locator('#night-url').inputValue(),site.url+'?night='+code);
  await a.getByRole('button',{name:'Close',exact:true}).tap();
  const pending=a.waitForEvent('download');
  await a.getByRole('button',{name:'Save handover'}).tap();
  const download=await pending;
  const packet=await readFile(await download.path(),'utf8');
  assert.ok(packet.includes(ownReceipt) && packet.includes(firstNote));
  assert.ok(!packet.includes(theirReceipt) && !packet.includes(secondNote));
  await a.reload();
  await a.getByRole('heading',{name:'Dawn handover'}).waitFor();
  await mine.locator('summary').tap();
  assert.equal(await input.inputValue(),'');
  assert.equal(await mine.getByRole('textbox',{name:'Your receipt'}).inputValue(),ownReceipt);
  await a.close();
  await b.close();
  console.log('PASS',code,'independent desks, dawn-only receipts, wrong night/edition, invalid input, five matching calls, one disagreement, keyboard and 320px layout, unchanged saves, no comparison requests, seed-only link and printable own receipt.');
}

try {
  browser=await chromium.launch();
  for(const code of ['00SABLE','C-00SABLE']) await exercise(code);
} finally {await browser?.close();await site.close();}
