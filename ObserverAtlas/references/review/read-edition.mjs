// Run from ObserverAtlas with node references/review/read-edition.mjs
import {build} from 'vite';
import {chromium} from 'playwright';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {join,resolve,sep,extname} from 'node:path';
import assert from 'node:assert/strict';
const base=resolve('.'),cache=join(base,'.cache');await mkdir(cache,{recursive:true});const root=await mkdtemp(join(cache,'publication-review-')),out=join(root,'build');
await build({root:base,logLevel:'error',build:{outDir:out}});
const prefix='/End_of_week_challenge/observer-atlas/',mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.woff':'font/woff','.webp':'image/webp','.svg':'image/svg+xml','.txt':'text/plain'};
const observations={},faults=[];
const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');if(!u.pathname.startsWith(prefix))throw Error();const f=resolve(out,decodeURIComponent(u.pathname.slice(prefix.length))||'index.html');if(!f.startsWith(out+sep))throw Error();const data=await readFile(f);res.writeHead(200,{'Content-Type':mime[extname(f)]??'application/octet-stream'});res.end(data)}catch{res.writeHead(404);res.end()}});
let browser;
async function probe(label,fn){try{observations[label]=await fn()}catch(e){faults.push({label,error:String(e.message??e).slice(0,950)});console.log('Probe:',label,String(e.message??e).slice(0,180))}}
const snap=(p,name)=>p.screenshot({path:join(root,name+'.png')});
const excerpt=(s,len=700)=>s.replace(/\n+/g,' | ').slice(0,len);
const close=async p=>{for(let i=0;i<4&&await p.locator('dialog:modal').count();i++)await p.keyboard.press('Escape')};
const fill=async(p,value)=>{await p.locator('#date').fill(value);await p.locator('#date').dispatchEvent('change')};
try{
  await new Promise(done=>server.listen(0,'127.0.0.1',done));const url='http://127.0.0.1:'+server.address().port+prefix;
  browser=await chromium.launch();const ctx=await browser.newContext({viewport:{width:1366,height:768},reducedMotion:'reduce'}),p=await ctx.newPage();p.setDefaultTimeout(5500);
  const reqs=[],errors=[];p.on('request',r=>reqs.push({method:r.method(),url:r.url()}));p.on('pageerror',e=>errors.push(e.message));
  await p.goto(url);await p.locator('html[data-ready=true]').waitFor();await p.evaluate(()=>document.fonts.ready);await snap(p,'desktop-opening');
  observations.edition=await p.locator('meta[name=atlas-offline]').getAttribute('content');
  observations.opening=excerpt(await p.locator('body').innerText(),1750);
  observations.privacyBeforeInteraction=await p.evaluate(async()=>({local:localStorage.length,session:sessionStorage.length,indexed:await indexedDB.databases(),sw:(await navigator.serviceWorker.getRegistrations()).length,caches:await caches.keys()}));
  const fixture=JSON.parse(await readFile(join(base,'tests/sky/horizons.json'),'utf8'));
  await probe('wheelAndSights',async()=>{
    const result=[];const idx=fixture.dates.indexOf('2022-12-08');
    for(const [name,source] of Object.entries(fixture.bodies)){
      await p.locator('#planet').selectOption(name);const marker=p.locator('#wheel .world[data-planet="'+name+'"]');
      const m=await marker.evaluate(g=>{const m=g.transform.baseVal.getItem(0).matrix;return [m.e-320,320-m.f]});const actual=Math.atan2(m[1],m[0])*180/Math.PI;
      const [x,y]=source.orbit[idx],ref=Math.atan2(y,x)*180/Math.PI,arcsec=Math.abs((actual-ref+540)%360-180)*3600;
      const rendered=await p.locator('#sight-info').innerText(),r=source.sight?Math.hypot(...source.sight[idx]):Math.hypot(...source.orbit[idx]);
      result.push({name,heliocentricDifferenceArcsec:+arcsec.toFixed(2),actualRangeAU:+r.toFixed(5),panel:excerpt(rendered),chart:excerpt(await p.locator('#chart').innerText(),100)});
    }return result;
  });
  await p.locator('#planet').selectOption('Mars');
  await probe('timeAndStations',async()=>{
    const events={};
    for(const d of ['1800-01-01','2050-12-31','1900-02-28','2000-02-28','2022-09-01','2022-12-08','2023-03-01']){
      await fill(p,d);const date=await p.locator('#dateText').innerText(),text=excerpt(await p.locator('#chart').innerText(),440);
      if(d==='1800-01-01')await p.locator('#prevDay').click();else if(d==='2050-12-31')await p.locator('#nextDay').click();else if(d.endsWith('02-28'))await p.locator('#nextDay').click();
      events[d]={date,nextOrBound:await p.locator('#date').inputValue(),text};
    }
    await fill(p,'2022-12-08');await p.locator('#expandChart').click();const read=excerpt(await p.locator('#chart-wide').innerText(),1400);await snap(p,'mars-chart');await close(p);return {events,read};
  });
  await probe('cabinet',async()=>{
    await p.locator('#show-cabinet').click();const out={};await p.locator('#cabinet [data-study]').first().waitFor();
    for(const tab of await p.locator('#cabinet [data-study]').all()){
      await tab.click();const kind=await tab.getAttribute('data-study');const region=p.locator('#cabinet');
      if(kind==='phase'){await region.locator('[aria-label="Cabinet specimen"]').selectOption('Venus');await region.locator('input[type=range]').fill('90');}
      if(kind==='inclination'){await region.locator('[data-cmd=node]').click();await region.locator('[data-cmd=tilt]').click();}
      if(kind==='scale'){await region.locator('[aria-label="Cabinet specimen"]').selectOption('Jupiter');await region.locator('[data-measure]').selectOption('Earth');await region.locator('[data-cmd=nested]').click();}
      out[kind]=excerpt(await region.innerText(),1300);
    }
    await close(p);return out;
  });
  await close(p);
  await probe('transit',async()=>{
    await p.locator('#show-cabinet').click();await p.locator('#openTransit').click();const data={};
    for(const ev of ['venus2012','mercury2019','venus2025']){
      await p.locator('[data-encounter="'+ev+'"]').click();const list=[];
      for(const mark of await p.locator('[data-mark]').all()){await mark.click();list.push([await mark.innerText(),await p.locator('[data-tr="day"]').innerText(),await p.locator('[data-tr="clock"]').innerText(),await p.locator('[data-tr="phase"]').innerText()])}
      data[ev]=list;
    }
    await close(p);return data;
  });
  await close(p);
  await probe('ring',async()=>{
    await p.locator('#show-cabinet').click();await p.locator('#openSaturn').click();const o={};
    for(const title of ['South face · 2003','North face · 2017','Earth edge · 2025','Sun edge · 2025']){
      await p.getByRole('button',{name:title,exact:true}).click();o[title]=[await p.locator('.sa-date').innerText(),excerpt(await p.locator('.sa-read').innerText()),await p.locator('.sa-viewnote').innerText()];
    }await close(p);return o;
  });
  await close(p);
  await probe('relief',async()=>{
    await p.locator('#openRelief').click();await p.waitForFunction(()=>['ready','fallback'].includes(document.querySelector('.relief')?.dataset.renderer));const v=await p.locator('.relief').getAttribute('data-renderer');
    await p.locator('.relief-lift-toggle').click();const read=excerpt(await p.locator('.relief').innerText(),800);await p.locator('.relief-planet').selectOption('Neptune');await p.locator('.relief [data-step="1"]').click();await close(p);
    return {renderer:v,read,mainDate:await p.locator('#date').inputValue(),world:await p.locator('#planet').inputValue(),leftCanvas:await p.locator('.relief-canvas').count()};
  });
  await close(p);
  await probe('print',async()=>{
    await fill(p,'2000-02-29');await p.locator('#planet').selectOption('Earth');await p.locator('#openPress').click();
    await p.waitForFunction(()=>document.querySelector('.print-preview')?.src.startsWith('blob:')||document.querySelector('.print-preview')?.src.startsWith('data:'));
    await p.locator('#press [name=observer]').fill('Atlas test name');await p.locator('#press [name=note]').fill('Private proof phrase');await p.locator('#press [name=ink]').selectOption('umber');
    const got=p.waitForEvent('download');await p.locator('#press [data-act=svg]').click();const doc=await got,filename=join(root,'leap.svg');await doc.saveAs(filename);
    const svg=await readFile(filename,'utf8');const metrics={embedded:svg.includes('data:image/'),earth:svg.includes('Earth is the place of observation'),date:/29 feb 2000/i.test(svg),nameAndNote:svg.includes('Private proof phrase')&&svg.includes('Atlas test name'),externalReference:/href="https?:/i.test(svg)};
    await ctx.grantPermissions(['clipboard-read','clipboard-write']);await p.locator('#press [data-act=link]').click();const copied=new URL(await p.evaluate(()=>navigator.clipboard.readText()));metrics.shared=copied.hash;const reopened=await ctx.newPage();await reopened.goto(copied.href);await reopened.locator('html[data-ready=true]').waitFor();metrics.restored=[await reopened.locator('#date').inputValue(),await reopened.locator('#planet').inputValue()];await reopened.close();
    await p.locator('#openKit').click();await p.locator('#kit [data-print]:enabled').waitFor();await p.locator('#kit [data-tab=Base]').click();metrics.kit=excerpt(await p.locator('#kit').innerText(),1800);
    metrics.paper=[];const paper=p.locator('[aria-label="Volvelle paper size"]');
    for(const opt of await paper.locator('option').all()){
      const format=await opt.getAttribute('value');await paper.selectOption(format);await p.locator('#kit [data-print]:enabled').waitFor();
      const frame=await p.locator('.pk-print-frame').evaluate(e=>({pages:e.contentDocument.querySelectorAll('.pk-leaf').length,css:e.contentDocument.querySelector('style').textContent.match(/@page\{[^}]+\}/)[0]}));
      const href=await p.locator('#kit a[data-save=Base]').getAttribute('href');
      const paperArt=await p.evaluate(async h=>{const s=new DOMParser().parseFromString(await(await fetch(h)).text(),'image/svg+xml').documentElement;return [s.getAttribute('width'),s.getAttribute('height'),s.textContent.match(/50\s*mm/i)?.[0]]},href);
      metrics.paper.push({format,frame,paperArt});
    }
    await close(p);return metrics;
  });
  await close(p);
  await probe('loupe',async()=>{
    if(!await p.locator('#openLoupe').count())return 'not integrated';
    await p.locator('#openLoupe').click();await p.locator('.lg-image').waitFor();const initial=await p.locator('#loupe-reading').innerText();
    await p.locator('.lg-focus').selectOption('calendar');await p.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('29 February'));await p.locator('[data-lg-step="1"]').click();await p.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('1 March'));const calendar=await p.locator('#loupe-reading').innerText();await p.locator('.lg-focus').selectOption('degree');await p.locator('.lg-power').selectOption('8');await p.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('graduation'));const degree=await p.locator('#loupe-reading').innerText();
    await p.locator('#openLoupe').click();return {initial,calendar,degree,closedImageCount:await p.locator('.lg-image').count()};
  });
  await probe('sightingRule',async()=>{
    await fill(p,'2022-12-08');await p.locator('#planet').selectOption('Mars');await p.locator('#openRule').click();
    const moved=[];const range=p.locator('#sr-slide');const idx=fixture.dates.indexOf('2022-12-08'),earth=fixture.bodies.Earth.orbit[idx];
    for(const [name,body] of Object.entries(fixture.bodies)){
      await p.locator('[name=rule-target]').selectOption(name);const val=await p.locator('.sr-value').innerText();if(name==='Earth'){moved.push({name,val});continue;}
      const v=body.orbit[idx].map((n,i)=>n-earth[i]);const lon=(Math.atan2(v[1],v[0])*180/Math.PI+360)%360;const residual=(parseFloat(val)-lon+540)%360-180;
      moved.push({name,val,reference:+lon.toFixed(3),residualDeg:+residual.toFixed(4)});
    }
    await p.locator('[name=rule-target]').selectOption('Mars');await p.locator('.sr-pin').click();await p.locator('#nextDay').click();const note=await p.locator('.sr-pin-note').innerText();const start=await p.locator('.sr-value').innerText();
    await range.focus();await p.keyboard.press('End');const end=await p.locator('.sr-value').innerText();await p.locator('#openLoupe').click();await p.locator('.lg-focus').selectOption('witness');await p.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('from Earth'));const witness=await p.locator('#loupe-reading').innerText();await snap(p,'sighting-rule');await p.locator('#closeLoupe').click();await p.locator('#all').click();
    return {moved,note,start,end,witness,restored:await p.locator('#wheel .world:visible').count()};
  });
  await close(p);
  const m=await browser.newPage({viewport:{width:320,height:700},hasTouch:true,isMobile:true,reducedMotion:'reduce'});m.setDefaultTimeout(6000);
  await m.goto(url);await m.locator('html[data-ready=true]').waitFor();await m.evaluate(()=>document.fonts.ready);await snap(m,'phone-opening');
  await probe('mobile',async()=>{
    const result={};
    result.opening=await m.evaluate(()=>({scrollWidth:document.documentElement.scrollWidth,window:innerWidth,controls:[...document.querySelectorAll('button,select,input')].map(e=>({id:e.id,top:e.getBoundingClientRect().top,bottom:e.getBoundingClientRect().bottom,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})).filter(e=>e.id&&e.h>0&&e.top<innerHeight&&e.bottom>0)}));
    await m.locator('#nearPlanet').selectOption('Venus');result.chosen=await m.locator('#bodyName').innerText();await m.locator('#nearPlanet').selectOption('Mars');await m.locator('#seeSky').tap();await snap(m,'phone-sky');await m.locator('#expandChart').tap();result.chartWidth=await m.locator('#wide-chart').evaluate(e=>[e.clientWidth,e.scrollWidth]);await m.locator('#closeWide').tap();
    await m.locator('#nextDay').tap();result.date=await m.locator('#date').inputValue();await m.locator('#inner').tap();result.worlds=await m.locator('#wheel .world:visible').count();
    await m.locator('#tilt').tap();await m.locator('#zoomIn').tap();await m.locator('#home').tap();result.tilt=await m.locator('#tilt').getAttribute('aria-pressed');
    await m.locator('#fold').tap();await m.locator('#unfold').tap();await m.locator('#show-cabinet').tap();result.cabinet=await m.locator('#cabinet-dialog').evaluate(e=>[e.clientWidth,e.scrollWidth]);await m.locator('#closeCabinet').tap();
    await m.locator('#openRule').tap();await m.locator('.sr-pin').tap();await m.locator('#openLoupe').tap();await m.locator('.lg-focus').selectOption('witness');await m.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('from Earth'));
    result.phoneRule={value:await m.locator('.sr-value').innerText(),witness:await m.locator('#loupe-reading').innerText(),pageWidth:await m.evaluate(()=>document.documentElement.scrollWidth)};
    await m.locator('#closeLoupe').tap();await m.locator('#all').tap();return result;
  });
  const no=await browser.newPage({viewport:{width:1000,height:700}});no.setDefaultTimeout(6000);
  await no.addInitScript(()=>{const get=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(kind,...args){if(kind==='webgl'||kind==='webgl2')return null;return get.call(this,kind,...args)}});
  await no.goto(url);await no.locator('html[data-ready=true]').waitFor();
  await probe('noWebGL',async()=>{
    await no.locator('#openRelief').click();await no.locator('.relief[data-renderer=fallback]').waitFor();const text=excerpt(await no.locator('.relief').innerText(),800);
    await no.locator('.relief-planet').selectOption('Venus');await no.locator('.relief [data-step="1"]').click();await no.locator('#closeRelief').click();await no.waitForFunction(()=>!document.querySelector('#relief').children.length);return {text,mainWorld:await no.locator('#planet').inputValue(),mainDate:await no.locator('#date').inputValue()};
  });
  const k=await browser.newPage({viewport:{width:1366,height:768},reducedMotion:'reduce'});await k.goto(url);await k.locator('html[data-ready=true]').waitFor();
  await probe('keyboard',async()=>{
    const seq=[];let met=false;
    for(let i=0;i<55;i++){
      await k.keyboard.press('Tab');const id=await k.evaluate(()=>document.activeElement?.id||document.activeElement?.getAttribute('aria-label')||document.activeElement?.tagName);seq.push(id);
      if(id==='Turn the date rim'){await k.keyboard.press('ArrowRight');met=true;break}
    }
    const after=await k.locator('#date').inputValue();
    await k.locator('#show-cabinet').focus();await k.keyboard.press('Enter');await k.locator('#openTransit').focus();await k.keyboard.press('Enter');await k.keyboard.press('Escape');await k.waitForTimeout(70);const returned=await k.evaluate(()=>document.activeElement?.id);await k.keyboard.press('Escape');await k.waitForTimeout(70);return {seq,met,after,returned,mainFocus:await k.evaluate(()=>document.activeElement?.id)};
  });
  const slow=await browser.newPage({viewport:{width:360,height:740}}),cdp=await slow.context().newCDPSession(slow);
  await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:400000,uploadThroughput:100000});await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
  await probe('slow',async()=>{
    const start=Date.now();await slow.goto(url,{waitUntil:'domcontentloaded'});await slow.locator('html[data-ready=true]').waitFor({timeout:30000});const ready=Date.now()-start;
    await slow.locator('#nextDay').click();await slow.locator('#show-cabinet').click();await slow.locator('#cabinet [data-study]').first().waitFor();return {readyMs:ready,cabinetAtMs:Date.now()-start,after:await slow.locator('#date').inputValue(),navigation:await slow.evaluate(()=>({paint:performance.getEntriesByType('paint').map(x=>[x.name,Math.round(x.startTime)]),resources:performance.getEntriesByType('resource').length}))};
  });
  observations.requests={count:reqs.length,external:reqs.filter(r=>r.url.startsWith('http')&&!r.url.startsWith(url)),writes:reqs.filter(r=>r.method!=='GET'),errors};
  await probe('releaseChecks',async()=>{
    const a=observations;
    assert.equal(a.wheelAndSights.length,8);assert.ok(a.wheelAndSights.every(x=>x.heliocentricDifferenceArcsec<15));
    assert.ok(a.sightingRule.moved.every(x=>x.name==='Earth'?x.val==='No bearing':Math.abs(x.residualDeg)<.01));assert.equal(a.sightingRule.start,a.sightingRule.end);
    assert.deepEqual(a.print.restored,['2000-02-29','Earth']);assert.ok(a.print.nameAndNote&&a.print.date&&a.print.earth&&a.print.embedded&&!a.print.externalReference);
    assert.deepEqual(a.print.paper.map(x=>x.frame.pages),[3,3]);assert.ok(a.print.paper[0].frame.css.includes('210mm 297mm'));assert.ok(a.print.paper[1].frame.css.includes('215.9mm 279.4mm'));
    assert.equal(a.noWebGL.mainWorld,'Venus');assert.equal(a.noWebGL.mainDate,'2022-12-09');
    assert.equal(a.mobile.chosen,'Venus');assert.equal(a.mobile.phoneRule.pageWidth,320);
    assert.equal(a.keyboard.after,'2022-12-09');assert.equal(a.keyboard.returned,'openTransit');assert.equal(a.keyboard.mainFocus,'show-cabinet');
    assert.deepEqual(a.requests.external,[]);assert.deepEqual(a.requests.writes,[]);assert.deepEqual(a.requests.errors,[]);return 'passed';
  });
}finally{
  await writeFile(join(root,'observed.json'),JSON.stringify({observations,faults},null,2));if(browser)await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));
  console.log('Review observations:',root,JSON.stringify(faults.map(f=>f.label)));
  if(faults.length)process.exitCode=1;
}
