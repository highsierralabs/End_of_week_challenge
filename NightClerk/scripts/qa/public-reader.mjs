import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve(),code='J-0000020';
const choices=['watch','file','wake','wake','watch'];
const words=choices.join(' ').toUpperCase();
const privateNote='Private pencil note from the first clerk.';
const records=page=>page.evaluate(()=>JSON.stringify({...localStorage}));
async function check(engine) {
  const browser=await engine.launch();
  try {
    const senderContext=await browser.newContext();
    const sender=await senderContext.newPage();
    await sender.goto(site.url+'?night='+code);
    await sender.locator('.nc-margin > summary').click();
    await sender.getByRole('textbox',{name:'Reason for this call'}).fill(privateNote);
    for(let i=0;i<5;i++) {
      await sender.locator('.order').first().click();
      await sender.locator('#sign').click();
    }
    await sender.getByText('Compare two desks',{exact:true}).click();
    const link=sender.getByRole('link',{name:'Open blank worksheet',exact:true});
    const issued=new URL(await link.getAttribute('href'),sender.url());
    assert.equal(issued.search,'?night='+code);
    await sender.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('No clipboard');}}}));
    await sender.getByRole('button',{name:'Copy worksheet link'}).click();
    const address=sender.getByRole('textbox',{name:'Worksheet address'});
    assert.equal(await address.inputValue(),issued.href);
    assert.equal(await address.evaluate(el=>el===document.activeElement),true);
    await sender.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{window.copiedWorksheet=value;}}}));
    await sender.getByRole('button',{name:'Copy worksheet link'}).click();
    await sender.getByText('Worksheet link copied.').waitFor();
    assert.equal(await sender.evaluate(()=>window.copiedWorksheet),issued.href);
    const prior=await records(sender);
    const [senderCopy]=await Promise.all([sender.context().waitForEvent('page'),link.click()]);
    await senderCopy.locator('article').first().waitFor();
    assert.equal(await senderCopy.evaluate(()=>window.opener),null);
    assert.equal(await records(senderCopy),prior);
    const saving=sender.waitForEvent('download');
    await sender.getByRole('button',{name:'Save blank worksheet'}).click();
    const portable=await readFile(await (await saving).path(),'utf8');
    assert.equal(await senderCopy.evaluate(html=>{
      const file=new DOMParser().parseFromString(html,'text/html');
      return [...document.querySelectorAll('article')].every((event,i)=>event.outerHTML===file.querySelectorAll('article')[i].outerHTML);
    },portable),true);
    await senderCopy.close();
    const context=await browser.newContext({viewport:{width:320,height:640}});
    const reader=await context.newPage();
    await reader.goto(issued.href);
    await reader.locator('article').last().waitFor();
    assert.equal(await reader.locator('article').count(),5);
    assert.equal(await reader.locator('article .paper').count(),20);
    assert.equal(await reader.locator('input:checked').count(),0);
    assert.equal(await reader.getByRole('link',{name:'Work this night at the duty desk'}).getAttribute('href'),'./?night='+code);
    assert.ok(!await reader.locator('body').textContent().then(text=>text.includes(privateNote)));
    assert.equal(await records(reader),'{}');
    for(const [i,choice] of choices.entries()) {
      await reader.locator('fieldset').nth(i).locator('input[value="'+choice+'"]').check();
    }
    const receipt=await reader.getByRole('textbox',{name:'Your receipt'}).inputValue();
    assert.equal(receipt,code+' / '+words);
    await sender.getByRole('textbox',{name:'Other desk’s receipt'}).fill(receipt);
    await sender.getByRole('button',{name:'Compare calls'}).click();
    await sender.getByText('1 of 5 calls match.').waitFor();
    assert.equal(await records(sender),prior);
    assert.equal(await records(reader),'{}');
    if(engine===chromium) {
      assert.ok((await reader.pdf({format:'A4'})).byteLength>20000);
      for(const prefix of ['','C-','D2-','C2-']) {
        await reader.goto(site.url+'reader.html?night='+prefix+'0000020');
        await reader.locator('#receipt[data-night="'+prefix+'0000020"]').waitFor();
        assert.equal(await reader.locator('article .paper').count(),20);
      }
    }
    await reader.goto(site.url+'reader.html?night=too-short');
    await reader.getByText('This worksheet needs a valid night code.',{exact:false}).waitFor();
    assert.equal(await records(reader),'{}');
    await sender.getByRole('button',{name:'Logbook',exact:true}).click();
    await sender.getByRole('button',{name:'Keep station offline'}).click();
    await sender.getByText('Station saved for offline visits in this browser.').waitFor();
    await sender.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await sender.context().setOffline(true);
    const offline=await sender.context().newPage();
    await offline.goto(issued.href);
    await offline.locator('fieldset').last().waitFor();
    assert.equal(await offline.locator('input:checked').count(),0);
    assert.equal(await records(offline),prior);
    await context.route('**/optional-*.js',route=>route.fulfill({status:503,body:'Unavailable'}));
    await reader.goto(issued.href);
    await reader.getByRole('button',{name:'Retry worksheet'}).waitFor();
    await context.unroute('**/optional-*.js');
    await reader.getByRole('button',{name:'Retry worksheet'}).click();
    await reader.locator('#receipt fieldset, article fieldset').last().waitFor();
    assert.equal(await records(reader),'{}');
    console.log('PASS '+engine.name()+' sender, independent 320px public worksheet, same observations as portable file, receipt, private-state isolation, failed load recovery and offline address.');
  } finally {await browser.close();}
}
try {
  for(const engine of [chromium,firefox,webkit]) await check(engine);
} finally {await site.close();}
