// Regression tests for review B's findings on the panels (plan T16, revision 2): B12 (each finished
// gesture is its own undo step) and B14 (a preset audition never leaves a note held). They call
// the panels' real handlers on the element descriptions a render returns, without a DOM, with
// the review's own technique: hooks are replaced so that one render runs its effects at once and
// "unmount" runs their cleanups. One render's closures are what the handlers see, so a test that
// needs a later render (a track change) renders again and checks what Preact would do with it.
//
// Before changing it: the first tests of each finding are the review's demonstrations, moved
// here from shots/review-ui-b/handlers.test.ts with their assertions as written.

import { toChildArray, type VNode } from 'preact';
import type * as Hooks from 'preact/hooks';
import { afterEach, expect, test, vi } from 'vitest';
import { ENGINE_FX_PARAMS, type ParamSpec } from '../../../src/contracts';
import { REGISTRY } from '../../../src/dsp/registry';
import { createStorage, createStore, emptySong, type Store } from '../../../src/state';
import { useValueGesture } from '../../../src/ui/kit/useValueGesture';
import { FxPanel } from '../../../src/ui/panels/FxPanel';
import { InstrumentPanel } from '../../../src/ui/panels/InstrumentPanel';
import { MixerPanel } from '../../../src/ui/panels/MixerPanel';
import type { AppLike } from '../../../src/ui/panels/types';

const hooks = vi.hoisted(() => ({ cleanups: [] as (() => void)[], updates: [] as unknown[] }));
vi.mock('preact/hooks', async (original) => ({
  ...await original<typeof Hooks>(),
  useRef: <T>(current: T) => ({ current }),
  useMemo: <T>(fn: () => T) => fn(),
  useState: <T>(initial: T) => [initial, (v: unknown) => hooks.updates.push(v)],
  useLayoutEffect: () => undefined,
  useEffect: (fn: () => (() => void) | undefined) => {
    const cleanup = fn();
    if (cleanup) hooks.cleanups.push(cleanup);
  },
}));

// The tree holds elements of many components; their props are read untyped, as the review did.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = VNode<any>;

// Different component props pass through this shallow tree. Match the element before calling its handler.
function find(node: El, predicate: (n: El) => boolean): El | undefined {
  if (predicate(node)) return node;
  for (const child of toChildArray(node.props.children)) {
    if (typeof child === 'object') {
      const hit = find(child, predicate);
      if (hit) return hit;
    }
  }
  return undefined;
}
function renderComponent(node: El): El {
  const render = node.type as (props: typeof node.props) => El;
  return render(node.props);
}

const stores: Store[] = [];
function makeStore() {
  const store = createStore({ initial: emptySong('Original'), storage: createStorage() });
  stores.push(store);
  return store;
}
function unmount() {
  for (const fn of hooks.cleanups.splice(0).reverse()) fn();
}
afterEach(() => {
  unmount();
  for (const store of stores.splice(0)) store.dispose();
  hooks.updates.length = 0;
  vi.useRealTimers();
});

/** The instrument panel of the song's bass track (an analog synth), rendered once. */
function instrument(store: Store) {
  const track = store.song.peek().tracks[1]!;
  store.select({ trackId: track.id });
  const node = InstrumentPanel({ app: { store, host: {} } as AppLike })!;
  return renderComponent(node);
}
function filterGroup(root: El) {
  return find(root, (n) => n.props.title === 'Filter' && typeof n.props.onCommit === 'function')!;
}

/** Every note-on of `on` has a matching note-off in `off` (same track, same pitch), counted. */
function unreleased(on: { mock: { calls: unknown[][] } }, off: { mock: { calls: unknown[][] } }): string[] {
  const count = new Map<string, number>();
  for (const [t, p] of on.mock.calls) count.set(`${String(t)}:${String(p)}`, (count.get(`${String(t)}:${String(p)}`) ?? 0) + 1);
  for (const [t, p] of off.mock.calls) {
    const k = `${String(t)}:${String(p)}`;
    if (count.has(k)) count.set(k, count.get(k)! - 1);
  }
  return [...count].filter(([, n]) => n > 0).map(([k]) => k);
}

