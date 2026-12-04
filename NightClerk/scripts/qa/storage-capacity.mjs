import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
import {chromium} from 'playwright';
import {SAVE_KEY} from '../../src/core.js';
import {serve} from '../serve.mjs';

const server=await serve(),browser=await chromium.launch(),start=performance.now();
const code='D2-0000011',archiveKey='sable-ridge.night-clerk.shelf.v1.'+code;
const issued=['outpost','clock','service','health'];
const pendingKey='sable-ridge.pending.v1.'+code;
const errors=[];

async function sign(page,index,call){
  await page.locator('.order').filter({has:page.locator('[value="'+call+'"]')}).click();
  await page.locator('#sign').click();
  await page.waitForFunction(count=>count===5?!!document.querySelector('.handover'):
    document.querySelector('.docket .count')?.textContent===count+' / 5 signed',index+1);
}
async function mark(page,index,note) {
  const drawer=page.locator('.left-col .reading[data-id="'+issued[index]+'"]');
  await drawer.locator('summary').first().click();
  await page.waitForFunction(id=>document.querySelector('.left-col .reading[data-id="'+id+'"]').dataset.seen==='true',issued[index]);
  await page.locator('.nc-margin > summary').click();
  await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
  await page.locator('.nc-margin-options input').first().check();
  await page.waitForFunction(()=>document.querySelector('#save-state')?.textContent!=='Saving…');
}
async function disk(page){
  return page.evaluate(([active,archive,pending])=>({
    active:JSON.parse(localStorage.getItem(active)),archive:JSON.parse(localStorage.getItem(archive))?.shift,
    journal:JSON.parse(sessionStorage.getItem(pending)),status:document.querySelector('#save-state')?.textContent,
    failures:window.faultCount
  }),[SAVE_KEY,archiveKey,pendingKey]);
}
async function mode(page,name){await page.evaluate(name=>sessionStorage.setItem('quota.qa.mode',name),name);}
async function setup(){
  const context=await browser.newContext();
  await context.addInitScript(({active,archive,pending})=>{
    window.faultCount=0;
    const original=Storage.prototype.setItem;
    Storage.prototype.setItem=function(key,value){
      const fault=sessionStorage.getItem('quota.qa.mode');
      if((this===localStorage && ((fault==='active'&&key===active)||(['archive','private'].includes(fault)&&key===archive))) ||
         (this===sessionStorage && ['journal','private'].includes(fault)&&key===pending)){
        window.faultCount++;
        throw new DOMException('Quota test','QuotaExceededError');
      }
      return original.call(this,key,value);
    };
  },{active:SAVE_KEY,archive:archiveKey,pending:pendingKey});
  context.on('page',page=>page.on('pageerror',error=>errors.push(error.message)));
  const page=await context.newPage();
  await page.goto(server.url);
  for(let i=0;i<5;i++) await sign(page,i,'file');
  await page.goto(server.url+'?night='+code);
  await mark(page,0,'First sealed clock book.');
  await sign(page,0,'file');
  return {context,page};
}
async function checkSlip(page,slot,note,id){
  await page.locator('[data-review="'+slot+'"]').click();
  await page.getByRole('dialog').waitFor();
  assert.ok((await page.getByRole('dialog').innerText()).includes(note));
  assert.equal(await page.locator('dialog .reading[data-id="'+id+'"]').getAttribute('data-seen'),'true');
  await page.locator('dialog .close').click();
}
async function fillOrigin(page) {
  // Binary-search the actual localStorage write limit in this disposable origin.
  return page.evaluate(()=>{
    const key='quota.qa.filler';
    let lo=0,hi=16*1024*1024,refusals=0;
    while(lo<hi){
      const mid=Math.ceil((lo+hi)/2);
      try{localStorage.setItem(key,'x'.repeat(mid));lo=mid;}
      catch(e){if(e.name!=='QuotaExceededError')throw e;refusals++;hi=mid-1;}
    }
    return {characters:lo,refusals};
  });
}
try{
  {
    const {context,page}=await setup();
    const sister=await context.newPage();await sister.goto(server.url+'?night='+code);
    await mark(page,1,'Keep the active-pointer strip.');
    await mode(page,'active');await sign(page,1,'watch');
    const saved=await disk(page);
    assert.ok(saved.failures>0);assert.equal(saved.status,'Saved on this device');
    assert.deepEqual(saved.active.calls,['file']);assert.deepEqual(saved.archive.calls,['file','watch']);
    assert.equal(saved.journal,null);
    await sister.reload();await sister.locator('[data-review="1"]').waitFor();
    await checkSlip(sister,1,'Keep the active-pointer strip.','clock');
    await sign(sister,2,'wake');
    await mode(page,'ok');await sign(page,2,'file');
    assert.deepEqual((await disk(page)).archive.calls,['file','watch','wake']);
    await mode(page,'active');
    await page.locator('#shelf').click();
    await page.locator('[data-posting=comparison]').click();
    await page.locator('dialog').waitFor({state:'hidden'});
    const posted=page.url();
    await sign(page,0,'wake');
    assert.equal((await disk(page)).active.edition,'extended');
    const visitor=await context.newPage();
    await visitor.goto(posted);
    // The refused pointer still names the earlier, unfinished ordinary desk.
    await visitor.locator('#open-linked').click();
    await visitor.locator('dialog').waitFor({state:'hidden'});
    await visitor.locator('[data-review="0"]').waitFor();
    assert.equal(new URL(visitor.url()).searchParams.get('night'),new URL(posted).searchParams.get('night'));
    assert.equal(await visitor.locator('.docket .count').textContent(),'1 / 5 signed');
    await context.close();
  }
  {
    const {context,page}=await setup();
    await mode(page,'archive');
    await mark(page,1,'Preserve this private margin.');
    await sign(page,1,'watch');
    await mark(page,2,'Private third signed receipt.');
    await page.locator('.order').filter({has:page.locator('[value="wake"]')}).click();
    // Reload in the signing task, before the lock/IndexedDB action settles.
    await page.evaluate(()=>{document.querySelector('#sign').click();location.reload();});
    await page.locator('[data-review="2"]').waitFor();
    assert.equal(await page.locator('#save-state').textContent(),'This visit only');
    await page.reload();await page.locator('[data-review="2"]').waitFor();
    await checkSlip(page,1,'Preserve this private margin.','clock');
    await checkSlip(page,2,'Private third signed receipt.','service');
    const privateCopy=await disk(page);
    assert.deepEqual(privateCopy.archive.calls,['file']);assert.ok(privateCopy.journal);
    await mode(page,'ok');await mark(page,3,'After quota clears.');
    const restored=await disk(page);
    assert.equal(restored.status,'Saved on this device');assert.equal(restored.journal,null);
    assert.deepEqual(restored.archive.calls,['file','watch','wake']);
    for(const [i,note] of [[1,'Preserve this private margin.'],[2,'Private third signed receipt.'],[3,'After quota clears.']]){
      assert.equal(restored.archive.margins[i].note,note);
      assert.deepEqual(restored.archive.margins[i].cited,[issued[i]]);
      assert.deepEqual(restored.archive.opened[i],[issued[i]]);
    }
    const visitor=await context.newPage();await visitor.goto(server.url+'?night='+code);
    await checkSlip(visitor,2,'Private third signed receipt.','service');
    await context.close();
  }
  {
    const {context,page}=await setup();
    const sister=await context.newPage();await sister.goto(server.url+'?night='+code);
    await mode(page,'archive');await mark(page,1,'Local choice.');await sign(page,1,'watch');
    await mark(sister,1,'Remote signed receipt.');await sign(sister,1,'wake');
    await mode(page,'ok');
    await page.locator('.order').first().click();await page.locator('#sign').click();
    await page.waitForFunction(()=>document.querySelector('#announcer').textContent.includes('Another desk'));
    assert.deepEqual((await disk(page)).archive.calls,['file','wake']);
    await checkSlip(page,1,'Remote signed receipt.','clock');
    await page.reload();await checkSlip(page,1,'Remote signed receipt.','clock');
    await context.close();
  }
  {
    const {context,page}=await setup();
    const sister=await context.newPage();await sister.goto(server.url+'?night='+code);
    await mode(page,'archive');await mark(page,1,'Earlier private draft.');
    await mark(sister,1,'Newer shared draft.');
    await page.reload();await page.locator('.nc-margin > summary').click();
    assert.equal(await page.locator('textarea').inputValue(),'Newer shared draft.');
    await mode(page,'private');
    await sign(page,1,'watch');
    assert.equal((await disk(page)).status,'This visit only');
    await page.reload();await page.locator('#sign').waitFor();
    assert.equal(await page.locator('.docket .count').textContent(),'1 / 5 signed');
    await checkSlip(page,0,'First sealed clock book.','outpost');
    await context.close();
  }
  {
    const {context,page}=await setup();
    await mode(page,'journal');await mark(page,1,'Durable without a session journal.');await sign(page,1,'wake');
    assert.ok((await disk(page)).failures>0);
    await page.reload();await checkSlip(page,1,'Durable without a session journal.','clock');
    await mode(page,'ok');
    const full=await fillOrigin(page);
    assert.ok(full.refusals && full.characters>0);
    await mark(page,2,'Real browser quota.');await sign(page,2,'file');
    assert.equal((await disk(page)).status,'This visit only');
    const prior=await page.evaluate(()=>JSON.parse(localStorage.getItem('sable-ridge.night-clerk.shelf.v1.0000VSN')).shift);
    assert.deepEqual(prior.calls,Array(5).fill('file'));
    await page.evaluate(()=>localStorage.removeItem('quota.qa.filler'));
    await sign(page,3,'watch');
    const retained=await disk(page);
    assert.equal(retained.status,'Saved on this device');
    assert.deepEqual(retained.archive.calls,['file','wake','file','watch']);
    assert.equal(retained.archive.margins[2].note,'Real browser quota.');
    console.log('Real localStorage quota reached with '+full.characters+' filler characters; '+full.refusals+' rejected size probes.');
    await context.close();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS archive/active/journal failures, two immediate reloads, sibling conflict, fresh tab, preserved signed observations and actual quota recovery in '+((performance.now()-start)/1000).toFixed(1)+' s.');
}finally{await browser.close();await server.close();}
