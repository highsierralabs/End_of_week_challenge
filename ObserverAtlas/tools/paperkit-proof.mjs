// Verify an isolated, deployable paper-kit fixture. No printer is required.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createServer} from 'node:http';
import {cp,mkdir,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {dirname,extname,join,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium,firefox,webkit} from 'playwright';
import {build} from 'vite';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const cache=join(root,'.cache'),engine=process.argv.find(a=>a.startsWith('--engine='))?.slice(9)??'chromium';
const pictures=process.argv.includes('--pictures'),engines={chromium,firefox,webkit};assert.ok(Object.hasOwn(engines,engine));
const integrated=process.argv.includes('--integrated');
await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'volvelle-proof-')),out=join(scratch,'production');
const captureDir=pictures?join(cache,'volvelle-captures',engine):join(scratch,'captures');
await mkdir(captureDir,{recursive:true});
const prefix='/nested/observer-atlas/';
let browser,server;

function raster(path){
  const buf=path;let pos=0;
  function word(){while(buf[pos]<33)pos++;const start=pos;while(buf[pos]>32)pos++;return buf.toString('ascii',start,pos)}
  assert.equal(word(),'P6');const w=Number(word()),h=Number(word());assert.equal(word(),'255');
  if(buf[pos]===13)pos++;assert.equal(buf[pos++],10);
  assert.equal(buf.length-pos,w*h*3);
  return {w,h,dark(x,y){
    const i=pos+(y*w+x)*3;
    return buf[i]*.24+buf[i+1]*.66+buf[i+2]*.1<135;
  }};
}

function measureInk(image,expectedOrigin,span,horizontal){
  const pixelsPerMm=5,margin=3;
  const [sx,sy]=expectedOrigin.map(v=>Math.round(v*pixelsPerMm));
  const want=Math.round(span*pixelsPerMm);let best=null;
  for(let n=-4;n<=4;n++){
    const hits=[];
    for(let along=-margin;along<=want+margin;along++){
      const x=horizontal?sx+along:sx+n,y=horizontal?sy+n:sy+along;
      if(image.dark(x,y))hits.push(along);
    }
    if(best===null||hits.length>best.length)best=hits;
  }
  assert.ok(best.length>want*.90,'calibration line is continuous');
  const actual=(best.at(-1)-best[0])/pixelsPerMm;
  assert.ok(Math.abs(actual-span)<=.6,`registration ${span} mm rendered as ${actual} mm`);
  return actual;
}

