import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { SCENES } from '../src/contracts.js';
import { paintLandscape } from '../src/landscape.js';

class Recorder {
  constructor() {
    this.calls = [];
    this.canvas = { ownerDocument: { createElement: () => {
      const ink = new Recorder();
      return { getContext: () => ink, ink };
    } } };
    // Reject non-finite coordinates; keep style assignments for colour coverage.
    return new Proxy(this, {
      get(object, key) {
        if (key in object) return object[key];
        return (...args) => {
          for (const value of args) {
            if (typeof value === 'number') assert.ok(Number.isFinite(value));
          }
          object.calls.push([key, ...args]);
        };
      },
      set(object, key, value) {
        object[key] = value;
        if (typeof value === 'string') object.calls.push([key,value]);
        return true;
      }
    });
  }
  getTransform() { return { a: 1 }; }
  createLinearGradient() { return { addColorStop() {} }; }
  drawImage(image) { this.image = image; }
  fingerprint() { return createHash('sha256').update(JSON.stringify(this.calls)).digest('hex'); }
}

test('all seven field plates produce distinct, deterministic wide and portrait reliefs', () => {
  for (const [width, height] of [[1120, 470], [320, 510]]) {
    const distinct = new Set();
    for (const scene of SCENES) {
      const ctx = new Recorder();
      const view = { scene, time: 0, tide: .5, reducedMotion: true };
      paintLandscape(ctx, width, height, view);
      const base = ctx.image.ink.fingerprint();
      assert.ok(ctx.image.ink.calls.length < 125000);
      assert.ok(!distinct.has(base), scene);
      distinct.add(base);
      const overlay = ctx.fingerprint(), cached = ctx.image;
      ctx.calls.length = 0;
      paintLandscape(ctx, width, height, {...view, time: 97});
      assert.equal(ctx.image, cached);
      assert.equal(ctx.fingerprint(), overlay, 'reduced motion freezes the overlay');
      const fresh = new Recorder();
      paintLandscape(fresh, width, height, view);
      assert.equal(fresh.image.ink.fingerprint(), base);
    }
  }
});

test('motion animates the overlay without repainting the underlying relief', () => {
  const ctx = new Recorder();
  const view = {scene:'cover',time:0,tide:.2,reducedMotion:false};
  paintLandscape(ctx,900,480,view);
  const before=ctx.fingerprint(), first=ctx.image;
  ctx.calls.length=0;
  paintLandscape(ctx,900,480,{...view,time:3});
  assert.equal(ctx.image,first);
  assert.notEqual(ctx.fingerprint(),before);
  paintLandscape(ctx,900,480,{...view,tide:.9});
  assert.notEqual(ctx.image,first);
});

test('zero-sized surfaces draw nothing', () => {
  const ctx=new Recorder();
  paintLandscape(ctx,0,100,{scene:'cover'});
  assert.equal(ctx.calls.length,0);
});
