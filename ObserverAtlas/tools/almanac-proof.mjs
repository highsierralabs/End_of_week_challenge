// Run from ObserverAtlas. An integrated run uses the current production entry and the same private output/port.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {copyFile,mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {build} from 'vite';
import {chromium,firefox,webkit} from 'playwright';

const root=resolve('.'),cache=join(root,'.cache');
await mkdir(cache,{recursive:true});
const scratch=await mkdtemp(join(cache,'almanac-proof-')),out=join(scratch,'production');
const integrated=process.argv.includes('--integrated'),engine=process.argv.find(s=>s.startsWith('--engine='))?.slice(9)??'chromium';
if(!integrated){
  await writeFile(join(scratch,'index.html'),'<!doctype html><html lang="en"><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>The Planetary Almanac</title><style>*{box-sizing:border-box}body{margin:0;color:#342f26;background:#45392c}dialog{width:min(1030px,calc(100% - 12px));padding:0;border:1px solid #97815b;max-height:94dvh;background:#f0e5cb;color:inherit}header{padding:10px 18px;display:flex;align-items:center;justify-content:space-between;border-bottom:3px double #a28b61}h2{margin:0;font:normal 31px var(--display,Georgia)}header button{padding:5px 8px}</style></head><body><button id="openAlmanac">Planetary Almanac</button><dialog id="almanac-dialog"><header><h2>The Planetary Almanac</h2><button id="close">Close</button></header><div id="host"></div></dialog><script type="module" src="./mount.ts"></script></body></html>');
  await writeFile(join(scratch,'mount.ts'),"import '../../src/type.css';import {mountAlmanac} from '../../src/almanac/index.ts';import {astro} from '../../src/sky/index.ts';let clock={time:Date.UTC(2022,11,8,4,53,27),planet:'Mars',rate:1,playing:false,view:'all'};const dialog=document.querySelector('dialog'),host=document.querySelector('#host');const actions={setTime(time){clock.time=time;leaf.update(clock)},setPlanet(p){clock.planet=p;leaf.update(clock)},pause(){clock.playing=false}};const leaf=mountAlmanac(host,astro,actions);document.querySelector('#openAlmanac').onclick=()=>{dialog.showModal();leaf.update(clock)};document.querySelector('#close').onclick=()=>dialog.close();window.current=()=>({...clock});window.dispose=leaf.destroy;");
}
await build({configFile:false,root:integrated?root:scratch,base:'./',publicDir:integrated?join(root,'public'):false,logLevel:'error',build:{outDir:out}});
if(!integrated){
  await mkdir(join(out,'art'),{recursive:true});
  for(const p of ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune']){
    await copyFile(join(root,'public/art',p+'.webp'),join(out,'art',p+'.webp'));
  }
}
const prefix='/End_of_week_challenge/observer-atlas/',types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  try{
    const url=new URL(req.url,'http://local.test');if(!url.pathname.startsWith(prefix))throw Error();
    const file=resolve(out,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html');if(!file.startsWith(out+sep))throw Error();
    const bytes=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]??'application/octet-stream'});res.end(bytes);
  }catch{res.writeHead(404);res.end()}
});
let browser;
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  browser=await ({chromium,firefox,webkit})[engine].launch();
  const page=await browser.newPage({viewport:{width:1220,height:900},hasTouch:true});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+prefix);await page.locator('#openAlmanac').click();
  const dialog=page.locator('#almanac-dialog'),a=k=>dialog.locator('[data-alm="'+k+'"]'),sheet=name=>dialog.locator('[data-sheet="'+name+'"]');
  await a('rows').locator('tr').first().waitFor();await page.evaluate(()=>document.fonts.ready);
  assert.equal(await a('rows').locator('tr').count(),8);
  assert.ok(await a('rows').locator('tr').filter({hasText:'Mars'}).locator('[data-column="drift"]').innerText().then(t=>t.startsWith('−')));
  const chosen=a('rows').locator('[data-world="Mars"]');assert.equal(await chosen.getAttribute('aria-current'),'true');
  await page.screenshot({path:join(scratch,'daily.png')});
  const date=await a('day').inputValue();await a('ahead').click();assert.notEqual(await a('day').inputValue(),date);
  await a('back').click();assert.equal(await a('day').inputValue(),date);
  await sheet('reckon').focus();await page.keyboard.press('Enter');
  assert.equal(await a('sample').locator('option').count(),13);
  await a('planet').selectOption('Earth');assert.equal(await dialog.locator('.alm-compare tbody').count(),1);
  assert.ok(await a('observer').isVisible());await a('planet').selectOption('Mars');assert.equal(await dialog.locator('.alm-compare tbody').count(),2);
  await a('sample').selectOption('0');assert.match(await a('epoch').innerText(),/1800 · 00:00 UT1/);
  await a('chart').locator('[data-alm-sample="8"] rect').click();assert.equal(await a('sample').inputValue(),'8');
  await page.screenshot({path:join(scratch,'reckoning.png')});
  await page.setViewportSize({width:320,height:780});await sheet('daily').tap();await a('column').selectOption('dec');
  assert.equal(await dialog.getByRole('table').getByRole('rowheader').count(),8);
  assert.equal(await a('rows').locator('td:visible').count(),8);
  assert.equal(await a('rows').locator('[data-column="dec"]:visible').count(),8);assert.ok(await a('column').isVisible());
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));await page.screenshot({path:join(scratch,'daily-phone.png')});
  await sheet('reckon').tap();await a('planet').selectOption('Saturn');await a('sample').selectOption('1');
  assert.equal(await dialog.getByRole('table').getByRole('rowheader',{name:'Direction'}).count(),2);
  assert.equal(await dialog.getByRole('table').getByRole('columnheader',{name:'JPL Horizons'}).count(),1);
  assert.ok(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth+1));await page.screenshot({path:join(scratch,'reckoning-phone.png')});
  await a('adopt').scrollIntoViewIfNeeded();await a('adopt').click();assert.ok(!await dialog.isVisible());
  async function assertWorld(body,date){
    if(integrated){
      assert.equal(await page.locator('#planet').inputValue(),body);assert.equal(await page.locator('#date').inputValue(),date);
    }else{
      const current=await page.evaluate(()=>window.current());assert.equal(current.planet,body);assert.equal(current.time,Date.parse(date+'T00:00:00Z'));
    }
  }
  await assertWorld('Saturn','1850-04-20');
  await page.locator('#openAlmanac').click();await a('day').fill('2024-02-29');await a('day').dispatchEvent('change');
  await a('rows').locator('[data-world="Venus"]').focus();await page.keyboard.press('Enter');
  await assertWorld('Venus','2024-02-29');assert.ok(!await dialog.isVisible());
  if(!integrated){await page.evaluate(()=>window.dispose());assert.equal(await page.locator('.alm').count(),0)}
  assert.deepEqual(errors,[]);console.log('PASS '+engine+' '+(integrated?'integrated ':'')+'almanac, eight rows, dated comparisons, keyboard, narrow quantity selection and handoff. '+scratch);
}finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok))}
