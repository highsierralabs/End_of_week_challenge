// Tests for the commit rule in src/ui/kit/useValueGesture.ts, the hook behind every Knob and
// Fader: one onCommit per gesture, made even when the control unmounts or its parameter changes
// before the gesture ends, against the onCommit the gesture began with, and never twice.
// Regression tests for review findings A4 and B5 (plan T10, revision 2); the first two tests are
// the reviewers' demonstrations, kept with their assertions.
//
// Before changing it: there is no DOM here. preact/hooks is replaced by a small runtime that
// keeps hook slots across renders and runs effects (and their cleanups) the way Preact orders
// them: after a render whose dependencies changed, and all cleanups on unmount.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { MIX_PARAMS, type ParamSpec } from '../../../src/contracts';
import { REGISTRY } from '../../../src/dsp/registry';
import { createStorage, createStore, emptySong, setMix, setTrackParam, songFromFile, songToFile } from '../../../src/state';
import { type ValueGestureOptions, useValueGesture } from '../../../src/ui/kit/useValueGesture';

interface Effect {
  deps: readonly unknown[] | undefined;
  cleanup: (() => void) | void;
}

const rt = vi.hoisted(() => ({
  slots: [] as unknown[],
  effects: [] as { deps: readonly unknown[] | undefined; cleanup: (() => void) | void }[],
  queued: [] as (() => void)[],
  i: 0,
  e: 0,
}));

vi.mock('preact/hooks', async (original) => ({
  ...(await original<Record<string, unknown>>()),
  useRef: <T>(current: T) => {
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = { current };
    return rt.slots[i];
  },
  useState: <T>(initial: T) => {
    const i = rt.i++;
    if (!(i in rt.slots)) rt.slots[i] = { value: initial };
    const slot = rt.slots[i] as { value: T };
    return [slot.value, (v: T) => { slot.value = v; }];
  },
  useEffect: (fn: () => (() => void) | void, deps?: readonly unknown[]) => {
    const i = rt.e++;
    const prev = rt.effects[i] as Effect | undefined;
    const changed = !prev || !deps || !prev.deps || deps.length !== prev.deps.length || deps.some((d, k) => !Object.is(d, prev.deps![k]));
    if (!changed) return;
    rt.queued.push(() => {
      if (prev && typeof prev.cleanup === 'function') prev.cleanup();
      rt.effects[i] = { deps, cleanup: fn() };
    });
  },
}));

type Gesture = ReturnType<typeof useValueGesture>;
type H = Gesture['handlers'];

/** Render the hook as a component would, then run its effects. */
function render(opts: ValueGestureOptions): Gesture {
  rt.i = 0;
  rt.e = 0;
  const g = useValueGesture(opts);
  for (const run of rt.queued.splice(0)) run();
  return g;
}
function unmount() {
  for (const e of (rt.effects as Effect[]).splice(0).reverse()) if (typeof e.cleanup === 'function') e.cleanup();
  rt.slots.length = 0;
}

const wheelEvent = (deltaY: number) => ({ deltaY, deltaMode: 0, shiftKey: false, preventDefault() {} }) as unknown as Parameters<H['onWheel']>[0];
const keyEvent = (key: string) => ({ key, shiftKey: false, preventDefault() {} }) as unknown as Parameters<H['onKeyDown']>[0];
function pointerEl() {
  const captured = new Set<number>();
  return {
    focus() {},
    setPointerCapture: (id: number) => captured.add(id),
    releasePointerCapture: (id: number) => captured.delete(id),
    hasPointerCapture: (id: number) => captured.has(id),
  };
}
const pointer = (el: ReturnType<typeof pointerEl>, x: number, y: number, timeStamp: number) =>
  ({ button: 0, pointerId: 1, clientX: x, clientY: y, shiftKey: false, timeStamp, currentTarget: el, preventDefault() {} }) as unknown as Parameters<H['onPointerDown']>[0];

const amount: ParamSpec = { id: 'x.amount', label: 'Amount', group: 'X', min: 0, max: 1, def: 0.5, curve: 'lin' };
const other: ParamSpec = { id: 'x.other', label: 'Other', group: 'X', min: 0, max: 1, def: 0.2, curve: 'lin' };

afterEach(() => {
  unmount();
  rt.effects.length = 0;
  rt.queued.length = 0;
  vi.useRealTimers();
});

