// The song menu's dialogs and commands (review findings B1, B3, B12 tempo part, B22, 2026-12-03).
// The tests named as the reviewer named them are the demonstrations from
// shots/review-ui-b/handlers.test.ts and logic.test.ts, moved here with their imports adapted. Like
// the reviewer's, they call the real handlers on the element trees the dialogs return, with the
// hooks stubbed: one render and its cleanup, no DOM.
import { toChildArray, type VNode } from 'preact';
import type * as Hooks from 'preact/hooks';
import { afterEach, expect, test, vi } from 'vitest';
import { libraryCopy, type App } from '../../src/app/app';
import { createStorage, createStore, emptySong, setTitle, type Store } from '../../src/state';
import { LibraryDialog, NewSongDialog, SettingsDialog } from '../../src/ui/shell/dialogs';

const hooks = vi.hoisted(() => ({
  cleanups: [] as (() => void)[], updates: [] as unknown[], previous: [] as unknown[],
  // Off: every call gets fresh refs (the reviewer's harness). On: refs persist by call order.
  keepRefs: false, refs: [] as { current: unknown }[], refIndex: 0,
}));
vi.mock('preact/hooks', async (original) => ({
  ...await original<typeof Hooks>(),
  useRef: <T>(current: T) => {
    if (!hooks.keepRefs) return { current };
    const i = hooks.refIndex++;
    return (hooks.refs[i] ??= { current }) as { current: T };
  },
  useMemo: <T>(fn: () => T) => fn(),
  useState: <T>(initial: T) => [hooks.previous.length ? hooks.previous.shift() : initial, (v: unknown) => hooks.updates.push(v)],
  useLayoutEffect: () => undefined,
  useEffect: (fn: () => (() => void) | undefined) => {
    const cleanup = fn();
    if (cleanup) hooks.cleanups.push(cleanup);
  },
}));
vi.mock('../../src/audio', async () => await import('../../src/audio/download'));

// The tree holds elements of many components; their props are read untyped, as the review did.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type El = VNode<any>;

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
function findAll(node: El, predicate: (n: El) => boolean, out: El[] = []): El[] {
  if (predicate(node)) out.push(node);
  for (const child of toChildArray(node.props.children)) if (typeof child === 'object') findAll(child, predicate, out);
  return out;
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
  hooks.previous.length = 0;
  hooks.keepRefs = false;
  hooks.refs.length = 0;
  hooks.refIndex = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

test('a second library copy preserves the first arrangement', () => {
  // The reviewer saved the same song id twice straight into storage; the shell's command now
  // saves `libraryCopy(song)`, so the demonstration runs through it.
  const library = createStorage();
  const first = emptySong('First arrangement');
  library.save(libraryCopy(first));
  library.save(libraryCopy(setTitle(first, 'Second arrangement')));
  expect(library.list().map(e => e.title).sort()).toEqual(['First arrangement', 'Second arrangement']);
});

test('a library copy is the same music under a new id, and the song on screen keeps its own', () => {
  const song = emptySong('Kept');
  const copy = libraryCopy(song);
  expect(copy.id).not.toBe(song.id);
  expect({ ...copy, id: song.id }).toEqual(song);
  expect(libraryCopy(song).id).not.toBe(copy.id);
});

test('tap tempo and the tempo stepper undo independently', () => {
  vi.useFakeTimers();
  const store = makeStore();
  hooks.previous.push(store.song.peek().title, [performance.now()]);
  const root = SettingsDialog({ app: { store } as App, onClose() {} });
  const stepper = find(root, n => n.props.label === 'Tempo')!;
  const tap = find(root, n => n.props.children === 'Tap tempo')!;
  stepper.props.onChange(131);
  vi.advanceTimersByTime(600);
  tap.props.onClick();
  expect(store.song.peek().bpm).toBe(100);
  store.undo();
  expect(store.song.peek().bpm).toBe(131);
});

test('deleting a library-only song leaves a way to recover it', () => {
  vi.useFakeTimers();
  const store = makeStore();
  const saved = emptySong('Library only');
  store.storage.save(saved);
  const dialog = LibraryDialog({ app: { storage: store.storage, store } as App, onClose() {} });
  const remove = find(dialog, n => n.props.label === 'Delete Library only from the library')!;
  remove.props.onClick();
  store.undo();
  expect(store.storage.load(saved.id)?.title).toBe('Library only');
});

test('a deleted library song can be brought back in the dialog, and goes for good only when it closes', () => {
  const store = makeStore();
  const kept = emptySong('Brought back');
  const gone = emptySong('Really gone');
  store.storage.save(kept);
  store.storage.save(gone);
  const app = { storage: store.storage, store } as App;
  // Keep the refs between renders, as a mounted dialog does.
  hooks.keepRefs = true;
  const render = () => {
    hooks.refIndex = 0;
    return LibraryDialog({ app, onClose() {} });
  };
  let tree = render();
  find(tree, n => n.props.label === 'Delete Brought back from the library')!.props.onClick();
  tree = render();
  find(tree, n => n.props.label === 'Delete Really gone from the library')!.props.onClick();
  tree = render();
  // Both rows now say they are deleted and offer Undo; nothing has left storage yet.
  expect(find(tree, n => n.props.label === 'Delete Brought back from the library')).toBeUndefined();
  expect(store.storage.list().length).toBe(2);
  find(tree, n => n.props['aria-label'] === 'Undo deleting Brought back')!.props.onClick();
  tree = render();
  expect(find(tree, n => n.props.label === 'Delete Brought back from the library')).toBeDefined();
  expect(find(tree, n => n.props['aria-label'] === 'Undo deleting Really gone')).toBeDefined();
  unmount();
  expect(store.storage.load(kept.id)?.title).toBe('Brought back');
  expect(store.storage.load(gone.id)).toBeNull();
});

test('the new-song styles are one group of native radios', () => {
  const store = makeStore();
  const styles = [
    { id: 'a', label: 'Style A', blurb: 'First' },
    { id: 'b', label: 'Style B', blurb: 'Second' },
  ];
  const app = { store, content: { styles: () => styles, demos: () => [], newSong: () => emptySong() } } as unknown as App;
  const sheet = NewSongDialog({ app, onClose() {} });
  const radios = findAll(sheet, n => n.type === 'input' && n.props.type === 'radio');
  expect(radios.length).toBe(3);
  expect(new Set(radios.map(r => r.props.name)).size).toBe(1);
  expect(radios.map(r => r.props.checked)).toEqual([true, false, false]);
  // No button pretends to be a radio any more.
  expect(findAll(sheet, n => n.props.role === 'radio')).toEqual([]);
  radios[1]!.props.onChange();
  expect(hooks.updates).toEqual(['b']);
  radios[2]!.props.onChange();
  expect(hooks.updates).toEqual(['b', null]);
});
