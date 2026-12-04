import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {createServer} from 'node:http';
import {join,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {chromium,firefox,webkit} from 'playwright';

const directory=new URL('../../dist/',import.meta.url), prefix='/public/night-clerk/';
const mime={'.css':'text/css','.js':'text/javascript','.html':'text/html','.svg':'image/svg+xml','.webp':'image/webp'};
let disconnected=false,failedRequests=0;
const server=createServer(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(disconnected) {failedRequests++;res.writeHead(503,{'Cache-Control':'no-store'}).end();return;}
  const file=path.slice(prefix.length)||'index.html';
  if(!path.startsWith(prefix) || !/^[\w./-]+$/.test(file) || file.includes('..')) {res.writeHead(404).end();return;}
  try {
    const body=await readFile(new URL(file,directory));
    res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);
  } catch {res.writeHead(404).end();}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port+prefix;
const only=process.argv[2];
async function run(engine) {
  const profile=await mkdtemp(join(tmpdir(),'nc-offline-'));
  let context;
  const launch=()=>engine.launchPersistentContext(profile,{headless:true,viewport:{width:390,height:844}});
  try {
    disconnected=false;
    context=await launch();
    const p=await context.newPage();
    p.setDefaultTimeout(8000);
    await p.goto(url+'?night=0000VSN');
    await p.getByRole('button',{name:'Logbook',exact:true}).click();
    await p.getByRole('button',{name:'Keep station offline'}).click();
    await p.getByText('Station saved for offline visits in this browser.').waitFor();
    await p.waitForFunction(()=>navigator.serviceWorker.controller!==null);
    await p.keyboard.press('Escape');
    await p.locator('.order').last().click();
    await p.locator('#sign').click();
    await p.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    await context.close();
    context=null;
    disconnected=true;
    failedRequests=0;
    context=await launch();
    const desk=await context.newPage();
    desk.setDefaultTimeout(8000);
    await desk.goto(url+'?night=0000VSN&visit=after-quit');
    await desk.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    await desk.getByRole('button',{name:'Review event 01'}).click();
    assert.match(await desk.locator('dialog .signed-note').textContent(),/Wake scientist/);
    await desk.keyboard.press('Escape');
    for(let i=1;i<5;i++) {
      await desk.locator('.order').first().click();
      await desk.locator('#sign').click();
      if(i<4) await desk.locator('.docket .count').filter({hasText:(i+1)+' / 5 signed'}).waitFor();
    }
    await desk.getByRole('heading',{name:'Dawn handover'}).waitFor();
    const pending=desk.waitForEvent('download');
    await desk.getByRole('button',{name:'Save handover'}).click();
    const download=await pending;
    assert.ok((await readFile(await download.path(),'utf8')).includes('Wake scientist'));
    const plate=await context.newPage();
    const response=await plate.goto(url+'field-guide/archive/wwv-wheel.webp');
    assert.ok(response.ok());
    console.log('PASS '+engine.name()+' completed the saved shift after a full browser restart with all HTTP responses disabled; '+failedRequests+' server attempts refused.');
  } finally {
    await context?.close();
    await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
  }
}
try {
  const results=[];
  for(const engine of [chromium,firefox,webkit].filter(e=>!only || only===e.name())) {
    try {await run(engine);}
    catch(error) {results.push(engine.name()+': '+error.message);console.error(results.at(-1));}
  }
  assert.equal(results.length,0,results.join('\n'));
} finally {await new Promise(resolve=>server.close(resolve));}