// ---------------------------------------------------------------------------------------------
// B14: a preset audition releases every note it started, whichever way it ends.

test('unmounting a preset audition releases a note that has already started', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const on = vi.spyOn(store, 'audition');
  const off = vi.spyOn(store, 'release');
  const root = instrument(store);
  const picker = find(root, n => typeof n.props.onPick === 'function')!;
  picker.props.onPick(picker.props.presets[0]);
  vi.advanceTimersByTime(20);
  expect(on).toHaveBeenCalledTimes(1);
  unmount();
  vi.advanceTimersByTime(1000);
  expect(off).toHaveBeenCalledWith(on.mock.calls[0]![0], on.mock.calls[0]![1]);
});

test('a preset audition left to finish releases each of its notes once', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const on = vi.spyOn(store, 'audition');
  const off = vi.spyOn(store, 'release');
  const picker = find(instrument(store), (n) => typeof n.props.onPick === 'function')!;
  picker.props.onPick(picker.props.presets[0]);
  vi.advanceTimersByTime(3000);
  expect(on.mock.calls.length).toBeGreaterThan(1);
  expect(unreleased(on, off)).toEqual([]);
  const offs = off.mock.calls.length;
  unmount();
  expect(off.mock.calls.length).toBe(offs);
});

test('picking another preset releases the notes the first audition started', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const on = vi.spyOn(store, 'audition');
  const off = vi.spyOn(store, 'release');
  const picker = find(instrument(store), (n) => typeof n.props.onPick === 'function')!;
  expect(picker.props.presets.length).toBeGreaterThan(1);
  picker.props.onPick(picker.props.presets[0]);
  vi.advanceTimersByTime(20);
  expect(on).toHaveBeenCalledTimes(1);
  picker.props.onPick(picker.props.presets[1]);
  // Released at once, before any timer of the new phrase runs.
  expect(off).toHaveBeenCalledWith(on.mock.calls[0]![0], on.mock.calls[0]![1]);
  vi.advanceTimersByTime(3000);
  expect(unreleased(on, off)).toEqual([]);
});

test('cancelling the phrase by changing the instrument releases the notes it started', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const on = vi.spyOn(store, 'audition');
  const off = vi.spyOn(store, 'release');
  const root = instrument(store);
  const picker = find(root, (n) => typeof n.props.onPick === 'function')!;
  const kind = find(root, (n) => n.props.label === 'Instrument' && typeof n.props.onChange === 'function')!;
  picker.props.onPick(picker.props.presets[0]);
  vi.advanceTimersByTime(200);
  // The first note has played and ended; the second is sounding.
  expect(on).toHaveBeenCalledTimes(2);
  expect(unreleased(on, off)).toEqual([`${String(on.mock.calls[1]![0])}:${String(on.mock.calls[1]![1])}`]);
  // This render's track had no own sound yet, so the change goes through without the dialog;
  // the dialog's confirm button calls the same change.
  kind.props.onChange('fm');
  expect(store.song.peek().tracks[1]!.kind).toBe('fm');
  // Released at once, before any timer of the new instrument's phrase runs.
  expect(on).toHaveBeenCalledTimes(2);
  expect(unreleased(on, off)).toEqual([]);
  vi.advanceTimersByTime(3000);
  expect(unreleased(on, off)).toEqual([]);
});

