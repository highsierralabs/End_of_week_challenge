import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {pagesHost} from '../qa-support/pages-host.mjs';
import {prefix} from '../serve.mjs';

// Inspect the decoded, shipped PNGs at native size and again at launcher size.
async function iconPixels(page,url,size) {
  return page.evaluate(async({url,size})=>{
    const icon=new Image();icon.src=url;await icon.decode();
    const canvas=document.createElement('canvas');
    function inspect(side) {
      canvas.width=side;canvas.height=side;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(icon,0,0,side,side);
      const bytes=ctx.getImageData(0,0,side,side).data;
      let ink=0,radius=0,minAlpha=255;
      for(let i=0;i<bytes.length;i+=4) {
        minAlpha=Math.min(minAlpha,bytes[i+3]);
        if(bytes[i+3]>200 && bytes[i]>115 && bytes[i+1]>85 && bytes[i]>bytes[i+2]+45) {
          const x=(i/4%side+.5)/side-.5,y=(Math.floor(i/4/side)+.5)/side-.5;
          radius=Math.max(radius,Math.hypot(x,y));ink++;
        }
      }
      return {minAlpha,cornerAlpha:bytes[3],ink,radius};
    }
    return {width:icon.naturalWidth,height:icon.naturalHeight,native:inspect(size),small:inspect(32)};
  },{url,size});
}

async function artwork(page,manifest,manifestURL) {
  const apple=page.locator('link[rel="apple-touch-icon"]');
  assert.equal(await apple.getAttribute('sizes'),'180x180');
  const resources=[...manifest.icons,{src:await apple.getAttribute('href'),sizes:'180x180',type:'image/png',purpose:'apple'}];
  const purposes=[];
  for(const icon of resources) {
    assert.equal(icon.type,'image/png');
    const dims=icon.sizes.split('x').map(Number);
    assert.equal(dims[0],dims[1]);
    const result=await iconPixels(page,new URL(icon.src,manifestURL).href,dims[0]);
    assert.deepEqual([result.width,result.height],dims);
    assert.ok(result.small.ink>36,'Station peaks disappeared at 32 px: '+icon.src);
    assert.ok(result.native.ink>dims[0]*dims[0]*.04);
    if(icon.purpose==='any') assert.equal(result.native.cornerAlpha,0);
    else assert.equal(result.native.minAlpha,255);
    if(icon.purpose==='maskable') assert.ok(result.native.radius<=.4,'Foreground crossed the mask-safe circle');
    purposes.push([icon.purpose,dims[0]]);
  }
  assert.deepEqual(purposes,[['any',192],['any',512],['maskable',512],['apple',180]]);
}

async function savedLaunch(browser,url,code,cdp) {
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
  try {
    const page=await context.newPage(),errors=[];
    context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(url+'?night='+code);
    await page.locator('#sign').waitFor();
    const manifestURL=await page.locator('link[rel=manifest]').evaluate(link=>link.href);
    const manifest=await page.evaluate(async href=>(await fetch(href)).json(),manifestURL);
    let launch=new URL(manifest.start_url,manifestURL).href;
    assert.equal(launch,url);
    assert.equal(new URL(manifest.scope,manifestURL).href,url);
    if(cdp) {
      const session=await context.newCDPSession(page);
      const result=await session.send('Page.getAppManifest');
      assert.equal(result.url,manifestURL);
      assert.deepEqual(result.errors,[]);
      const parsed=result.manifest;
      assert.equal(parsed.id,url);assert.equal(parsed.scope,url);assert.equal(parsed.startUrl,url);
      assert.equal(manifest.short_name,'Night Clerk');assert.equal(parsed.name,manifest.name);
      assert.equal(parsed.display,'kStandalone');
      assert.deepEqual(parsed.icons.map(i=>i.url),manifest.icons.map(i=>new URL(i.src,manifestURL).href));
      const diagnostics=await session.send('Page.getInstallabilityErrors');
      assert.deepEqual(diagnostics.installabilityErrors,[]);
      launch=parsed.startUrl;
    }
    await artwork(page,manifest,manifestURL);
    assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
    const note='Follow up the return on the field reel.';
    await page.locator('.nc-margin > summary').click();
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.locator('.order').nth(1).click();await page.locator('#sign').click();
    await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    const next=await page.locator('#work-title').textContent();
    await page.getByRole('button',{name:'Logbook',exact:true}).click();
    await page.getByRole('button',{name:'Keep station offline'}).click();
    await page.getByText('Station saved for offline visits in this browser.').waitFor();
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.close();
    const reopened=await context.newPage();
    const response=await reopened.goto(launch);
    assert.equal(response.fromServiceWorker(),true);
    assert.equal(reopened.url(),url);
    await reopened.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    assert.equal(await reopened.locator('.status-id').textContent(),'Night '+code);
    assert.equal(await reopened.locator('#work-title').textContent(),next);
    const savedManifest=await reopened.evaluate(async href=>(await fetch(href)).json(),manifestURL);
    assert.deepEqual(savedManifest,manifest);
    await artwork(reopened,savedManifest,manifestURL);
    await reopened.getByRole('button',{name:'Review event 01'}).click();
    assert.ok((await reopened.locator('dialog').innerText()).includes(note));
    assert.ok((await reopened.locator('dialog .signed-note').innerText()).includes('Dawn watchlist'));
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

const paths=[prefix,'/mirror/instruments/night-desk/'];
const host=await pagesHost(paths);
try {
  const chrome=await chromium.launch();
  try {
    for(const [i,path] of paths.entries()) await savedLaunch(chrome,host.origin+path,i?'J-0000020':'C-00SABLE',true);
    console.log('PASS Chromium processed launch URL, scope and distinct path identities on two same-origin mounts, with zero manifest or installability errors.');
  } finally {await chrome.close();}
  const safariEngine=await webkit.launch();
  try {await savedLaunch(safariEngine,host.origin+paths[1],'C2-0000020',false);}
  finally {await safariEngine.close();}
  console.log('PASS Chromium and WebKit decoded all four icon sizes, opaque mask-safe/Apple artwork, opt-in worker and clean-URL disconnected return to the saved slip and signed note.');
} finally {await host.close();}
