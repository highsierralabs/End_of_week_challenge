// A persistent browser, two private editions and one unique origin. No shared dist or development server.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {extname,join,resolve,sep} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
import {build} from 'vite';
import {chromium,firefox,webkit} from 'playwright';
import {offlineEdition} from '../src/offline/plugin.mjs';

const base=resolve('.'),cache=join(base,'.cache');await mkdir(cache,{recursive:true});
const work=await mkdtemp(join(cache,'offline-proof-')),profile=join(work,'profile');
const prefix='/End_of_week_challenge/observer-atlas/',neighbor='/End_of_week_challenge/neighbor/';
const engine=process.argv.find(s=>s.startsWith('--engine='))?.slice(9)??'chromium';
const integrated=process.argv.includes('--integrated'),runner=({chromium,firefox,webkit})[engine];
const binder=(await readFile(join(base,'src/main.ts'),'utf8')).includes('bindOffline(');
if(integrated)assert.ok(binder,'Integrated proof requires bindOffline() in main.ts');
for(const edition of ['A','B']){
  const marker={name:'two-offline-proof-editions',transformIndexHtml(html){return html.replace('<html ','<html data-proof="'+edition+'" ')},
    generateBundle(){this.emitFile({type:'asset',fileName:'proof-edition.txt',source:edition})},
    transform(src,id){if(!binder&&id.replaceAll('\\','/').endsWith('/src/main.ts'))return src+"\nimport {bindOffline} from './offline/index.ts';bindOffline();"}};
  await build({root:base,configFile:integrated?join(base,'vite.config.ts'):false,base:'./',logLevel:'error',plugins:integrated?[marker]:[marker,offlineEdition()],build:{outDir:join(work,edition)}});
}
const plans={};for(const v of ['A','B'])plans[v]=JSON.parse(await readFile(join(work,v,'offline-catalogue.json'),'utf8'));
assert.notEqual(plans.A.version,plans.B.version);
let live='A',disconnected=false,corrupt=false,slow=false,shortMode='off',shortReplies=0,retryReads=0;const attempted=[];
const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.webp':'image/webp','.woff':'font/woff','.woff2':'font/woff2','.svg':'image/svg+xml','.zip':'application/zip','.pdf':'application/pdf','.txt':'text/plain'};
const server=createServer(async(req,res)=>{
  try{
    const p=new URL(req.url,'http://localhost').pathname;
    if(disconnected){attempted.push(p);res.writeHead(503);res.end('Network disconnected');return}
    if(p===neighbor||p===neighbor+'index.html'){res.writeHead(200,{'Content-Type':'text/html'});res.end('<html><title>Neighbour</title></html>');return}
    if(p===neighbor+'worker.js'){res.writeHead(200,{'Content-Type':'text/javascript'});res.end('self.addEventListener("fetch",()=>{});');return}
    if(!p.startsWith(prefix))throw Error();
    const name=decodeURIComponent(p.slice(prefix.length))||'index.html',dir=join(work,live),file=resolve(dir,name);
    if(!file.startsWith(dir+sep))throw Error();
    let data=await readFile(file);
    if(process.argv.includes('--trace-network')&&name.startsWith('field/'))console.log('Network field response',live,req.method,req.url,data.length,req.headers.range??'full');
    if(name==='field/mars-a4.pdf'&&new URL(req.url,'http://localhost').searchParams.has('atlas-read'))retryReads++;
    if(name==='field/mars-a4.pdf'&&shortMode!=='off'){data=data.subarray(0,1541);shortReplies++;if(shortMode==='once')shortMode='off'}
    if(corrupt&&name==='art/venus.webp'){data=Buffer.from(data);data[0]^=255}
    if(slow&&name.startsWith('art/'))await delay(130);
    res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream','Cache-Control':'no-store','Content-Length':data.byteLength});res.end(data);
  }catch{res.writeHead(404);res.end('Missing')}
});
let context,extra,serverUp=false;
const settings={headless:true,viewport:{width:1120,height:840},acceptDownloads:true};
async function launch(){return runner.launchPersistentContext(profile,settings)}
async function panel(page){
  if(!await page.locator('#printing-room').isVisible())await page.locator('#openPress').click();
  const details=page.locator('.off-edition');
  if(!await details.evaluate(d=>d.open))await details.locator('summary').click();
  return details;
}
async function until(page,text){try{await page.waitForFunction(value=>{const msg=document.querySelector('.off-status')?.textContent??'';return msg.includes(value)||msg.includes('The edition could not be saved.')},text,{timeout:45000});assert.ok((await page.locator('.off-status').innerText()).includes(text))}catch(error){const state=await page.locator('.off-edition').evaluate(p=>({status:p.querySelector('.off-status')?.textContent,progress:p.querySelector('.off-progress span')?.textContent,selection:p.querySelector('.off-save')?.disabled,open:p.open}));throw new Error('Offline reader did not reach '+text+'; last state '+JSON.stringify(state),{cause:error})}}
async function ready(page,url){await page.goto(url,{waitUntil:'domcontentloaded'});await page.locator('html[data-ready="true"]').waitFor({timeout:25000})}
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));serverUp=true;
  const origin='http://127.0.0.1:'+server.address().port,url=origin+prefix;
  context=await launch();
  const p=context.pages()[0]??await context.newPage();await ready(p,url);
  let area=await panel(p);await until(p,'Ready to save');
  assert.deepEqual(await p.evaluate(async()=>({workers:(await navigator.serviceWorker.getRegistrations()).length,caches:await caches.keys()})),{workers:0,caches:[]});
  await p.evaluate(async()=>{const c=await caches.open('other-challenge-keeps-this');await c.put('./neighbor-proof',new Response('spare'))});
  const sibling=await context.newPage();await sibling.goto(origin+neighbor);await sibling.evaluate(async()=>{await navigator.serviceWorker.register('./worker.js');await navigator.serviceWorker.ready});await sibling.close();
  slow=true;await area.locator('.off-save').click();await area.locator('progress').waitFor();await area.locator('.off-cancel').click();await until(p,'cancelled');
  assert.deepEqual(await p.evaluate(()=>caches.keys()),['other-challenge-keeps-this']);
  assert.equal(await p.evaluate(async target=>(await navigator.serviceWorker.getRegistrations()).some(r=>r.scope===target),url),false);
  await area.locator('.off-save').click();await area.locator('progress').waitFor();await p.screenshot({path:join(work,'saving.png')});
  await until(p,plans.A.version.slice(0,8));slow=false;await p.screenshot({path:join(work,'saved.png')});
  await p.setViewportSize({width:360,height:780});await area.scrollIntoViewIfNeeded();
  assert.ok(await area.evaluate(d=>d.scrollWidth<=d.clientWidth+1));await p.screenshot({path:join(work,'saved-phone.png')});
  assert.equal(await p.evaluate(async()=>{const r=await navigator.serviceWorker.getRegistration();return r.scope}),url);
  await context.close();context=null;
  // Cold browser restart with persistent site data; disable network emulation and the origin itself.
  disconnected=true;context=await launch();if(!process.argv.includes('--origin-only'))await context.setOffline(true);
  const old=context.pages()[0]??await context.newPage();await ready(old,url+'?cold=yes#observatory');
  assert.equal(await old.locator('html').getAttribute('data-proof'),'A');
  const checked=await old.evaluate(async files=>{
    for(const f of files){
      const r=await fetch('./'+f.path);if(!r.ok)throw Error('Offline failure '+f.path);
      const b=await r.arrayBuffer();if(b.byteLength!==f.bytes)throw Error('Offline length '+f.path);
      const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
      if(hash!==f.hash)throw Error('Offline hash '+f.path);
    }
    return files.length;
  },plans.A.files);
  assert.equal(checked,plans.A.files.length);
  await old.locator('#openAlmanac').click();await old.locator('#almanac-dialog [data-world="Mars"]').waitFor();await old.locator('#closeAlmanac').click();
  await old.locator('#openRegister').click();await old.locator('#register-dialog [data-rg="later"]').click();
  await old.locator('#register-dialog .rg-message').filter({hasText:'crosses from'}).waitFor();
  await old.locator('#openGlobe').click();await old.locator('#celestial-globe canvas,#celestial-globe svg').first().waitFor();await old.locator('#closeGlobe').click();await old.locator('#closeRegister').click();
  await old.locator('#expandChart').click();await old.locator('#openReturns').click();
  await old.locator('#returns .rc-leaf [data-open="first"]:enabled').first().waitFor();await old.locator('#closeReturns').click();await old.locator('#closeWide').click();
  await old.locator('#openRelief').click();await old.locator('#relief-dialog canvas, #relief-dialog [data-relief], #relief .relief-stage, #relief button').first().waitFor();await old.locator('#closeRelief').click();
  area=await panel(old);await until(old,plans.A.version.slice(0,8));await old.locator('#openKit').click();await old.locator('#kit-dialog button').first().waitFor();await old.locator('#closeKit').click();
  // Outside-scope navigation still requires its own origin or worker.
  assert.equal(await old.evaluate(async()=>{try{return (await fetch('/unrelated/offline-proof')).ok}catch{return false}}),false);
  live='B';disconnected=false;await context.setOffline(false);
  corrupt=true;await area.locator('.off-save').click();await until(old,'failed its edition check');corrupt=false;
  const verify=await context.newPage();await ready(verify,url);assert.equal(await verify.locator('html').getAttribute('data-proof'),'A');await verify.close();
  slow=true;await area.locator('.off-save').click();await area.locator('progress').waitFor();await area.locator('.off-cancel').click();await until(old,'cancelled');slow=false;
  assert.equal(await old.evaluate(async()=> (await caches.keys()).filter(n=>n.includes(':edition:')).length),1);
  // A permanently short PDF must not replace A. A single short reply can be retried and verified.
  shortMode='always';const previousRetries=retryReads;await area.locator('.off-save').click();await until(old,'A file changed during download');
  assert.ok(shortReplies>=2&&retryReads>previousRetries);assert.equal(await old.evaluate(async()=>(await fetch('./proof-edition.txt')).text()),'A');
  shortMode='once';const beforeRecovery=retryReads;await area.locator('.off-save').click();await until(old,plans.B.version.slice(0,8));
  assert.ok(retryReads>beforeRecovery);
  assert.equal(await old.evaluate(async()=>(await fetch('./proof-edition.txt')).text()),'A');
  const fresh=await context.newPage();await ready(fresh,url);assert.equal(await fresh.locator('html').getAttribute('data-proof'),'B');
  assert.equal(await fresh.evaluate(async()=>(await fetch('./proof-edition.txt')).text()),'B');
  await fresh.evaluate(async()=>{
    const ctl=(await caches.keys()).find(name=>name.endsWith(':control'));
    await caches.open(ctl.slice(0,-7)+'edition:abandoned-private-stage');
  });
  // Emulate site storage losing one entry. The panel must report and repair it.
  await fresh.evaluate(async version=>{
    const name=(await caches.keys()).find(n=>n.includes(':edition:'+version+':'));await (await caches.open(name)).delete('./proof-edition.txt');
  },plans.B.version);
  const freshPanel=await panel(fresh);await until(fresh,'cleared part');await freshPanel.locator('.off-save').click();await until(fresh,plans.B.version.slice(0,8));
  assert.equal(await fresh.evaluate(async()=>(await caches.keys()).filter(n=>n.endsWith('abandoned-private-stage')).length),0);
  await freshPanel.locator('.off-remove').click();await until(fresh,'removed from this browser');
  assert.deepEqual(await fresh.evaluate(()=>caches.keys()),['other-challenge-keeps-this']);
  assert.ok(await fresh.evaluate(async target=>(await navigator.serviceWorker.getRegistrations()).some(r=>r.scope===target),origin+neighbor));
  await context.close();context=null;
  // A profile that cannot register a worker still has usable ZIP and help links.
  extra=await runner.launch();const restricted=await extra.newContext();
  await restricted.addInitScript(()=>Object.defineProperty(navigator,'serviceWorker',{get(){throw Error('Storage denied')}}));
  const fallback=await restricted.newPage();await ready(fallback,url);await panel(fallback);
  assert.ok(!await fallback.locator('.off-save').isVisible());
  assert.equal((await fallback.request.get(url+'offline-edition.zip')).status(),200);
  assert.match(await (await fallback.request.get(url+'offline-help.html')).text(),/serve-atlas\.py/);
  await fallback.screenshot({path:join(work,'fallback.png')});await restricted.close();
  if(engine==='chromium'){
    const denied=await extra.newContext(),q=await denied.newPage();await ready(q,url);
    const cdp=await denied.newCDPSession(q);await cdp.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:128});
    await panel(q);await q.locator('.off-save').click();await until(q,'could not be saved');
    assert.equal(await q.evaluate(async()=> (await caches.keys()).filter(k=>k.includes(':edition:')).length),0);await denied.close();
  }
  // Exercise the shipped archive with Python's independent ZIP reader and real loopback launcher.
  execFileSync('python',['-c',[
    'import pathlib,sys,zipfile,subprocess,urllib.request,json',
    'root=pathlib.Path(sys.argv[1]); archive=zipfile.ZipFile(root/"B"/"offline-edition.zip"); assert archive.testzip() is None',
    'assert all(p.startswith("observer-atlas/") and ".." not in pathlib.PurePosixPath(p).parts for p in archive.namelist()); archive.extractall(root/"unpacked")',
    'folder=root/"unpacked"/"observer-atlas"; process=subprocess.Popen([sys.executable,str(folder/"serve-atlas.py")],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,text=True)',
    'try:',
    ' address=process.stdout.readline().split()[1]; assert address.startswith("http://127.0.0.1:"); assert b"atlas-offline" in urllib.request.urlopen(address,timeout=5).read()',
    ' plan=json.load(urllib.request.urlopen(address+"offline-catalogue.json",timeout=5)); assert len(plan["files"])>20; assert urllib.request.urlopen(address+"offline-edition.zip",timeout=10).read(2)==b"PK"',
    'finally:',
    ' process.terminate(); process.wait(timeout=5)',
  ].join('\n'),work],{windowsHide:true,timeout:30000});
  console.log('PASS '+engine+' '+checked+' offline files, cold browser restart, lazy instruments, short-transfer retry and rejection, atomic failure/cancel/update, old-tab pin, eviction repair, scope, removal, fallback, ZIP and loopback launcher. '+work);
}finally{
  if(extra)await extra.close();if(context)await context.close();
  if(serverUp){server.closeAllConnections();await new Promise(ok=>server.close(ok))}
  if(resolve(profile).startsWith(resolve(work)+sep))await rm(profile,{force:true,recursive:true,maxRetries:3});
}
