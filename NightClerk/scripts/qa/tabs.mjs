import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
const site=await serve(), browser=await chromium.launch();
try {
  for(const fallback of [false,true]){
    const context=await browser.newContext();
    if(fallback)await context.addInitScript(()=>Object.defineProperty(navigator,'locks',{value:undefined}));
    const a=await context.newPage(),b=await context.newPage();
    await a.goto(site.url);
    await a.getByText('Saved on this device',{exact:true}).waitFor();
    await b.goto(site.url);
    await b.getByText('Saved on this device',{exact:true}).waitFor();
    await a.locator('.reading[data-id=clock] > summary').click();
    await b.locator('.reading[data-id=service] > summary').click();
    await a.locator('.order').first().click();await b.locator('.order').last().click();
    await Promise.all([a.locator('#sign').click(),b.locator('#sign').click()]);
    for(const p of [a,b]){
      await p.waitForFunction(()=>document.querySelector('.docket .count')?.textContent==='1 / 5 signed');
      await p.getByRole('button',{name:'Review event 01'}).click();
      assert.equal(await p.locator('dialog .follow .count').textContent(),'2 / 4 read before signing');
    }
    assert.equal(await a.locator('dialog .signed-note').textContent(),await b.locator('dialog .signed-note').textContent());
    await a.reload();
    await a.waitForFunction(()=>document.querySelector('.docket .count')?.textContent==='1 / 5 signed');
    await context.close();
  }
  const denied=await browser.newContext();
  await denied.addInitScript(()=>Object.defineProperty(window,'localStorage',{get(){throw new Error('Storage blocked');}}));
  const p=await denied.newPage();await p.goto(site.url);
  await p.getByText('This visit only',{exact:true}).waitFor();
  for(let i=0;i<5;i++){await p.locator('.order').first().click();await p.locator('#sign').click();await p.waitForFunction(n=>n===5?Boolean(document.querySelector('.handover')):document.querySelector('.docket .count')?.textContent===n+' / 5 signed',i+1);}
  await p.getByRole('button',{name:'Start another night'}).click();
  await p.getByRole('button',{name:'Logbook',exact:true}).click();await p.locator('[data-night="0000VSN"]').click();
  await p.getByRole('heading',{name:'Dawn handover'}).waitFor();
  console.log('PASS two real tabs share readings and exactly one signed call under Web Locks and IndexedDB, persistent reload, blocked-storage handover and in-tab archive.');
} finally {await browser.close();await site.close();}
