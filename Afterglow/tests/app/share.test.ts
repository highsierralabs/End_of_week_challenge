// Share links at boot and pasted into an open studio (review findings A8, A9, A23, 2026-12-03).
// The first two tests are the reviewer's demonstrations from shots/review-ui-a/share.test.ts,
// moved here unchanged but for the imports: they drive the real boot and navigation handlers with
// a controlled decode order and a stubbed address.
import { afterEach, expect, test, vi } from 'vitest';
import type * as State from '../../src/state';
import { NOTICE_BAD_LINK, NOTICE_NOT_KEPT, createApp, type Notice } from '../../src/app/app';
import { emptySong, encodeShare, type Store } from '../../src/state';

const { read } = vi.hoisted(() => ({ read: vi.fn() }));
vi.mock('../../src/state', async importActual => {
  const state = await importActual<typeof State>();
  return { ...state, readShareFromHash: (hash: string) =>
    read.getMockImplementation() ? read(hash) : state.readShareFromHash(hash) };
});
vi.mock('../../src/audio', () => ({
  createAudioHost: () => ({
    state: 'idle', position: () => ({ playing: false, section: 0, tick: 0, songTick: 0 }),
    onFrame: () => () => {}, onState: () => () => {}, setSong() {}, setLoop() {}, stop() {},
  }),
}));
let store: Store | undefined;

function environment(hash = '') {
  const location = { hash, pathname: '/studio', search: '' };
  const window = new EventTarget();
  vi.stubGlobal('window', window);
  vi.stubGlobal('document', new EventTarget());
  vi.stubGlobal('location', location);
  vi.stubGlobal('history', { replaceState() { location.hash = ''; } });
  return { location, window };
}

/** A storage that keeps what it is given, so a save is durable. */
function durableStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  };
}

afterEach(() => {
  store?.dispose();
  store = undefined;
  read.mockReset();
  vi.unstubAllGlobals();
});

test('a shared song keeps its recovery link when persistence fails', async () => {
  const shared = emptySong('Shared score');
  const hash = '#s=' + await encodeShare(shared);
  const env = environment(hash);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('Storage full'); } });
  const app = await createApp();
  store = app.store;
  expect(store.song.peek().title).toBe(shared.title);
  expect(app.storage.persistent).toBe(false);
  expect(env.location.hash === hash).toBe(true);
});

test('the most recent share navigation wins', async () => {
  const env = environment();
  const app = await createApp();
  store = app.store;
  let releaseFirst!: (value: ReturnType<typeof emptySong>) => void;
  read.mockImplementationOnce(() => new Promise(resolve => { releaseFirst = resolve; }));
  read.mockResolvedValueOnce(emptySong('Second score'));
  for (const id of ['first', 'second']) {
    env.location.hash = '#s=' + id;
    env.window.dispatchEvent(new Event('hashchange'));
  }
  await Promise.resolve();
  expect(store.song.peek().title).toBe('Second score');
  releaseFirst(emptySong('First score'));
  await Promise.resolve();
  expect(store.song.peek().title).toBe('Second score');
});

test('a shared song that could not be kept tells the visitor why its link stays', async () => {
  const hash = '#s=' + await encodeShare(emptySong('Shared score'));
  environment(hash);
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('Storage full'); } });
  const app = await createApp();
  store = app.store;
  const heard: Notice[] = [];
  app.onNotice((n) => heard.push(n));
  expect(heard.map((n) => n.text)).toEqual([NOTICE_NOT_KEPT]);
});

test('a shared song saved durably leaves the address clean', async () => {
  const hash = '#s=' + await encodeShare(emptySong('Shared score'));
  const env = environment(hash);
  vi.stubGlobal('localStorage', durableStorage());
  const app = await createApp();
  store = app.store;
  expect(app.storage.persistent).toBe(true);
  expect(app.storage.loadCurrent()?.title).toBe('Shared score');
  expect(env.location.hash).toBe('');
  const heard: Notice[] = [];
  app.onNotice((n) => heard.push(n));
  expect(heard).toEqual([]);
});

test('a bad link pasted into an open studio says so and keeps the song', async () => {
  const env = environment();
  vi.stubGlobal('localStorage', durableStorage());
  const app = await createApp();
  store = app.store;
  const before = store.song.peek();
  const heard: Notice[] = [];
  app.onNotice((n) => heard.push(n));
  env.location.hash = '#s=!';
  env.window.dispatchEvent(new Event('hashchange'));
  await vi.waitFor(() => expect(heard.length).toBe(1));
  expect(heard[0]!.text).toBe(NOTICE_BAD_LINK);
  expect(store.song.peek()).toBe(before);
});

test('a link pasted into an open studio is kept when this browser keeps no data', async () => {
  const env = environment();
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('Storage full'); } });
  const app = await createApp();
  store = app.store;
  const heard: Notice[] = [];
  app.onNotice((n) => heard.push(n));
  const hash = '#s=' + await encodeShare(emptySong('Pasted score'));
  env.location.hash = hash;
  env.window.dispatchEvent(new Event('hashchange'));
  await vi.waitFor(() => expect(store!.song.peek().title).toBe('Pasted score'));
  expect(env.location.hash).toBe(hash);
  expect(heard.map((n) => n.text)).toContain(NOTICE_NOT_KEPT);
});
