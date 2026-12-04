// Tests for the link card and the song file card, by calling their real event handlers on the
// element trees they return, without a DOM. The hooks are replaced so one render can be driven by
// hand: `useState` hands out queued values (to start a card in a given state) and records updates,
// `useEffect` runs at once and keeps its cleanup for `unmount()`. Focus and layout are not
// exercised here; the browser checks in shots/t17 cover those.
//
// Most cases here are the demonstrations from the 2026-12-03 view reviews
// (docs/reviews/ui-review-a-20261203.md and ui-review-b-20261203.md), moved in as regression
// tests with their assertions as the reviewers wrote them; each names its finding.

import { type ReadonlySignal, signal } from '@preact/signals';
import { toChildArray, type VNode } from 'preact';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { createStorage, createStore, emptySong, readShareFromHash, setClipNotes, setTitle, shareUrl, songFromFile, songToFile, type Store } from '../../../src/state';
import { FileCard } from '../../../src/ui/export/FileCard';
import { SONG_FILE_MAX_BYTES, formatBytes, songFileTooLarge } from '../../../src/ui/export/format';
import { LinkCard, linkFor } from '../../../src/ui/export/LinkCard';
import { IDLE, type RecordState } from '../../../src/ui/export/recording';
import { type AppLike } from '../../../src/ui/scene/app';

const hooks = vi.hoisted(() => ({ cleanups: [] as (() => void)[], updates: [] as unknown[], previous: [] as unknown[] }));
vi.mock('preact/hooks', async (original) => ({
  ...await original<Record<string, unknown>>(),
  useRef: <T>(current: T) => ({ current }),
  useMemo: <T>(fn: () => T) => fn(),
  useState: <T>(initial: T) => [hooks.previous.length ? hooks.previous.shift() : initial, (v: unknown) => hooks.updates.push(v)],
  useLayoutEffect: () => undefined,
  useEffect: (fn: () => (() => void) | undefined) => {
    const cleanup = fn();
    if (cleanup) hooks.cleanups.push(cleanup);
  },
}));
// The download helpers only: the rest of src/audio carries the worklet and worker URLs.
vi.mock('../../../src/audio', async () => await import('../../../src/audio/download'));

// The cards' elements carry many kinds of props; the tests read and call them loosely.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyNode = VNode<any>;

// Different component props pass through this shallow tree. Match the element before calling its handler.
function find(node: AnyNode, predicate: (n: AnyNode) => boolean): AnyNode | undefined {
  if (predicate(node)) return node;
  for (const child of toChildArray(node.props.children)) {
    if (typeof child === 'object') {
      const hit = find(child, predicate);
      if (hit) return hit;
    }
  }
  return undefined;
}

/** A promise and its resolver, for a file read that finishes when the test says. */
function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((r) => { resolve = r; });
  return { promise, resolve };
}

