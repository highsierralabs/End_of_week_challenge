// The real browser behind the host: the AudioContext, the bundled worklet and export worker, the
// animation clock and the wake-up events. host.ts takes all of this through HostEnv so that Node
// tests can replace it.
//
// Before changing: the worklet and the worker are bundled by Vite from the two URL forms below,
// and both must stay exactly in these forms. `?worker&url` emits the worklet as one self-contained
// file and gives its URL relative to the page (base './'); `new Worker(new URL(...,
// import.meta.url))` is the pattern Vite rewrites for the export worker. Nothing else in the app
// may import worklet.ts or renderWorker.ts directly.

import { type HostEnv } from './host';
import workletUrl from './worklet.ts?worker&url';

/** Ask Safari for the playback audio session, so the iPhone's silent switch does not mute us. */
function preferPlayback(): void {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    // A browser that refuses keeps its default; sound still starts.
  }
}

export function browserEnv(): HostEnv {
  return {
    createContext() {
      preferPlayback();
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) throw new Error('this browser has no Web Audio.');
      return new Ctx({ latencyHint: 'interactive' });
    },
    workletUrl,
    createNode(ctx, name) {
      if (typeof AudioWorkletNode !== 'function') throw new Error('this browser has no AudioWorklet.');
      return new AudioWorkletNode(ctx, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    },
    createRenderWorker() {
      return new Worker(new URL('./renderWorker.ts', import.meta.url), { type: 'module' });
    },
    requestFrame(cb) {
      // requestAnimationFrame does not run in a hidden tab; a timer still does.
      if (document.hidden || typeof requestAnimationFrame !== 'function') setTimeout(cb, 16);
      else requestAnimationFrame(() => cb());
    },
    nowMs: () => performance.now(),
    pageSeconds: () => performance.now() / 1000,
    onWake(cb) {
      const onVisible = (): void => {
        if (!document.hidden) cb();
      };
      const opts = { capture: true, passive: true } as const;
      window.addEventListener('pointerdown', cb, opts);
      window.addEventListener('keydown', cb, opts);
      window.addEventListener('pageshow', cb);
      document.addEventListener('visibilitychange', onVisible);
      return () => {
        window.removeEventListener('pointerdown', cb, opts);
        window.removeEventListener('keydown', cb, opts);
        window.removeEventListener('pageshow', cb);
        document.removeEventListener('visibilitychange', onVisible);
      };
    },
  };
}
