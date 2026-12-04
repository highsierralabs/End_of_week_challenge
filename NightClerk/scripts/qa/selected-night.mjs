import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {SAVE_KEY} from '../../src/core.js';

const site=await serve(),browser=await chromium.launch();
const old='D2-0000020',target='J-0000020';
const note='Clock and route were checked before the signature. '.repeat(5);
try {
  for(const refuse of [false,true]) {
    const context=await browser.newContext();
    await context.addInitScript(key=>{
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(name,value){
        if(this===localStorage && name===key && window.refuseSelection) throw new DOMException('Simulated refusal','QuotaExceededError');
        try {return write.call(this,name,value);}
        catch(error){if(this===localStorage && name===key && error.name==='QuotaExceededError') window.fullActiveRefused=true;throw error;}
      };
    },SAVE_KEY);
    const page=await context.newPage();
    await page.goto(site.url+'?night='+target);
    await page.locator('.nc-margin > summary').click();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.locator('.order').first().click();await page.locator('#sign').click();
    await page.getByRole('button',{name:'Review event 01'}).waitFor();
    await page.goto(site.url+'?night='+old);
    await page.locator('#open-linked').click();
    await page.waitForURL(url=>url.searchParams.get('night')===old);
    await page.locator('#book').waitFor({state:'hidden'});
    if(refuse) {
      await page.evaluate(()=>{window.refuseSelection=true;});
    } else {
      const capacity=await page.evaluate(()=>{
        const filler='selection-qa.filler';
        let low=0,high=8*1024*1024;
        while(low<high){
          const middle=Math.ceil((low+high)/2);
          try{localStorage.setItem(filler,'x'.repeat(middle));low=middle;}
          catch(error){if(error.name!=='QuotaExceededError') throw error;high=middle-1;}
        }
        localStorage.setItem(filler,'x'.repeat(low-32));
        return low;
      });
      assert.ok(capacity>0);
    }
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await page.locator('[data-night="'+target+'"]').click();
    await page.waitForURL(url=>url.searchParams.get('night')===target);
    const active=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)),SAVE_KEY);
    assert.equal(active.edition,refuse?'extended':'changeover');
    if(!refuse) {
      assert.ok(await page.evaluate(()=>window.fullActiveRefused));
      assert.equal(active.calls.length,0);
    } else assert.match(await page.locator('#save-state').textContent(),/reopen this night/);
    const generic=await context.newPage();
    await generic.goto(site.url);
    if(refuse) {
      await generic.getByRole('button',{name:'Logbook',exact:true}).click();
      await generic.locator('[data-night="'+target+'"]').click();
    }
    await generic.getByRole('button',{name:'Review event 01'}).click();
    assert.ok((await generic.getByRole('dialog').innerText()).includes(note.trim()));
    await generic.getByRole('button',{name:'Close',exact:true}).click();
    if(!refuse){
      await generic.goto(site.url+'?night='+old);
      await generic.getByRole('button',{name:'Stay on this shift'}).click();
      await generic.getByRole('button',{name:'Review event 01'}).waitFor();
    }
    await context.close();
  }
  console.log('PASS actual browser quota, compact active identity on generic launch, linked unfinished-desk protection and truthful logbook fallback under complete pointer refusal.');
} finally {await browser.close();await site.close();}
