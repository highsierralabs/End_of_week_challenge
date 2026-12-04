/** Stores each library song under its own key. Mirror successful reads so a later denial preserves visit data. */
import { type Song } from '../contracts';
import { record } from './normalize';
import { repairSong } from './validate';

const CURRENT = 'afterglow:current';
const LIBRARY = 'afterglow:library:';
const PREF = 'afterglow:pref:';

export function createStorage(backend?: Storage) {
  const memory = new Map<string, string | null>();
  let disk: Storage | undefined;
  try {
    disk = backend ?? globalThis.localStorage;
    const initial = disk?.getItem(CURRENT);
    if (typeof initial === 'string') memory.set(CURRENT, initial);
  } catch {
    disk = undefined;
  }

  let persistent = !!disk;
  function read(key: string): string | null {
    if (!persistent && memory.has(key)) return memory.get(key) ?? null;
    if (disk) {
      try {
        const value = disk.getItem(key);
        if (value === null) memory.delete(key);
        else memory.set(key, value);
      } catch {
        disk = undefined;
        persistent = false;
      }
    }
    return memory.get(key) ?? null;
  }

  function write(key: string, value: string | null) {
    memory.set(key, value);
    if (!persistent) return;
    try {
      if (value === null) disk?.removeItem(key);
      else disk?.setItem(key, value);
    } catch {
      // A full backend can still supply library entries that this visit has never opened.
      persistent = false;
    }
  }

  function json(key: string): unknown {
    const text = read(key);
    if (text === null) return undefined;
    try { return JSON.parse(text); } catch { return undefined; }
  }

  function libraryEntry(key: string) {
    const entry = record(json(key));
    const song = repairSong(entry.song);
    if (!song || key !== LIBRARY + song.id) return null;
    return { song, savedAt: typeof entry.savedAt === 'number' && Number.isFinite(entry.savedAt) ? entry.savedAt : 0 };
  }

  return {
    get persistent() { return persistent; },
    saveCurrent(song: Song) { write(CURRENT, JSON.stringify(song)); },
    loadCurrent() { return repairSong(json(CURRENT)); },
    save(song: Song) { write(LIBRARY + song.id, JSON.stringify({ song, savedAt: Date.now() })); },
    load(id: string) { return libraryEntry(LIBRARY + id)?.song ?? null; },
    remove(id: string) { write(LIBRARY + id, null); },
    list() {
      const keys = new Set(memory.keys());
      if (disk) {
        try {
          for (let i = 0; i < disk.length; i++) {
            const key = disk.key(i);
            if (key?.startsWith(LIBRARY)) keys.add(key);
          }
        } catch {
          disk = undefined;
          persistent = false;
        }
      }
      const entries: { id: string; title: string; savedAt: number }[] = [];
      for (const key of keys) {
        if (!key.startsWith(LIBRARY)) continue;
        const entry = libraryEntry(key);
        if (entry) entries.push({ id: entry.song.id, title: entry.song.title, savedAt: entry.savedAt });
      }
      return entries.sort((a, b) => b.savedAt - a.savedAt || a.id.localeCompare(b.id));
    },
    getPref<T>(key: string, fallback: T): T {
      const value = json(PREF + key);
      return value === undefined || (fallback !== null && (typeof value !== typeof fallback || value === null))
        ? fallback : value as T;
    },
    setPref<T>(key: string, value: T) { write(PREF + key, JSON.stringify(value) ?? null); },
  };
}

export type SongStorage = ReturnType<typeof createStorage>;
