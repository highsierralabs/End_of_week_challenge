// Exercise the actual main wheel sighting rule from a private production build.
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
await mkdir(cache,{recursive:true});const scratch=await mkdtemp(join(cache,'rule-proof-')),out=join(scratch,'production');
const shots=pictures?join(cache,'rule-captures',engine):join(scratch,'shots');await mkdir(shots,{recursive:true});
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

  const errors=[],js=[];page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)errors.push(r.url());if(r.url().endsWith('.js'))js.push(r.url())});
  const url='http://127.0.0.1:'+server.address().port+prefix;
  await page.goto(url);await page.waitForSelector('html[data-ready=true]');await page.evaluate(()=>document.fonts.ready);
  const open=page.locator('#openRule'),layer=page.locator('#oa-rule'),panel=page.locator('#rule-reading'),wheel=page.locator('#wheel'),slider=panel.locator('#sr-slide');
  assert.equal(await open.count(),1);assert.ok(!js.some(u=>/\/instrument-[^/]+\.js$/.test(u)),'rule is lazy');
  let release,resolveHit;const hit=new Promise(ok=>resolveHit=ok),hold=new Promise(ok=>release=ok);
  await page.route('**/assets/instrument-*.js',async route=>{resolveHit();await hold;await route.continue();},{times:1});
  await open.click();await hit;await page.locator('#inner').click();release();
  await page.waitForFunction(()=>!document.querySelector('#openRule').hasAttribute('aria-busy'));
  await page.waitForLoadState('networkidle');assert.equal(await layer.count(),0);assert.equal(await page.locator('#inner').getAttribute('aria-pressed'),'true');
  await open.focus();await page.keyboard.press('Enter');await layer.waitFor();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await open.getAttribute('aria-pressed'),'true');assert.equal(await page.locator('#inner').getAttribute('aria-pressed'),'false');
  assert.equal(await page.locator('#oa-tracks').evaluate(e=>getComputedStyle(e).display),'none');
  assert.ok(await page.locator('.dial-target').isVisible());
  const setDate=async date=>{await page.locator('#date').fill(date);await page.locator('#date').dispatchEvent('change');};
  await setDate('2022-10-30');await panel.locator('.sr-pin').click();await setDate('2022-12-08');assert.match(await panel.locator('.sr-pin-note').innerText(),/9\.4\d° west/);
  assert.equal(await layer.locator('[data-held-sight] circle').count(),2);
  const coord=async(x,y)=>wheel.evaluate((s,pt)=>{const n=document.createElementNS('http://www.w3.org/2000/svg','rect');n.setAttribute('x',pt[0]);n.setAttribute('y',pt[1]);n.setAttribute('width','.002');n.setAttribute('height','.002');n.setAttribute('fill','none');n.setAttribute('pointer-events','none');s.append(n);const b=n.getBoundingClientRect();n.remove();return {x:b.x+b.width/2,y:b.y+b.height/2}},[x,y]);
  const marker=async(name)=>layer.locator('[data-rule-world="'+name+'"]').evaluate(g=>{const m=g.transform.baseVal.getItem(0).matrix;return {x:m.e,y:m.f}});
  const earth=await marker('Earth'),target=await marker('Mars'),norm=Math.hypot(target.x-earth.x,target.y-earth.y),unit={x:(target.x-earth.x)/norm,y:(target.y-earth.y)/norm};
  const viewport=page.locator('.model-viewport');await wheel.scrollIntoViewIfNeeded();
  const grab=await coord(earth.x+14*unit.x,earth.y+14*unit.y),end=await coord(320+14*unit.x,320+14*unit.y);
  await page.mouse.move(grab.x,grab.y);await page.mouse.down();await page.mouse.move(end.x,end.y,{steps:10});await page.mouse.up();
  assert.ok(Number(await slider.inputValue())>97,'on-paper sliding alidade reaches solar registration');
  await slider.focus();await slider.press('Home');assert.equal(await slider.inputValue(),'0');await slider.press('End');assert.equal(await slider.inputValue(),'100');
  const bearing=Number(await layer.getAttribute('data-bearing')),witness={x:Number(await layer.getAttribute('data-witness-x')),y:Number(await layer.getAttribute('data-witness-y'))};
  assert.ok(Math.abs(Math.atan2(320-witness.y,witness.x-320)*180/Math.PI-bearing)<.0001);
  if(pictures){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:join(shots,'desk.png')});await wheel.screenshot({path:join(shots,'rule.png')});}
  await page.locator('#tilt').click();await page.locator('#zoomIn').click();await wheel.scrollIntoViewIfNeeded();
  await page.waitForFunction(()=>Math.abs(Number.parseFloat(document.querySelector('.model-plane').style.getPropertyValue('--tx')))>5);
  await page.locator('.model-plane').evaluate(p=>Promise.all(p.getAnimations().map(a=>a.finished.catch(()=>{}))));
  async function rimPoint(turn){const r=285,a=turn*Math.PI/180;return coord(320+r*Math.cos(a),320+r*Math.sin(a));}
  const before=Date.parse(await page.locator('#date').inputValue()),start=await rimPoint(-70);
  await page.mouse.move(start.x,start.y);await page.mouse.down();for(let i=1;i<=10;i++){const q=await rimPoint(-70+30*i/10);await page.mouse.move(q.x,q.y);}await page.mouse.up();
  const advance=(Date.parse(await page.locator('#date').inputValue())-before)/86400000;assert.ok(Math.abs(advance-30.44)<1.5,'tilted zoomed date rim advanced '+advance+' days');await page.locator('#home').click();
  const select=panel.locator('select');await select.selectOption('Neptune');await page.waitForFunction(()=>document.querySelector('#oa-rule [data-rule-world=Neptune]'));
  assert.equal(await layer.locator('[data-rule-inset]').count(),1);assert.equal(await panel.locator('.sr-pin-note').innerText(),'');
  await page.locator('#openLoupe').click();const glass=page.locator('.lg-focus');
  await glass.selectOption('selected');await page.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('Neptune'));
  await glass.selectOption('Earth');await page.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('Earth'));
  const optical=await page.locator('.lg-image').evaluate(svg=>{const b=svg.viewBox.baseVal;return {x:b.x+b.width/2,y:b.y+b.height/2}}),actual=await marker('Earth');
  assert.ok(Math.hypot(optical.x-actual.x,optical.y-actual.y)<.01);
  await glass.selectOption('witness');await page.waitForFunction(()=>document.querySelector('#loupe-reading').textContent.includes('geometric ecliptic longitude from Earth'));
  if(pictures)await page.locator('.solar').screenshot({path:join(shots,'glass.png')});
  await page.locator('#closeLoupe').click();await select.selectOption('Earth');assert.equal(await layer.locator('[data-rule-alidade]').count(),0);assert.match(await panel.locator('.sr-compared').innerText(),/observer/);
  await select.selectOption('Mars');await page.setViewportSize({width:360,height:780});await open.scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));assert.ok(await slider.isVisible());
  const nearby=page.locator('#nearPlanet');assert.ok(await nearby.isVisible());assert.ok(await page.locator('#seeSky').isVisible());
  await nearby.selectOption('Venus');await layer.locator('[data-rule-world=Venus]').waitFor();await nearby.selectOption('Mars');await layer.locator('[data-rule-world=Mars]').waitFor();
  if(pictures){await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:join(shots,'phone.png')});}
  await open.tap();await page.waitForFunction(()=>!document.querySelector('#oa-rule'));assert.equal(await page.locator('#oa-tracks').evaluate(e=>e.style.display),'');
  await open.tap();await layer.waitFor();await page.locator('#all').tap();assert.equal(await layer.count(),0);assert.equal(await page.locator('#all').getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);console.log('PASS '+engine+' port '+server.address().port+'; canceled first lazy load, true marks and pin, alidade drag and keyboard, tilted zoomed calendar, lens over Earth/Neptune/witness, Earth observer, 360px touch and reversible ordinary views.');
}finally{
  if(browser)await browser.close();if(server?.listening){server.closeAllConnections();await new Promise(done=>server.close(done))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
