// The top bar's tempo controls keep one undo step per gesture (review finding A19, 2026-12-03).
// The first test is the reviewer's demonstration from shots/review-ui-a/flows.test.ts, moved here
// with its imports adapted: it builds one TopBar tree with the hooks stubbed and calls the real
// handlers of the tempo stepper and the tap button.
import type * as Hooks from 'preact/hooks';
import type * as Signals from '@preact/signals';
import { expect, test, vi } from 'vitest';
import { isValidElement, toChildArray, type ComponentChildren, type VNode } from 'preact';
import { CONTENT } from '../../src/app/content';
import { TopBar } from '../../src/ui/shell/TopBar';
import { createStorage, createStore, emptySong } from '../../src/state';

vi.mock('preact/hooks', async importActual => ({
  ...await importActual<typeof Hooks>(),
  useState: (value: unknown) => [value, () => {}],
  useRef: (current: unknown) => ({ current }),
  useEffect: () => {},
}));
vi.mock('@preact/signals', async importActual => ({
  ...await importActual<typeof Signals>(),
  useComputed: (read: () => unknown) => ({ value: read() }),
}));
vi.mock('../../src/audio', () => ({ fileNameFor: vi.fn(), saveBlob: vi.fn() }));

// The tree holds elements of many components; their props are read untyped, as the review did.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = VNode<any>;

function nodes(children: ComponentChildren): El[] {
  return toChildArray(children).flatMap(child =>
    isValidElement(child) ? [child as El, ...nodes((child as El).props.children)] : []);
}

test('tempo step and tap retain separate undo steps', () => {
  vi.useFakeTimers();
  const store = createStore({ storage: createStorage(), initial: emptySong() });
  try {
    const app = { store, content: CONTENT } as Parameters<typeof TopBar>[0]['app'];
    const controls = nodes(TopBar({ app, started: true, narrow: false, onCommand() {} }));
    const tempo = controls.find(n => n.props.label === 'Tempo')!;
    const tap = controls.find(n => n.props.class === 'tb-xl tb-tap')!;
    tap.props.onClick();
    tempo.props.onChange(121);
    vi.advanceTimersByTime(600);
    tap.props.onClick();
    expect(store.song.peek().bpm).toBe(100);
    store.undo();
    expect(store.song.peek().bpm).toBe(121);
  } finally { store.dispose(); vi.useRealTimers(); }
});

test('two separate presses of the tempo stepper are two undo steps; a held press is one', () => {
  vi.useFakeTimers();
  const store = createStore({ storage: createStorage(), initial: emptySong() });
  try {
    const app = { store, content: CONTENT } as Parameters<typeof TopBar>[0]['app'];
    const controls = nodes(TopBar({ app, started: true, narrow: false, onCommand() {} }));
    const tempo = controls.find(n => n.props.label === 'Tempo')!;
    const wrap = controls.find(n => n.props.class === 'tb-gesture' && nodes(n.props.children).includes(tempo))!;
    const start = store.song.peek().bpm;
    // One held press: the stepper repeats, and every value belongs to the same gesture.
    wrap.props.onPointerDownCapture();
    tempo.props.onChange(start + 1);
    vi.advanceTimersByTime(100);
    tempo.props.onChange(start + 2);
    vi.advanceTimersByTime(100);
    tempo.props.onChange(start + 3);
    // A second press soon after is a gesture of its own.
    vi.advanceTimersByTime(200);
    wrap.props.onPointerDownCapture();
    tempo.props.onChange(start + 4);
    store.undo();
    expect(store.song.peek().bpm).toBe(start + 3);
    store.undo();
    expect(store.song.peek().bpm).toBe(start);
  } finally { store.dispose(); vi.useRealTimers(); }
});

test('the tempo and swing steppers never share an undo step', () => {
  vi.useFakeTimers();
  const store = createStore({ storage: createStorage(), initial: emptySong() });
  try {
    const app = { store, content: CONTENT } as Parameters<typeof TopBar>[0]['app'];
    const controls = nodes(TopBar({ app, started: true, narrow: false, onCommand() {} }));
    const tempo = controls.find(n => n.props.label === 'Tempo')!;
    const swing = controls.find(n => n.props.label === 'Swing')!;
    tempo.props.onChange(130);
    vi.advanceTimersByTime(100);
    swing.props.onChange(20);
    store.undo();
    expect(store.song.peek().bpm).toBe(130);
    expect(store.song.peek().swing).toBe(emptySong().swing);
  } finally { store.dispose(); vi.useRealTimers(); }
});
