// The built fixture and captures live in a unique ignored directory; no project dev server is needed.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdir,mkdtemp,readFile,writeFile} from 'node:fs/promises';
import {extname,join,resolve,sep} from 'node:path';
import {build} from 'vite';
import {chromium,firefox,webkit} from 'playwright';
const base=resolve('.'),cache=join(base,'.cache');
await mkdir(cache,{recursive:true});const scratch=await mkdtemp(join(cache,'register-map-proof-')),out=join(scratch,'production');
await writeFile(join(scratch,'index.html'),'<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Map proof</title><style>*{box-sizing:border-box}body{margin:0;background:#eee3c6;color:#332f27}main{width:min(100%,650px);margin:auto}h1,p{font-family:Georgia;text-align:center}button{padding:10px}</style></head><body><main><h1>The measured sky</h1><div id="host"></div><p id="read"></p></main><script type="module" src="./mount.ts"></script></body></html>');
await writeFile(join(scratch,'mount.ts'),"import '../../src/type.css';import {astro} from '../../src/sky/index.ts';import {mountRegionMap} from '../../src/register-map/index.ts';const host=document.querySelector('#host'),read=document.querySelector('#read'),sight=astro.sight('Mars',Date.UTC(2022,11,8)),map=mountRegionMap(host,astro,star=>{read.textContent=star?.name||'empty'});window.show=(sym,visible=true,focus='')=>map.show(sym,visible?sight:null,'Mars',astro.stars.find(s=>s.name===focus));window.show('Tau');window.dispose=map.destroy;");
await build({configFile:false,root:scratch,base:'./',publicDir:false,logLevel:'error',build:{outDir:out}});
const prefix='/atlas/',types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.woff2':'font/woff2'};
const server=createServer(async(req,res)=>{
  try{const url=new URL(req.url,'http://local.test');if(!url.pathname.startsWith(prefix))throw Error();
    const name=resolve(out,decodeURIComponent(url.pathname.slice(prefix.length))||'index.html');if(!name.startsWith(out+sep))throw Error();
    res.writeHead(200,{'Content-Type':types[extname(name)]??'application/octet-stream'});res.end(await readFile(name));
  }catch{res.statusCode=404;res.end()}
});
let browser;
try{
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const engine=process.argv[2]??'chromium';browser=await ({chromium,firefox,webkit})[engine].launch();
  const page=await browser.newPage({viewport:{width:850,height:800},hasTouch:true});const errors=[];
  page.on('pageerror',e=>errors.push(e.message));await page.goto('http://127.0.0.1:'+server.address().port+prefix);
  await page.locator('[data-map-target="Mars"]').waitFor();await page.evaluate(()=>document.fonts.ready);
  const luminousPoint=await page.locator('[data-map="fixed"] circle').evaluateAll(points=>{
    const point=points.find(p=>Number(p.getAttribute('r'))>2.6),m=point.getScreenCTM();
    const pos=new DOMPoint(+point.getAttribute('cx'),+point.getAttribute('cy')).matrixTransform(m);
    return {x:pos.x,y:pos.y};
  });
  await page.mouse.click(luminousPoint.x,luminousPoint.y);
  assert.equal(await page.locator('[data-map-focus]').count(),1);
  await page.locator('[data-map-star]').filter({hasText:'Aldebaran'}).click();
  assert.equal(await page.locator('#read').innerText(),'Aldebaran');assert.equal(await page.locator('[data-map-focus]').count(),1);
  await page.locator('svg').screenshot({path:join(scratch,'taurus.png')});
  await page.evaluate(()=>window.show('Psc',true));assert.equal(await page.locator('[data-map-target]').count(),0);
  await page.setViewportSize({width:320,height:690});await page.evaluate(()=>window.show('Ori',false,'Betelgeuse'));
  assert.equal(await page.locator('[data-map-focus]').count(),1);assert.ok(await page.evaluate(()=>document.body.scrollWidth<=innerWidth));
  await page.locator('[data-map-star]').filter({hasText:'Rigel'}).tap();assert.equal(await page.locator('#read').innerText(),'Rigel');
  await page.locator('svg').screenshot({path:join(scratch,'orion-phone.png')});
  await page.evaluate(()=>window.show('Ser',false));assert.equal((await page.locator('[data-map-boundary]').getAttribute('d')).split('M').length-1,2);
  await page.evaluate(()=>window.show('UMi',false));assert.ok((await page.locator('svg').getAttribute('aria-label')).includes('Ursa Minor'));
  await page.evaluate(()=>window.dispose());assert.equal(await page.locator('#host svg').count(),0);assert.deepEqual(errors,[]);
  console.log('PASS '+engine+' outlined star field, selected labels, mobile taps, target visibility, split and polar maps; captures '+scratch);
}finally{if(browser)await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok))}
