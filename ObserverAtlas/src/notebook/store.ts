import { BookError, emptyBook, validate } from './model.ts';
import type { Book } from './model.ts';

type Change<T> = (current: Book) => { book: Book; value: T };
const workingCopies = new Map<string, Book>();
export class BookStore {
  book = emptyBook();
  durable = false;
  reason = '';
  private db: IDBDatabase | null = null;
  private channel: BroadcastChannel | null = null;
  private closed = false;
  private onChange: () => void;
  readonly name: string;
  constructor(scope: string, onChange: () => void) {
    this.name = 'observers-atlas:notebook:1:' + scope;
    this.onChange = onChange;
  }
  async open() {
    if (workingCopies.has(this.name)) {
      this.fallback('Using this session’s working copy.');
      return;
    }
    try {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        let abandoned = false;
        const request = indexedDB.open(this.name, 1);
        const timeout = setTimeout(() => {
          abandoned = true;
          reject(Error('Storage did not open.'));
        }, 2500);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('ledger'))
            request.result.createObjectStore('ledger');
        };
        request.onerror = () => {
          clearTimeout(timeout);
          reject(request.error);
        };
        request.onblocked = () => {
          clearTimeout(timeout);
          abandoned = true;
          reject(Error('Another window holds the store.'));
        };
        request.onsuccess = () => {
          clearTimeout(timeout);
          if (abandoned) request.result.close();
          else resolve(request.result);
        };
      });
      if (this.closed) {
        db.close();
        return;
      }
      this.db = db;
      this.db.onversionchange = () => this.fallback('Browser storage changed.');
      this.durable = true;
      await this.refresh();
      try {
        this.channel = new BroadcastChannel(this.name);
        this.channel.onmessage = () => void this.refresh().then(() => this.onChange());
      } catch {
        /* Focus also refreshes the book. */
      }
    } catch {
      this.fallback('Browser storage is unavailable.');
    }
  }
  private fallback(reason: string) {
    this.db?.close();
    this.db = null;
    this.channel?.close();
    this.channel = null;
    this.durable = false;
    this.reason = reason;
    this.book = workingCopies.get(this.name) ?? this.book;
    workingCopies.set(this.name, this.book);
  }
  private transaction<T>(
    mode: IDBTransactionMode,
    change: Change<T>,
  ): Promise<{ book: Book; value: T }> {
    const db = this.db!;
    return new Promise((resolve, reject) => {
      const tx = db.transaction('ledger', mode),
        store = tx.objectStore('ledger'),
        get = store.get('book');
      let result: { book: Book; value: T }, failure: unknown;
      get.onsuccess = () => {
        try {
          let current: Book;
          try {
            current = get.result === undefined ? emptyBook() : validate(get.result);
          } catch {
            throw Error('Stored notebook could not be read.');
          }
          this.book = current;
          result = change(current);
          if (mode === 'readwrite') store.put(result.book, 'book');
        } catch (e) {
          failure = e;
          tx.abort();
        }
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(failure ?? tx.error ?? Error('Storage transaction failed.'));
    });
  }
  async refresh() {
    if (this.db) {
      try {
        const r = await this.transaction('readonly', (current) => ({ book: current, value: null }));
        this.book = r.book;
      } catch {
        this.fallback('The saved notebook could not be read.');
      }
    } else this.book = workingCopies.get(this.name) ?? this.book;
  }
  async change<T>(fn: Change<T>): Promise<T> {
    if (this.db) {
      try {
        const result = await this.transaction('readwrite', fn);
        this.book = result.book;
        try {
          this.channel?.postMessage(true);
        } catch {
          /* The transaction has already committed. */
        }
        return result.value;
      } catch (e) {
        if (e instanceof BookError) throw e;
        this.fallback('This browser could not finish writing.');
      }
    }
    const result = fn(workingCopies.get(this.name) ?? this.book);
    this.book = result.book;
    workingCopies.set(this.name, this.book);
    return result.value;
  }
  close() {
    this.closed = true;
    this.channel?.close();
    this.db?.close();
  }
}
