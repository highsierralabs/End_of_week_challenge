// The real browser behind the sound's host (plan T28): the AudioContext, the bundled worklet and
// the node. host.ts takes all of this through `SoundEnv`, so Node tests replace it.
//
// The one thing to know before changing anything: the worklet's URL is fetched with a dynamic
// `import('./browser')` only after the context exists, so it costs nothing until the visitor
// wants sound and Node never resolves Vite's `?worker&url` (see browser.ts).
import { type SoundEnv } from './host';

/** Ask Safari for the playback audio session, so the silent switch does not mute the sound. */
function preferPlayback(): void {
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session && session.type !== 'playback') session.type = 'playback';
  } catch {
    // A browser that refuses keeps its default.
  }
}

export function browserSoundEnv(): SoundEnv {
  return {
    createContext() {
      preferPlayback();
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) throw new Error('this browser has no Web Audio.');
      return new Ctx({ latencyHint: 'interactive' });
    },
    async loadWorklet(ctx) {
      if (!ctx.audioWorklet) throw new Error('this browser has no AudioWorklet.');
      const { workletUrl } = await import('./browser');
      await ctx.audioWorklet.addModule(workletUrl);
    },
    createNode(ctx, name) {
      if (typeof AudioWorkletNode !== 'function') throw new Error('this browser has no AudioWorklet.');
      return new AudioWorkletNode(ctx, name, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
    },
  };
}

/**
 * Whether sound may start by itself on the visitor's first gesture: not in an automated browser
 * (the smoke test runs with sound off, architecture.md section 9) unless the address says
 * `?sound=on`, and never with `?sound=off`.
 */
export function autostartAllowed(search: string, webdriver: boolean): boolean {
  const asked = new URLSearchParams(search).get('sound');
  if (asked === 'off') return false;
  if (asked === 'on') return true;
  return !webdriver;
}
