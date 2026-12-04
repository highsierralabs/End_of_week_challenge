/** Runs the same storage workflow against persistent and visit-only backends, including quota failure mid-session. */
import { afterEach, expect, it, vi } from 'vitest';
import { emptySong } from '../../src/state/factory';
import { createStorage } from '../../src/state/storage';

class FakeStorage implements Storage {
  private items = new Map<string, string>();
  get length() { return this.items.size; }
  key(i: number) { return Array.from(this.items.keys())[i] ?? null; }
  getItem(k: string) { return this.items.get(k) ?? null; }
  setItem(k: string, v: string) { this.items.set(k, v); }
  removeItem(k: string) { this.items.delete(k); }
  clear() { this.items.clear(); }
}
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it.each(['persistent', 'denied', 'missing'] as const)('supports current song, library and preferences when %s', mode => {
  vi.stubGlobal('localStorage', undefined);
  const fail = () => { throw new Error('Storage denied'); };
  const backend = mode === 'missing' ? undefined : mode === 'denied' ? new Proxy(new FakeStorage(), { get: fail }) : new FakeStorage();
  const storage = createStorage(backend);
  expect(storage.persistent).toBe(mode === 'persistent');
  expect(storage.loadCurrent()).toBeNull();
  expect(storage.list()).toEqual([]);
  const a = emptySong('First'), b = emptySong('Second');
  vi.useFakeTimers();
  vi.setSystemTime(100);
  storage.saveCurrent(a);
  storage.save(a);
  vi.setSystemTime(200);
  storage.save(b);
  storage.setPref('tour', false);
  expect(storage.loadCurrent()).toStrictEqual(a);
  expect(storage.loadCurrent()).not.toBe(a);
  expect(storage.load(b.id)).toStrictEqual(b);
  expect(storage.getPref('tour', true)).toBe(false);
  expect(storage.getPref('missing', 3)).toBe(3);
  expect(storage.list()).toEqual([{ id: b.id, title: b.title, savedAt: 200 }, { id: a.id, title: a.title, savedAt: 100 }]);
  if (mode === 'persistent' && backend) {
    for (let i = 0; i < backend.length; i++) expect(backend.key(i)).toMatch(/^afterglow:/);
    vi.stubGlobal('localStorage', backend);
    const fresh = createStorage();
    expect(fresh.loadCurrent()).toStrictEqual(a);
    expect(fresh.list()).toEqual(storage.list());
    expect(fresh.getPref('tour', true)).toBe(false);
  }
  storage.remove(a.id);
  expect(storage.load(a.id)).toBeNull();
  expect(storage.list().map(e => e.id)).toEqual([b.id]);
});

it('repairs current and library reads, ignores corrupt records, and tolerates a denied getter', () => {
  const backend = new FakeStorage();
  const storage = createStorage(backend);
  const song = emptySong();
  storage.saveCurrent(song);
  storage.save(song);
  const libraryKey = backend.key(1)!;
  backend.setItem(backend.key(0)!, JSON.stringify({ ...song, bpm: 300 }));
  backend.setItem(libraryKey, JSON.stringify({ song: { ...song, title: ' Trim ' } }));
  expect(storage.loadCurrent()?.bpm).toBe(200);
  expect(storage.load(song.id)?.title).toBe('Trim');
  expect(storage.list()[0]?.title).toBe('Trim');
  backend.setItem(libraryKey, '{');
  expect(storage.list()).toEqual([]);
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('Denied'); } });
    expect(createStorage().persistent).toBe(false);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
});

it('keeps new edits and unread library entries available after a quota error', () => {
  const backend = new FakeStorage();
  const existing = emptySong();
  createStorage(backend).save(existing);
  const storage = createStorage(backend);
  vi.spyOn(backend, 'setItem').mockImplementation(() => { throw new Error('Quota exceeded'); });
  const next = emptySong();
  storage.saveCurrent(next);
  expect(storage.persistent).toBe(false);
  expect(storage.loadCurrent()).toStrictEqual(next);
  expect(storage.load(existing.id)).toStrictEqual(existing);
  storage.remove(existing.id);
  expect(storage.load(existing.id)).toBeNull();
  expect(storage.list()).toEqual([]);
  expect(createStorage(backend).load(existing.id)).toStrictEqual(existing);
});
