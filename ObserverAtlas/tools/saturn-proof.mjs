// Exercise the actual cabinet ring plane from a private production build.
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
await mkdir(cache,{recursive:true});const scratch=await mkdtemp(join(cache,'saturn-proof-')),out=join(scratch,'production');
const shots=pictures?join(cache,'saturn-captures',engine):join(scratch,'shots');await mkdir(shots,{recursive:true});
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

  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  await page.locator('#show-cabinet').click();await page.locator('#openSaturn').click();
  const dialog=page.locator('#saturn-dialog'),host=page.locator('#saturn'),svg=host.locator('.sa-main'),button=name=>host.getByRole('button',{name,exact:true});
  await svg.waitFor();await page.evaluate(()=>document.fonts.ready);
  assert.match(await host.locator('.sa-date').innerText(),/8 December 2022/);
  async function hitLayer(near){
    await svg.scrollIntoViewIfNeeded();
    return svg.evaluate((s,near)=>{
      const globe=s.querySelector('[data-layer=globe] ellipse'),radius=Number(globe.getAttribute('rx'));
      const b=Number(s.dataset.opening),y=radius*(104000/60268)*Math.sin(b*Math.PI/180)*(near?1:-1);
      const p=new DOMPoint(0,y).matrixTransform(globe.parentElement.parentElement.getScreenCTM());
      return document.elementFromPoint(p.x,p.y)?.closest('[data-layer]')?.getAttribute('data-layer');
    },near);
  }
  for(const name of ['South face · 2003','North face · 2017']){
    await button(name).click();assert.equal(await hitLayer(true),'near');assert.equal(await hitLayer(false),'globe');
    await button('Lift the globe').click();assert.equal(await hitLayer(false),'far');await button('Seat the globe').click();
  }
  await button('Cassini Division').click();assert.match(await host.locator('.sa-zonedetail').innerText(),/117,500–122,050/);
  if(pictures){await dialog.evaluate(d=>d.scrollTop=0);await dialog.screenshot({path:join(shots,'desk.png')});}
  await button('Lift the globe').click();if(pictures)await host.locator('.sa-spread').screenshot({path:join(shots,'cutaway.png')});await button('Seat the globe').click();
  await button('Earth edge · 2009').click();assert.match(await host.locator('.sa-date').innerText(),/4 September 2009/);
  await button('Earth edge · 2025').click();assert.match(await host.locator('.sa-date').innerText(),/23 March 2025/);
  assert.ok(Math.abs(Number(await svg.getAttribute('data-opening')))<.001);
  assert.match(await host.locator('.sa-finding').innerText(),/finite thickness/);
  await button('Six months').click();const day=await host.locator('.sa-date').innerText();
  await host.locator('.sa-scrub').focus();await host.locator('.sa-scrub').press('ArrowRight');assert.notEqual(await host.locator('.sa-date').innerText(),day);
  const history=host.locator('.sa-history svg');await history.scrollIntoViewIfNeeded();const box=await history.boundingBox();
  await page.mouse.move(box.x+box.width*.15,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width*.7,box.y+box.height/2,{steps:6});await page.mouse.up();
  await button('Earth edge · 2025').click();await host.locator('[name=cross]').selectOption('sun');await button('Next crossing ›').click();assert.match(await host.locator('.sa-date').innerText(),/6 May 2025/);
  await host.locator('[name=cross]').selectOption('earth');await button('‹ Previous crossing').click();assert.match(await host.locator('.sa-date').innerText(),/23 March 2025/);
  assert.match(await host.locator('.sa-viewnote').innerText(),/Edge-on/);
  if(pictures){await dialog.evaluate(d=>d.scrollTop=0);await dialog.screenshot({path:join(shots,'edge.png')});}
  const field=host.locator('[name=day]');await field.fill('1800-01-01');await button('Go').click();await button('‹ Previous crossing').click();assert.match(await host.locator('.sa-message').innerText(),/No further/);
  await field.fill('2050-12-31');await button('Go').click();await button('Next crossing ›').click();assert.match(await host.locator('.sa-message').innerText(),/No further/);
  await button('Sun edge · 2025').click();await button('Set atlas to Saturn on this date ↗').click();
  await page.waitForFunction(()=>!document.querySelector('#saturn-dialog').open && document.activeElement?.id==='openSaturn');
  assert.ok(await page.locator('#cabinet-dialog').evaluate(d=>d.open));assert.equal(await page.locator('#date').inputValue(),'2025-05-06');assert.equal(await page.locator('#planet').inputValue(),'Saturn');
  await page.keyboard.press('Enter');await svg.waitFor();assert.match(await host.locator('.sa-date').innerText(),/6 May 2025/);
  await page.setViewportSize({width:360,height:790});await button('North face · 2017').tap();assert.ok(await dialog.evaluate(d=>d.scrollWidth-d.clientWidth<=1));
  if(pictures){await dialog.evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(shots,'phone.png')});}
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#saturn-dialog').open && document.activeElement?.id==='openSaturn');
  await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#cabinet-dialog').open);
  assert.deepEqual(errors,[]);console.log('PASS '+engine+' port '+server.address().port+'; real cabinet route and focus, near/far surface hits on north and south faces, cutaway, ring zones, angular scale, both crossings, dated handoff, six-month and orbit ruler, date bounds, 360px touch.');
}finally{
  if(browser)await browser.close();if(server?.listening){server.closeAllConnections();await new Promise(done=>server.close(done))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
