// The test hook: `window.afterglow`, which the smoke test (T18) and the browser checks drive the
// studio through. `state()` returns plain data only, so a Playwright `evaluate` can return it.
//
// Before changing it: keep it small and keep the field names; scripts outside src read them.

import { songTicks } from '../contracts';
import { type App } from './app';
import { formatBarBeat } from './format';

export interface HookState {
  title: string;
  bpm: number;
  swing: number;
  key: string;
  tracks: number;
  sections: number;
  playing: boolean;
  /** Section index, ticks into it, ticks from the top of the song, and the bar.beat readout. */
  position: { section: number; tick: number; songTick: number; barBeat: string };
  songTicks: number;
  audio: string;
  view: string;
  selection: { trackId: string; sectionId: string; clipId: string };
  canUndo: boolean;
  canRedo: boolean;
}

export interface Hook {
  /** True once the studio is on screen. */
  ready: boolean;
  /** Why the studio could not start, or null. */
  error: string | null;
  store: App['store'] | null;
  host: App['host'] | null;
  app: App | null;
  state(): HookState | null;
}

declare global {
  interface Window {
    afterglow?: Hook;
  }
}

export function installHook(): Hook {
  const hook: Hook = {
    ready: false,
    error: null,
    store: null,
    host: null,
    app: null,
    state() {
      const app = hook.app;
      if (!app) return null;
      const { store, host } = app;
      const song = store.song.peek();
      const pos = host.positionNow();
      return {
        title: song.title,
        bpm: song.bpm,
        swing: song.swing,
        key: `${song.key.root}:${song.key.scale}`,
        tracks: song.tracks.length,
        sections: song.sections.length,
        playing: pos.playing,
        position: { section: pos.section, tick: pos.tick, songTick: pos.songTick, barBeat: formatBarBeat(pos.tick) },
        songTicks: songTicks(song),
        audio: host.state,
        view: store.view.peek(),
        selection: { ...store.selection.peek() },
        canUndo: store.canUndo.peek(),
        canRedo: store.canRedo.peek(),
      };
    },
  };
  window.afterglow = hook;
  return hook;
}

/** Fill the hook once the app exists. */
export function attachHook(hook: Hook, app: App): void {
  hook.app = app;
  hook.store = app.store;
  hook.host = app.host;
}
