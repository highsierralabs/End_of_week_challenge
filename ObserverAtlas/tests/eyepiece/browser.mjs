// Browser checks use a fresh production build and an ephemeral local port.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { chromium, firefox, webkit } from 'playwright';
import { build } from 'vite';

const project=resolve('.'),cache=join(project,'.cache');
await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'eyepiece-'));
const integrated=process.argv.includes('--integrated');
if(!integrated){
  await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Dated eyepiece fixture</title><style>
  body{margin:0;background:#443d33}dialog{padding:0;color:#332f27;background:#f4ebd3;width:min(950px,calc(100vw - 20px));max-height:94vh;border:1px solid #9a8160}header.top{display:flex;justify-content:space-between;align-items:center;padding:16px 22px 8px;border-bottom:3px double #b8a57e}h2{font:30px var(--display);margin:0}</style></head>
  <body><button id="open">Dated eyepiece</button><dialog><header class="top"><h2>The Dated Eyepiece</h2><button id="close">Close</button></header><div id="host"></div></dialog><script type="module" src="./fixture.ts"></script></body></html>`);
  await writeFile(join(scratch,'fixture.ts'),`import '../../src/type.css';import {mountEyepiece} from '../../src/eyepiece/index.ts';import {astro} from '../../src/sky/index.ts';import {OPENING_TIME} from '../../src/contracts.ts';
  const dialog=document.querySelector('dialog');const leaf=mountEyepiece(document.querySelector('#host'),astro,{});
  leaf.update({time:OPENING_TIME,planet:'Mars',playing:false,view:'all',rate:1});document.querySelector('#open').onclick=()=>dialog.showModal();document.querySelector('#close').onclick=()=>dialog.close();`);
}
const out=join(scratch,'built');
await build({configFile:false,root:integrated?project:scratch,base:'./',logLevel:'error',publicDir:join(project,'public'),build:{outDir:out}});
const mimes={'.html':'text/html','.css':'text/css','.js':'text/javascript','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml'};
const prefix='/End_of_week_challenge/observer-atlas/';
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,'http://local.test').pathname;
    if(!path.startsWith(prefix))throw Error();
    const target=resolve(out,decodeURIComponent(path.slice(prefix.length))||'index.html');
    if(!target.startsWith(out+sep))throw Error();
    const bytes=await readFile(target);res.writeHead(200,{'content-type':mimes[extname(target)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}
});
let browser;
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const engine=process.argv.find(a=>a.startsWith('--engine='))?.split('=')[1]??'chromium';
  browser=await ({chromium,webkit,firefox}[engine]).launch();
  const ctx=await browser.newContext({viewport:{width:1200,height:920},hasTouch:true,acceptDownloads:true});
  const page=await ctx.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())});
  const open=async()=>{
    if(integrated){await page.locator('#show-cabinet').click();await page.getByRole('button',{name:/dated eyepiece/i}).first().click()}
    else await page.locator('#open').click();
    await page.locator('.ey-bench').waitFor();
  };
  await page.goto(`http://127.0.0.1:${server.address().port}${prefix}`);
  await open();await page.evaluate(()=>document.fonts.ready);
  const ey=key=>page.locator('[data-ey="'+key+'"]');
  const count=()=>page.locator('.ey-slip').count();
  assert.equal(await count(),2);assert.equal(await ey('dateInput').inputValue(),'2025-02-01');
  await ey('wire').fill('31.9');await ey('check').click();assert.match(await ey('feedback').innerText(),/Matched/);
  await ey('pin').click();assert.equal(await count(),3);
  await page.getByRole('button',{name:'Recall Venus, 1 Oct 2024'}).click();assert.equal(await ey('dateInput').inputValue(),'2024-10-01');
  await page.getByRole('button',{name:'Recall Venus, 1 Feb 2025'}).click();assert.equal(await ey('wire').inputValue(),'31.9');
  await page.screenshot({path:join(scratch,'bench.png')});
  const grip=await ey('figure').locator('svg').evaluate(svg=>{
    const m=svg.getScreenCTM(),point=y=>{const p=new DOMPoint(400,y).matrixTransform(m);return {x:p.x,y:p.y}};
    return [point(144),point(125)];
  });
  await page.mouse.move(grip[0].x,grip[0].y);await page.mouse.down();
  await page.mouse.move(grip[1].x,grip[1].y,{steps:5});await page.mouse.up();
  assert.ok(Number(await ey('wire').inputValue())>38);
  await ey('next').click();assert.equal(await ey('dateInput').inputValue(),'2025-02-02');
  await ey('play').click();await page.waitForFunction(()=>document.querySelector('[data-ey=dateInput]').value>'2025-02-02');
  await ey('play').click();const pause=await ey('dateInput').inputValue();
  await page.waitForTimeout(160);assert.equal(await ey('dateInput').inputValue(),pause);
  await page.locator('[data-field="10"]').click();assert.match(await ey('feedback').innerText(),/extends beyond/);assert.ok(await ey('check').isDisabled());
  await page.locator('[data-field="80"]').click();await ey('timeline').press('Home');assert.equal(await ey('dateInput').inputValue(),'2024-10-01');
  await ey('atlas').click();assert.equal(await ey('body').inputValue(),'Mars');assert.equal(await ey('dateInput').inputValue(),'2022-12-08');
  await ey('pin').click();await ey('body').selectOption('Saturn');await ey('pin').click();assert.equal(await count(),5);await ey('next').click();
  assert.ok(await ey('pin').isDisabled());
  await page.getByRole('button',{name:'Remove Saturn, 8 Dec 2022'}).click();assert.equal(await count(),4);assert.equal(await ey('pin').isDisabled(),false);
  await ey('body').selectOption('Neptune');await ey('pin').click();assert.equal(await count(),5);
  const downloadEvent=page.waitForEvent('download');await ey('save').click();const download=await downloadEvent;
  const downloaded=join(out,'sheet.svg');await download.saveAs(downloaded);const svg=await readFile(downloaded,'utf8');
  assert.match(svg,/data:image\/webp;base64,/);assert.match(svg,/data:font\/woff2;base64,|data:application\/[^;]+;base64,/);
  assert.match(svg,/Wire reading · 31.9″/);assert.equal((svg.match(/Each blue field spans 80/g)||[]).length,1);
  const paper=await ctx.newPage(),paperNetwork=[];
  await paper.route('http**/*',route=>{
    if(route.request().url().endsWith('/sheet.svg'))return route.continue();
    paperNetwork.push(route.request().url());return route.abort();
  });
  await paper.goto(`http://127.0.0.1:${server.address().port}${prefix}sheet.svg`);
  assert.equal(await paper.locator('parsererror').count(),0);assert.equal(await paper.locator('svg > g > svg').count(),5);
  await paper.screenshot({path:join(scratch,'record.png')});assert.deepEqual(paperNetwork,[]);await paper.close();
  await page.reload();await open();assert.equal(await count(),5);
  await page.setViewportSize({width:360,height:780});await ey('venus').tap();await ey('figure').scrollIntoViewIfNeeded();
  assert.ok(await ey('figure').evaluate(el=>el.closest('dialog').scrollWidth<=el.closest('dialog').clientWidth+1));
  for(const step of [1,2]){
    const field=await ey('figure').locator('svg').evaluate(svg=>{const m=svg.getScreenCTM();const pt=new DOMPoint(218+98*.25,140).matrixTransform(m);return {x:pt.x,y:pt.y,onePixel:80/(98*m.a)}});
    await page.touchscreen.tap(field.x,field.y);
    const reading=Number(await ey('wire').inputValue());if(Math.abs(reading-20)>field.onePixel+.06){const hit=await page.evaluate(p=>({target:document.elementFromPoint(p.x,p.y)?.outerHTML.slice(0,150),figure:document.querySelector('[data-ey=figure]').getBoundingClientRect().toJSON(),scroll:document.querySelector('#eyepiece-dialog')?.scrollTop}),field);throw Error('Touch wire step '+step+' gave '+reading+' at '+JSON.stringify({field,hit}))}
    if(step===1){await ey('wire').focus();await ey('wire').press('ArrowRight')}
  }
  await page.screenshot({path:join(scratch,'small.png')});
  assert.deepEqual(errors,[]);console.log('PASS',engine,'eyepiece, epochs, wire measurement, playback, pin edits, reload, pen scale and standalone SVG');
  console.log('Private pictures:',scratch);await ctx.close();
}finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok))}
