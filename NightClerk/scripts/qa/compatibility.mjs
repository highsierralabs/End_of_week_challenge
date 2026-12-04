import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {chromium, firefox, webkit} from 'playwright';
import {serve} from '../serve.mjs';

async function fits(page, label) {
  const sizes=await page.evaluate(()=>[document.documentElement.clientWidth,document.documentElement.scrollWidth]);
  assert.ok(sizes[1]<=sizes[0],label+' overflows: '+sizes.join(' / '));
}

async function signed(page,count) {
  if(count===5) await page.getByRole('heading',{name:'Dawn handover'}).waitFor();
  else await page.waitForFunction(n=>document.querySelector('.docket .count')?.textContent===n+' / 5 signed',count);
}

async function play(browser,site,touch) {
  const engine=browser.browserType().name();
  const context=await browser.newContext({
    viewport:touch?{width:320,height:640}:{width:1280,height:800},
    isMobile:touch && engine!=='firefox',hasTouch:touch,reducedMotion:'reduce',
    forcedColors:!touch && engine==='chromium'?'active':'none'
  });
  const problems=[];
  const blockedImages=new Set();
  try {
    if(touch) {
      await context.route('**/art/*.webp',route=>{
        blockedImages.add(new URL(route.request().url()).pathname.split('/').pop());
        return route.abort('blockedbyclient');
      });
      await context.addInitScript(()=>Object.defineProperty(window,'AudioContext',{value:undefined}));
    }
    context.on('page',p=>{
      p.setDefaultTimeout(10000);
      p.on('pageerror',error=>problems.push(error.message));
      p.on('response',r=>{if(r.status()>=400) problems.push(r.status()+' '+r.url());});
    });
    const page=await context.newPage();
    const code=touch?'C-00SABLE':'0000VSN';
    const url=site.url+'?night='+code;
    await page.goto(url);
    await signed(page,0);
    assert.equal(await page.locator('.status-id').textContent(),'Night '+code);
    assert.equal(await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches),true);
    if(touch) {
      await page.evaluate(()=>window.addEventListener('touchstart',()=>document.body.dataset.qaTouch='seen',{once:true}));
      await page.getByRole('combobox',{name:'Replay sound'}).selectOption('both');
      await page.getByRole('button',{name:'Play capture'}).tap();
      assert.equal(await page.locator('body').getAttribute('data-qa-touch'),'seen','Browser dispatched touchstart');
      await page.getByText(/Sound is unavailable/).waitFor();
      assert.equal(await page.getByRole('combobox',{name:'Replay sound'}).inputValue(),'silent');
      await page.getByText('Read traces as text',{exact:true}).tap();
      await page.getByText(/relative amplitude/).first().waitFor();
    } else {
      if(engine==='chromium') assert.ok(await page.evaluate(()=>matchMedia('(forced-colors: active)').matches));
      // Navigate to the manual from a fresh document without setting focus from script.
      for(let i=0;i<12;i++) {
        await page.keyboard.press('Tab');
        if(await page.locator('#manual').evaluate(el=>el===document.activeElement)) break;
      }
      assert.ok(await page.locator('#manual').evaluate(el=>el===document.activeElement),'Manual reachable by Tab');
      await page.keyboard.press('Enter');
      await page.getByRole('heading',{name:'Standing orders'}).waitFor();
      await page.keyboard.press('Escape');
      assert.ok(await page.locator('#manual').evaluate(el=>el===document.activeElement),'Dialog restores keyboard focus');
    }
    let mirror;
    for(let i=0;i<5;i++) {
      await signed(page,i);
      assert.equal(await page.locator('#sign').isDisabled(),true);
      const item=page.locator('.left-col .reading').nth(i%4);
      if(touch) await item.locator('summary').first().tap();
      else await item.locator('summary').first().press('Enter');
      await page.waitForFunction(()=>document.querySelector('#read-count')?.textContent==='1 / 4 read');
      await fits(page,'opened reading '+(i+1));
      if(i===0) {
        mirror=await context.newPage();
        await mirror.goto(url);
        await mirror.waitForFunction(()=>document.querySelector('#read-count')?.textContent==='1 / 4 read');
        await page.bringToFront();
      }
      if(touch) {
        await page.locator('.order').nth(i%3).tap();
        await page.locator('#sign').tap();
      } else {
        const choice=page.getByRole('radio').nth(i%3);
        await choice.press('Space');
        await page.keyboard.press('Tab');
        assert.ok(await page.locator('#sign').evaluate(el=>el===document.activeElement),'Tab reaches signing');
        await page.keyboard.press('Enter');
      }
      if(i===0) {
        await signed(page,1);
        await mirror.bringToFront();
        // A stale tab reconciles when it writes. Exercise that entry point
        // before reloading and confirm that exactly one signature survived.
        await mirror.locator('.order').last().click();
        await mirror.locator('#sign').click();
        await signed(mirror,1);
        await mirror.reload();
        await signed(mirror,1);
        await mirror.getByRole('button',{name:'Review event 01'}).click();
        assert.match(await mirror.locator('dialog .signed-note').textContent(),/Signed · File event\./);
        assert.equal(await mirror.locator('dialog .follow .count').textContent(),'1 / 4 read before signing');
        await mirror.close();
        await page.bringToFront();
      }
    }
    await signed(page,5);
    await page.reload();
    await signed(page,5);
    assert.equal(await page.locator('.dawn-list article').count(),5);
    const open=page.getByRole('button',{name:/Open slip/}).first();
    if(touch) await open.tap(); else await open.press('Enter');
    await page.getByRole('dialog').getByText('Deciding evidence',{exact:true}).waitFor();
    await fits(page,'dawn detail');
    if(touch) assert.deepEqual([...blockedImages].sort(),['station-dawn-small.webp','station-night-small.webp']);
    assert.deepEqual(problems,[]);
    console.log('PASS',engine,browser.version(),touch?'320×640 touch, blocked station images and Web Audio':'1280×800 keyboard'+(engine==='chromium'?', forced colors':''),
      '· deep link, five calls, two-tab recovery, dawn reload and detail');
  } finally {await context.close();}
}

