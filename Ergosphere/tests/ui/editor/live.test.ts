// Live values and the "pause while I edit" rule (plan T15): a derived value tells its readers
// only when its content changed, a live value does not fight a field the visitor is typing in,
// and time is stopped and given back exactly once around an edit.
//
// The one thing to know before changing anything: the "typing" test drives the kit's own
// reducer (plan T12) the way the Quantity control does, fed by this plan's derived values and
// writing through this plan's actions. It is the three working together that the check is
// about: a snapshot arriving mid-keystroke must change neither the text nor the scene.
import { signal } from '@preact/signals';
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type Readable } from '../../../src/contracts/ui';
import { unit } from '../../../src/contracts/units';
import { circularSpeed, propagateKepler } from '../../../src/physics/orbits/kepler';
import { createActions } from '../../../src/ui/editor/actions';
import { constant, createEditPause, derive, sameList, sameRecord, sameVec3 } from '../../../src/ui/editor/live';
import { bodyOf, relativeTo } from '../../../src/ui/editor/model';
import { type QuantityConfig, initQuantity, reduceQuantity, unitsFor } from '../../../src/ui/kit/quantity-core';
import { AU, hole, planet, recorder, sceneOf } from './fixtures';

describe('derive', () => {
  it('reads lazily, caches per source value, and keeps the old object while the content is the same', () => {
    const source = signal({ pos: [1, 2, 3] as Vec3, other: 0 });
    let runs = 0;
    const pos = derive(source, (s) => { runs++; return s.pos; }, sameVec3);
    expect(runs).toBe(0);
    const first = pos.value;
    expect(pos.peek()).toBe(first);
    expect(runs).toBe(1);
    source.value = { pos: [1, 2, 3], other: 1 };
    expect(pos.peek()).toBe(first); // a new array with the same numbers: the old one is kept
    source.value = { pos: [1, 2, 4], other: 1 };
    expect(pos.peek()).toEqual([1, 2, 4]);
    expect(pos.peek()).not.toBe(first);
  });

  it('tells a subscriber once at once, then only when the content changes', () => {
    const source = signal({ n: 1, noise: 0 });
    const seen: number[] = [];
    const stop = derive(source, (s) => s.n).subscribe((n) => seen.push(n));
    expect(seen).toEqual([1]);
    for (let i = 1; i <= 60; i++) source.value = { n: 1, noise: i }; // sixty frames, nothing moved
    expect(seen).toEqual([1]);
    source.value = { n: 2, noise: 0 };
    expect(seen).toEqual([1, 2]);
    stop();
    source.value = { n: 3, noise: 0 };
    expect(seen).toEqual([1, 2]);
  });

  it('works on a plain Readable that is not a signal, and on another derived value', () => {
    let value = 5;
    const listeners = new Set<(v: number) => void>();
    const plain: Readable<number> = {
      get value() { return value; },
      peek: () => value,
      subscribe(fn) { listeners.add(fn); fn(value); return () => { listeners.delete(fn); }; },
    };
    const doubled = derive(plain, (v) => v * 2);
    const parity = derive(doubled, (v) => (v % 4 === 0 ? 'even' : 'odd'));
    const seen: string[] = [];
    parity.subscribe((p) => seen.push(p));
    for (const next of [7, 9, 10, 12, 11]) { value = next; for (const fn of listeners) fn(next); }
    expect(seen).toEqual(['odd', 'even', 'odd']);
    expect(constant(4).peek()).toBe(4);
  });

  it('compares lists and records by content', () => {
    const items = sameList<{ id: string; mass: number }>(sameRecord);
    expect(items([{ id: 'a', mass: 1 }], [{ id: 'a', mass: 1 }])).toBe(true);
    expect(items([{ id: 'a', mass: 1 }], [{ id: 'a', mass: 2 }])).toBe(false);
    expect(items([{ id: 'a', mass: 1 }], [])).toBe(false);
    expect(sameRecord({ chi: [0, 0, 1], disk: { mdot: 1 } }, { chi: [0, 0, 1], disk: { mdot: 1 } })).toBe(true);
    expect(sameRecord({ chi: [0, 0, 1], disk: { mdot: 1 } }, { chi: [0, 0, 1], disk: { mdot: 2 } })).toBe(false);
    expect(sameRecord({ disk: null }, { disk: { mdot: 1 } } as { disk: object | null })).toBe(false);
    expect(sameRecord(null, null)).toBe(true);
    expect(sameRecord({ a: 1 }, null)).toBe(false);
    expect(sameRecord({ a: Number.NaN }, { a: Number.NaN })).toBe(true);
  });
});

