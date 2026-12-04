import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';

const site=await serve();
const browser=await chromium.launch();

async function directListeners(session,target) {
  const group='sustained-listeners';
  const {result}=await session.send('Runtime.evaluate',{expression:target,objectGroup:group});
  try {
    const {listeners}=await session.send('DOMDebugger.getEventListeners',{objectId:result.objectId,depth:0});
    return listeners.map(listener=>listener.type).sort();
  } finally {
    await session.send('Runtime.releaseObjectGroup',{objectGroup:group});
  }
}

async function archive(page){
  await page.locator('#shelf').click();
  await page.locator('.shelf-list').waitFor();
  return page.locator('.shelf-list li').count();
}

async function recorder(page,root,audible) {
  const panel=page.locator(root);
  const plot=panel.getByRole('slider');
  await plot.focus();
  await page.keyboard.press('Home');
  assert.equal(await plot.getAttribute('aria-valuenow'),'0');
  await page.keyboard.press('ArrowRight');
  assert.equal(await plot.getAttribute('aria-valuenow'),'1');
  if(audible) await panel.getByLabel('Replay sound').selectOption('both');
  await panel.locator('.nc-replay-play').click();
  await page.waitForFunction(root=>Number(document.querySelector(root+' [role=slider]').getAttribute('aria-valuenow'))>2,root);
}