const stores: Store[] = [];
function makeStore() {
  const store = createStore({ initial: emptySong('Original'), storage: createStorage() });
  stores.push(store);
  return store;
}
function fileInput(store: Store, video?: { state: ReadonlySignal<RecordState> }) {
  const card = FileCard({ app: { store } as AppLike, video });
  const input = find(card, n => n.type === 'input')!;
  return (file: Pick<File, 'name' | 'text' | 'size'>) => input.props.onChange({ currentTarget: { files: [file], value: '' } });
}
function lastStatus(): string {
  const last = hooks.updates.at(-1) as { text?: string } | undefined;
  return last?.text ?? '';
}
function unmount() {
  for (const fn of hooks.cleanups.splice(0).reverse()) fn();
}
afterEach(() => {
  unmount();
  for (const store of stores.splice(0)) store.dispose();
  hooks.updates.length = 0;
  hooks.previous.length = 0;
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

/** A song of 24 clips of 2,048 notes: legal, and near 6 MB as a file. */
function denseSong(title: string) {
  const source = emptySong(title);
  const track = source.tracks[1]!;
  const clip = track.clips[0]!;
  const notes = Array.from({ length: 2048 }, (_, i) => ({ t: Math.floor(i / 128), d: 1, p: i % 128, v: i % 2 ? 127 : 1 }));
  const expanded = setClipNotes(source, track.id, clip.id, notes);
  const template = expanded.tracks[1]!.clips[0]!;
  const clips = Array.from({ length: 24 }, (_, i) => ({ ...template, id: i ? 'clip-' + i : template.id }));
  return { ...expanded, seed: 123, tracks: expanded.tracks.map(t => t.id === track.id ? { ...t, clips } : t) };
}

describe('link card', () => {
  // Review finding B4 (ui-review-b), the same defect as A17 (ui-review-a): while the new song's
  // link was being made, Copy and Share still handed out the previous song's ready link.
  test('copy during re-encoding never shares the previous song (review B4)', async () => {
    const store = makeStore();
    const previous = await shareUrl(store.song.peek(), './');
    store.load(emptySong('Replacement'));
    hooks.previous.push({ kind: 'ready', url: previous });
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    const root = LinkCard({ app: { store } as AppLike, base: './' });
    const copy = find(root, n => n.props.children === 'Copy link')!;
    if (copy.props.disabled) return;
    copy.props.onClick();
    const copied = writeText.mock.calls[0]?.[0];
    if (copied) expect((await readShareFromHash(copied.slice(copied.indexOf('#'))))?.title).toBe('Replacement');
  });

  // Review finding A17 (ui-review-a), by reading: open song A's export, import song B, press
  // Copy link while B's link is being made. The steps, on the card's own handlers.
  test('a link copied right after opening another song is that song\'s, or nothing (review A17)', async () => {
    const store = makeStore();
    const songA = store.song.peek();
    const urlA = await shareUrl(songA, './');
    const writeText = vi.fn(async (_text: string) => {});
    const share = vi.fn(async (_data: ShareData) => {});
    vi.stubGlobal('navigator', { clipboard: { writeText }, share });

    // A's link is ready and belongs to A: offered.
    hooks.previous.push({ kind: 'ready', url: urlA, song: songA });
    let root = LinkCard({ app: { store } as AppLike, base: './' });
    unmount();
    expect(find(root, n => n.props.children === 'Copy link')!.props.disabled).toBe(false);
    expect(find(root, n => n.type === 'input')!.props.value).toBe(urlA);

    // B is opened; A's link is still the card's state until B's is made.
    store.load(emptySong('Song B'), { keepHistory: true });
    hooks.previous.push({ kind: 'ready', url: urlA, song: songA });
    root = LinkCard({ app: { store } as AppLike, base: './' });
    unmount();
    const copy = find(root, n => n.props.children === 'Copy link')!;
    const shareButton = find(root, n => n.props.children === 'Share')!;
    expect(copy.props.disabled).toBe(true);
    expect(shareButton.props.disabled).toBe(true);
    expect(find(root, n => n.type === 'input')!.props.value).toBe('Making the link...');
    copy.props.onClick();
    shareButton.props.onClick();
    await Promise.resolve();
    expect(writeText).not.toHaveBeenCalled();
    expect(share).not.toHaveBeenCalled();

    // A render made while A was current, pressed after B was opened: still nothing is copied.
    store.undo();
    hooks.previous.push({ kind: 'ready', url: urlA, song: songA });
    root = LinkCard({ app: { store } as AppLike, base: './' });
    unmount();
    store.redo();
    find(root, n => n.props.children === 'Copy link')!.props.onClick();
    await Promise.resolve();
    expect(writeText).not.toHaveBeenCalled();
  });

  test('a ready link belongs to its own song only', () => {
    const a = emptySong('A');
    const b = emptySong('B');
    expect(linkFor({ kind: 'ready', url: 'x#s=a', song: a }, a)).toBe('x#s=a');
    expect(linkFor({ kind: 'ready', url: 'x#s=a', song: a }, b)).toBe('');
    expect(linkFor({ kind: 'making' }, a)).toBe('');
    expect(linkFor({ kind: 'failed', message: 'no' }, a)).toBe('');
  });
});

describe('song file card', () => {
  // Review finding B2 (ui-review-b), the same defect as A2: the card saved files it then refused
  // to open (over 4,000,000 bytes).
  test('the file card reopens its own legal dense song (review B2)', async () => {
    const store = makeStore();
    const dense = denseSong('Long arrangement');
    const text = songToFile(dense);
    const bytes = new Blob([text]).size;
    expect(songFromFile(text)?.tracks[1]?.clips.at(-1)?.notes.length).toBe(2048);
    fileInput(store)({ size: bytes, name: 'long.afterglow.json', text: async () => text });
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Long arrangement');
  });

  // Review finding A2 (ui-review-a).
  test('the file picker reopens a legal exported song (review A2)', async () => {
    const song = emptySong();
    song.seed = 24;
    const t = song.tracks[1]!;
    const notes = Array.from({ length: 2048 }, (_, i) => ({
      t: Math.floor(i / 128), p: i % 128, d: 1, v: 100,
    }));
    t.clips = Array.from({ length: 24 }, (_, i) => ({ ...t.clips[0]!, id: 'pattern-' + i, notes }));
    song.sections[0]!.clips[t.id] = t.clips[0]!.id;
    const json = songToFile(song);
    const bytes = new Blob([json]).size;
    expect(songFromFile(json)).toEqual(song);
    const load = vi.fn();
    const app = { store: { load } } as unknown as AppLike;
    const input = find(FileCard({ app }), n => n.type === 'input')!;
    input.props.onChange({ currentTarget: { files: [{ name: 'score.json', size: bytes, text: async () => json }] } });
    await Promise.resolve();
    expect(load).toHaveBeenCalledTimes(1);
  });

  test('saving and opening keep to one size limit', () => {
    expect(songFileTooLarge(6_000_000)).toBe(false);
    expect(songFileTooLarge(SONG_FILE_MAX_BYTES)).toBe(false);
    expect(songFileTooLarge(SONG_FILE_MAX_BYTES + 1)).toBe(true);
    expect(songFileTooLarge(Number.NaN)).toBe(true);
  });

  test('saving reports the size of the file actually written', () => {
    vi.useFakeTimers();
    const store = makeStore();
    const saved: Blob[] = [];
    vi.stubGlobal('URL', Object.assign(Object.create(URL), { createObjectURL: (b: Blob) => { saved.push(b); return 'blob:x'; }, revokeObjectURL() {} }));
    vi.stubGlobal('document', { createElement: () => ({ click() {}, remove() {}, style: {} }), body: { appendChild() {} } });
    store.load(setTitle(store.song.peek(), 'Café été'));
    const card = FileCard({ app: { store } as AppLike });
    find(card, n => n.props.children === 'Save song file')!.props.onClick();
    const text = songToFile(store.song.peek());
    const bytes = new Blob([text]).size;
    // Accented letters take two bytes each in the file: the status counts bytes, not characters.
    expect(bytes).toBeGreaterThan(text.length);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.size).toBe(bytes);
    expect(lastStatus()).toBe(`Saved cafe-ete.afterglow.json (${formatBytes(bytes)}).`);
  });

  // Review finding B9 (ui-review-b).
  test('the most recent file choice wins even when the earlier read finishes last (review B9)', async () => {
    const store = makeStore();
    const input = fileInput(store);
    const first = deferred<string>();
    input({ name: 'first.json', size: 500, text: () => first.promise });
    input({ name: 'second.json', size: 500, text: async () => songToFile(emptySong('Second')) });
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Second');
    first.resolve(songToFile(emptySong('First')));
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Second');
  });

  test('a read that ends after the card is gone changes nothing and says nothing', async () => {
    const store = makeStore();
    const input = fileInput(store);
    const late = deferred<string>();
    input({ name: 'late.json', size: 500, text: () => late.promise });
    unmount();
    const before = hooks.updates.length;
    late.resolve(songToFile(emptySong('Late')));
    await Promise.resolve();
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Original');
    expect(hooks.updates.length).toBe(before);
  });

  test('a valid file open takes one undo step and malformed text is refused', async () => {
    const store = makeStore();
    const input = fileInput(store);
    for (const text of ['{', songToFile(setTitle(store.song.peek(), 'New arrangement'))]) {
      input({ name: 'input.json', size: text.length, text: async () => text });
      await Promise.resolve();
    }
    expect(store.song.peek().title).toBe('New arrangement');
    store.undo();
    expect(store.song.peek().title).toBe('Original');
    expect(store.canUndo.peek()).toBe(false);
  });

  // Findings A7 and B8 are fixed in src/state (songFromFile returns null for a file that is not a
  // song). This card's part: a null result keeps the current song and says the file is not one.
  test('a file that is not a song leaves the current song and says so', async () => {
    const store = makeStore();
    const input = fileInput(store);
    const text = '{"format":"unrelated","title":"Reading list"}';
    expect(songFromFile(text)).toBeNull();
    input({ name: 'reading-list.json', size: text.length, text: async () => text });
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Original');
    expect(store.canUndo.peek()).toBe(false);
    expect(lastStatus()).toBe('reading-list.json is not an Afterglow song file. Nothing was changed.');
  });

  // Findings A5 (ui-review-a) and B6 (ui-review-b), by reading: start recording, open another
  // song file from the same dialog; the music changed under the recording.
  test('no song file is opened while a video records, even one chosen before it began (review A5, B6)', async () => {
    const store = makeStore();
    const state = signal<RecordState>({ phase: 'recording', elapsed: 3, expected: 20 });
    const card = FileCard({ app: { store } as AppLike, video: { state } });
    unmount();
    // The button and the picker are off while it records, with a note saying why.
    expect(find(card, n => n.props.children === 'Open song file')!.props.disabled).toBe(true);
    expect(find(card, n => n.type === 'input')!.props.disabled).toBe(true);
    expect(find(card, n => n.props.class === 'ag-xcard__note')).toBeDefined();

    const text = songToFile(emptySong('Other song'));
    const input = fileInput(store, { state });
    input({ name: 'other.json', size: text.length, text: async () => text });
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Original');
    expect(lastStatus()).toContain('not opened');

    // Chosen while idle, read while a recording started: refused after the read.
    state.value = IDLE;
    const slow = deferred<string>();
    input({ name: 'other.json', size: text.length, text: () => slow.promise });
    state.value = { phase: 'preparing' };
    slow.resolve(text);
    await Promise.resolve();
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Original');
    expect(lastStatus()).toContain('not opened');

    // Once the recording is over, the same file opens.
    state.value = { phase: 'done', fileName: 'a.webm', bytes: 1, seconds: 1 };
    input({ name: 'other.json', size: text.length, text: async () => text });
    await Promise.resolve();
    expect(store.song.peek().title).toBe('Other song');
  });
});
