import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {dutyStoryKeys} from '../../src/cases.js';
import {extendedStoryKeys,makeExtendedNight} from '../../src/extra-duty/extra-duty.js';
import {codeOf} from '../../src/roster/identity.js';
import {SAVE_KEY} from '../../src/core.js';
import {replyFor} from '../../src/roster/dispatch.js';

const hash=text=>createHash('sha256').update(text).digest('hex');
const [mode='visit',name='candidate']=process.argv.slice(2);
assert.ok(['blind','compare','visit'].includes(mode) && /^[a-z0-9-]{1,50}$/.test(name));
const folder=new URL('../../.cache/return-visit/'+name+'/',import.meta.url);
const file=n=>new URL(n,folder);
const sampleRoute=(url,seed)=>url+'?night='+codeOf({edition:'extended',seed});
const snapshot=(n)=>String(n+1).padStart(2,'0');

function sample() {
  const classic=new Set();
  for(let seed=0;seed<512;seed++) for(const key of dutyStoryKeys(seed)) classic.add(key);
  assert.equal(classic.size,18);
  const cases=new Map();
  for(let seed=0;seed<1024 && cases.size<9;seed++) {
    extendedStoryKeys(seed).forEach((key,index)=>{
      if(!classic.has(key) && !cases.has(key)) cases.set(key,{seed,index});
    });
  }
  assert.equal(cases.size,9);
  return {classic,cases:[...cases.values()]};
}

async function at(p,index) {
  if(index===5) await p.getByRole('heading',{name:'Dawn handover'}).waitFor();
  else await p.waitForFunction(n=>document.querySelector('.docket .count')?.textContent===n+' / 5 signed',index);
}
async function sign(p,order='watch') {
  await p.locator('.order input[value="'+order+'"]').press('Space');
  await p.locator('#sign').press('Enter');
}
async function download(p,control) {
  const pending=p.waitForEvent('download');
  await control.click();
  const item=await pending;
  return {name:item.suggestedFilename(),buffer:await readFile(await item.path())};
}
async function evidence(p) {
  const recorder=p.locator('#recorder');
  await recorder.getByText('Read traces as text',{exact:true}).click();
  const csv=await download(p,recorder.getByRole('link',{name:'Download trace samples (CSV)'}));
  const cards=p.locator('.left-col details.reading');
  const readings=[];
  for(const card of await cards.all()) {
    await card.locator(':scope > summary').click();
    await card.locator('.exhibit-slot').waitFor({state:'attached'});
    for(const extra of await card.locator('details:not([open]) > summary').all()) await extra.click();
    readings.push(await card.innerText());
  }
  assert.equal(readings.length,4);
  assert.equal(await p.locator('.crew-letter,.verdict,.nc-light-table').count(),0);
  return {title:await p.locator('#work-title').textContent(),entry:await p.locator('.log-entry').textContent(),
    trace:await recorder.locator('.nc-rec-description').innerText(),readings,csv};
}

async function blind(browser,site) {
  const {cases}=sample();
  await mkdir(new URL('../',folder),{recursive:true});
  await mkdir(folder);
  const sheets=[],decisions=[];
  for(const [i,{seed,index}] of cases.entries()) {
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    await p.goto(sampleRoute(site.url,seed));
    for(let n=0;n<index;n++){await at(p,n);await sign(p);}
    await at(p,index);
    const {csv,...sheet}=await evidence(p);
    await writeFile(file(snapshot(i)+'.csv'),csv.buffer);
    sheets.push({sheet:snapshot(i),...sheet,csvHash:hash(csv.buffer)});
    decisions.push({sheet:snapshot(i),call:'',evidence:'',concern:''});
    await p.close();
  }
  const packet=JSON.stringify(sheets,null,2);
  await writeFile(file('public.json'),packet);
  await writeFile(file('judgements.json'),JSON.stringify({fingerprint:hash(packet),priorExposure:'',decisions},null,2));
  console.log('Nine masked visitor sheets and their native samples saved in',folder.pathname);
}

async function compare() {
  const {cases}=sample();
  const decisions=JSON.parse(await readFile(file('judgements.json'),'utf8'));
  const packet=await readFile(file('public.json'),'utf8');
  assert.equal(decisions.fingerprint,hash(packet));
  assert.ok(decisions.priorExposure.trim());
  assert.equal(decisions.decisions.length,cases.length);
  for(const [i,row] of decisions.decisions.entries()) {
    assert.equal(row.sheet,snapshot(i));
    assert.ok(['file','watch','wake'].includes(row.call) && row.evidence.trim());
    assert.equal(hash(await readFile(file(snapshot(i)+'.csv'))),JSON.parse(packet)[i].csvHash);
  }
  const results=cases.map(({seed,index},i)=>{
    const slip=makeExtendedNight(seed)[index];
    const decision=decisions.decisions[i];
    assert.equal(slip.title,JSON.parse(packet)[i].title);
    const reply=replyFor(slip,decision.call);
    return {...decision,seed,index,story:slip.storyKey,expected:slip.expected,agrees:decision.call===slip.expected,decisive:slip.decisive,reply};
  });
  await writeFile(file('comparison.json'),JSON.stringify(results,null,2),{flag:'wx'});
  console.log(results.filter(row=>row.agrees).length+'/9 masked calls agreed. Frozen decisions SHA-256 '+hash(JSON.stringify(decisions)));
}

async function prepareOffline(p) {
  await p.getByRole('button',{name:'Logbook',exact:true}).click();
  await p.getByRole('button',{name:'Keep station offline'}).click();
  await p.getByText('Station saved for offline visits in this browser.').waitFor();
  await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
  await p.getByRole('button',{name:'Close',exact:true}).click();
}

