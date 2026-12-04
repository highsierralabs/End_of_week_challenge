import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {serve} from '../serve.mjs';
import {makeNight} from '../../src/cases.js';
import {SAVE_KEY} from '../../src/core.js';
import {amplitudeAt} from '../../src/recorder.js';
import {pitches,voiceLevel} from '../../src/listen/signal.js';

const site=await serve(),browser=await chromium.launch();
const url=site.url+'?night=000001I',slip=makeNight(54)[0];
const ms=(v,max)=>v/max*slip.durationMs;
const read=async cursor=>Number(await cursor.getAttribute('aria-valuenow'));
function controls(root) {
  return {cursor:root.getByRole('slider',{name:'Inspect recording time'}),interval:root.locator('.nc-replay-interval'),
    status:root.locator('.nc-replay-status'),speed:root.getByLabel('Replay speed'),sound:root.getByLabel('Replay sound'),
    play:root.locator('.nc-replay-play'),restart:root.getByRole('button',{name:'Restart capture'}),
    pin:root.locator('.nc-rec-set-pin'),clear:root.getByRole('button',{name:'Clear pin'}),
    compare:root.locator('.nc-rec-compare > summary')};
}
async function complete(c,step) {
  await c.status.filter({hasText:'Interval complete'}).waitFor();
  assert.equal(await read(c.cursor),step);
  assert.notEqual(await c.play.getAttribute('aria-label'),'Pause interval');
}

// Insert an analyser after the real channel gains and log the PCM and
// deadlines handed to each native source. The normal destination still runs.
function observeAudio() {
  window.qaAudio=[];window.qaStarts=[];
  const Native=window.AudioContext;
  window.AudioContext=class extends Native {
    constructor() {
      super();const analyser=this.createAnalyser();analyser.fftSize=2048;
      analyser.connect(this.destination);
      window.qaAudio.push({ctx:this,analyser});
      const gain=this.createGain.bind(this);
      this.createGain=()=>{const node=gain(),connect=node.connect.bind(node);node.connect=(dest,...args)=>
        connect(dest===this.destination?analyser:dest,...args);return node;};
      const source=this.createBufferSource.bind(this);
      this.createBufferSource=()=>{
        const node=source(),start=node.start.bind(node);
        node.start=(...args)=>{
          const b=node.buffer;
          const at=[0,Math.floor(b.length*.23),Math.floor(b.length*.55),b.length-1];
          window.qaStarts.push({args,sr:b.sampleRate,length:b.length,at,channels:[0,1].map(i=>at.map(j=>b.getChannelData(i)[j]))});
          return start(...args);
        };
        return node;
      };
    }
  };
}