describe('a live value does not fight a field the visitor is typing in', () => {
  it('snapshots arriving mid-typing change neither the text nor the scene; Enter sends one edit', () => {
    const mu = 1e6;
    const app = recorder(hole('h', mu), planet('p', [300 * AU, 0, 0], [0, circularSpeed(300 * AU, mu), 0]));
    const actions = createActions(app);
    const x: Readable<number> = derive(app.snapshot, (s) => {
      const p = bodyOf(s, 'p');
      return p ? relativeTo(p, bodyOf(s, 'h')).pos[0] : 0;
    });
    const config: QuantityConfig = { units: unitsFor('length') };
    // What the Quantity control does with its value: sync on every change of the live value.
    let state = initQuantity(x.peek(), 'au', config);
    const stop = x.subscribe((sim) => { state = reduceQuantity(state, { type: 'sync', sim }, config); });
    expect(state.text).toBe('300');

    state = reduceQuantity(state, { type: 'focus' }, config);
    state = reduceQuantity(state, { type: 'input', text: '25' }, config);

    // Time runs under the field: the planet moves on, frame after frame.
    for (let frame = 0; frame < 120; frame++) {
      const p = app.body('p');
      const next = propagateKepler(p.pos, p.vel, mu, 2e10);
      app.setScene(sceneOf(...app.scene().bodies.map((b) => (b.id === 'p' ? { ...b, pos: next.pos, vel: next.vel } : b))));
      expect(state.text).toBe('25');
      expect(state.dirty).toBe(true);
    }
    expect(Math.abs(x.peek() - 300 * AU)).toBeGreaterThan(AU); // the value did move
    expect(app.calls).toHaveLength(0);

    // Enter: the typed text becomes the value, and the control tells its owner once.
    const before = state.sim;
    state = reduceQuantity(state, { type: 'commit' }, config);
    expect(state.sim).toBe(25 * unit('au').sim);
    expect(state.sim).not.toBe(before);
    const live = bodyOf(app.snapshot.peek(), 'p')!;
    actions.setPosition('p', [state.sim, live.pos[1], live.pos[2]], 'h');
    expect(app.calls).toHaveLength(1);
    expect(app.body('p').pos[0]).toBe(25 * unit('au').sim);
    // The other two coordinates are where the planet had got to, not where it started.
    expect(app.body('p').pos[1]).toBe(live.pos[1]);
    stop();
  });
});

describe('pause while I edit', () => {
  function setup(enabled = true) {
    let paused = false;
    const calls: boolean[] = [];
    const timers: (() => void)[] = [];
    let on = enabled;
    const pause = createEditPause({
      enabled: () => on,
      isPaused: () => paused,
      setPaused: (p) => { paused = p; calls.push(p); },
      setTimer: (fn) => { timers.push(fn); return fn; },
      clearTimer: (handle) => { const i = timers.indexOf(handle as () => void); if (i >= 0) timers.splice(i, 1); },
    });
    return {
      pause,
      calls,
      isPaused: () => paused,
      setPaused: (p: boolean) => { paused = p; },
      setEnabled: (v: boolean) => { on = v; },
      /** Let the pending timer run, as the delay passing would. */
      elapse: () => { for (const fn of timers.splice(0)) fn(); },
    };
  }

  it('stops time on entering a field and gives it back a moment after leaving', () => {
    const t = setup();
    t.pause.editing(true);
    expect(t.calls).toEqual([true]);
    t.pause.editing(false);
    expect(t.calls).toEqual([true]); // not yet: the visitor may be on the way to the next field
    t.elapse();
    expect(t.calls).toEqual([true, false]);
    expect(t.isPaused()).toBe(false);
  });

  it('moving from field to field stops and starts time once, not once per field', () => {
    const t = setup();
    t.pause.editing(true);
    for (let i = 0; i < 5; i++) {
      t.pause.editing(false); // blur
      t.pause.editing(true); // focus of the next
    }
    t.elapse();
    expect(t.calls).toEqual([true]);
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([true, false]);
  });

  it('leaves time alone when the visitor had already paused it', () => {
    const t = setup();
    t.setPaused(true);
    t.pause.editing(true);
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([]);
    expect(t.isPaused()).toBe(true);
  });

  it('does nothing when the preference is off, and gives time back at once when it is switched off mid-edit', () => {
    const off = setup(false);
    off.pause.editing(true);
    off.pause.editing(false);
    off.elapse();
    expect(off.calls).toEqual([]);

    const t = setup();
    t.pause.editing(true);
    t.setEnabled(false);
    t.pause.release();
    expect(t.calls).toEqual([true, false]);
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([true, false]);
  });

  it('does not restart time the visitor restarted themselves, and gives it back when the panel closes mid-edit', () => {
    const t = setup();
    t.pause.editing(true);
    t.setPaused(false); // the visitor pressed play while in the field
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([true]);

    const closed = setup();
    closed.pause.editing(true);
    closed.pause.dispose();
    expect(closed.calls).toEqual([true, false]);
  });

  it('a slider drag inside a focused field counts once', () => {
    const t = setup();
    t.pause.editing(true); // focus
    t.pause.editing(true); // a drag begins in another control
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([true]); // still in the field
    t.pause.editing(false);
    t.elapse();
    expect(t.calls).toEqual([true, false]);
  });
});