async function visit(browser,site) {
  const source=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true});
  await source.goto(site.url);
  await at(source,0);
  assert.equal(await source.locator('.status-id').textContent(),'Night 0000VSN');
  await source.getByRole('button',{name:'Logbook',exact:true}).tap();
  await source.locator('[data-posting=duty]').tap();
  await source.waitForURL(url=>url.searchParams.get('night')?.startsWith('D2-'));
  await at(source,0);
  let code=new URL(source.url()).searchParams.get('night');
  assert.match(code,/^D2-[0-9A-Z]{7}$/);
  const {classic,cases}=sample();
  let slot=extendedStoryKeys(parseInt(code.slice(3),36)).findIndex(key=>!classic.has(key));
  if(slot<0) {
    await source.goto(sampleRoute(site.url,cases[0].seed));await at(source,0);
    code=new URL(source.url()).searchParams.get('night');
    slot=cases[0].index;
  }
  let recording=null;
  if(slot===0) recording=await evidence(source);
  await sign(source,'file');await at(source,1);
  await source.getByRole('button',{name:'Logbook',exact:true}).tap();
  await source.getByText('Move your shift to another device',{exact:true}).tap();
  const transfer=await download(source,source.getByRole('button',{name:'Save shift file'}));
  const desk=await browser.newPage({viewport:{width:1080,height:800}});
  // Observe the exact publication boundary. A later draft save could conceal
  // a wrong active record if the harness inspected localStorage after a delay.
  await desk.addInitScript(key=>{
    window.qaPublished=[];
    const replace=history.replaceState.bind(history);
    history.replaceState=(state,title,url)=>{
      const selected=new URL(url,location.href).searchParams.get('night');
      const active=JSON.parse(localStorage.getItem(key));
      window.qaPublished.push({selected,active});
      return replace(state,title,url);
    };
  },SAVE_KEY);
  await desk.goto(site.url+'?night='+code.slice(3));
  await at(desk,0);
  await sign(desk,'wake');await at(desk,1);
  await prepareOffline(desk);
  await desk.context().setOffline(true);
  await desk.reload();await at(desk,1);
  await desk.getByRole('button',{name:'Logbook',exact:true}).click();
  await desk.getByText('Move your shift to another device',{exact:true}).click();
  await desk.getByLabel('Choose a shift file').setInputFiles({...transfer,mimeType:'application/json'});
  await desk.getByRole('button',{name:'Open this shift'}).click();
  await desk.waitForURL('**/?night='+code);
  const publication=await desk.evaluate(()=>window.qaPublished.at(-1));
  assert.equal(publication.selected,code);
  assert.equal(codeOf(publication.active),code);
  assert.deepEqual(publication.active.calls,['file']);
  await desk.reload();await at(desk,1);
  assert.equal(await desk.locator('.status-id').textContent(),'Night '+code,'Immediate reload must keep the imported desk active');
  assert.equal(await desk.getByRole('dialog').count(),0,'Reload after explicit import must resume without prompting again');
  for(let i=1;i<5;i++) {
    if(i===slot) recording=await evidence(desk);
    await sign(desk,['file','watch','wake'][i%3]);await at(desk,i+1);
  }
  const paper=await download(desk,desk.getByRole('button',{name:'Save handover'}));
  const isolated=await browser.newPage({javaScriptEnabled:false,offline:true});
  await isolated.setContent(paper.buffer.toString());
  const article=isolated.locator('article').nth(slot);
  assert.equal(await article.locator('h2').textContent(),recording.title);
  const savedCsv=await download(isolated,article.getByRole('link',{name:'Download trace samples (CSV)'}));
  assert.deepEqual(savedCsv,recording.csv);
  await desk.locator('.dawn-list article').nth(slot).getByRole('button').press('Enter');
  const modal=desk.getByRole('dialog');
  const sealed=await modal.locator('.compare').textContent();
  await modal.getByText('Dawn light table',{exact:true}).click();
  for(const option of ['0','1']) {
    await modal.locator('.lt-history').selectOption(option);
    await modal.locator('.lt-form input[value=file]').check();
    await modal.locator('.lt-form button[type=submit]').click();
    await modal.locator('.lt-result-label').waitFor();
    await modal.getByRole('button',{name:'Inspect the deciding record'}).click();
    assert.equal(await modal.locator('.lt-card').count(),2);
    assert.equal(await modal.locator('.compare').textContent(),sealed);
  }
  await modal.getByRole('button',{name:'Close',exact:true}).click();
  await desk.getByRole('button',{name:'Logbook',exact:true}).click();
  await desk.locator('[data-night="'+code.slice(3)+'"]').click();
  await at(desk,1);
  await desk.getByRole('button',{name:'Review event 01'}).click();
  assert.match(await desk.locator('dialog .signed-note').textContent(),/Wake scientist/);
  await desk.goto(site.url+'?night='+code);
  await desk.getByRole('button',{name:'Open the linked night'}).click();
  await at(desk,5);
  const linked=await desk.evaluate(()=>window.qaPublished.at(-1));
  assert.equal(codeOf(linked.active),code);
  assert.equal(linked.active.calls.length,5);
  await desk.reload();await at(desk,5);
  console.log('PASS real fresh D2 posting, independent offline device transfer, legacy same-number archive, keyboard signing, two hypothetical histories and matching native recordings in the script-free portable paper.');
}

if(mode==='compare') await compare();
else {
  const site=await serve();
  let browser;
  try {browser=await chromium.launch();if(mode==='blind') await blind(browser,site);else await visit(browser,site);}
  finally {await browser?.close();await site.close();}
}
