// The studio's one object: the song store (T08), the audio host (T07) and the few things the
// views share, made once at boot. The song is chosen in this order: a share link in the address,
// else the song saved on this device, else the first demo, else an empty song.
//
// Before changing it: the views written by other builders type `app` as `{ store; host }`, so
// those two members keep their names and types. Nothing here talks to the worklet: the store
// hands songs to the host, and views call the host only for what the store does not cover.
// A share link stays in the address until its song is saved where a reload finds it
// (`storage.persistent`): the link is the only copy otherwise.

import { type Signal, signal } from '@preact/signals';
import { MAX_TRACKS, type Song } from '../contracts';
import { type AudioHost, createAudioHost } from '../audio';
import { type SongStorage, type Store, createStorage, createStore, emptySong, newId, readShareFromHash } from '../state';
import { CONTENT, type Content, withDefaultSounds } from './content';
import { type Ticker, createTicker } from './ticker';

/** A sentence for the visitor, shown by the shell as a toast. */
export interface Notice {
  text: string;
  tone: 'ok' | 'warn' | 'danger';
}

export interface App {
  store: Store;
  host: AudioHost;
  /** The same storage the store saves to: preferences and the song library. */
  storage: SongStorage;
  content: Content;
  /** The one animation loop; subscribe to follow the playhead without signals. */
  ticker: Ticker;
  /** The song on screen came from a share link; the Start button plays it at once. */
  shared: boolean;
  /** The sentence boot left for the visitor ("That link could not be read"), or empty. Also sent through onNotice. */
  notice: string;
  /**
   * The latest peak of each track, by track index, written about 45 times a second from the
   * host's frames. Read them only through Meter (which subscribes without rendering), never in a
   * render function.
   */
  levels: readonly Signal<number>[];
  /** Load a song as a visitor's choice (demo, library, new): one undo step back to the old one. */
  open(song: Song): void;
  /**
   * Hear the app's notices (a share link that could not be read or kept). Notices sent before the
   * first listener are held and delivered to it. Returns the function that stops listening.
   */
  onNotice(fn: (notice: Notice) => void): () => void;
}

/** The sentence boot shows when a share link could not be decoded. */
export const NOTICE_BAD_LINK_BOOT = 'That link could not be read, so your last song is open instead.';
/** The sentence shown when a share link pasted into an open studio could not be decoded. */
export const NOTICE_BAD_LINK = 'That link could not be read. The song on screen is unchanged.';
/** The sentence shown when a shared song could not be saved on this device, so its link is kept. */
export const NOTICE_NOT_KEPT =
  'This browser is not keeping data, so the link stays in the address. Bookmark it, or save a song file from Export and share.';

/** Drop a share fragment from the address, so a reload restores the edited song, not the link. */
function clearShareHash(): void {
  if (!location.hash.startsWith('#s=')) return;
  try {
    history.replaceState(history.state, '', location.pathname + location.search);
  } catch {
    // Some embedded browsers refuse; the song still loads, and a reload would open the link again.
  }
}

/** A copy of the song for the library: the same music under a new id, so it never overwrites an earlier copy. */
export function libraryCopy(song: Song): Song {
  return { ...song, id: newId() };
}

/**
 * Save a song that came from a share link as the current song, and drop the link from the
 * address only if the save is durable. Returns false when the song lives only in this page.
 */
function keepShared(storage: SongStorage, song: Song): boolean {
  storage.saveCurrent(song);
  if (!storage.persistent) return false;
  clearShareHash();
  return true;
}

export async function createApp(content: Content = CONTENT): Promise<App> {
  const storage = createStorage();
  const hash = location.hash;
  let shared: Song | null = null;
  try {
    shared = await readShareFromHash(hash);
  } catch {
    shared = null;
  }

  const pending: Notice[] = [];
  const listeners = new Set<(n: Notice) => void>();
  const say = (text: string, tone: Notice['tone'] = 'warn') => {
    const n = { text, tone };
    if (listeners.size === 0) pending.push(n);
    else for (const fn of listeners) fn(n);
  };

  let notice = '';
  if (hash.startsWith('#s=') && !shared) notice = NOTICE_BAD_LINK_BOOT;

  let initial: Song;
  try {
    initial = shared ?? storage.loadCurrent() ?? content.demos()[0]?.song ?? withDefaultSounds(emptySong());
  } catch {
    initial = emptySong();
  }
  const store = createStore({ storage, initial });
  // Saved at once, so a reload finds this song; the link goes only when the save is durable.
  if (shared && !keepShared(storage, shared)) notice = NOTICE_NOT_KEPT;
  if (notice) say(notice);

  const host = createAudioHost();
  store.attachHost(host);
  // The store updates audioState only when an engine frame arrives; starting and failing do not
  // send frames, so follow the host's own state changes too.
  host.onState(() => {
    store.audioState.value = host.state;
  });

  const levels = Array.from({ length: MAX_TRACKS }, () => signal(0));
  host.onFrame((frame) => {
    for (let i = 0; i < levels.length; i++) levels[i]!.value = frame.peaks[i] ?? 0;
  });

  // A pending save is half a second behind the last edit; leaving the page must not lose it.
  const saveNow = () => {
    if (store.dirty.peek()) {
      storage.saveCurrent(store.song.peek());
      store.dirty.value = false;
    }
  };
  window.addEventListener('pagehide', saveNow);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') saveNow();
  });

  const app: App = {
    store,
    host,
    storage,
    content,
    ticker: createTicker(() => host.positionNow()),
    shared: shared !== null,
    notice,
    levels,
    open(song: Song) {
      store.stop();
      store.load(song, { keepHistory: true });
    },
    onNotice(fn) {
      listeners.add(fn);
      for (const n of pending.splice(0)) fn(n);
      return () => listeners.delete(fn);
    },
  };

  // A share link pasted into the address of an open studio opens that song too. Decoding takes a
  // moment, so only the latest navigation may act, and only while its link is still the address.
  let navigation = 0;
  window.addEventListener('hashchange', () => {
    const wanted = location.hash;
    if (!wanted.startsWith('#s=')) return;
    const mine = ++navigation;
    const current = () => mine === navigation && location.hash === wanted;
    let reading: Promise<Song | null>;
    try {
      reading = readShareFromHash(wanted);
    } catch {
      reading = Promise.resolve(null);
    }
    // One `then` with both handlers: the song opens on the first turn after the decode settles.
    void reading.then(
      (song) => {
        if (!current()) return;
        if (!song) {
          clearShareHash();
          say(NOTICE_BAD_LINK);
          return;
        }
        app.open(song);
        if (!keepShared(storage, song)) say(NOTICE_NOT_KEPT);
      },
      () => {
        if (!current()) return;
        clearShareHash();
        say(NOTICE_BAD_LINK);
      },
    );
  });

  return app;
}
