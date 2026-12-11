// Run from ObserverAtlas with node tests/cabinet/browser.mjs. This verifies a private production build of the cabinet.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { resolve, join, extname, sep } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { build } from 'vite';

const scratchRoot=resolve('.cache');
await mkdir(scratchRoot,{recursive:true});
const scratch=await mkdtemp(join(scratchRoot,'cabinet-browser-'));
const out=join(scratch,'dist');
const integrated=process.argv.includes('--integrated');
await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><title>Cabinet test</title>
<meta name="viewport" content="width=device-width,initial-scale=1"><style>body{background:#3b3329;font-family:Georgia}dialog{width:min(900px,calc(100vw - 36px));padding:7px;background:#f1e6cc;color:#342e24;border:1px solid #7e6c4e}h2{margin:8px 0}dialog header{display:flex;align-items:center;justify-content:space-between}</style></head>
<body><button id="open">Open cabinet</button><dialog><header><h2>Cabinet of Curiosities</h2><button id="close">Close</button></header><div id="host"></div></dialog><script type="module" src="./fixture.ts"></script></body></html>`);
await writeFile(join(scratch,'fixture.ts'),`import '../../src/type.css';import {mountCabinet} from '../../src/cabinet/index.ts';import {astro} from '../../src/sky/index.ts';import {OPENING_TIME} from '../../src/contracts.ts';
const host=document.querySelector('#host'),dialog=document.querySelector('dialog');const cabinet=mountCabinet(host,astro,{});
const state={time:OPENING_TIME,planet:'Mars',view:'all',playing:false,rate:1};cabinet.update(state);
document.querySelector('#open').onclick=()=>dialog.showModal();document.querySelector('#close').onclick=()=>dialog.close();
window.setAtlas=(time,planet)=>{state.time=time;state.planet=planet;cabinet.update(state)};`);
await build({configFile:false,root:integrated?resolve('.'):scratch,base:'./',logLevel:'error',publicDir:resolve('public'),build:{outDir:out}});
const mimes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://local.test'),prefix='/nested/observer-atlas/';
    if(!url.pathname.startsWith(prefix))throw new Error();
    const path=resolve(out,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html');
    if(!path.startsWith(out+sep))throw new Error();
    const bytes=await readFile(path);res.writeHead(200,{'content-type':mimes[extname(path)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}
});
let browser;
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const engine=process.argv.find(arg=>arg.startsWith('--engine='))?.slice('--engine='.length)??'chromium';
  assert.ok(['chromium','webkit','firefox'].includes(engine));
  browser=await ({chromium,firefox,webkit}[engine]).launch();
  const page=await browser.newPage({viewport:{width:1120,height:800},hasTouch:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())});
  await page.goto(`http://127.0.0.1:${server.address().port}/nested/observer-atlas/`);
  const open=()=>integrated?page.locator('#show-cabinet').click():page.getByRole('button',{name:'Open cabinet'}).click();
  const close=()=>integrated?page.locator('#closeCabinet').click():page.getByRole('button',{name:'Close',exact:true}).click();
  await open();
  await page.evaluate(()=>document.fonts.ready);
  const slider=()=>page.locator('.ca-cabinet').getByRole('slider');
  const setSlider=async value=>slider().fill(String(value));
  const record=()=>page.locator('.ca-record strong').innerText();
  const point=async (x,y)=>page.locator('.ca-plate').evaluate((svg,[vx,vy])=>{
    const p=new DOMPoint(vx,vy).matrixTransform(svg.getScreenCTM());return {x:p.x,y:p.y};
  },[x,y]);
  const handStart=await point(213,183),handEnd=await point(140,105);
  await page.mouse.move(handStart.x,handStart.y);await page.mouse.down();
  await page.mouse.move(handEnd.x,handEnd.y,{steps:5});await page.mouse.up();
  assert.ok(Math.abs(Number(await slider().inputValue())-90)<2);
  await setSlider(90);assert.equal(await record(),'50.0%');
  await slider().press('End');assert.equal(await record(),'0.0%');
  await page.getByRole('button',{name:'Use atlas date'}).click();assert.notEqual(await record(),'0.0%');
  await page.screenshot({path:join(scratch,'phases.png')});
  await page.getByRole('tab',{name:'Phases'}).press('ArrowRight');
  await page.getByLabel('Cabinet specimen').selectOption('Mercury');
  await setSlider(90);assert.equal(await record(),'7.00°');
  await page.getByRole('button',{name:'Enlarge tilt ×5'}).click();assert.equal(await record(),'7.00°');
  await page.getByRole('button',{name:'Ascending node'}).click();assert.equal(await record(),'0.00°');
  await page.getByRole('button',{name:'Descending node'}).click();assert.equal(await slider().inputValue(),'180');
  await page.getByRole('button',{name:'Enlarge tilt ×5'}).click();await setSlider(65);
  await page.screenshot({path:join(scratch,'orbits.png')});
  await page.getByRole('tab',{name:'Proportions'}).click();
  await page.getByLabel('Cabinet specimen').selectOption('Jupiter');await page.getByLabel('Comparison planet').selectOption('Mercury');
  assert.equal(await record(),'28.7×');await page.getByRole('button',{name:'Measure across'}).click();
  assert.match(await page.locator('.ca-explanation').innerText(),/28 whole discs/);
  await page.screenshot({path:join(scratch,'size.png')});
  await close();
  if(integrated){
    assert.equal(await page.locator('#cabinet-dialog').evaluate(d=>d.open),false);
    await open();
    assert.equal(await page.getByLabel('Cabinet specimen').inputValue(),'Jupiter');
    await page.getByLabel('Cabinet specimen').selectOption('Earth');
  }else{
    await page.evaluate(()=>window.setAtlas(Date.UTC(2024,0,1),'Earth'));
    await open();
    assert.equal(await page.getByLabel('Cabinet specimen').inputValue(),'Earth');
  }
  await page.getByRole('tab',{name:'Phases'}).click();assert.match(await page.locator('.ca-note').innerText(),/Earth is the observer/);
  await page.getByRole('tab',{name:'Orbital planes'}).click();
  assert.equal(await page.getByRole('button',{name:'Enlarge tilt ×5'}).isDisabled(),true);
  await page.setViewportSize({width:360,height:760});await page.getByLabel('Cabinet specimen').selectOption('Mars');
  for(const name of ['Phases','Orbital planes','Proportions']){
    await page.getByRole('tab',{name}).tap();
    assert.equal(await page.locator('dialog[open]').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
    assert.equal(await page.locator('.ca-cabinet').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await page.screenshot({path:join(scratch,'small-'+name.replace(' ','-')+'.png')});
  }
  if(engine==='chromium'){
    await page.getByRole('tab',{name:'Phases'}).tap();
    await page.locator('.ca-figure').scrollIntoViewIfNeeded();
    const cdp=await page.context().newCDPSession(page);
    const from=await point(215,183),to=await point(140,105);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[from]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[to]});
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    assert.ok(Math.abs(Number(await slider().inputValue())-90)<2);
    await cdp.detach();
  }
  assert.deepEqual(errors,[]);
  console.log('PASS:',engine,'private production build under a path prefix, dates, pointer arm, controls, scale, focus and narrow layout.');
  console.log('Private captures:',scratch);
}finally{
  if(browser)await browser.close();
  server.closeAllConnections();await new Promise(resolve=>server.close(resolve));
}
