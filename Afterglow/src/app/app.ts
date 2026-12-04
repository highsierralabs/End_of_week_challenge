// The studio's one object: the song store (T08), the audio host (T07) and the few things the
// views share, made once at boot. The song is chosen in this order: a share link in the address,
// else the song saved on this device, else the first demo, else an empty song.
//
// Before changing it: the views written by other builders type `app` as `{ store; host }`, so
// those two members keep their names and types. Nothing here talks to the worklet: the store
// hands songs to the host, and views call the host only for what the store does not cover.

import { type Signal, signal } from '@preact/signals';
import { MAX_TRACKS, type Song } from '../contracts';
import { type AudioHost, createAudioHost } from '../audio';
import { type SongStorage, type Store, createStorage, createStore, emptySong, readShareFromHash } from '../state';
import { CONTENT, type Content, withDefaultSounds } from './content';
import { type Ticker, createTicker } from './ticker';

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
  /** A sentence to show once after boot ("That link could not be read"), or empty. */
  notice: string;
  /**
   * The latest peak of each track, by track index, written about 45 times a second from the
   * host's frames. Read them only through Meter (which subscribes without rendering), never in a
   * render function.
   */
  levels: readonly Signal<number>[];
  /** Load a song as a visitor's choice (demo, library, new): one undo step back to the old one. */
  open(song: Song): void;
}

/** Drop a share fragment from the address, so a reload restores the edited song, not the link. */
function clearShareHash(): void {
  if (!location.hash.startsWith('#s=')) return;
  try {
    history.replaceState(history.state, '', location.pathname + location.search);
  } catch {
    // Some embedded browsers refuse; the song still loads, and a reload would open the link again.
  }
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
  let notice = '';
  if (hash.startsWith('#s=') && !shared) notice = 'That link could not be read, so your last song is open instead.';

  let initial: Song;
  try {
    initial = shared ?? storage.loadCurrent() ?? content.demos()[0]?.song ?? withDefaultSounds(emptySong());
  } catch {
    initial = emptySong();
  }
  const store = createStore({ storage, initial });
  if (shared) {
    // Saved at once: the fragment is about to be dropped, and a reload must find this song.
    storage.saveCurrent(shared);
    clearShareHash();
  }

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
  };

  // A share link pasted into the address of an open studio opens that song too.
  window.addEventListener('hashchange', () => {
    if (!location.hash.startsWith('#s=')) return;
    void readShareFromHash(location.hash).then((song) => {
      if (song) {
        app.open(song);
        storage.saveCurrent(song);
      }
      clearShareHash();
    });
  });

  return app;
}