async function series(blocked,length) {
  const context=await browser.newContext({viewport:{width:890,height:830},reducedMotion:'reduce'});
  // Keep session storage functional, as in a browser that denies persistent
  // writes. A foreign key verifies that cleanup targets only a retired shift.
  await context.addInitScript(blocked=>{
    if(blocked) Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Denied','SecurityError');}});
    sessionStorage.setItem('unrelated.qa.sentinel','keep');
  },blocked);
  const page=await context.newPage();
  const session=await context.newCDPSession(page);
  const audio=new Map(),errors=[],checkpoints=[],codes=[];
  let created=0,running=0;
  session.on('WebAudio.contextCreated',({context})=>{created++;audio.set(context.contextId,context.contextState);});
  session.on('WebAudio.contextChanged',({context})=>{
    if(context.contextState==='running') running++;
    audio.set(context.contextId,context.contextState);
  });
  session.on('WebAudio.contextWillBeDestroyed',({contextId})=>audio.delete(contextId));
  await session.send('WebAudio.enable');
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.goto(site.url);
    const epoch=await page.evaluate(()=>performance.timeOrigin);
    await archive(page);
    await page.locator('[data-posting=daily]').click();
    await page.locator('dialog').waitFor({state:'hidden'});
    const daily=new URL(page.url()).searchParams.get('night');
    for(let night=1;night<=length;night++){
      const code=new URL(page.url()).searchParams.get('night');
      assert.ok(code && !codes.includes(code));
      codes.push(code);
      for(let slot=0;slot<5;slot++){
        await page.locator('#recorder').waitFor();
        assert.equal(await page.locator('#sign').count(),1);
        assert.equal(await page.locator('#recorder .nc-replay').count(),1);
        const id=['clock','service','outpost','health','clock'][slot];
        await page.locator('.left-col .reading[data-id="'+id+'"] > summary').click();
        await page.waitForFunction(id=>document.querySelector('.left-col .reading[data-id="'+id+'"]').dataset.seen==='true',id);
        if(slot===0){
          await page.locator('.nc-margin > summary').click();
          await page.locator('.nc-margin-text').fill('Retain the clock paper for night '+night+'.');
          await recorder(page,'#recorder',night%2===1);
        }
        await page.locator('.order').nth((slot+night)%3).click();
        await page.locator('#sign').click();
        await page.waitForFunction(n=>n===5?Boolean(document.querySelector('.handover')):
          document.querySelector('.docket .count')?.textContent===n+' / 5 signed',slot+1);
        if(slot===0){
          await page.locator('[data-review="0"]').click();
          await page.locator('dialog .signed-note').waitFor();
          assert.equal(await page.locator('dialog .crew-letter').count(),0);
          assert.ok((await page.locator('dialog').textContent()).includes('Retain the clock paper for night '+night+'.'));
          await recorder(page,'#review-recorder',night%2===0);
          await page.locator('dialog .close').click();
        }
      }
      await page.locator('.handover').waitFor();
      assert.equal(await page.locator('.dawn-list article').count(),5);
      await page.locator('[data-review="0"]').click();
      await page.locator('dialog .crew-letter').waitFor();
      await page.locator('dialog .reading[data-id=clock] > summary').click();
      await page.locator('dialog .reading[data-id=clock] .exhibit-slot').waitFor();
      await page.locator('dialog .close').click();

      if(night===1 || night%4===0 || night===length){
        const shelf=await archive(page);
        assert.ok(shelf<=12);
        if(night>1){
          const prior=codes.at(-2);
          await page.locator('[data-night="'+prior+'"]').click();
          await page.locator('dialog').waitFor({state:'hidden'});
          assert.equal(new URL(page.url()).searchParams.get('night'),prior);
          await page.locator('.handover').waitFor();
          await archive(page);
          await page.locator('[data-night="'+code+'"]').click();
          await page.locator('dialog').waitFor({state:'hidden'});
          await page.locator('.handover').waitFor();
        } else await page.locator('dialog .close').click();
        await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
        await session.send('HeapProfiler.collectGarbage');
        await session.send('HeapProfiler.collectGarbage');
        const heap=await session.send('Runtime.getHeapUsage');
        const dom=await session.send('Memory.getDOMCounters');
        const live=await page.evaluate(()=>{
          let storageKeys=null;
          try{storageKeys=Object.keys(localStorage).length;}catch{/* Persistence is denied in the second run. */}
          return {elements:document.querySelectorAll('*').length,recorders:document.querySelectorAll('.nc-replay').length,
            pending:Object.keys(sessionStorage).filter(k=>k.startsWith('sable-ridge.pending.v1.')).length,
            storageKeys,sessionKeys:sessionStorage.length,sentinel:sessionStorage.getItem('unrelated.qa.sentinel'),
            modals:document.querySelectorAll('dialog[open]').length,documentsLoaded:performance.getEntriesByType('navigation').length};
        });
        assert.equal(live.recorders,0);assert.equal(live.modals,0);
        assert.equal(live.sentinel,'keep');assert.equal(live.documentsLoaded,1);
        assert.equal(await page.evaluate(()=>performance.timeOrigin),epoch);
        const documentListeners=await directListeners(session,'document');
        const windowListeners=await directListeners(session,'window');
        const activeAudio=[...audio.values()].filter(state=>state!=='closed').length;
        assert.equal(activeAudio,0);
        const point={night,shelf,...live,heapUsed:heap.usedSize,documents:dom.documents,nodes:dom.nodes,
          jsListeners:dom.jsEventListeners,documentListeners,windowListeners,created,running,activeAudio};
        checkpoints.push(point);
        console.log(blocked?'Visit only':'Persistent',JSON.stringify(point));
      }
      if(night<length){
        await archive(page);
        const posting=night%2?'comparison':'duty';
        await page.locator('[data-posting="'+posting+'"]').click();
        await page.locator('dialog').waitFor({state:'hidden'});
        await page.locator('#sign').waitFor();
        assert.match(page.url(),posting==='duty'?/night=D2-/:/night=C2-/);
      }
    }
    await archive(page);
    assert.equal(await page.locator('[data-night="'+daily+'"]').count(),0);
    await page.locator('[data-posting=daily]').click();
    await page.locator('dialog').waitFor({state:'hidden'});
    const revived=await page.locator('.handover').count();
    console.log('Evicted daily',blocked?'visit only':'persistent',revived?'resurrected':'new desk');
    assert.equal(revived,0,'An evicted posting must not resurrect a private copy.');
    await page.locator('#sign').waitFor();
    assert.equal(await page.locator('.docket .count').textContent(),'0 / 5 signed');
    await recorder(page,'#recorder',false);
    assert.ok(checkpoints.every(p=>p.pending<=(blocked?p.shelf:0)));
    assert.ok(checkpoints.every(p=>p.storageKeys===(blocked?null:p.shelf+1)));
    assert.ok(created>=length && running>0);
    assert.deepEqual(errors,[]);
    for(const sample of checkpoints.slice(1)){
      assert.deepEqual(sample.documentListeners,checkpoints[0].documentListeners);
      assert.deepEqual(sample.windowListeners,checkpoints[0].windowListeners);
    }
    return checkpoints;
  } finally {await context.close();}
}
try{
  console.log('Chromium '+browser.version()+'. Checkpoints are a closed-dialog dawn after two animation frames and two full requested garbage collections.');
  await series(false,24);
  await series(true,16);
  console.log('PASS 120 persistent and 80 blocked-persistence signatures, retained and evicted archive returns, receipt cleanup, recorder playback and audio teardown.');
}finally{await browser.close();await site.close();}
