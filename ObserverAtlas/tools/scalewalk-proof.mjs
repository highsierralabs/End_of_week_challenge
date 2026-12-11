// Run an isolated build beneath a nested deployment prefix. Use --integrated after the shell connects the plate.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {execFileSync} from 'node:child_process';
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {build} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const cache=join(root,'.cache'), integrated=process.argv.includes('--integrated'),pictures=process.argv.includes('--pictures');
const engine=process.argv.find(s=>s.startsWith('--engine='))?.slice(9)??'chromium';
const engines={chromium,firefox,webkit};assert.ok(Object.hasOwn(engines,engine));
await mkdir(cache,{recursive:true});const scratch=await mkdtemp(join(cache,'scalewalk-proof-')),out=join(scratch,'production');
const shots=pictures?join(cache,'scalewalk-captures',engine):join(scratch,'shots');await mkdir(shots,{recursive:true});
const prefix='/nested/observer-atlas/';
let browser,server;
try{
  const files=integrated?['src','public','index.html']:['src/scalewalk','src/cabinet/geometry.ts','src/contracts.ts','src/sky','src/type.css','public/art'];
  for(const file of files){await mkdir(dirname(join(scratch,file)),{recursive:true});await cp(join(root,file),join(scratch,file),{recursive:true});}
  if(!integrated){
    await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Scale Walk production proof</title><style>*{box-sizing:border-box}body{margin:0;background:#5d5342}dialog{padding:0;border:1px solid #847553;background:#eee3c8;width:min(960px,calc(100vw - 16px));max-height:94dvh}header{display:flex;justify-content:space-between;align-items:center;padding:8px 17px;border-bottom:3px double #a18a5a;font:22px var(--display)}</style></head><body><button id="openScaleWalk">Open the Scale Walk</button><dialog id="scale-dialog"><header>The Scale Walk<button id="close">Close</button></header><div id="scale-walk"></div></dialog><script type="module" src="./fixture.ts"></script></body></html>`);
    await writeFile(join(scratch,'fixture.ts'),`import './src/type.css';import {mountScaleWalk} from './src/scalewalk/index.ts';import {astro} from './src/sky/index.ts';import {OPENING_TIME} from './src/contracts.ts';
    const dlg=document.querySelector('dialog');let leaf;const state={planet:'Mars',time:OPENING_TIME,playing:false,rate:5,view:'all'};
    document.querySelector('#openScaleWalk').onclick=()=>{dlg.showModal();leaf=mountScaleWalk(document.querySelector('#scale-walk'),astro,{setPlanet:p=>{state.planet=p;leaf?.update(state)}});leaf.update(state)};
    document.querySelector('#close').onclick=()=>dlg.close();dlg.onclose=()=>{leaf?.destroy();leaf=null};
    window.setTime=t=>{state.time=t;leaf?.update(state)};`);
  }
  await build({root:scratch,configFile:false,base:'./',logLevel:'error',build:{outDir:out}});
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain'};
  server=createServer(async(req,res)=>{try{
    const route=new URL(req.url,'http://localhost').pathname;if(!route.startsWith(prefix))throw Error();
    const file=resolve(out,decodeURIComponent(route.slice(prefix.length))||'index.html');if(!file.startsWith(out+sep))throw Error();
    const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}});
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
  browser=await engines[engine].launch();
  const page=await browser.newPage({viewport:{width:1180,height:1040},hasTouch:true,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  if(integrated)await page.locator('#show-cabinet').click();
  await page.locator('#openScaleWalk').click();
  const host=page.locator('#scale-walk'),button=s=>host.getByRole('button',{name:s,exact:true});
  await host.locator('.sw-date').waitFor();await page.evaluate(()=>document.fonts.ready);
  const row=w=>host.locator('tr[data-world="'+w+'"]'),num=async(w,k)=>Number(await row(w).getAttribute('data-'+k));
  assert.equal(await host.locator('tbody tr').count(),9);assert.equal(await num('Earth','diameter'),.001);
  const original=await num('Neptune','mark');assert.ok(original>348 && original<360);
  if(pictures)await page.locator('#scale-dialog').screenshot({path:join(shots,'desk.png')});
  await button('2 m table').click();assert.ok(Math.abs(await num('Neptune','mark')-2)<1e-9);
  await host.locator('[name=anchor]').selectOption('earth');
  assert.ok(Math.abs(Number(await host.locator('[name=measure]').inputValue())-await num('Earth','diameter')*1000)<1e-10);
  await button('Set scale').click();assert.ok(Math.abs(await num('Neptune','mark')-2)<1e-9);
  await host.locator('[name=measure]').fill('0');await button('Set scale').click();assert.ok((await host.locator('.sw-error').innerText()).length>0);
  await button('A 1 mm Earth').click();await row('Earth').locator('button').click();await button('Fit disc').click();
  const readDisc=async w=>Number(await host.locator('[data-disc="'+w+'"]').getAttribute('r'));
  const e=await readDisc('Earth');assert.ok(e>20 && e<55);
  await row('Mercury').locator('button').click();assert.ok(Math.abs(await readDisc('Mercury')/e-2439.4/6371.0084)<1e-9);
  if(pictures)await host.locator('.sw-board').screenshot({path:join(shots,'caliper.png')});
  await button('Whole route').click();const read=()=>host.locator('.sw-reading').innerText(),first=await read();
  const reel=host.locator('.sw-reel');await reel.focus();await reel.press('ArrowRight');assert.notEqual(await read(),first);
  await reel.scrollIntoViewIfNeeded();const box=await reel.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2,r=box.width*.22,last=await read();
  const hit=await page.evaluate(([x,y])=>Boolean(document.elementFromPoint(x,y)?.closest('.sw-reel')),[x+r,y]);assert.ok(hit,'The reel handle must be exposed after focus. '+JSON.stringify({x:x+r,y,element:await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.outerHTML.slice(0,160),[x+r,y])}));
  await page.mouse.move(x+r,y);await page.mouse.down();await page.mouse.move(x,y+r,{steps:5});await page.mouse.up();assert.notEqual(await read(),last);
  await host.locator('[name=step]').fill('1');await host.locator('[name=step]').press('Tab');
  const download=page.waitForEvent('download');await button('Save field sheet · SVG').click();const file=await download;
  const svg=await readFile(await file.path(),'utf8');assert.match(svg,/width="190mm" height="249mm"/);assert.match(svg,/Step   1 m/);assert.match(svg,/r="0.5"/);
  const xml=await page.evaluate(s=>new DOMParser().parseFromString(s,'image/svg+xml').querySelector('parsererror')?.textContent,svg);assert.ok(!xml);
  const card=await browser.newPage({viewport:{width:800,height:960}});await card.setContent('<style>body{margin:0}</style>'+svg);
  if(pictures)await card.locator('svg').screenshot({path:join(shots,'field.png')});
  await host.locator('.sw-press').evaluate(frame=>{frame.contentWindow.print=()=>{frame.dataset.called='yes'}});
  await button('Print field sheet').click();
  assert.equal(await host.locator('.sw-press').getAttribute('data-called'),'yes');
  const printable=await host.locator('.sw-press').evaluate(frame=>frame.contentDocument.documentElement.outerHTML);
  assert.ok(printable.includes('50 mm'));await card.setContent(printable);
  if(engine==='chromium'){
    for(const [format,widthMm] of [['A4',210],['Letter',215.9]]){
      const pdf=join(scratch,format+'.pdf');await card.pdf({format,printBackground:true,path:pdf});
      const info=execFileSync('pdfinfo',[pdf],{encoding:'utf8'});assert.match(info,/Pages:\s+1\b/);
      const dest=join(scratch,format);execFileSync('pdftoppm',['-r','127','-singlefile','-gray',pdf,dest]);
      const pgm=await readFile(dest+'.pgm'),header=pgm.toString('ascii',0,64).match(/^P5\s+(\d+)\s+(\d+)\s+255\s/);assert.ok(header);
      const raster=pgm.subarray(header[0].length),w=Number(header[1]),h=Number(header[2]);assert.equal(raster.length,w*h);
      const originX=(widthMm-190)/2;
      const x0=Math.round((originX+10)*5),x1=x0+250,y0=Math.round((8+212)*5);
      let run=0;
      for(let y=y0-3;y<=y0+3;y++){let rowRun=0;for(let x=x0-3;x<x1+4;x++){rowRun=raster[y*w+x]<195?rowRun+1:0;run=Math.max(run,rowRun);}}
      assert.ok(Math.abs(run/5-50)<.8,format+' drawn registration line '+run/5+' mm');
      const earthX=Math.round((originX+153.5)*5),earthY=(8+194)*5;let beadPx=0;
      for(let y=earthY-3;y<=earthY+3;y++){let count=0;for(let x=earthX-4;x<=earthX+4;x++)if(raster[y*w+x]<165)count++;beadPx=Math.max(beadPx,count);}
      assert.ok(Math.abs(beadPx/5-1)<=.21,format+' drawn Earth gauge '+beadPx/5+' mm');
      console.log(format+' one page, registration '+run/5+' mm, Earth gauge '+beadPx/5+' mm.');
    }
  }
  await card.close();
  await page.setViewportSize({width:360,height:760});await button('Whole route').click();
  const overflow=await page.locator('#scale-dialog').evaluate(el=>el.scrollWidth-el.clientWidth);assert.ok(overflow<=1,'horizontal overflow '+overflow);
  await row('Neptune').locator('button').tap();await button('Fit disc').click();assert.ok(await readDisc('Neptune')>=19);
  await button('Whole route').click();if(pictures){await page.locator('#scale-dialog').evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(shots,'phone.png')});}
  if(!integrated){
    await page.evaluate(()=>window.setTime(Date.UTC(2024,1,29,12,30)));assert.match(await host.locator('.sw-date').innerText(),/2024-02-29 12:30:00/);
    assert.notEqual(await num('Neptune','mark'),original);
    const elapsed=await page.evaluate(()=>{const start=performance.now();for(let i=0;i<60;i++)window.setTime(Date.UTC(2024,1,1+i));return performance.now()-start});
    console.log('60 complete dated updates: '+Math.round(elapsed)+' ms ('+engine+').');
    await page.locator('#close').click();await page.locator('#openScaleWalk').click();assert.equal(await host.locator('tbody tr').count(),9);
  }else{
    await page.locator('#closeScaleWalk').click();assert.ok(await page.locator('#cabinet-dialog').evaluate(el=>el.open));
    await page.keyboard.press('Escape');await page.locator('#date').fill('2024-02-29');await page.locator('#date').dispatchEvent('change');
    await page.locator('#show-cabinet').click();await page.locator('#openScaleWalk').click();await host.locator('.sw-date').waitFor();
    assert.match(await host.locator('.sw-date').innerText(),/2024-02-29/);assert.notEqual(await num('Neptune','mark'),original);
    await page.locator('#closeScaleWalk').click();await page.keyboard.press('Escape');
  }
  assert.deepEqual(errors,[]);console.log('PASS '+engine+(integrated?' integrated cabinet':' private fixture')+'; physical and navigation scales, nine stops, ruler, dragging, keyboard, field SVG, touch, narrow layout. Port '+server.address().port+'.');
}finally{
  if(browser)await browser.close();
  if(server?.listening){server.closeAllConnections();await new Promise(done=>server.close(done))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
