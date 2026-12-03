// A paced production soak using real browser time. Its five-minute schedule
// verifies continuity; it does not measure a human visitor's reading speed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const local = await serve();
let browser;
const errors = [];
try {
  browser = await chromium.launch();
  const page = await browser.newPage({viewport:{width:1240,height:820}});
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', res => { if (res.status() >= 400) errors.push(res.status() + ' ' + res.url()); });

  // Mirror the app's master into a MediaStream with an independent, running
  // receiver. The meter keeps receiving frames when the player is switched off.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect;
    let receiver, tap, analyser, data;
    const samples = [];
    let frames = 0;
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (...args) {
      if (this.canvas.id === 'land') frames++;
      return drawImage.apply(this, args);
    };
    AudioNode.prototype.connect = function (...args) {
      if (args[0] instanceof AudioDestinationNode && this.context !== receiver) {
        if (!receiver) {
          receiver = new AudioContext();
          tap = this.context.createMediaStreamDestination();
          analyser = receiver.createAnalyser();
          analyser.fftSize = 8192;
          data = new Float32Array(analyser.fftSize);
          const input = receiver.createMediaStreamSource(tap.stream);
          const silent = receiver.createGain(); silent.gain.value = 0;
          connect.call(input, analyser); connect.call(analyser, silent);
          connect.call(silent, receiver.destination);
          void receiver.resume();
          setInterval(() => {
            if (receiver.state !== 'running') return;
            analyser.getFloatTimeDomainData(data);
            let peak = 0;
            for (const value of data) peak = Math.max(peak, Math.abs(value));
            samples.push({time:performance.now(), peak});
          }, 65);
        }
        connect.call(this, tap);
      }
      return connect.apply(this, args);
    };
    window.walkTelemetry = () => ({samples, frames, receiverState:receiver?.state});
  });

  const start = performance.now();
  function elapsed() { return (performance.now() - start) / 1000; }
  async function at(seconds) {
    const remaining = seconds * 1000 - (performance.now() - start);
    if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining));
  }
  function stage(label) { console.log(elapsed().toFixed(1) + ' s · ' + label); }
  const click = name => page.getByRole('button', {name, exact:true}).click();
  const clock = () => page.evaluate(() => performance.now());
  async function note(name, openAt, closeAt) {
    await at(openAt); await click('Examine ' + name.toLowerCase());
    await page.getByRole('dialog', {name}).waitFor();
    await at(closeAt); await click('Back to the view');
  }
  async function rub(until) {
    await click('Take a rubbing');
    const canvas = page.locator('#wax');
    const box = await canvas.boundingBox();
    assert.ok(box, 'wax paper is visible');
    let partial = false;
    for (let row = 0; row < 16; row++) {
      const y = box.y + box.height * (.07 + row * .056);
      const a = row % 2 ? .92 : .08, b = 1 - a;
      await page.mouse.move(box.x + box.width * a, y);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * b, y, {steps:19});
      await page.mouse.up();
      const coverage = await page.locator('#wax-dialog progress').evaluate(el => el.value);
      if (coverage > 0 && coverage < 1) partial = true;
      if (coverage === 1) break;
      await page.waitForTimeout(180);
    }
    assert.ok(partial, 'actual strokes produced partial coverage');
    await page.getByRole('button', {name:'Lift the paper'}).waitFor();
    await at(until); await click('Lift the paper');
    assert.equal(await page.locator('body').getAttribute('data-phase'),'found');
  }

  await page.goto(local.url);
  await at(6); await click('Walk with sound');
  await page.waitForFunction(() => window.walkTelemetry().samples.some(s => s.peak > .005));
  stage('The score is audible on the master tap');
  await note('Mooring ring',18,30); await note('Stone joint',34,44);
  await at(48); await rub(62); stage('First sheet lifted by hand');
  await at(68); await click('Follow the road');
  await at(79); await click('Orchard stair');
  await note('Garden wall',88,99); await note('Last step',103,113);
  await at(117); await rub(133);
  await at(139); await click('Walk to the school');
  await at(146); await page.locator('#sound').click();
  await page.waitForFunction(() => document.getElementById('sound').getAttribute('aria-pressed') === 'false');
  const muteStart = await clock();
  await at(154); const muteEnd = await clock();
  const mute = await page.evaluate(([a,b]) => window.walkTelemetry().samples.filter(s => s.time > a + 800 && s.time < b), [muteStart,muteEnd]);
  assert.ok(mute.length >= 15, 'independent receiver sampled the muted interval');
  assert.ok(mute.every(s => s.peak < .0001), 'muted interval remains silent');
  await page.locator('#sound').click();
  await page.waitForFunction(t => window.walkTelemetry().samples.some(s => s.time > t && s.peak > .005), muteEnd);
  stage('Mute and resume verified on the independent audio receiver');
  await note('Height marks',163,175); await note('Empty sill',180,192);
  await at(196); await rub(210);
  await at(216); await click('Open fieldbook, 3 impressions');
  assert.equal(await page.locator('#book-dialog .sheet').count(),3);
  await at(226); await click('Close fieldbook');
  await at(232); await click('Return to the village');
  await at(241); await click('Hold up the rubbing');
  const slider = page.locator('#register');
  await slider.focus(); await slider.press('Home');
  for (let n = 0; n < 100 && await slider.getAttribute('aria-valuetext') !== 'The two marks match'; n++) {
    await slider.press('ArrowRight'); await page.waitForTimeout(45);
  }
  assert.equal(await slider.getAttribute('aria-valuetext'),'The two marks match');
  await at(255); await click('Lower the sheet');
  await page.getByRole('heading', {name:'The pear is still in season'}).waitFor();
  const endingStart = await clock(); stage('The two marks match and the coda begins');
  await at(284);
  const result = await page.evaluate(t => {
    const {samples,frames,receiverState} = window.walkTelemetry();
    const peaks = samples.map(s => s.peak);
    const max = list => list.reduce((peak,s) => Math.max(peak,s.peak),0);
    return { frames, receiverState, samples:peaks.length, peak:Math.max(...peaks),
      codaPeak:max(samples.filter(s => s.time > t + 900 && s.time < t + 12000)),
      tailPeak:max(samples.filter(s => s.time > t + 23000)),
      tailSamples:samples.filter(s => s.time > t + 23000).length };
  }, endingStart);
  assert.equal(result.receiverState,'running');
  assert.ok(result.peak > .015 && result.peak < .99, 'sampled score peak within bounds');
  assert.ok(result.codaPeak > .005 && result.tailSamples >= 15 && result.tailPeak < .0001, 'finite coda releases to silence');
  assert.ok(result.frames > 200, 'the landscape painted throughout the visit');
  await click('View your fieldbook');
  assert.equal(await page.locator('#book-dialog .sheet').count(),3);
  await at(298); await click('Close fieldbook'); await page.reload();
  await page.getByRole('heading',{name:'The pear is still in season'}).waitFor();
  await click('View your fieldbook');
  assert.equal(await page.locator('#book-dialog .sheet').count(),3);
  assert.deepEqual(errors,[]);
  await at(300);
  console.log(JSON.stringify({seconds:+elapsed().toFixed(2), ...result, mutedSamples:mute.length, errors}, null, 2));
} finally { await browser?.close(); await local.close(); }
