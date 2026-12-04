import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {makeReliefNight,reliefReply} from '../../src/relief/relief.js';
import {ORDERS,SAVE_KEY,nightCode} from '../../src/core.js';

// Run these decoders on the rendered, named tables. They receive no slip or ruling.
function paperCall([punches,clock,selector,trials]) {
  const passed=trials.filter(([,nominal,observed,limit])=>Math.abs(nominal-observed)<=Number(limit));
  if(!passed.length) return 'wake';
  if(passed.length!==trials.length) return 'watch';
  const limit=Number(trials[0][3]);
  const explained=clock.every(([,from,to],i)=>{
    const [,route,rate]=selector[i];
    const advance=punches[i+1][1]-punches[i][1];
    return route==='Chart capstan' && Math.abs(advance-rate*(to-from)/1000)<=limit;
  });
  return explained?'file':'watch';
}
function ringCall([requests,counter,contents,fresh]){
  const passed=fresh.filter(([,written,,read])=>written===read);
  if(!passed.length) return 'wake';
  if(passed.length!==fresh.length) return 'watch';
  const end=Number(counter[0][1]), capacity=Number(counter[1][1]);
  const memory=Array(capacity);
  for(let frame=end-capacity+1;frame<=end;frame++) memory[frame%capacity]=frame;
  const matched=requests.every(([,,frame],i)=>{
    const address=Number(frame)%capacity;
    return Number(contents[i][1])===address && Number(contents[i][2])===memory[address];
  });
  return matched?'file':'watch';
}
const station=await serve();
const browser=await chromium.launch();
try {
  const calls=new Set();
  // Open archived slips in the deployed bundle. Only the four tables are passed
  // to either decoder. The full touch playthrough below starts with an empty desk.
  async function auditArchive(worker){
    const sheet=await browser.newPage({serviceWorkers:'block'});
    await sheet.addInitScript(key=>{
      const code=new URL(location.href).searchParams.get('night');
      if(!code) return;
      const seed=parseInt(code.slice(3),36);
      localStorage.clear();
      localStorage.setItem(key,JSON.stringify({version:1,edition:'relief',seed,calls:Array(5).fill('watch'),opened:Array.from({length:5},()=>[])}));
    },SAVE_KEY);
    for(let seed=worker;seed<512;seed+=4){
      const slips=makeReliefNight(seed);
      await sheet.goto(station.url+'?night='+nightCode(seed,'relief'),{waitUntil:'domcontentloaded'});
      const entries=slips.map((slip,index)=>({slip,index})).filter(entry=>entry.slip.relief);
      for(const {slip,index} of entries){
        const tables=await sheet.evaluate(async index=>{
          document.querySelector('[data-review="'+index+'"]').click();
          const book=document.querySelector('dialog[open]');
          const drawers=[...book.querySelectorAll('.reading')];
          await Promise.all(drawers.map(drawer=>new Promise(resolve=>{
            drawer.addEventListener('toggle',resolve,{once:true});
            drawer.open=true;
          })));
          const rows=drawers.map(drawer=>{
            const table=drawer.querySelector('table');
            if(!table.getAttribute('aria-label') || !table.querySelector('th[scope=col]')) throw Error('Untitled paper');
            return [...table.tBodies[0].rows].map(row=>[...row.cells].map(cell=>cell.textContent));
          });
          await new Promise(resolve=>{book.addEventListener('close',resolve,{once:true});book.close();});
          return rows;
        },index);
        const answer=(slip.family==='paper'?paperCall:ringCall)(tables);
        assert.equal(answer,slip.expected,'Seed '+seed+' '+slip.family);
        calls.add(slip.family+' '+answer);
      }
    }
    await sheet.close();
  }
  await Promise.all([0,1,2,3].map(auditArchive));
  assert.equal(calls.size,6);

  const page=await browser.newPage({viewport:{width:320,height:730},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const code='C2-0000VSN', seed=41207;
  await page.goto(station.url+'?night='+code);
  const slips=makeReliefNight(seed);
  for(const slip of slips) {
    await page.locator('#work-title').filter({hasText:slip.title}).waitFor();
    const tables=[];
    for(const check of slip.checks){
      const drawer=page.locator('.left-col .reading[data-id="'+check.id+'"]');
      await drawer.locator('summary').tap();
      const table=drawer.getByRole('table',{name:check.exhibit.title});
      await table.waitFor();
      const rows=await table.locator('tbody tr').evaluateAll(nodes=>nodes.map(row=>[...row.cells].map(cell=>cell.textContent)));
      assert.deepEqual(rows,check.exhibit.rows.map(row=>row.map(String)));
      tables.push(rows);
    }
    if(slip.relief) {
      assert.equal((slip.family==='paper'?paperCall:ringCall)(tables),slip.expected);
      await page.getByRole('button',{name:'Play capture'}).tap();
      await page.getByRole('button',{name:'Replay capture'}).waitFor();
      assert.equal(await page.getByRole('slider').getAttribute('aria-valuenow'),'300');
    }
    assert.equal(await page.getByText(slip.finding,{exact:true}).count(),0);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.locator('.order').filter({hasText:ORDERS.find(o=>o.id===slip.expected).label}).tap();
    await page.locator('#sign').tap();
  }
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.equal(await page.locator('.verdict.agree').count(),5);
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Save handover'}).tap();
  const download=await pending;
  assert.ok(download.suggestedFilename().includes(code.toLowerCase()));
  const report=await browser.newPage({javaScriptEnabled:false,viewport:{width:320,height:730}});
  await report.setContent(await readFile(await download.path(),'utf8'));
  assert.equal(await report.locator('article').count(),5);
  for(const [i,slip] of slips.entries()) {
    const article=report.locator('article').nth(i);
    for(const check of slip.checks) {
      const table=article.getByRole('table',{name:check.exhibit.title});
      const rows=await table.locator('tbody tr').evaluateAll(nodes=>nodes.map(row=>[...row.cells].map(cell=>cell.textContent)));
      assert.deepEqual(rows,check.exhibit.rows.map(row=>row.map(String)));
    }
    if(slip.relief) assert.ok((await article.locator('blockquote').textContent()).includes(reliefReply(slip,slip.expected).note));
  }
  assert.equal(await report.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await report.close();
  await page.goto(station.url+'?night=C-0000VSN');
  await page.locator('#work-title').waitFor();
  assert.equal(await page.locator('.docket .count').textContent(),'0 / 5 signed');
  await page.getByRole('button',{name:'Logbook',exact:true}).tap();
  await page.locator('[data-night="'+code+'"]').tap();
  await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS 1,024 rendered-paper rulings on 512 returning nights, six outcomes, complete touch shift at 320 px, both replays, downloadable source tables and separate same-seed archives.');
} finally {await browser.close();await station.close();}
