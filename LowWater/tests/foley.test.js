import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldSounds, playObservation } from '../src/foley.js';
import { plates } from '../src/story.js';

test('each observation has one distinct short sound for its actual object', () => {
  const fingerprints = new Set();
  let count = 0;
  for (const [stop, variations] of Object.entries(fieldSounds)) {
    assert.deepEqual(variations.map(sound => sound.subject), plates[stop].details.map(d => d[0]));
    for (const sound of variations) {
      count++;
      fingerprints.add(JSON.stringify(sound.layers));
      for (const layer of sound.layers) {
        assert.ok(layer.at >= 0 && layer.at + layer.seconds <= 1.3);
        assert.ok(layer.attack > 0 && layer.attack < layer.seconds);
        assert.ok(layer.level > 0 && layer.level < 1);
        assert.ok(layer.from > 0 && layer.to > 0);
      }
    }
  }
  assert.equal(count, 8);
  assert.equal(fingerprints.size, count);
});

function fixture() {
  const nodes = [];
  function param() {
    return { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {}, setTargetAtTime() {} };
  }
  function node(type) {
    const n = {
      type, gain: param(), frequency: param(), Q: param(), stops: [], disconnected: false,
      connect() {}, disconnect() { this.disconnected = true; },
      start(at) { this.started = at; }, stop(at) { this.stops.push(at); }
    };
    nodes.push(n);
    return n;
  }
  const ctx = {
    currentTime: 8,
    createGain: () => node('gain'), createBiquadFilter: () => node('filter'),
    createBufferSource: () => node('noise'), createOscillator: () => node('sine')
  };
  return {ctx, nodes};
}

test('scheduled future layers stop on close, with one short release and complete cleanup', () => {
  const {ctx, nodes} = fixture();
  const stop = playObservation(ctx, {}, {}, 'slipway', 1);
  const sources = nodes.filter(n => n.type === 'noise' || n.type === 'sine');
  assert.ok(sources.some(n => n.started > ctx.currentTime + .5));
  ctx.currentTime += .02;
  stop(); stop();
  for (const n of sources) {
    assert.equal(n.stops.length, 2);
    assert.equal(n.stops[1], ctx.currentTime + .018);
    n.onended();
  }
  assert.ok(nodes.every(n => n.disconnected));
});

test('an unknown object never allocates an audio node', () => {
  const {ctx, nodes} = fixture();
  for (const [stop, index] of [['not-here',0], ['quay',-1], ['quay',2], ['quay',.5], ['constructor',0]]) {
    assert.equal(playObservation(ctx, {}, {}, stop, index), null);
  }
  assert.equal(nodes.length, 0);
});
