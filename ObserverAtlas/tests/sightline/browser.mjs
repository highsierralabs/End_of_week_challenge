// A private production fixture, served beneath a nested Pages prefix on its own port.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {build} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const cache=join(root,'.cache');
await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'sights-browser-'));
const output=join(scratch,'production');
const prefix='/private/observer-atlas/';
const captures=process.argv.includes('--pictures');
const engine=process.argv.find(arg=>arg.startsWith('--engine='))?.slice(9)??'chromium';
const engines={chromium,firefox,webkit};
assert.ok(Object.hasOwn(engines,engine));
let browser,server;
try {
  for(const name of ['src/sightline','src/sky','src/contracts.ts','src/type.css','public/art']){
    const dest=join(scratch,name);
    await mkdir(dirname(dest),{recursive:true});
    await cp(join(root,name),dest,{recursive:true});
  }
  await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>The Two Sights</title><style>*{box-sizing:border-box}body{margin:0;background:#42382e}dialog{padding:0;width:min(1000px,calc(100vw - 20px));max-height:93dvh;border:1px solid #725f3c;color:#382f21;background:#ede0c2}header{display:flex;align-items:center;justify-content:space-between;padding:8px 18px;border-bottom:3px double #9b865e}h1{margin:0;font:32px var(--display)}button{cursor:pointer}</style></head><body><button id="open">Open the sighting plate</button><dialog><header><h1>The Two Sights</h1><button id="close">Close</button></header><main></main></dialog><script type="module" src="./fixture.ts"></script></body></html>`);
  await writeFile(join(scratch,'fixture.ts'),`import './src/type.css';import {mountSightline} from './src/sightline/index.ts';import {astro} from './src/sky/index.ts';import {OPENING_TIME} from './src/contracts.ts';
  const state={planet:'Mars',time:OPENING_TIME,playing:false,rate:5,view:'all'},dialog=document.querySelector('dialog');
  window.lastTransfer=null;window.setAtlas=(body,instant)=>{state.planet=body;state.time=instant;leaf.update(state)};
  const leaf=mountSightline(document.querySelector('main'),astro,{pause(){},setPlanet(body){state.planet=body;leaf.update(state)},setTime(instant){state.time=instant;window.lastTransfer=[state.planet,instant];leaf.update(state)}});
  document.querySelector('#open').onclick=()=>{dialog.showModal();leaf.update(state)};document.querySelector('#close').onclick=()=>dialog.close();`);
  await build({configFile:false,root:scratch,base:'./',logLevel:'error',build:{outDir:output}});
  const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp'};
  server=createServer(async(req,res)=>{
    try{
      const pathname=new URL(req.url,'http://localhost').pathname;
      if(!pathname.startsWith(prefix))throw new Error();
      const path=resolve(output,decodeURIComponent(pathname.slice(prefix.length))||'index.html');
      if(!path.startsWith(output+sep))throw new Error();
      const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'});res.end(bytes);
    }catch{res.writeHead(404);res.end()}
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
  browser=await engines[engine].launch();
  const page=await browser.newPage({viewport:{width:1240,height:960},hasTouch:true});
  const problems=[];
  page.on('pageerror',e=>problems.push(e.message));page.on('response',r=>{if(r.status()>=400)problems.push(r.status()+' '+r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  const button=name=>page.getByRole('button',{name,exact:true});
  const shift=()=>page.locator('[data-shift]').innerText();
  const travel=page.getByRole('slider',{name:'Travel between the two dates'});
  const open=()=>button('Open the sighting plate').click();
  await open();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await shift(),'9.43° west');assert.equal(await page.locator('[data-bearing=first]').innerText(),'85.30°');
  await button('Enlarge sightings').click();assert.equal(await shift(),'9.43° west');
  assert.equal(await button('Include the Sun').getAttribute('aria-pressed'),'true');
  await button('Include the Sun').click();
  await button('Transfer the sights').click();
  await page.waitForFunction(()=>document.querySelector('[data-transfer]').getAttribute('aria-busy')==='true');
  await page.waitForFunction(()=>document.querySelectorAll('.sl-transfer line').length===4);
  const carried=await page.locator('.sl-transfer line:nth-of-type(even)').evaluateAll(lines=>lines.map(l=>{
    const dx=+l.getAttribute('x2')-+l.getAttribute('x1'),dy=+l.getAttribute('y2')-+l.getAttribute('y1');
    return (360+Math.atan2(-dy,dx)*180/Math.PI)%360;
  }));
  assert.ok(Math.abs(carried[0]-85.30)<.02 && Math.abs(carried[1]-75.87)<.02);
  await page.waitForFunction(()=>document.querySelector('[data-transfer]').getAttribute('aria-busy')==='false');
  assert.match(await page.getByRole('status').filter({hasText:'Both rules'}).innerText(),/meet at the centre/);
  await page.emulateMedia({reducedMotion:'reduce'});await button('Transfer the sights').click();
  assert.equal(await page.locator('.sl-transfer').getAttribute('hidden'),'');
  await page.emulateMedia({reducedMotion:'no-preference'});
  if(captures){await mkdir(join(cache,'sights-captures'),{recursive:true});await page.locator('dialog').screenshot({path:join(cache,'sights-captures',engine+'-plate.png')})}
  await button('Pin Earth at sight I').focus();await page.keyboard.press('Enter');
  assert.equal(await shift(),'29.81° east');assert.equal(await page.locator('[data-bearing=second]').innerText(),'115.11°');
  await travel.focus();await page.keyboard.press('Home');assert.equal(await shift(),'Same bearing');
  await page.keyboard.press('End');assert.equal(await shift(),'29.81° east');
  await button('Replay the interval').click();await page.waitForFunction(()=>Number(document.querySelector('input[type=range]').value)>1);
  await button('Pause replay').click();const paused=await travel.inputValue();await page.waitForTimeout(100);assert.equal(await travel.inputValue(),paused);
  await travel.fill('1000');await page.getByLabel('Sighted world').selectOption('Mercury');await page.getByLabel('First sight date').fill('1800-01-01');
  await page.getByLabel('Last sight date').fill('2050-12-31');await travel.fill('500');assert.ok(!/NaN|undefined/.test(await page.locator('.sl-study').innerText()));
  const linked=Date.UTC(2022,9,30,13,19,13,125);
  await page.evaluate(t=>window.setAtlas('Mars',t),linked);await button('Use this sight in the atlas ↗').click();
  assert.deepEqual(await page.evaluate(()=>window.lastTransfer),['Mars',linked]);
  await open();await page.evaluate(()=>window.setAtlas('Earth',Date.UTC(1800,0,1)));
  assert.equal(await page.getByLabel('Sighted world').inputValue(),'Mars');
  assert.equal(await travel.inputValue(),'0');
  await button('Mars, 2022').click();await page.setViewportSize({width:360,height:740});await page.waitForTimeout(40);
  assert.equal(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  assert.equal(await page.locator('.sl-study').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  await button('Pin Earth at sight I').tap();assert.equal(await shift(),'29.81° east');
  await button('Let Earth travel').tap();assert.equal(await shift(),'9.43° west');
  if(captures){await page.locator('dialog').evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(cache,'sights-captures',engine+'-narrow.png')})}
  await page.getByText('How to read the bearings',{exact:true}).tap();assert.equal(await page.locator('details').evaluate(d=>d.open),true);
  assert.deepEqual(problems,[]);
  console.log('PASS '+engine+' private plate: real/pinned bearings, keyboard scrub, replay/pause, linked sub-day transfer, long baseline, bounds and touch at 360 px.');
}finally{
  if(browser)await browser.close();
  if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