async function scaledText(browser,site) {
  const page=await browser.newPage({viewport:{width:640,height:800}});
  try {
    await page.goto(site.url+'?night=C-00SABLE');
    const instructions=page.locator('.order small').first();
    await instructions.waitFor();
    const before=await instructions.evaluate(el=>parseFloat(getComputedStyle(el).fontSize));
    // Scale text only; leave the viewport, boxes and native zoom unchanged.
    await page.evaluate(()=>{
      const labels=[...document.querySelectorAll('body *')].filter(el=>el instanceof HTMLElement &&
        el.getBoundingClientRect().width && [...el.childNodes].some(n=>n.nodeType===Node.TEXT_NODE && n.textContent.trim()));
      const sizes=labels.map(el=>parseFloat(getComputedStyle(el).fontSize));
      labels.forEach((el,i)=>el.style.setProperty('font-size',sizes[i]*2+'px','important'));
    });
    assert.equal(await instructions.evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),before*2);
    await fits(page,'200% text');
    for(const rule of await page.locator('.order small').all()) {
      assert.ok(await rule.evaluate(el=>{
        const range=document.createRange();
        range.selectNodeContents(el);
        const parent=el.closest('label').getBoundingClientRect();
        return [...range.getClientRects()].every(r=>r.left>=parent.left-1 && r.right<=parent.right+1 && r.bottom<=parent.bottom+1);
      }),'Enlarged decision rule fits its label');
    }
    await page.locator('.order').first().click();
    await page.locator('#sign').click();
    await signed(page,1);
    console.log('PASS Chromium · 640×800, 200% visible text-only stress, decision rule bounds and signing');
  } finally {await page.close();}
}

const site=await serve();
const failures=[];
let completed=0;
try {
  for(const type of [chromium,firefox,webkit]) {
    if(!existsSync(type.executablePath())) {console.log('SKIP missing engine binary:',type.name(),type.executablePath());continue;}
    let browser;
    try {
      browser=await type.launch();
      for(const touch of [false,true]) {
        try {await play(browser,site,touch);completed++;}
        catch(error) {failures.push(type.name()+' '+(touch?'touch':'desktop')+': '+error.stack);}
      }
      if(type===chromium) await scaledText(browser,site);
    } catch(error) {failures.push(type.name()+': '+error.message);}
    finally {await browser?.close();}
  }
} finally {await site.close();}
assert.ok(completed,'No full browser shift ran: '+failures.join('\n'));
assert.deepEqual(failures,[]);
