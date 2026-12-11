// Exercise the actual nested chart catalogue from a private production build.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {cp,mkdir,mkdtemp,readFile,rm} from 'node:fs/promises';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {build} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..'),cache=join(root,'.cache');
const pictures=process.argv.includes('--pictures'),engine=process.argv.find(s=>s.startsWith('--engine='))?.slice(9)??'chromium';
const engines={chromium,firefox,webkit};assert.ok(Object.hasOwn(engines,engine));
await mkdir(cache,{recursive:true});const scratch=await mkdtemp(join(cache,'returns-proof-')),out=join(scratch,'production');
const shots=pictures?join(cache,'returns-captures',engine):join(scratch,'shots');await mkdir(shots,{recursive:true});
const prefix='/nested/observer-atlas/';let browser,server;
try{
  for(const file of ['src','public','index.html'])await cp(join(root,file),join(scratch,file),{recursive:true});
  await build({root:scratch,configFile:false,base:'./',logLevel:'error',build:{outDir:out}});
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain'};
  server=createServer(async(req,res)=>{try{
    const route=new URL(req.url,'http://localhost').pathname;if(!route.startsWith(prefix))throw Error();
    const file=resolve(out,decodeURIComponent(route.slice(prefix.length))||'index.html');if(!file.startsWith(out+sep))throw Error();
    const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}});
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
  browser=await engines[engine].launch();
  const page=await browser.newPage({viewport:{width:1200,height:1000},acceptDownloads:true,hasTouch:true});
  const errors=[],workers=[];page.on('worker',w=>workers.push(w.url()));page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  const host=page.locator('#returns'),dialog=page.locator('#returns-dialog'),wide=page.locator('#wide-chart'),leaf=s=>host.locator('[data-side="'+s+'"]');
  const ready=async()=>{await host.locator('.rc-leaf').first().waitFor();await page.waitForFunction(()=>document.querySelectorAll('#returns .rc-leaf[aria-busy=false]').length===2);};
  const open=async()=>{await page.locator('#openReturns').click();await ready();};
  await page.locator('#expandChart').click();await open();await page.evaluate(()=>document.fonts.ready);
  assert.match(await leaf(0).locator('h3').innerText(),/2022–23/);assert.match(await leaf(1).locator('h3').innerText(),/2024–25/);
  assert.match(await leaf(0).locator('.rc-data').innerText(),/74.3/);assert.match(await leaf(1).locator('.rc-data').innerText(),/19.16/);
  const frames=await host.locator('.rc-field svg').evaluateAll(v=>v.map(s=>s.dataset.frame));assert.equal(frames.length,2);assert.equal(frames[0],frames[1]);
  assert.ok(workers.some(url=>url.includes('/assets/worker-')),'production module worker started');
  if(pictures)await dialog.screenshot({path:join(shots,'desk.png')});
  await host.getByRole('button',{name:'Lay tracings together'}).click();
  assert.equal(await host.locator('.rc-overlay [data-path]').count(),2);
  const bead=host.locator('.rc-overlay [data-bead="1"]'),from=await bead.getAttribute('transform');
  await host.locator('#rc-progress').focus();await host.locator('#rc-progress').press('End');assert.notEqual(await bead.getAttribute('transform'),from);
  assert.equal(await host.locator('.rc-percent').innerText(),'100%');
  const trace=host.locator('.rc-overlay [data-path="0"]');await trace.scrollIntoViewIfNeeded();
  const pathPoint=async f=>trace.evaluate((p,fr)=>{const z=p.getPointAtLength(p.getTotalLength()*fr).matrixTransform(p.getScreenCTM());return {x:z.x,y:z.y}},f);
  const start=await pathPoint(.12),toward=await pathPoint(.60);
  await page.mouse.move(start.x,start.y);await page.mouse.down();await page.mouse.move(toward.x,toward.y,{steps:6});await page.mouse.up();
  const picked=Number(await host.locator('#rc-progress').inputValue());assert.ok(picked>30 && picked<85);
  if(pictures){await dialog.evaluate(el=>el.scrollTop=0);await dialog.screenshot({path:join(shots,'transfer.png')});}
  await leaf(0).locator('[data-nav=later]').click();await ready();assert.match(await leaf(0).locator('h3').innerText(),/2024–25/);
  await leaf(0).locator('[data-nav=earlier]').click();await ready();assert.match(await leaf(0).locator('h3').innerText(),/2022–23/);
  await leaf(1).locator('select').selectOption('Mercury');await ready();await leaf(1).locator('[type=date]').fill('2025-04-01');
  assert.equal(await leaf(1).locator('[type=date]').inputValue(),'2025-04-01');
  await leaf(1).getByRole('button',{name:'Find',exact:true}).click();await ready();
  await page.waitForFunction(()=>document.querySelector('#returns [data-side="1"] .rc-data')?.textContent.includes('12.76'),null,{timeout:7000});
  assert.match(await leaf(1).locator('.rc-data').innerText(),/12.76/);
  await leaf(1).locator('[data-open=last]').click();await page.waitForFunction(()=>!document.querySelector('#returns-dialog').open);
  assert.ok(await wide.evaluate(d=>d.open));assert.equal(await page.locator('#planet').inputValue(),'Mercury');assert.equal(await page.locator('#date').inputValue(),'2025-04-07');
  await page.waitForFunction(()=>document.activeElement?.id==='openReturns');
  await page.keyboard.press('Enter');await ready();assert.match(await leaf(0).locator('h3').innerText(),/2022–23/);
  await leaf(0).locator('.rc-use').click();await ready();assert.match(await leaf(0).locator('h3').innerText(),/Mercury/);
  await leaf(1).locator('select').selectOption('Earth');await ready();assert.match(await leaf(1).locator('.rc-empty').innerText(),/observer stands on Earth/);assert.equal(await leaf(1).locator('[data-open]').count(),0);
  await leaf(0).locator('[type=date]').fill('1800-01-01');await leaf(0).getByRole('button',{name:'Find',exact:true}).click();await ready();assert.ok(await leaf(0).locator('[data-nav=earlier]').isDisabled());
  await leaf(0).locator('[type=date]').fill('2050-12-31');await leaf(0).getByRole('button',{name:'Find',exact:true}).click();await ready();assert.ok(await leaf(0).locator('[data-nav=later]').isDisabled());
  await host.locator('.rc-reset').click();await ready();await page.setViewportSize({width:360,height:780});await ready();
  const boxA=await leaf(0).boundingBox(),boxB=await leaf(1).boundingBox();assert.ok(boxB.y>boxA.y+boxA.height-1);
  assert.ok(await dialog.evaluate(d=>d.scrollWidth-d.clientWidth<=1));
  await host.getByRole('button',{name:'Lay tracings together'}).tap();await host.getByRole('button',{name:'Facing leaves'}).tap();
  if(pictures){await dialog.evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(shots,'phone.png')});}
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#returns-dialog').open);assert.ok(await wide.evaluate(d=>d.open));await page.waitForFunction(()=>document.activeElement?.id==='openReturns');
  await page.locator('#openReturns').click();await ready();assert.ok(await host.locator('.rc-overlay').isVisible());
  if(pictures){await dialog.evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(shots,'phone-entry.png')});}
  await page.locator('#closeReturns').click();await page.waitForFunction(()=>!document.querySelector('#returns-dialog').open);
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#wide-chart').open);
  assert.deepEqual(errors,[]);console.log('PASS '+engine+' private production port '+server.address().port+': module worker, J2000 frames and overlay, westward span, UTC date handoff, focus return, catalogue navigation, Earth, both calendar fences and 360px touch layout.');
}finally{
  if(browser)await browser.close();if(server?.listening){server.closeAllConnections();await new Promise(done=>server.close(done))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
