// Papers the visitor has kept, in this browser's IndexedDB. Where that is not to be had (some
// private windows) they are kept in memory for as long as the page is open.

export interface Kept {
  id?: number;
  name: string;
  /** Milliseconds since 1970. */
  when: number;
  /** The piece, as serializePiece wrote it. */
  piece: string;
  /** A small picture of the print, as a data URL. */
  thumb: string;
}

const DB = 'endpaper';
const STORE = 'kept';

let memory: Kept[] | null = null;
let nextId = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') { reject(new Error('no IndexedDB')); return; }
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true }); };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB failed'));
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB failed'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB aborted'));
    });
  } finally {
    db.close();
  }
}

/** Newest first. */
export async function listKept(): Promise<Kept[]> {
  if (!memory) {
    try {
      const all = await withStore<Kept[]>('readonly', (s) => s.getAll());
      return all.sort((a, b) => b.when - a.when);
    } catch {
      memory = [];
    }
  }
  return [...memory].sort((a, b) => b.when - a.when);
}

/** Returns true when the paper will still be there after the page is closed. */
export async function keep(k: Kept): Promise<boolean> {
  if (!memory) {
    try {
      await withStore('readwrite', (s) => s.add(k));
      return true;
    } catch {
      memory = [];
    }
  }
  memory.push({ ...k, id: nextId++ });
  return false;
}

export async function forget(id: number): Promise<void> {
  if (!memory) {
    try {
      await withStore('readwrite', (s) => s.delete(id));
      return;
    } catch {
      memory = [];
    }
  }
  memory = memory.filter((k) => k.id !== id);
}