describe('review demonstrations (A4, B5)', () => {
  it('a wheel change survives leaving the mixer before the timer fires', () => {
    vi.useFakeTimers();
    const store = createStore({ storage: createStorage(), initial: emptySong() });
    const track = store.song.peek().tracks[0]!;
    const host = {
      position: () => ({ playing: false, section: 0, songTick: 0, tick: 0 }), setSong() {},
      state: 'idle', setLoop() {}, onFrame: () => () => {}, setParam: vi.fn(),
    };
    try {
      store.attachHost(host as unknown as Parameters<typeof store.attachHost>[0]);
      const gesture = render({
        spec: MIX_PARAMS.find((s) => s.id === 'mix.pan')!, value: 0, axis: 'dial', pixels: () => 120,
        onInput: (v) => store.nudgeParam(track.id, 'mix.pan', v),
        onCommit: (v) => store.edit('Pan', (s) => setMix(s, track.id, { pan: v })),
      });
      gesture.handlers.onWheel(wheelEvent(-60));
      const live = host.setParam.mock.lastCall![2];
      expect(live).toBeGreaterThan(0);
      unmount();
      vi.advanceTimersByTime(500);
      expect(store.song.peek().tracks[0]!.mix.pan).toBe(live);
    } finally {
      store.dispose();
    }
  });

  it('leaving a panel during a wheel edit preserves the audible value in the file', () => {
    vi.useFakeTimers();
    const store = createStore({ initial: emptySong('Original'), storage: createStorage() });
    try {
      const nudges = vi.spyOn(store, 'nudgeParam');
      const track = store.song.peek().tracks[1]!;
      const spec = REGISTRY.instruments.sub.params.find((s) => s.id === 'filter.cutoff')!;
      // What the instrument panel passes its knobs (InstrumentPanel's onInput and onCommit).
      const g = render({
        spec, value: spec.def, axis: 'dial', pixels: () => 100,
        onInput: (v) => store.nudgeParam(track.id, spec.id, v),
        onCommit: (v) => store.edit('Set cutoff', (s) => setTrackParam(s, track.id, spec.id, v)),
      });
      g.handlers.onWheel(wheelEvent(100));
      vi.advanceTimersByTime(100);
      unmount();
      vi.advanceTimersByTime(1000);
      const sent = nudges.mock.calls.at(-1)![2];
      const saved = songFromFile(songToFile(store.song.peek()))!.tracks[1]!.params[spec.id] ?? spec.def;
      expect(saved).toBe(sent);
    } finally {
      store.dispose();
    }
  });
});

