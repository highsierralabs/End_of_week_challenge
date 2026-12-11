// Use node tests/transit/browser.mjs [--engine=chromium|firefox|webkit] [--integrated].
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { build } from 'vite';
import { chromium, firefox, webkit } from 'playwright';

const base=resolve('.'),cache=join(base,'.cache');
await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'transit-proof-')),out=join(scratch,'built');
const integrated=process.argv.includes('--integrated');
if(!integrated){
  await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><title>Transit plate test</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
    body{margin:0;background:#40362a}dialog{width:min(970px,calc(100vw - 16px));padding:0;max-height:94dvh;background:#f2e6ca;border:1px solid #8d7756;color:#40392b}
    .top{display:flex;justify-content:space-between;align-items:center;padding:15px 23px 8px;border-bottom:3px double #ae9971}.top h2{font:normal 30px var(--display);margin:0}</style></head>
    <body><button id="open">Across the Sun</button><dialog><header class="top"><h2>Across the Sun</h2><button id="close">Close</button></header><div id="host"></div></dialog>
    <script type="module" src="./mount.ts"></script></body></html>`);
  await writeFile(join(scratch,'mount.ts'),`import '../../src/type.css';import {mountTransit} from '../../src/transit/index.ts';import {astro} from '../../src/sky/index.ts';
    const leaf=mountTransit(document.querySelector('#host'),astro,{}),dialog=document.querySelector('dialog');
    document.querySelector('#open').onclick=()=>dialog.showModal();document.querySelector('#close').onclick=()=>dialog.close();
    document.addEventListener('atlas-orbital-planes',e=>window.lastBody=e.detail.planet);`);
}
await build({configFile:false,root:integrated?base:scratch,base:'./',publicDir:join(base,'public'),logLevel:'error',build:{outDir:out}});
const mimes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
const prefix='/End_of_week_challenge/observer-atlas/';
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://local.test').pathname;if(!path.startsWith(prefix))throw Error();
    const name=resolve(out,decodeURIComponent(path.slice(prefix.length))||'index.html');if(!name.startsWith(out+sep))throw Error();
    const bytes=await readFile(name);res.writeHead(200,{'content-type':mimes[extname(name)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}
});
let browser;
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const engine=process.argv.find(a=>a.startsWith('--engine='))?.split('=')[1]??'chromium';
  browser=await ({chromium,firefox,webkit}[engine]).launch();
  const page=await browser.newPage({viewport:{width:1220,height:960},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())});
  const url='http://127.0.0.1:'+server.address().port+prefix;
  await page.goto(url);
  if(integrated){await page.locator('#show-cabinet').click();await page.getByRole('button',{name:/across the sun/i}).first().click()}
  else await page.locator('#open').click();
  await page.locator('[data-tr="clock"]').waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const tr=key=>page.locator('[data-tr="'+key+'"]');
  assert.equal(await page.locator('[data-mark]').count(),5);
  assert.equal(await tr('clock').innerText(),'01:29:37 UTC');
  assert.match(await tr('day').innerText(),/6 Jun 2012/);
  await page.screenshot({path:join(scratch,'venus.png')});
  await page.locator('[data-mark="0"]').click();assert.match(await tr('phase').innerText(),/First touch/);
  assert.match(await tr('day').innerText(),/5 Jun 2012/);
  await tr('measure').click();assert.match(await tr('bearing').innerText(),/40\.7°/);
  await tr('prev').click();assert.match(await tr('phase').innerText(),/Outside/);
  await tr('next').click();assert.match(await tr('phase').innerText(),/First touch/);
  await tr('scrub').focus();await tr('scrub').press('Home');assert.equal(await tr('clock').innerText(),'21:00:00 UTC');
  await tr('speed').selectOption('60');await tr('play').click();await page.waitForFunction(()=>document.querySelector('[data-tr="clock"]').textContent!=='21:00:00 UTC');
  await tr('play').click();const paused=await tr('clock').innerText();await page.waitForTimeout(180);assert.equal(await tr('clock').innerText(),paused);
  await page.locator('[data-encounter="mercury2019"]').click();await page.locator('[data-mark="1"]').click();
  assert.match(await tr('phase').innerText(),/Fully inside/);
  await page.locator('.tr-fold summary').click();await page.locator('[data-aspect="top"]').click();assert.match(await tr('geometry').innerHTML(),/Dashed circle/);
  await page.locator('[data-aspect="edge"]').click();assert.match(await tr('geometry').innerHTML(),/enlarged ×12/);
  await page.locator('.tr-check summary').click();assert.equal(await page.locator('.tr-table tbody tr').count(),5);
  await page.screenshot({path:join(scratch,'mercury.png')});
  await page.locator('[data-encounter="venus2025"]').click();assert.equal(await page.locator('[data-mark]').count(),1);
  assert.equal(await page.locator('[data-view="wide"]').getAttribute('aria-pressed'),'true');assert.match(await tr('multiple').innerText(),/31\./);
  await page.locator('[data-view="sun"]').click();assert.match(await tr('sky').innerHTML(),/beyond this field/);
  await tr('first').click();assert.match(await tr('day').innerText(),/21 Mar/);await tr('last').click();assert.match(await tr('day').innerText(),/25 Mar/);await page.locator('[data-mark="0"]').click();
  await page.locator('[data-view="wide"]').click();await tr('sky').scrollIntoViewIfNeeded();
  await page.screenshot({path:join(scratch,'miss.png')});
  await page.setViewportSize({width:360,height:780});await page.locator('[data-encounter="venus2012"]').tap();
  await page.locator('[data-mark="4"]').tap();assert.match(await tr('phase').innerText(),/Last touch/);
  await tr('sky').scrollIntoViewIfNeeded();
  const sky=tr('sky').locator('svg');
  const positions=await sky.evaluate(svg=>{const m=svg.getScreenCTM();const pt=(x,y)=>{const p=new DOMPoint(x,y).matrixTransform(m);return {x:p.x,y:p.y}};return [pt(170,97),pt(275,104)]});
  await page.touchscreen.tap(positions[0].x,positions[0].y);const before=await tr('clock').innerText();
  await page.touchscreen.tap(positions[1].x,positions[1].y);assert.notEqual(await tr('clock').innerText(),before);
  assert.ok(await tr('sky').evaluate(e=>{const d=e.closest('dialog');return d.scrollWidth<=d.clientWidth+1}));
  await page.screenshot({path:join(scratch,'narrow.png')});
  if(!integrated){await tr('nodes').click();assert.equal(await page.evaluate(()=>window.lastBody),'Venus')}
  assert.deepEqual(errors,[]);console.log('PASS',engine,'three encounters, contacts, two sky scales, limb reading, orbital views, clock, touch and keyboard.');
  console.log('Private captures:',scratch);
}finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok))}
