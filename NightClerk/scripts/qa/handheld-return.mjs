import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {serve} from '../serve.mjs';

const portrait={width:390,height:844},landscape={width:844,height:390},short={width:390,height:320};
const site=await serve();
const firstNote='Juniper return checked before the handoff.';
const editedNote=firstNote+' Retain for dawn.';

// Observe native browser lifecycle events without installing unload handlers,
// which would itself change history-cache eligibility in some engines.
function observe() {
  const key='nc-qa-handheld-lifecycle';
  const documentId=crypto.randomUUID();
  for(const type of ['visibilitychange','pagehide','pageshow']) {
    const target=type==='visibilitychange'?document:window;
    target.addEventListener(type,e=>{
      const log=JSON.parse(sessionStorage.getItem(key)||'[]');
      log.push({type,visibility:document.visibilityState,persisted:e.persisted??null,
        documentId,page:location.pathname.includes('/commission/')?'bench':'desk'});
      sessionStorage.setItem(key,JSON.stringify(log));
    });
  }
  window.qaAudio=[];
  window.qaActiveSources=new Set();
  if(window.AudioContext) {
    const Native=window.AudioContext;
    window.AudioContext=class extends Native {
      constructor(...args) {super(...args);window.qaAudio.push(this);}
    };
    const nodes=AudioBufferSourceNode.prototype;
    const {start,stop}=nodes;
    nodes.start=function(...args) {start.apply(this,args);window.qaActiveSources.add(this);};
    nodes.stop=function(...args) {stop.apply(this,args);window.qaActiveSources.delete(this);};
  }
}

const twoFrames=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
const lifecycle=p=>p.evaluate(()=>JSON.parse(sessionStorage.getItem('nc-qa-handheld-lifecycle')||'[]'));
const rectangle=control=>control.evaluate(el=>{
  const rect=el.getBoundingClientRect(),view=visualViewport;
  const left=rect.left-view.offsetLeft,top=rect.top-view.offsetTop;
  return {left,right:left+rect.width,top,bottom:top+rect.height,width:view.width,height:view.height};
});
async function fits(page,size) {
  await twoFrames(page);
  const metrics=await page.evaluate(()=>({width:document.documentElement.clientWidth,
    scrollWidth:document.documentElement.scrollWidth,visibleHeight:visualViewport.height}));
  assert.ok(metrics.scrollWidth<=size.width+1,JSON.stringify(metrics));
  assert.equal(metrics.width,size.width);
  assert.ok(Math.abs(metrics.visibleHeight-size.height)<2,JSON.stringify(metrics));
}
async function reachable(control) {
  await control.scrollIntoViewIfNeeded();
  await twoFrames(control.page());
  const r=await rectangle(control);
  assert.ok(r.left>=-2 && r.right<=r.width+2 && r.top>=-2 && r.bottom<=r.height+2,JSON.stringify(r));
}
async function quiet(page) {
  await page.waitForFunction(()=>!document.querySelector('.nc-replay-play[aria-label="Pause capture"]') &&
    window.qaAudio.every(ctx=>ctx.state==='closed'));
}
async function beginAudio(page) {
  await page.getByRole('combobox',{name:'Replay speed'}).selectOption('.25');
  await page.getByRole('combobox',{name:'Replay sound'}).selectOption('both');
  await page.getByRole('button',{name:'Restart capture'}).tap();
  await page.getByRole('button',{name:'Pause capture'}).waitFor();
  if(await page.evaluate(()=>!!window.AudioContext)) {
    await page.waitForFunction(()=>window.qaActiveSources.size>0 && window.qaAudio.some(ctx=>ctx.state==='running'));
  } else {
    await page.getByText('Sound is unavailable. The strip continues silently.').waitFor();
  }
}

