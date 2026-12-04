// The export worker: renders a song off line with the same engine the AudioWorklet plays
// (`renderSong`), encodes it as a 16-bit WAV here, off the main thread, and transfers the file
// back. One worker per render; the host terminates it to cancel.
//
// Before changing: this is a module Worker bundled by Vite from `new URL(..., import.meta.url)`
// in browser.ts. It may import pure layers and wav.ts, nothing that touches the DOM.

import { renderSong } from '../dsp/engine';
import { REGISTRY } from '../dsp/registry';
import { type FromRenderWorker, type RenderJob } from './protocol';
import { encodeWav } from './wav';

const post = (msg: FromRenderWorker, transfer: Transferable[] = []): void => {
  (self as unknown as { postMessage(m: unknown, t: Transferable[]): void }).postMessage(msg, transfer);
};

self.onmessage = (e: MessageEvent<RenderJob>) => {
  const job = e.data;
  try {
    const t0 = performance.now();
    const result = renderSong(job.song, REGISTRY, {
      sampleRate: job.sampleRate,
      tail: job.tail,
      section: job.section,
      loops: job.loops,
      onProgress: (fraction) => post({ type: 'progress', fraction }),
    });
    const wav = encodeWav(result.left, result.right, result.sampleRate);
    post({ type: 'done', wav, frames: result.left.length, ms: performance.now() - t0 }, [wav]);
  } catch (err) {
    post({ type: 'error', message: err instanceof Error ? err.message : String(err) });
  }
};
