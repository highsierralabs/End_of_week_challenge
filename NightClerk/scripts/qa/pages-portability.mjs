import assert from 'node:assert/strict';
import {request} from 'node:http';
import {gunzipSync} from 'node:zlib';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {pagesHost} from '../qa-support/pages-host.mjs';

function raw(url,headers={},method='GET') {
  return new Promise((resolve,reject)=>{
    const req=request(url,{headers,method},res=>{
      const parts=[];
      res.on('data',part=>parts.push(part));
      res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:Buffer.concat(parts)}));
      res.on('error',reject);
    });
    req.on('error',reject);req.end();
  });
}

async function protocol(host) {
  const js=host.url+'main.js';
  const plain=await raw(js,{'Accept-Encoding':'gzip;q=0, identity'});
  const gzip=await raw(js,{'Accept-Encoding':'gzip'});
  assert.equal(plain.status,200);assert.equal(gzip.status,200);
  assert.equal(plain.headers['content-encoding'],undefined);
  assert.equal(gzip.headers['content-encoding'],'gzip');
  assert.equal(gzip.headers.vary,'Accept-Encoding');
  assert.notEqual(plain.headers.etag,gzip.headers.etag);
  assert.deepEqual(gunzipSync(gzip.body),plain.body);
  const head=await raw(js,{'Accept-Encoding':'gzip'},'HEAD');
  assert.equal(head.status,200);assert.equal(head.body.length,0);
  assert.equal(Number(head.headers['content-length']),gzip.body.length);
  const hit=await raw(js,{'Accept-Encoding':'gzip','If-None-Match':'"other", W/'+gzip.headers.etag});
  assert.equal(hit.status,304);assert.equal(hit.body.length,0);assert.equal(hit.headers.etag,gzip.headers.etag);
  const miss=await raw(js,{'Accept-Encoding':'identity','If-None-Match':gzip.headers.etag});
  assert.equal(miss.status,200);assert.deepEqual(miss.body,plain.body);
  for(const url of [host.url+'Main.js',host.url+'Commission/index.html',host.url.replace('End_of_week_challenge','end_of_week_challenge'),host.url+'absent.js']) {
    assert.equal((await raw(url)).status,404,url);
  }
}

async function checkPreview() {
  const preview=await serve();
  try {
    assert.equal((await raw(preview.url)).status,200);
    for(const url of [preview.url+'absent.js',preview.url+'unpublished/page',new URL('/unrelated/',preview.url)]) {
      const response=await raw(url);
      assert.equal(response.status,404,String(url));
      assert.doesNotMatch(response.body.toString(),/<title>Night Clerk/);
    }
  } finally {await preview.close();}
}

async function visit(host) {
  const browser=await chromium.launch();
  try {
    const context=await browser.newContext();
    const requests=[],errors=[];
    const visitStart=host.visits.length;
    context.on('request',req=>{if(/^https?:/i.test(req.url())) requests.push(req.url());});
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    context.setDefaultTimeout(10000);
    const page=await context.newPage();
    const signed=n=>page.locator('.docket .count').filter({hasText:n+' / 5 signed'}).waitFor();
    const manual=async()=>{
      await page.getByRole('button',{name:'Field manual',exact:true}).click();
      await page.getByRole('heading',{name:'Standing orders',exact:true}).waitFor();
    };
    const bench=()=>page.getByRole('link',{name:'Open the commissioning bench'}).click();
    const benchReady=async()=>{
      await page.getByRole('heading',{name:'Commissioning bench',exact:true}).waitFor();
      await page.locator('#cb-panels button').first().waitFor();
    };
    const back=()=>page.getByRole('link',{name:'Return to duty desk'}).click();

    const suffix='?night=C-00SABLE#work';
    const response=await page.goto(host.url.slice(0,-1)+suffix);
    assert.equal(response.status(),200);
    const prior=await response.request().redirectedFrom().response();
    assert.equal(prior.status(),301);
    await signed(0);
    assert.equal(page.url(),host.url+suffix);
    const optional=await page.locator('script[data-tools]').getAttribute('data-tools');
    const toolURL=new URL(optional,host.url).href;
    assert.ok(!requests.includes(toolURL),'Optional module fetched before any optional tool was opened');
    const afterCold=host.visits.length;
    await manual();
    assert.ok(requests.includes(toolURL));
    assert.ok(host.visits.slice(afterCold).some(v=>v.path===new URL(toolURL).pathname && v.status===200 && v.encoding==='gzip'));
    await bench();await benchReady();
    const benchURL=page.url();
    assert.equal(benchURL,host.url+'commission/index.html');
    await back();await signed(0);
    const beforeReload=host.visits.length;
    await page.reload({waitUntil:'networkidle'});
    await signed(0);
    assert.ok(host.visits.slice(beforeReload).some(v=>v.status===304),'Browser did not revalidate any cached resource');
    const alias=await page.goto(host.url+'commission');
    assert.equal((await alias.request().redirectedFrom().response()).status(),301);
    assert.equal(page.url(),host.url+'commission/');
    await benchReady();
    await back();await signed(0);
    await page.locator('.order').first().click();await page.locator('#sign').click();await signed(1);
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistration()).scope),host.url);
    // A controlling worker must still pass unknown document paths to the host.
    const unknown=await context.newPage();
    const absent=await unknown.goto(host.url+'commission/unpublished?visit=typo');
    assert.equal(absent.status(),404);assert.equal(absent.fromServiceWorker(),false);
    await unknown.close();
    await context.setOffline(true);
    const offlineDesk=await page.goto(host.url+'?night=C-00SABLE&visit=offline#work');
    assert.equal(offlineDesk.fromServiceWorker(),true);
    await signed(1);await manual();
    const [offlineBench]=await Promise.all([page.waitForNavigation(),bench()]);
    assert.equal(offlineBench.fromServiceWorker(),true);
    await benchReady();assert.equal(page.url(),benchURL);
    for(const path of ['commission/','commission/index.html?visit=bookmark']) {
      const bookmarked=await page.goto(host.url+path);
      assert.equal(bookmarked.fromServiceWorker(),true);
      await benchReady();assert.equal(page.url(),host.url+path);
    }
    await back();await signed(1);
    assert.deepEqual(requests.filter(url=>!url.startsWith(host.url) && !url.startsWith(host.url.slice(0,-1)+'?')),[]);
    const missing=host.visits.slice(visitStart).filter(v=>v.status>=400).map(v=>[v.path,v.status]);
    assert.deepEqual(missing,[[new URL(absent.url()).pathname,404]],'Unexpected missing visitor resource on the exact-case host');
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
}

await checkPreview();
const host=await pagesHost();
try {
  await protocol(host);
  await visit(host);
  console.log('PASS nested case-sensitive Pages host, canonical browser redirects, gzip and ETag revalidation, cold manual, both entry documents, offline return to signed desk, local-only requests and preview 404s.');
} finally {await host.close();}