async function run(engine) {
  const browser=await engine.launch(engine===chromium?{ignoreDefaultArgs:['--disable-back-forward-cache']}:{});
  try {
    const context=await browser.newContext({viewport:portrait,hasTouch:true,deviceScaleFactor:2,
      ...(engine===firefox?{}:{isMobile:true})});
    context.setDefaultTimeout(8000);
    await context.addInitScript(observe);
    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.bringToFront();
    await page.goto(site.url+'?night=0000VSN');
    const source=page.locator('.reading[data-id=outpost]'),margin=page.locator('details.nc-margin');
    const note=page.getByLabel('Reason for this call'),citation=margin.getByRole('checkbox');
    const title=await page.locator('#work-title').textContent();
    await source.locator(':scope > summary').tap();
    await page.getByText('Compare traces',{exact:true}).tap();
    await page.getByRole('slider',{name:'Inspect recording time'}).press('ArrowRight');
    await page.getByRole('button',{name:'Pin cursor'}).tap();
    const pin=await page.locator('.nc-rec-ref-time').textContent();
    assert.match(pin,/Pin .+ms/);
    await margin.locator('summary').tap();
    await citation.check();
    await note.tap();
    await note.fill(firstNote);
    const originalRect=await rectangle(note);
    assert.ok(originalRect.top>=0 && originalRect.bottom<=originalRect.height);
    const rotation=[];
    for(const size of [landscape,portrait,short]) {
      await page.setViewportSize(size);
      await fits(page,size);
      assert.equal(await note.evaluate(el=>el===document.activeElement),true);
      assert.equal(await note.inputValue(),firstNote);
      assert.equal(await citation.isChecked(),true);
      assert.equal(await source.evaluate(el=>el.open),true);
      assert.equal(await page.locator('.nc-rec-ref-time').textContent(),pin);
      const r=await rectangle(note);
      rotation.push({width:size.width,height:size.height,noteInView:r.top<r.height && r.bottom>0});
    }
    // The caret already has focus. Type directly so Playwright cannot reveal
    // an offscreen editor on our behalf by scrolling to a locator.
    await page.keyboard.insertText(' Retain');
    await twoFrames(page);
    const editing=await rectangle(note);
    assert.ok(editing.top<editing.height && editing.bottom>0,'Typing into an invisible margin: '+JSON.stringify(editing));
    await reachable(note);
    const position=await page.evaluate(()=>scrollY);
    await page.keyboard.insertText(' for dawn.');
    await twoFrames(page);
    assert.equal(await note.inputValue(),editedNote);
    assert.ok(Math.abs((await page.evaluate(()=>scrollY))-position)<=2,'Editing moved the desk after the note was in view');

    await beginAudio(page);
    const other=await context.newPage();
    await other.bringToFront();
    const away=await page.evaluate(()=>document.visibilityState);
    await page.bringToFront();
    if(away==='hidden') await quiet(page);
    else await page.getByRole('button',{name:'Pause capture'}).tap();
    await quiet(page);
    await beginAudio(page);
    await page.getByRole('button',{name:'Field manual',exact:true}).tap();
    const link=page.getByRole('link',{name:'Open the commissioning bench'});
    await link.waitFor();
    await quiet(page);
    await link.tap();
    await page.getByRole('heading',{name:'Commissioning bench'}).waitFor();
    await fits(page,short);
    await page.getByRole('tab',{name:'Gain stage'}).tap();
    await page.goBack();
    await page.locator('#work-title').waitFor();
    if(await page.locator('dialog[open]').count()) await page.getByRole('button',{name:'Close',exact:true}).tap();
    await beginAudio(page);
    // This listener runs after the recorder's own pagehide handler. Going
    // forward interrupts a playing desk without opening its manual first.
    await page.evaluate(()=>window.addEventListener('pagehide',()=>{
      sessionStorage.setItem('nc-qa-handheld-replay',JSON.stringify({
        playing:!!document.querySelector('.nc-replay-play[aria-label="Pause capture"]'),
        activeSources:window.qaActiveSources.size
      }));
    },{once:true}));
    await page.goForward();
    await page.getByRole('heading',{name:'Commissioning bench'}).waitFor();
    const leaving=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('nc-qa-handheld-replay')));
    assert.deepEqual(leaving,{playing:false,activeSources:0});
    await page.goBack();
    await page.locator('#work-title').waitFor();
    if(await page.locator('dialog[open]').count()) await page.getByRole('button',{name:'Close',exact:true}).tap();
    await quiet(page);
    assert.equal(await page.locator('#work-title').textContent(),title);
    assert.equal(await source.getAttribute('data-seen'),'true');
    const scratch={pin:await page.locator('.nc-rec-ref-time').textContent(),sourceOpen:await source.evaluate(el=>el.open)};
    if(!await margin.evaluate(el=>el.open)) await margin.locator('summary').tap();
    await reachable(note);
    assert.equal(await note.inputValue(),editedNote);
    assert.equal(await citation.isChecked(),true);
    await page.locator('.order').nth(1).tap();
    await reachable(page.locator('#sign'));
    await page.locator('#sign').tap();
    await page.locator('.docket .count').filter({hasText:'1 / 5 signed'}).waitFor();
    await page.getByRole('button',{name:'Review event 01'}).tap();
    assert.equal(await page.locator('.nc-margin-quote').textContent(),editedNote);
    assert.equal(await page.locator('.nc-margin-cites li').count(),1);
    assert.match(await page.locator('.signed-note').textContent(),/watchlist/i);
    assert.deepEqual(errors,[]);
    const events=await lifecycle(page);
    assert.ok(events.some(e=>e.page==='desk' && e.type==='pagehide'));
    assert.ok(events.some(e=>e.page==='desk' && e.type==='visibilitychange' && e.visibility==='hidden'));
    const audio=await page.evaluate(()=>!!window.AudioContext);
    console.log(engine.name(),JSON.stringify({rotation,away,audio,leaving,scratch,deskShows:events.filter(e=>e.page==='desk' && e.type==='pageshow').map(e=>e.persisted)}));
  } finally {await browser.close();}
}
try {
  for(const engine of [chromium,firefox,webkit].filter(e=>!process.argv[2]||e.name()===process.argv[2])) await run(engine);
} finally {await site.close();}