test('choosing another track ends the panel of the first and releases its audition', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const app = { store, host: { onFrame: () => () => undefined } } as unknown as AppLike;
  const [drums, bass] = store.song.peek().tracks;
  const on = vi.spyOn(store, 'audition');
  const off = vi.spyOn(store, 'release');
  store.select({ trackId: bass!.id });
  const before = InstrumentPanel({ app })!;
  const picker = find(renderComponent(before), (n) => typeof n.props.onPick === 'function')!;
  picker.props.onPick(picker.props.presets[0]);
  vi.advanceTimersByTime(20);
  expect(on).toHaveBeenCalledTimes(1);
  // The track menu selects; the next render keys the instrument by the new track, so Preact
  // unmounts the old one (which runs its cleanups, as unmount() does here).
  store.select({ trackId: drums!.id });
  const after = InstrumentPanel({ app })!;
  expect(after.key).toBe(drums!.id);
  expect(after.key).not.toBe(before.key);
  unmount();
  expect(off).toHaveBeenCalledWith(bass!.id, on.mock.calls[0]![1]);
  vi.advanceTimersByTime(3000);
  expect(on).toHaveBeenCalledTimes(1);
  expect(unreleased(on, off)).toEqual([]);
});

// ---------------------------------------------------------------------------------------------
// B12: a finished gesture is its own undo step.

test('two separately committed knob values can be undone separately', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const root = instrument(store);
  const group = find(root, n => n.props.title === 'Filter' && typeof n.props.onCommit === 'function')!;
  group.props.onCommit('filter.cutoff', 1000);
  vi.advanceTimersByTime(200);
  group.props.onCommit('filter.cutoff', 2000);
  store.undo();
  expect(store.song.peek().tracks[1]!.params['filter.cutoff']).toBe(1000);
});

test('the mixer master fader and effects gain knob each keep their own undo', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const app = { store, host: { onFrame: () => () => undefined } } as unknown as AppLike;
  const mixer = MixerPanel({ app });
  const master = find(mixer, n => n.props.meters !== undefined)!;
  const render = master.type as (props: typeof master.props) => El;
  const fader = find(render(master.props), n => n.props.ariaLabel === 'Master gain')!;
  fader.props.onCommit(-3);
  vi.advanceTimersByTime(200);
  const group = find(FxPanel({ app }), n => n.props.specs?.some((s: { id: string }) => s.id === 'master.gain'))!;
  group.props.onCommit('master.gain', -6);
  store.undo();
  expect(store.song.peek().fx['master.gain']).toBe(-3);
});

test('two instrument knobs released within 800 ms undo separately', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const group = filterGroup(instrument(store));
  group.props.onCommit('filter.cutoff', 1000);
  vi.advanceTimersByTime(200);
  group.props.onCommit('filter.res', 0.5);
  store.undo();
  const params = store.song.peek().tracks[1]!.params;
  expect(params['filter.cutoff']).toBe(1000);
  expect(params['filter.res']).toBeUndefined();
  store.undo();
  expect(store.song.peek().tracks[1]!.params['filter.cutoff']).toBeUndefined();
  expect(store.canUndo.peek()).toBe(false);
});

test('one drag of a knob is one undo step', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const nudges = vi.spyOn(store, 'nudgeParam');
  const edits = vi.spyOn(store, 'edit');
  const group = filterGroup(instrument(store));
  const spec = REGISTRY.instruments.sub.params.find((s) => s.id === 'filter.cutoff')!;
  const g = useValueGesture({
    spec, value: spec.def, axis: 'dial', pixels: () => 100,
    onInput: (v) => group.props.onInput(spec.id, v),
    onCommit: (v) => group.props.onCommit(spec.id, v),
  });
  const el = { focus() {}, setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} };
  const ev = (x: number, t: number) => ({ button: 0, pointerId: 7, clientX: x, clientY: 0, timeStamp: t, shiftKey: false, preventDefault() {}, currentTarget: el }) as never;
  // Far from any earlier tap, so the press is not read as a double tap (which resets).
  g.handlers.onPointerDown(ev(0, 1000));
  for (let i = 1; i <= 6; i++) {
    g.handlers.onPointerMove(ev(i * 5, 1000 + i * 16));
    vi.advanceTimersByTime(16);
  }
  g.handlers.onPointerUp(ev(30, 1200));
  expect(nudges.mock.calls.length).toBeGreaterThanOrEqual(6);
  expect(edits).toHaveBeenCalledTimes(1);
  const moved = store.song.peek().tracks[1]!.params['filter.cutoff'];
  expect(moved).toBe(nudges.mock.calls.at(-1)![2]);
  store.undo();
  expect(store.song.peek().tracks[1]!.params['filter.cutoff']).toBeUndefined();
  expect(store.canUndo.peek()).toBe(false);
});