async function production() {
  const context=await browser.newContext({viewport:{width:320,height:700},isMobile:true,hasTouch:true,reducedMotion:'reduce'});
  await context.addInitScript(observeAudio);
  const page=await context.newPage(),errors=[];
  page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(url);
    const desk=page.locator('#recorder'),c=controls(desk);
    assert.ok(await c.interval.isHidden());
    await page.locator('.nc-margin > summary').tap();
    const note='Check the separation of the first two returns.';
    await page.getByRole('textbox',{name:'Reason for this call'}).fill(note);
    await page.waitForFunction(({key,note})=>JSON.parse(localStorage.getItem(key))?.margins?.[0]?.note===note,{key:SAVE_KEY,note});
    const saved=await page.evaluate(key=>localStorage.getItem(key),SAVE_KEY);
    await c.compare.tap();
    const max=Number(await c.cursor.getAttribute('aria-valuemax'));
    await c.cursor.press('Home');
    await c.cursor.press('PageUp');
    await c.cursor.press('PageUp');
    await c.cursor.press('PageUp');
    const high=await read(c.cursor);
    await c.pin.press('Enter');
    assert.ok(await c.interval.isHidden());
    await c.cursor.press('Home');
    await desk.getByRole('button',{name:'Zoom 4 times'}).tap();
    assert.match(await desk.locator('.nc-rec-ref-time').textContent(),/after window/);
    await c.speed.selectOption('.25');
    await c.interval.tap();
    await c.play.getByText('Pause').waitFor();
    await c.play.press('Enter');
    const held=await read(c.cursor);
    assert.ok(held<high);
    await c.play.press('Enter');
    await c.speed.selectOption('1');
    await complete(c,high);
    assert.ok(await c.interval.isVisible()); // Replay the original reverse interval from its low end.
    const pin=await desk.locator('.nc-rec-ref-time').textContent();
    assert.doesNotMatch(pin,/after window/);
    await c.cursor.evaluate(el=>{
      window.qaSteps=[];
      window.qaWatch=new MutationObserver(()=>window.qaSteps.push(Number(el.getAttribute('aria-valuenow'))));
      window.qaWatch.observe(el,{attributes:true,attributeFilter:['aria-valuenow']});
    });
    await c.interval.press('Enter');
    assert.ok(await read(c.cursor)<high);
    await complete(c,high);
    const steps=await page.evaluate(()=>{window.qaWatch.disconnect();return window.qaSteps;});
    assert.ok(steps.length>=2 && steps.length<=Math.ceil(ms(high,max)/250)+2);
    assert.equal(steps[0],0);assert.equal(steps.at(-1),high);
    assert.deepEqual(steps,[...steps].sort((a,b)=>a-b));
    assert.equal(await page.evaluate(()=>window.qaAudio.length),0);
    await c.cursor.press('ArrowRight');
    const end=await read(c.cursor);
    assert.equal(end,high+1);
    await c.sound.selectOption('b');
    await c.interval.press('Enter');
    await complete(c,end);
    const first=await page.evaluate(()=>window.qaStarts[0]);
    function verifyPCM(run,lo,hi,rate) {
      const start=ms(lo,max),stop=ms(hi,max);
      assert.equal(run.args[1],0);
      assert.ok(Math.abs(run.args[2]-(stop-start)/(1000*rate))<1e-9);
      assert.equal(run.length,Math.round(run.args[2]*run.sr));
      const fade=Math.min(Math.round(.004*run.sr),Math.floor(run.length/2));
      for(const [lane,channel] of slip.channels.entries()) for(const [j,frame] of run.at.entries()) {
        const fraction=(start+frame/(run.length-1)*(stop-start))/slip.durationMs;
        const taper=Math.min(1,frame/fade,(run.length-1-frame)/fade);
        const value=voiceLevel*amplitudeAt(channel.samples,fraction)*taper*Math.sin(2*Math.PI*pitches[lane]*frame/run.sr);
        assert.ok(Math.abs(run.channels[lane][j]-value)<1e-6);
      }
    }
    verifyPCM(first,high,end,1);
    await desk.getByRole('button',{name:'Zoom 1 times'}).tap();
    await c.cursor.press('PageUp');await c.cursor.press('PageUp');
    const later=await read(c.cursor);
    await c.speed.selectOption('.25');
    await c.interval.tap();
    await page.waitForFunction(()=>{
      const a=window.qaAudio.at(-1).analyser,db=new Float32Array(a.frequencyBinCount);a.getFloatFrequencyData(db);
      const hz=a.context.sampleRate/a.fftSize,near=f=>Math.max(...db.slice(Math.round(f/hz)-1,Math.round(f/hz)+2));
      return near(550)>-68 && near(550)>near(330)+12;
    });
    verifyPCM(await page.evaluate(()=>window.qaStarts.at(-1)),high,later,.25);
    await c.sound.selectOption('a');
    await page.waitForFunction(()=>{
      const a=window.qaAudio.at(-1).analyser,db=new Float32Array(a.frequencyBinCount);a.getFloatFrequencyData(db);
      const hz=a.context.sampleRate/a.fftSize,near=f=>Math.max(...db.slice(Math.round(f/hz)-1,Math.round(f/hz)+2));
      return near(330)>-68 && near(330)>near(550)+6;
    });
    await c.speed.selectOption('1');
    await complete(c,later);
    const written=await page.evaluate(key=>localStorage.getItem(key),SAVE_KEY);
    assert.equal(written,saved);
    assert.equal(await desk.locator('.nc-rec-ref-time').textContent(),pin);
    // Switching explicitly to full capture discards the prior range limit.
    await c.sound.selectOption('silent');
    await c.interval.tap();await c.restart.tap();
    await c.status.getByText('Capture complete.',{exact:true}).waitFor();
    assert.equal(await read(c.cursor),max);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await c.interval.tap();
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide')));
    assert.equal(await c.play.getAttribute('aria-label'),'Resume interval');
    await c.clear.click();
    assert.ok(await c.interval.isHidden());
    // A signed review owns a separate graph. Closing it releases that graph.
    await page.locator('.order').first().tap();await page.locator('#sign').tap();
    await page.getByRole('button',{name:'Review event 01'}).tap();
    const dialog=page.getByRole('dialog'),r=controls(dialog.locator('#review-recorder'));
    assert.equal(await dialog.locator('.nc-margin-quote').textContent(),note);
    await r.compare.tap();await r.cursor.press('Home');await r.pin.tap();await r.cursor.press('End');
    await r.sound.selectOption('both');await r.speed.selectOption('.25');await r.interval.tap();
    await page.waitForFunction(()=>window.qaAudio.at(-1).ctx.state==='running');
    await dialog.getByRole('button',{name:'Close',exact:true}).tap();
    await page.waitForFunction(()=>window.qaAudio.every(r=>r.ctx.state==='closed'));
    assert.equal(await page.locator('#recorder .nc-rec-playing').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS silent reverse interval, fixed pin, exact one-step PCM, quarter-speed A/B graph switching, native end cursors, replay/resume, zoom/pan, full-capture reset, hidden-page pause, sealed review cleanup and unchanged signed note at 320 px.');
  } finally {await context.close();}
}

async function unavailable(mode) {
  const page=await browser.newPage();
  try {
    await page.addInitScript(mode=>{
      window.qaCloses=0;
      window.AudioContext=mode==='absent'?undefined:class {
        state='suspended';
        resume(){return new Promise(()=>{});}
        async close(){this.state='closed';window.qaCloses++;}
      };
    },mode);
    await page.goto(url);
    const c=controls(page.locator('#recorder'));
    await c.compare.click();await c.cursor.press('Home');await c.pin.click();await c.cursor.press('PageUp');
    const end=await read(c.cursor);
    await c.sound.selectOption('both');await c.interval.click();
    await complete(c,end);
    assert.equal(await c.sound.inputValue(),'silent');
    if(mode==='blocked') assert.equal(await page.evaluate(()=>window.qaCloses),1);
  } finally {await page.close();}
}
try {await production();for(const mode of ['absent','blocked']) await unavailable(mode);console.log('PASS absent and suspended Web Audio finish the exact interval silently.');}
finally {await browser.close();await site.close();}