describe('a gesture in progress at unmount', () => {
  it('a wheel gesture commits once, at unmount, and not again when its timer would have fired', () => {
    vi.useFakeTimers();
    const onInput = vi.fn();
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput, onCommit });
    g.handlers.onWheel(wheelEvent(-100));
    g.handlers.onWheel(wheelEvent(-100));
    expect(onCommit).not.toHaveBeenCalled();
    unmount();
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenLastCalledWith(onInput.mock.lastCall![0]);
    vi.advanceTimersByTime(2000);
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('a drag commits once at unmount, and a later pointer up adds nothing', () => {
    const el = pointerEl();
    const onInput = vi.fn();
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'vertical', pixels: () => 100, onInput, onCommit });
    g.handlers.onPointerDown(pointer(el, 10, 50, 0));
    g.handlers.onPointerMove(pointer(el, 10, 30, 10));
    expect(onInput).toHaveBeenLastCalledWith(0.7);
    unmount();
    expect(onCommit.mock.calls).toEqual([[0.7]]);
    g.handlers.onPointerUp(pointer(el, 10, 30, 20));
    g.handlers.onLostPointerCapture(pointer(el, 10, 30, 20));
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('a key gesture commits once at unmount, and a later key up or blur adds nothing', () => {
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit });
    g.handlers.onKeyDown(keyEvent('End'));
    unmount();
    expect(onCommit.mock.calls).toEqual([[1]]);
    g.handlers.onKeyUp();
    g.handlers.onBlur();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('commits nothing at unmount when no gesture is in progress or the value did not change', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 1, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit });
    g.handlers.onKeyDown(keyEvent('End'));
    unmount();
    expect(onCommit).not.toHaveBeenCalled();
    render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit });
    unmount();
    vi.advanceTimersByTime(1000);
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('the target a gesture began with', () => {
  it('a wheel gesture commits to the onCommit it began with, even after the props change', () => {
    vi.useFakeTimers();
    const first = vi.fn();
    const second = vi.fn();
    const opts = { spec: amount, axis: 'dial' as const, pixels: () => 200, onInput: () => undefined };
    const g = render({ ...opts, value: 0.5, onCommit: first });
    g.handlers.onWheel(wheelEvent(-200));
    // The view re-renders with a new closure (another track's) before the pause ends.
    render({ ...opts, value: 0.5, onCommit: second });
    vi.advanceTimersByTime(400);
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('a new parameter under the same control ends the gesture against the old one, once', () => {
    vi.useFakeTimers();
    const onAmount = vi.fn();
    const onOther = vi.fn();
    const inputs: number[] = [];
    const g = render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput: (v) => inputs.push(v), onCommit: onAmount });
    g.handlers.onWheel(wheelEvent(-200));
    const turned = inputs.at(-1)!;
    expect(turned).toBeGreaterThan(0.5);
    const g2 = render({ spec: other, value: 0.2, axis: 'dial', pixels: () => 200, onInput: (v) => inputs.push(v), onCommit: onOther });
    expect(onAmount.mock.calls).toEqual([[turned]]);
    vi.advanceTimersByTime(1000);
    expect(onAmount).toHaveBeenCalledTimes(1);
    expect(onOther).not.toHaveBeenCalled();
    // The next gesture starts from the new parameter's value, not the old one's.
    g2.handlers.onKeyDown(keyEvent('ArrowUp'));
    g2.handlers.onKeyUp();
    expect(inputs.at(-1)).toBeCloseTo(0.21, 12);
    expect(onOther.mock.calls).toEqual([[inputs.at(-1)]]);
  });

  it('an event that arrives before the effect has run still ends the old gesture first', () => {
    const onAmount = vi.fn();
    const onOther = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit: onAmount });
    g.handlers.onKeyDown(keyEvent('End'));
    // Render with the new parameter but hold its effects back, as a browser might between paint
    // and Preact's effect pass.
    rt.i = 0;
    rt.e = 0;
    const g2 = useValueGesture({ spec: other, value: 0.2, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit: onOther });
    g2.handlers.onKeyDown(keyEvent('Home'));
    expect(onAmount.mock.calls).toEqual([[1]]);
    for (const run of rt.queued.splice(0)) run();
    expect(onAmount).toHaveBeenCalledTimes(1);
    g2.handlers.onKeyUp();
    expect(onOther.mock.calls).toEqual([[0]]);
  });
});

describe('the commit rule is unchanged for gestures that end normally', () => {
  it('wheel: one commit after the pause, none before', () => {
    vi.useFakeTimers();
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'dial', pixels: () => 200, onInput: () => undefined, onCommit });
    g.handlers.onWheel(wheelEvent(-100));
    vi.advanceTimersByTime(200);
    g.handlers.onWheel(wheelEvent(-100));
    vi.advanceTimersByTime(349);
    expect(onCommit).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onCommit).toHaveBeenCalledTimes(1);
    unmount();
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('drag: one commit on pointer up; double tap resets as its own gesture', () => {
    const el = pointerEl();
    const onCommit = vi.fn();
    const g = render({ spec: amount, value: 0.5, axis: 'vertical', pixels: () => 100, onInput: () => undefined, onCommit });
    g.handlers.onPointerDown(pointer(el, 10, 50, 0));
    g.handlers.onPointerMove(pointer(el, 10, 40, 10));
    g.handlers.onPointerUp(pointer(el, 10, 40, 20));
    expect(onCommit.mock.calls).toEqual([[0.6]]);
    const g2 = render({ spec: amount, value: 0.6, axis: 'vertical', pixels: () => 100, onInput: () => undefined, onCommit });
    g2.handlers.onPointerDown(pointer(el, 10, 40, 1000));
    g2.handlers.onPointerUp(pointer(el, 10, 40, 1010));
    g2.handlers.onPointerDown(pointer(el, 10, 40, 1100));
    expect(onCommit.mock.calls).toEqual([[0.6], [0.5]]);
    unmount();
    expect(onCommit).toHaveBeenCalledTimes(2);
  });
});
