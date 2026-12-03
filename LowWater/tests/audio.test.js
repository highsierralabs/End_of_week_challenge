import test from 'node:test';
import assert from 'node:assert/strict';
import { createScore } from '../src/audio.js';

function rig(t) {
  const contexts = [], timers = new Set(), page = new EventTarget();
  page.hidden = false;
  function install(key, value) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  function parameter() {
    return {
      value: 0, events: [],
      setValueAtTime(v, at) { this.events.push([v, at]); },
      exponentialRampToValueAtTime(v, at) { assert.ok(v > 0); this.events.push([v, at]); },
      setTargetAtTime(v, at) { this.events.push([v, at]); }
    };
  }
  class Context {
    sampleRate = 1600;
    currentTime = 0;
    state = 'suspended';
    destination = {};
    nodes = [];
    waves = [];
    constructor() { contexts.push(this); }
    node(kind) {
      const node = {
        kind, frequency: parameter(), gain: parameter(), Q: parameter(), targets: new Set(),
        connect(target) { this.targets.add(target); return target; },
        disconnect() { this.targets.clear(); },
        start(at) { this.started = at; },
        stop(at) { this.stopped = at; },
        setPeriodicWave(wave) { this.wave = wave; }
      };
      this.nodes.push(node);
      return node;
    }
    createGain() { return this.node('gain'); }
    createOscillator() { return this.node('tone'); }
    createBiquadFilter() { return this.node('filter'); }
    createBufferSource() { return this.node('grain'); }
    createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
    createPeriodicWave(real, imag) {
      const wave = { real, imag };
      this.waves.push(wave);
      return wave;
    }
    async resume() { this.state = 'running'; }
    async suspend() { this.state = 'suspended'; }
    async close() { this.state = 'closed'; }
  }
  install('AudioContext', Context);
  install('document', page);
  install('setInterval', fn => { timers.add(fn); return fn; });
  install('clearInterval', fn => timers.delete(fn));
  async function visibility(hidden) {
    page.hidden = hidden;
    page.dispatchEvent(new Event('visibilitychange'));
    await Promise.resolve();
  }
  function tick(seconds) {
    const ctx = contexts[0], end = ctx.currentTime + seconds;
    while (ctx.currentTime < end) {
      ctx.currentTime += 0.1;
      for (const fn of timers) fn();
    }
  }
  return { contexts, timers, page, visibility, tick, Context };
}

test('no output until enabled, immediate disconnection on mute, fresh graph after unmute', async t => {
  const { contexts, timers } = rig(t);
  const score = createScore();
  score.setScene({ phase:'rubbing', stop:'orchard', route:'orchard' });
  score.cue('wax');
  assert.equal(contexts.length, 0);
  assert.equal(await score.enable(), true);
  const [ctx] = contexts;
  const output = () => ctx.nodes.filter(n => n.targets.has(ctx.destination));
  const [oldMaster] = output();
  assert.equal(output().length, 1);
  assert.ok(ctx.nodes.some(n => n.kind === 'tone' && n.started >= 0));
  assert.equal(await score.enable(), true);
  assert.equal(timers.size, 1);
  score.disable();
  assert.equal(oldMaster.targets.size, 0);
  assert.equal(ctx.state, 'suspended');
  assert.equal(timers.size, 0);
  assert.equal(await score.enable(), true);
  assert.equal(oldMaster.targets.size, 0);
  assert.equal(output().length, 1);
  score.destroy();
  assert.equal(output().length, 0);
  assert.equal(ctx.state, 'closed');
  assert.equal(await score.enable(), false);
});

test('visibility follows user preference, including mute while hidden', async t => {
  const { contexts, visibility, timers } = rig(t);
  const score = createScore();
  await visibility(true);
  await visibility(false);
  assert.equal(contexts.length, 0);
  await score.enable();
  const [ctx] = contexts;
  await visibility(true);
  const count = ctx.nodes.length;
  score.cue('impression');
  assert.equal(ctx.nodes.length, count);
  assert.equal(timers.size, 0);
  await visibility(false);
  assert.equal(timers.size, 1);
  await visibility(true);
  score.disable();
  await visibility(false);
  assert.equal(timers.size, 0);
  assert.equal(ctx.state, 'suspended');
  score.destroy();
});

test('an in-flight activation cannot undo a later mute', async t => {
  const { contexts, timers, Context } = rig(t);
  let finish;
  Context.prototype.resume = function () {
    return new Promise(resolve => { finish = () => { this.state = 'running'; resolve(); }; });
  };
  const score = createScore();
  const pending = score.enable();
  score.disable();
  finish();
  assert.equal(await pending, false);
  assert.equal(contexts[0].nodes.some(n => n.targets.has(contexts[0].destination)), false);
  assert.equal(timers.size, 0);
  score.destroy();
});

test('tactile cues use distinct gestures and repeated wax strokes are throttled', async t => {
  const { contexts } = rig(t);
  const score = createScore();
  await score.enable();
  const [ctx] = contexts;
  const sources = name => {
    const at = ctx.nodes.length;
    score.cue(name);
    return ctx.nodes.slice(at).filter(n => ['tone', 'grain'].includes(n.kind)).map(n => [n.kind, n.stopped - n.started]);
  };
  const wax = sources('wax');
  assert.equal(wax.length, 1);
  assert.equal(wax[0][0], 'grain');
  assert.deepEqual(sources('wax'), []);
  const page = sources('page');
  assert.ok(page[0][1] > 2 * wax[0][1]);
  assert.deepEqual(sources('fork').map(n => n[0]), ['tone', 'tone']);
  assert.deepEqual(sources('impression').map(n => n[0]), ['grain', 'tone']);
  assert.deepEqual(sources('home').map(n => n[0]), ['grain']);
  assert.deepEqual(sources('unknown'), []);
  score.destroy();
});

test('the two finite codas begin with the opening call and reach different final pitches', async t => {
  const { contexts, timers, tick } = rig(t);
  const score = createScore();
  await score.enable();
  const [ctx] = contexts;
  const plucks = start => ctx.nodes.slice(start)
    .filter(n => n.kind === 'tone' && n.wave === ctx.waves[0])
    .map(n => Math.round(69 + 12 * Math.log2(n.frequency.events[1][0] / 440)));
  tick(2);
  const opening = plucks(0).slice(0, 3);
  assert.deepEqual(opening, [62,69,67]);
  const endings = [];
  for (const route of ['orchard','slipway']) {
    const before = ctx.nodes.length;
    score.setScene({phase:'ending',stop:'school',route});
    tick(25);
    const pitches = plucks(before);
    assert.deepEqual(pitches.slice(0,3), opening);
    endings.push(pitches.at(-1));
    assert.equal(timers.size, 0);
  }
  assert.deepEqual(endings, [62,50]);
  score.destroy();
});