test('two mixer strip controls, and two gestures on one fader, undo separately', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const app = { store, host: { onFrame: () => () => undefined } } as unknown as AppLike;
  const bass = store.song.peek().tracks[1]!;
  const strip = find(MixerPanel({ app }), (n) => n.props.track?.id === bass.id)!;
  const tree = renderComponent(strip);
  const reverb = find(tree, (n) => n.props.spec?.id === 'mix.reverb' && typeof n.props.onCommit === 'function')!;
  const pan = find(tree, (n) => n.props.spec?.id === 'mix.pan' && typeof n.props.onCommit === 'function')!;
  const level = find(tree, (n) => n.props.ariaLabel === `${bass.name} level`)!;
  const mix0 = store.song.peek().tracks[1]!.mix;
  reverb.props.onCommit(0.5);
  vi.advanceTimersByTime(200);
  pan.props.onCommit(-0.4);
  vi.advanceTimersByTime(200);
  level.props.onCommit(-3);
  vi.advanceTimersByTime(200);
  level.props.onCommit(-9);
  const mix = () => store.song.peek().tracks[1]!.mix;
  store.undo();
  expect(mix().gain).toBe(-3);
  store.undo();
  expect(mix().gain).toBe(mix0.gain);
  expect(mix().pan).toBe(-0.4);
  store.undo();
  expect(mix().pan).toBe(mix0.pan);
  expect(mix().reverb).toBe(0.5);
  store.undo();
  expect(mix().reverb).toBe(mix0.reverb);
});

test('two effects knobs released within 800 ms undo separately', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const app = { store, host: { onFrame: () => () => undefined } } as unknown as AppLike;
  const all: ParamSpec[] = [...REGISTRY.fx.params, ...ENGINE_FX_PARAMS];
  const [a, b] = all.filter((s) => s.max > s.min);
  const tree = FxPanel({ app });
  const groupOf = (id: string) => find(tree, (n) => n.props.specs?.some((s: ParamSpec) => s.id === id) && typeof n.props.onCommit === 'function')!;
  const value = (s: ParamSpec) => (s.def === s.max ? s.min : s.max);
  groupOf(a!.id).props.onCommit(a!.id, value(a!));
  vi.advanceTimersByTime(200);
  groupOf(b!.id).props.onCommit(b!.id, value(b!));
  store.undo();
  expect(store.song.peek().fx[a!.id]).toBe(value(a!));
  expect(store.song.peek().fx[b!.id]).toBeUndefined();
});

test('arpeggiator changes are each their own undo step', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const arp = find(instrument(store), (n) => n.props.arp !== undefined && typeof n.props.onChange === 'function')!;
  const rate0 = store.song.peek().tracks[1]!.arp.rate;
  const rate = rate0 === 12 ? 6 : 12;
  arp.props.onChange({ rate }, 'Arpeggiator rate');
  vi.advanceTimersByTime(200);
  arp.props.onChange({ gate: 0.3 }, 'Arpeggiator gate');
  vi.advanceTimersByTime(200);
  arp.props.onChange({ gate: 0.8 }, 'Arpeggiator gate');
  const now = () => store.song.peek().tracks[1]!.arp;
  store.undo();
  expect(now().gate).toBe(0.3);
  store.undo();
  expect(now().rate).toBe(rate);
  store.undo();
  expect(now().rate).toBe(rate0);
});