try{
  const files=integrated?['src','public','index.html']:['src/paperkit','src/sky','src/contracts.ts','src/type.css','public/art','public/credits'];
  for(const f of files){
    await mkdir(dirname(join(scratch,f)),{recursive:true});await cp(join(root,f),join(scratch,f),{recursive:true});
  }
  if(!integrated){
  await writeFile(join(scratch,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Volvelle proof</title><style>*{box-sizing:border-box}body{margin:0;background:#40372d}dialog{padding:0;width:min(1000px,calc(100vw - 20px));max-height:93dvh;border:1px solid #786441;background:#ede1c5}header{display:flex;align-items:center;justify-content:space-between;padding:8px 16px;border-bottom:3px double #9a865b}h1{margin:0;font:32px var(--display)}button,select{cursor:pointer}</style></head><body><button id="open">Open the kit</button><dialog><header><h1>The Paper Volvelle</h1><button id="close">Close</button></header><div id="host"></div></dialog><script type="module" src="./fixture.ts"></script></body></html>`);
  await writeFile(join(scratch,'fixture.ts'),`import './src/type.css';import {mountPaperKit} from './src/paperkit/index.ts';import {astro} from './src/sky/index.ts';import {OPENING_TIME} from './src/contracts.ts';
  const dlg=document.querySelector('dialog');let leaf=null;const state={planet:'Mars',time:OPENING_TIME,playing:false,rate:5,view:'all'};
  document.querySelector('#open').onclick=()=>{dlg.showModal();leaf=mountPaperKit(document.querySelector('#host'),astro,{});leaf.update(state)};
  document.querySelector('#close').onclick=()=>dlg.close();dlg.onclose=()=>{leaf?.destroy();leaf=null};
  window.setTime=(time)=>{state.time=time;leaf?.update(state)};`);
  }
  await build({root:scratch,configFile:false,base:'./',logLevel:'error',build:{outDir:out}});
  const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2','.woff':'font/woff','.txt':'text/plain'};
  server=createServer(async(req,res)=>{
    try{
      const name=new URL(req.url,'http://localhost').pathname;
      if(!name.startsWith(prefix))throw Error();
      const path=resolve(out,decodeURIComponent(name.slice(prefix.length))||'index.html');
      if(!path.startsWith(out+sep))throw Error();
      const bytes=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]??'application/octet-stream'});res.end(bytes);
    }catch{res.writeHead(404);res.end()}
  });
  await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
  browser=await engines[engine].launch();
  const page=await browser.newPage({viewport:{width:1200,height:960},hasTouch:true,acceptDownloads:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url())});
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  const button=name=>page.getByRole('button',{name,exact:true});
  if(integrated){
    await page.locator('#openPress').click();await page.locator('#openKit').click();
    await page.waitForFunction(()=>document.querySelector('#kit-dialog [data-print]')?.disabled===false);
    assert.equal(await page.locator('#kit-dialog .pk-wheel [data-kit-hand]').count(),8);
    assert.equal(await page.locator('#kit-dialog [data-degree]').innerText(),'75.7°');
    await page.getByRole('tab',{name:'II · Hands'}).click();
    await page.locator('#closeKit').click();
    assert.equal(await page.locator('#printing-room').evaluate(d=>d.open),true);
    await page.locator('#closePress').click();
    await page.locator('#date').fill('2024-02-29');await page.locator('#date').dispatchEvent('change');
    await page.locator('#openPress').click();await page.locator('#openKit').click();
    await page.waitForFunction(()=>document.querySelector('#kit-dialog [data-instant]')?.textContent.includes('29 February 2024'));
    await page.getByRole('tab',{name:'Assembled'}).click();
    if(pictures)await page.locator('#kit-dialog').screenshot({path:join(captureDir,'integrated.png')});
    await page.locator('#closeKit').click();await page.locator('#closePress').click();
    assert.deepEqual(errors,[]);
    console.log('PASS '+engine+' integrated Printing Room -> Paper Volvelle, changed atlas date and native modal return.');
  }else{
  await button('Open the kit').click();await page.waitForFunction(()=>document.querySelector('[data-print]')?.disabled===false,{},{timeout:15000});
  assert.equal(await page.locator('.pk-wheel [data-kit-hand]').count(),8);
  assert.equal(await page.locator('.pk-current select').inputValue(),'3');
  assert.equal(await page.locator('[data-degree]').innerText(),'75.7°');
  const slider=page.getByRole('slider',{name:'Angle of the selected part'});
  const mars=page.locator('.pk-wheel [data-kit-hand=Mars]');
  const earth=page.locator('.pk-wheel [data-kit-hand=Earth]');
  const other=await earth.getAttribute('transform'),original=await mars.getAttribute('transform');
  await slider.fill('123.4');assert.equal(await page.locator('[data-degree]').innerText(),'123.4°');
  assert.notEqual(await mars.getAttribute('transform'),original);assert.equal(await earth.getAttribute('transform'),other);
  await button('Aim the rule').click();await button('Set hand to rule').click();assert.equal(await slider.inputValue(),'76');
  await button('Restore dated hands').click();assert.equal(await mars.getAttribute('transform'),original);
  await slider.focus();await page.keyboard.press('End');assert.equal(await slider.inputValue(),'359.9');await page.keyboard.press('Home');assert.equal(await slider.inputValue(),'0');
  await button('Restore dated hands').click();
  await page.locator('[data-rule]').uncheck();
  const tip=await mars.evaluate(g=>new DOMPoint(40,0).matrixTransform(g.getScreenCTM()).toJSON());
  const turned=await page.locator('.pk-wheel').evaluate(s=>new DOMPoint(95,159).matrixTransform(s.getScreenCTM()).toJSON());
  await page.mouse.move(tip.x,tip.y);await page.mouse.down();await page.mouse.move(turned.x,turned.y,{steps:9});await page.mouse.up();
  assert.ok(Math.abs(Number(await slider.inputValue())-270)<2);
  assert.equal(await earth.getAttribute('transform'),other);await button('Restore dated hands').click();await page.locator('[data-rule]').check();
  if(pictures)await page.locator('dialog').screenshot({path:join(captureDir,'assembled.png')});
  const linkFiles={};
  for(const sheet of ['Base','Hands','Settings']){
    const link=page.locator('[data-save="'+sheet+'"]');
    const [download]=await Promise.all([page.waitForEvent('download'),link.click()]);
    const file=join(captureDir,download.suggestedFilename());await download.saveAs(file);linkFiles[sheet]=file;
    const standalone=await browser.newPage({viewport:{width:830,height:1080}});
    const external=[];await standalone.route(/^https?:/,r=>{external.push(r.request().url());return r.abort()});
    await standalone.goto(pathToFileURL(file).href);await standalone.evaluate(()=>document.fonts.ready);
    assert.equal(await standalone.locator('svg').first().getAttribute('width'),'190mm');
    const report=await standalone.evaluate(()=>{
      const root=document.documentElement,scale=root.getBoundingClientRect().width/190,rect=root.getBoundingClientRect();
      const outside=[],leaks=[];
      for(const t of root.querySelectorAll('text')){
        const b=t.getBoundingClientRect();
        if(b.left<rect.left||b.right>rect.right||b.top<rect.top||b.bottom>rect.bottom)outside.push(t.textContent);
      }
      for(const el of root.querySelectorAll('[href]')){const h=el.getAttribute('href');if(!h.startsWith('#')&&!h.startsWith('data:image/png;base64,'))leaks.push(h)}
      return {outside,leaks,scale,fonts:document.fonts.check('12px KitDisplay'),images:root.querySelectorAll('image').length};
    });
    assert.deepEqual(report.outside,[]);assert.deepEqual(report.leaks,[]);assert.ok(report.images>=5);assert.deepEqual(external,[]);
    assert.ok(Math.abs(report.scale-96/25.4)<.02);
    if(sheet==='Hands'){
      const results=await standalone.locator('[data-piece]').evaluateAll(gs=>gs.map((g,i)=>{
        const path=g.querySelector('[data-cut]'),bb=path.getBBox(),r=72-i*8;
        return [path.isPointInFill(new DOMPoint(0,0)),path.isPointInFill(new DOMPoint(r,0)),path.isPointInFill(new DOMPoint(r+4.5,0)),bb.width];
      }));
      for(const [i,[hub,planet,outer,w]] of results.entries()){
        assert.ok(hub&&planet&&!outer);assert.ok(Math.abs(w-(5.8+72-i*8+3.7))<.03);
      }
      const rule=await standalone.locator('[data-cut=rule]').evaluate(path=>[6,21,43,65,75].every(x=>path.isPointInFill(new DOMPoint(x,-.4))&&!path.isPointInFill(new DOMPoint(x,.4))));
      assert.equal(rule,true);
    }
    if(sheet==='Settings')assert.match(await standalone.locator('svg').textContent(),/Mars reads 75\.7°. Turn the straight edge to the 76° division/);
    if(pictures)await standalone.locator('svg').first().screenshot({path:join(captureDir,sheet.toLowerCase()+'.png')});
    await standalone.close();
  }
  for(const [format,width,height] of [['A4',210,297],['Letter',215.9,279.4]]){
    await page.getByLabel('Volvelle paper size').selectOption(format);
    await page.waitForFunction(()=>document.querySelector('[data-print]')?.disabled===false);
    await page.locator('.pk-print-frame').evaluate(frame=>{frame.contentWindow.print=()=>{frame.dataset.printCalls=String(1+Number(frame.dataset.printCalls??0))}});
    await button('Print all three sheets').click();assert.equal(await page.locator('.pk-print-frame').getAttribute('data-print-calls'),'1');
    if(engine!=='chromium')continue;
    const doc=await page.locator('.pk-print-frame').getAttribute('srcdoc');
    const proof=await browser.newPage();await proof.setContent(doc,{waitUntil:'load'});await proof.evaluate(()=>document.fonts.ready);
    const pdf=join(captureDir,format+'.pdf');
    await proof.pdf({path:pdf,preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
    const info=execFileSync('pdfinfo',['-f','1','-l','3',pdf],{encoding:'utf8'});
    assert.match(info,/Pages:\s+3\b/);
    const sizes=[...info.matchAll(/Page\s+\d+ size:\s+([\d.]+)\s+x\s+([\d.]+)\s+pts/g)];
    assert.equal(sizes.length,3,info);
    sizes.forEach(m=>{assert.ok(Math.abs(Number(m[1])-width*72/25.4)<1.5);assert.ok(Math.abs(Number(m[2])-height*72/25.4)<1.5)});
    const thumb=join(captureDir,format+'-registration');
    execFileSync('pdftoppm',['-f','1','-l','1','-r','127','-singlefile',pdf,thumb]);
    const img=raster(await readFile(thumb+'.ppm'));
    const ox=(width-190)/2,oy=(height-254)/2;
    const values=[measureInk(img,[ox+11,oy+236],50,true),measureInk(img,[ox+155,oy+216],20,true),measureInk(img,[ox+155,oy+216],20,false)];
    console.log(format+' PDF: three pages. Registration bar and square at 127 dpi: '+values.join(', ')+' mm.');
    await proof.close();
  }
  const subday=Date.UTC(2022,11,8,13,19,13,125);await page.evaluate(t=>window.setTime(t),subday);
  assert.match(await page.locator('[data-instant]').innerText(),/13:19:13\.125 UTC/);
  await page.getByLabel('Volvelle setting date').fill('2024-02-29');assert.match(await page.locator('[data-instant]').innerText(),/29 February 2024 · 00:00:00 UTC/);
  await button('Use atlas instant').click();assert.match(await page.locator('[data-instant]').innerText(),/13:19:13\.125 UTC/);
  await page.getByRole('tab',{name:'Assembled'}).focus();await page.keyboard.press('ArrowRight');assert.equal(await page.getByRole('tab',{name:'I · Base'}).getAttribute('aria-selected'),'true');
  await page.setViewportSize({width:360,height:780});
  for(const t of ['I · Base','II · Hands','III · Card','Assembled']){
    await page.getByRole('tab',{name:t,exact:true}).tap();
    assert.equal(await page.locator('dialog').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
    assert.equal(await page.locator('.pk-studio').evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
  }
  await page.locator('.pk-wheel').scrollIntoViewIfNeeded();
  const mark=await page.locator('.pk-wheel').evaluate(s=>new DOMPoint(13,119).matrixTransform(s.getScreenCTM()).toJSON());
  await page.touchscreen.tap(mark.x,mark.y);
  assert.ok(Math.abs(Number(await slider.inputValue())-180)<2);
  await button('Restore dated hands').click();
  if(pictures){await page.locator('dialog').evaluate(d=>d.scrollTop=0);await page.screenshot({path:join(captureDir,'phone.png')})}
  await button('Close').click();await button('Open the kit').click();await page.waitForFunction(()=>document.querySelector('[data-print]')?.disabled===false);
  assert.equal(await page.locator('.pk-print-frame').count(),1);assert.deepEqual(errors,[]);
  console.log('PASS '+engine+' private production kit, actual cut/hub geometry, isolated SVGs, date settings, print control, keyboard and phone tabs.');
  }
}finally{
  if(browser)await browser.close();
  if(server?.listening){server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
