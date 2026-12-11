import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {extname,join,resolve,sep} from 'node:path';
import {build} from 'vite';
import {chromium,firefox,webkit} from 'playwright';
const base=resolve('.'),cache=join(base,'.cache');await mkdir(cache,{recursive:true});
const work=await mkdtemp(join(cache,'notebook-proof-')),out=join(work,'production');
await build({root:base,base:'./',logLevel:'error',build:{outDir:out}});
const prefix='/End_of_week_challenge/observer-atlas/',mime={'.js':'text/javascript','.css':'text/css','.html':'text/html','.woff2':'font/woff2','.woff':'font/woff','.json':'application/json','.webp':'image/webp','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
  try{const path=new URL(req.url,'http://localhost').pathname;if(!path.startsWith(prefix))throw Error();
    const file=resolve(out,decodeURIComponent(path.slice(prefix.length))||'index.html');if(!file.startsWith(out+sep))throw Error();
    const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'});res.end(data);
  }catch{res.writeHead(404);res.end()}
});
const engine=process.argv.find(s=>s.startsWith('--engine='))?.slice(9)??'chromium';let browser,listening=false;
const nb=(p,k)=>p.locator('#notebook [data-nb="'+k+'"]');
const count=p=>p.locator('#notebook [data-entry]').count();
async function open(p){
  if(!await p.locator('#printing-room').isVisible())await p.locator('#openPress').click();
  await p.locator('#openNotebook').click();await nb(p,'file-now').waitFor();await p.waitForFunction(()=>!document.querySelector('#notebook [data-nb=file-now]').disabled);
}
async function shut(p){await p.locator('#closeNotebook').click();await p.locator('#closePress').click()}
async function dated(p,date){await p.locator('#date').fill(date);await p.locator('#date').dispatchEvent('change')}
async function filed(p){await nb(p,'file-now').click();await nb(p,'status').filter({hasText:'Observation filed'}).waitFor()}
async function exportFile(p,key,filename){
  const downloading=p.waitForEvent('download');await nb(p,key).click();const download=await downloading;
  const path=join(work,filename);await download.saveAs(path);return readFile(path,'utf8');
}
async function upload(p,value,name='book.json'){
  await nb(p,'file').setInputFiles({name,mimeType:'application/json',buffer:Buffer.from(value)});
}
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));listening=true;
  const url='http://127.0.0.1:'+server.address().port+prefix;
  browser=await ({chromium,firefox,webkit})[engine].launch();
  const ctx=await browser.newContext({viewport:{width:1366,height:900},hasTouch:true,acceptDownloads:true});
  const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await p.locator('#openPress').click();await p.locator('#press [name=observer]').fill('Field reader');
  const literal='Mars beside the Hyades. <em>ink</em> & pencil.';
  await p.locator('#press [name=note]').fill(literal);await open(p);
  if(engine==='chromium'){
    await p.addScriptTag({path:join(base,'node_modules/axe-core/axe.min.js')});
    const contrast=await p.evaluate(async()=>{const result=await window.axe.run('#notebook .nb-now',{runOnly:{type:'rule',values:['color-contrast']}});return result.violations.flatMap(v=>v.nodes.map(n=>[n.target,n.failureSummary]))});
    assert.deepEqual(contrast,[]);
  }
  assert.equal(await count(p),0);assert.equal(await nb(p,'note').inputValue(),literal);assert.equal(await nb(p,'observer').inputValue(),'Field reader');
  await filed(p);assert.equal(await count(p),1);await shut(p);
  await dated(p,'2022-12-18');await open(p);await nb(p,'note').fill('Ten days later.');await filed(p);assert.equal(await count(p),2);
  await nb(p,'partner').selectOption({index:1});await nb(p,'pair').locator('svg').waitFor();
  assert.ok((await nb(p,'pair').innerText()).includes('10 d'));assert.ok((await nb(p,'pair').innerText()).includes('Fixed reference'));
  await p.screenshot({path:join(work,'book-desktop.png')});await nb(p,'pair').scrollIntoViewIfNeeded();await p.screenshot({path:join(work,'comparison.png')});
  const raw=await exportFile(p,'export','notebook.json'),saved=JSON.parse(raw);assert.equal(saved.entries.length,2);
  const ids=saved.entries.map(e=>e.id);
  assert.equal(saved.entries[0].note,literal);assert.equal(saved.entries[1].utc,'2022-12-18T00:00:00.000Z');
  const html=await exportFile(p,'download','record.html');assert.match(html,/Two sightings of Mars/);assert.match(html,/10 d/);
  assert.ok(html.includes('Companion note'));assert.ok(html.includes('&lt;em&gt;ink&lt;/em&gt;'));assert.ok(html.includes('Geocentric directions on J2000 axes'));
  const printed=await ctx.newPage();await printed.setContent(html);await printed.emulateMedia({media:'print'});
  assert.ok((await printed.locator('body').innerText()).includes('Ten days later.'));
  if(engine==='chromium'){
    const pdf=await printed.pdf({path:join(work,'observing-record.pdf'),format:'A4',printBackground:true});assert.ok(pdf.length>12000);
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)??[]).length,1,'The two short field notes should fit one A4 page.');
    try{execFileSync('pdftoppm',['-singlefile','-f','1','-scale-to','780','-png',join(work,'observing-record.pdf'),join(work,'print-page')],{windowsHide:true,stdio:'pipe'})}catch{/* PDF generation is sufficient when Poppler is unavailable. */}
  }
  await printed.close();
  // Separate pages exercise real IDB read/write serialization and optimistic note edits.
  await p.locator('[data-entry="'+ids[0]+'"]').click();await nb(p,'note').fill('First window’s writing.');
  const p2=await ctx.newPage();await p2.goto(url);await open(p2);await p2.locator('[data-entry="'+ids[0]+'"]').click();await nb(p2,'note').fill('Second window’s writing.');
  await nb(p2,'save').click();await nb(p2,'status').filter({hasText:'Edits saved'}).waitFor();
  await nb(p,'save').click();await nb(p,'status').filter({hasText:'separate leaf'}).waitFor();assert.equal(await count(p),3);await p2.close();
  await nb(p,'delete').click();await nb(p,'undo').waitFor();assert.equal(await count(p),2);await nb(p,'undo').click();await nb(p,'status').filter({hasText:'restored'}).waitFor();
  assert.equal(await count(p),3);
  await upload(p,'{broken');await nb(p,'status').filter({hasText:'invalid JSON'}).waitFor();assert.equal(await count(p),3);
  const variant={...saved,entries:[{...saved.entries[0],utc:'2022-12-08T06:42:59.123Z',note:'Literal <strong>markup</strong>, another observing date kept.'}]};
  await upload(p,JSON.stringify(variant));await nb(p,'status').filter({hasText:'1 entry imported'}).waitFor();assert.equal(await count(p),4);
  await upload(p,JSON.stringify(variant));await nb(p,'status').filter({hasText:'0 entries imported'}).waitFor();assert.equal(await count(p),4);
  await p.setViewportSize({width:320,height:760});await p.locator('[data-entry="'+ids[1]+'"]').click();await nb(p,'partner').selectOption(ids[0]);
  assert.ok(await p.locator('#notebook-dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1));await p.screenshot({path:join(work,'book-phone.png')});
  await nb(p,'return').focus();await p.keyboard.press('Enter');
  assert.equal(await p.locator('#date').inputValue(),'2022-12-18');assert.equal(await p.locator('#planet').inputValue(),'Mars');
  assert.ok(!await p.locator('#printing-room').isVisible());assert.ok(!await p.locator('#notebook-dialog').isVisible());
  await open(p);await p.locator('#notebook [data-entry]').filter({hasText:'Literal'}).click();await nb(p,'return').click();
  await open(p);assert.equal(await nb(p,'utc').innerText(),'2022-12-08 06:42:59.123 UTC');await shut(p);
  await p.locator('#planet').selectOption('Earth');await open(p);await filed(p);assert.ok((await nb(p,'measure').innerText()).includes('Earth is the observing station'));
  assert.ok(!await nb(p,'comparison').isVisible());assert.equal(await count(p),5);
  await p.locator('#closeNotebook').click();const off=p.locator('.off-edition');
  await off.locator('summary').click();await off.locator('.off-save').click();await off.locator('.off-status').filter({hasText:/Saved .*edition/}).waitFor({timeout:60000});
  await ctx.setOffline(true);const offline=await ctx.newPage();await offline.goto(url);await open(offline);assert.equal(await count(offline),5);
  await offline.locator('[data-entry="'+ids[1]+'"]').click();await nb(offline,'partner').selectOption(ids[0]);assert.ok((await nb(offline,'pair').innerText()).includes('Sky separation'));
  const offlineBook=JSON.parse(await exportFile(offline,'export','field-copy.json'));assert.equal(offlineBook.entries.length,5);
  await nb(offline,'print').click();await offline.frameLocator('.nb-print-frame').getByRole('heading',{name:'Two sightings of Mars'}).waitFor();
  await ctx.close();
  // An unrelated clean profile imports the exported file with all local storage denied.
  const denied=await browser.newContext({acceptDownloads:true});await denied.addInitScript(()=>Object.defineProperty(globalThis,'indexedDB',{get(){throw Error('denied')}}));
  const memory=await denied.newPage();await memory.goto(url);await open(memory);assert.equal(await count(memory),0);assert.ok((await nb(memory,'storage').innerText()).includes('Session only'));
  await upload(memory,raw);await nb(memory,'status').filter({hasText:'2 entries imported'}).waitFor();assert.equal(await count(memory),2);
  await memory.locator('[data-entry="'+ids[0]+'"]').click();assert.equal(await nb(memory,'note').inputValue(),literal);
  const harmless=await exportFile(memory,'download','literal.html');assert.ok(harmless.includes('&lt;em&gt;ink&lt;/em&gt;'));assert.ok(!harmless.includes('<em>ink</em>'));
  await shut(memory);await open(memory);assert.equal(await count(memory),2);
  await denied.close();assert.deepEqual(errors,[]);
  console.log('PASS '+engine+' real notebook persistence, editing conflict, calibrated comparison, JSON merge and transfer, print record, undo, mobile, offline reload, denied storage and exact handoff. '+work);
}finally{if(browser)await browser.close();if(listening){server.closeAllConnections();await new Promise(done=>server.close(done))}}
