// End-to-end public reading, repeated after Pages deploys with --url=<gallery URL>.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {spawnSync} from 'node:child_process';
import {mkdtemp, mkdir, cp, readFile, writeFile, readdir, stat, rm} from 'node:fs/promises';
import {join, resolve, dirname, extname, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {chromium} from 'playwright';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const site = join(root, '..', '_site');
const cache = join(root,'.cache');
await mkdir(cache,{recursive:true});
const scratch = await mkdtemp(join(cache,'public-edition-'));
const prefix='/End_of_week_challenge/';
let gallery=process.argv.find(v=>v.startsWith('--url='))?.slice(6);
let server,browser;
async function documentLinks(dir) {
  let links=0;
  for(const ent of await readdir(dir,{withFileTypes:true})){
    const p=join(dir,ent.name);
    if(ent.isDirectory()){
      if(!['.cache','dist','node_modules','shots'].includes(ent.name))links+=await documentLinks(p);
    }else if(ent.name.endsWith('.md')){
      const md=(await readFile(p,'utf8')).replace(/^\x60{3}[\s\S]*?^\x60{3}.*$/gm,'');
      for(const m of md.matchAll(/\]\(([^()\s]+)\)/g)){
        const href=m[1].split('#')[0].split('?')[0];
        if(!href||/^[a-z]+:|^\/\//i.test(href))continue;
        const target=resolve(dirname(p),decodeURIComponent(href));
        await stat(target).catch(()=>{throw Error('Broken local link in '+p.slice(root.length+1)+' → '+href)});links++;
      }
    }
  }
  return links;
}
try {
  console.log('Documentation relative file targets resolved: '+await documentLinks(root));
  if(!gallery){
    const copy=join(scratch,'publication');
    for(const item of ['assets','observer-atlas','index.html'])await cp(join(site,item),join(copy,item),{recursive:true});
    const types={'.html':'text/html;charset=utf-8','.js':'application/javascript','.css':'text/css','.jpg':'image/jpeg','.gif':'image/gif','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.woff2':'font/woff2','.json':'application/json','.zip':'application/zip','.pdf':'application/pdf'};
    server=createServer(async(req,res)=>{
      try{let name=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
        if(!name.startsWith(prefix))throw Error('prefix');
        name=name.slice(prefix.length);if(!name||name.endsWith('/'))name+='index.html';
        const file=resolve(copy,name);if(!file.startsWith(copy+sep))throw Error('outside site');
        const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(data);
      }catch{res.writeHead(404);res.end()}
    });
    await new Promise((ok,no)=>{server.once('error',no);server.listen(0,'127.0.0.1',ok)});
    gallery='http://127.0.0.1:'+server.address().port+prefix;
  }
  const uri=new URL(gallery);
  assert.ok(uri.pathname.endsWith('/')&&(['localhost','127.0.0.1'].includes(uri.hostname)||uri.protocol==='https:'));
  const atlas=new URL('observer-atlas/',uri).href;
  browser=await chromium.launch();
  const page=await browser.newPage({viewport:{width:1300,height:900}});
  const errors=[],automaticPrintDownloads=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/\/field\/mars-(a4|letter)\.pdf$/.test(new URL(r.url()).pathname))automaticPrintDownloads.push(r.url())});
  assert.equal((await page.goto(gallery)).status(),200);
  const shot=page.locator('a.shot[href="observer-atlas/"] img');
  await shot.scrollIntoViewIfNeeded();
  for(const [motion,suffix] of [['no-preference','-clip.gif'],['reduce','.jpg']]){
    await page.emulateMedia({reducedMotion:motion});
    await page.waitForFunction(s=>{const i=document.querySelector('a.shot[href="observer-atlas/"] img');return i?.currentSrc.endsWith(s)&&i.complete&&i.naturalWidth>0},suffix);
  }
  await page.locator('a.open[href="observer-atlas/"]').click();
  await page.waitForSelector('html[data-ready=true]');assert.equal(new URL(page.url()).pathname,new URL(atlas).pathname);
  assert.match(await page.title(),/Observer.s Atlas/);
  assert.equal(await page.locator('#planet').inputValue(),'Mars');
  await page.locator('#date').fill('2022-10-30');await page.locator('#date').dispatchEvent('change');
  await page.locator('#openRule').click();await page.locator('#rule-reading .sr-pin').click();
  await page.locator('#date').fill('2022-12-08');await page.locator('#date').dispatchEvent('change');
  await page.waitForFunction(()=>document.querySelector('.sr-pin-note')?.textContent.includes('9.43° west'));
  await page.locator('#guide').click();await page.locator('[data-plate=register]').click();await page.locator('dialog[open] .rg-field').waitFor();
  assert.deepEqual(errors,[]);assert.deepEqual(automaticPrintDownloads,[]);
  const bare=await browser.newContext({javaScriptEnabled:false,viewport:{width:360,height:760}});
  const noscript=await bare.newPage();assert.equal((await noscript.goto(atlas)).status(),200);
  assert.match(await noscript.locator('h1').innerText(),/Observer.s Atlas/);
  assert.equal(await noscript.locator('main img').evaluate(i=>i.naturalWidth),1200);
  const tables=new URL(await noscript.getByRole('link',{name:/reference tables/i}).getAttribute('href'),atlas);
  const notices=await bare.request.get(new URL(await noscript.getByRole('link',{name:/licences/i}).getAttribute('href'),atlas).href);
  assert.ok(notices.ok());assert.match(await notices.text(),/HYG/);
  const fieldLinks=await Promise.all(['A4 paper','US Letter paper'].map(label=>noscript.getByRole('link',{name:label,exact:true}).getAttribute('href')));
  const urls=[tables.href,new URL('offline-edition.zip',atlas).href,new URL('offline-catalogue.json',atlas).href,new URL('index.html',atlas).href,...fieldLinks.map(path=>new URL(path,atlas).href)];
  const destinations=['tables.zip','atlas.zip','catalogue.json','index.html','a4.pdf','letter.pdf'];
  await Promise.all(urls.map(async(u,i)=>{const r=await bare.request.get(u);assert.equal(r.status(),200);await writeFile(join(scratch,destinations[i]),await r.body())}));
  const python = [
    'from zipfile import ZipFile','from pathlib import Path','import hashlib,json,sys','p=Path(sys.argv[1])',
    'with ZipFile(p/"atlas.zip") as edition, ZipFile(p/"tables.zip") as tables:',
    ' assert edition.testzip() is None and tables.testzip() is None',
    ' root="observer-atlas/"',' assert edition.read(root+"index.html") == (p/"index.html").read_bytes()',
    ' assert edition.read(root+"offline-catalogue.json") == (p/"catalogue.json").read_bytes()',
    ' assert edition.read(root+"tables/observer-atlas-reference-tables.zip") == (p/"tables.zip").read_bytes()',
    ' assert root+"serve-atlas.py" in edition.namelist()',
    ' for size in ["a4","letter"]:',
    '  b = (p/(size+".pdf")).read_bytes(); assert b.startswith(b"%PDF-") and b == edition.read(root+"field/mars-"+size+".pdf")',
    ' manifest=json.loads(tables.read(root+"tables/FILES.json"))',
    ' for row in manifest:',
    '  b=tables.read(root+"tables/"+row["file"]); assert len(b)==row["bytes"] and hashlib.sha256(b).hexdigest()==row["sha256"]',
    ' print("Downloaded %s edition members and %s independently hashed reference files."%(len(edition.namelist()),len(manifest)))'
  ].join('\n');
  const r=spawnSync('python',['-c',python,scratch],{encoding:'utf8',maxBuffer:1024*1024});
  if(r.error)throw r.error;assert.equal(r.status,0,r.stderr);
  console.log(r.stdout.trim());
  for(const [size,name] of [['a4','a4.pdf'],['letter','letter.pdf']]){
    const [received,original]=await Promise.all([readFile(join(scratch,name)),readFile(join(root,'public/field/mars-'+size+'.pdf'))]);
    assert.ok(received.equals(original),'dated '+size+' field edition must match its tracked source');
  }
  if(process.argv.includes('--deep')){
    const ctx=await browser.newContext({viewport:{width:1250,height:820},reducedMotion:'reduce'});
    try{
      const q=await ctx.newPage();await q.goto(atlas);await q.waitForSelector('html[data-ready=true]');
      assert.equal(await q.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
      await q.locator('#openPress').click();
      const panel=q.locator('.off-edition');await panel.locator('summary').click();await panel.locator('.off-status').filter({hasText:'Ready to save'}).waitFor();
      await panel.locator('.off-save').click();
      await panel.locator('.off-status').filter({hasText:/Saved /}).waitFor({timeout:150000});
      const catalog=JSON.parse(await readFile(join(scratch,'catalogue.json'),'utf8'));
      // Existing clients keep their edition. The newly saved worker controls the next navigation.
      await ctx.setOffline(true);const navigation=await q.reload({waitUntil:'domcontentloaded'});assert.ok(navigation.fromServiceWorker());await q.waitForSelector('html[data-ready=true]');
      await q.locator('#date').fill('2024-02-29');await q.locator('#date').dispatchEvent('change');await q.locator('#openRegister').click();
      await q.locator('.rg-field').waitFor();assert.equal(await q.locator('#date').inputValue(),'2024-02-29');
      const result=await q.evaluate(async(catalog)=>{
        let total=0,items=0;
        for(const row of catalog.files){
          if(row.path.startsWith('/')||row.path.split('/').some(p=>p==='..'||p===''))throw Error('Path outside edition');
          const res=await fetch('./'+row.path,{cache:'reload'});if(!res.ok)throw Error('Missing '+row.path);
          const bytes=await res.arrayBuffer();const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
          if(bytes.byteLength!==row.bytes||hash!==row.hash)throw Error('Damaged cached file '+row.path);
          items++;total+=bytes.byteLength;
        }
        if(total!==catalog.bytes)throw Error('Catalogue size mismatch');
        return {total,items};
      },catalog);
      console.log('Saved, disconnected and reopened: '+result.items+' content files; '+result.total+' bytes independently hashed after reload.');
    }finally{await ctx.close()}
  }
  console.log('Publication PASS · gallery motion and still, live Mars bearing, constellation register, no-script plate, credits, both ZIP downloads and both four-sheet PDFs.');
}finally{
  await browser?.close();if(server?.listening){server.closeAllConnections();await new Promise(ok=>server.close(ok))}
  if(resolve(scratch).startsWith(resolve(cache)+sep))await rm(scratch,{recursive:true,force:true});
}
