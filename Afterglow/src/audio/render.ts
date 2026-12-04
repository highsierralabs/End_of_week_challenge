// Export: runs one render job in a fresh export worker (renderWorker.ts) and turns the WAV it
// sends back into a Blob. Cancel with an AbortSignal: the worker is terminated at once, so a
// long render stops using the CPU the moment the visitor gives up.
//
// Before changing: every path out of `renderWavIn` must terminate the worker and detach the abort
// listener, or a canceled or failed render leaves a thread spinning. That includes a job that
// cannot even be sent (review finding 22).

import { type Song } from '../contracts';
import { type FromRenderWorker, type RenderJob } from './protocol';

/** WAV exports are always 48 kHz (architecture section 8), whatever the AudioContext runs at. */
export const EXPORT_SAMPLE_RATE = 48000;

export interface RenderWavOptions {
  section?: number;
  loops?: number;
  /** Seconds of tail after the last bar; the engine's default (4) when missing. */
  tail?: number;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

function abortError(): Error {
  return typeof DOMException === 'function' ? new DOMException('The render was canceled.', 'AbortError') : Object.assign(new Error('The render was canceled.'), { name: 'AbortError' });
}

/** Render `song` in a worker made by `createWorker` and resolve with an `audio/wav` Blob. */
export function renderWavIn(createWorker: () => Worker, song: Song, opts: RenderWavOptions = {}): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    if (opts.signal?.aborted) {
      reject(abortError());
      return;
    }
    let worker: Worker;
    try {
      worker = createWorker();
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      return;
    }
    const finish = (): void => {
      worker.terminate();
      opts.signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = (): void => {
      finish();
      reject(abortError());
    };
    opts.signal?.addEventListener('abort', onAbort);
    worker.onmessage = (e: MessageEvent<FromRenderWorker>) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        opts.onProgress?.(msg.fraction);
      } else if (msg.type === 'done') {
        finish();
        resolve(new Blob([msg.wav], { type: 'audio/wav' }));
      } else {
        finish();
        reject(new Error(`The render failed: ${msg.message}`));
      }
    };
    worker.onerror = (e: ErrorEvent) => {
      finish();
      reject(new Error(`The render worker failed: ${e.message || 'it could not load'}`));
    };
    const job: RenderJob = { song, sampleRate: EXPORT_SAMPLE_RATE, section: opts.section, loops: opts.loops, tail: opts.tail };
    try {
      // Throws synchronously when the song cannot be cloned or the worker is already gone.
      worker.postMessage(job);
    } catch (err) {
      finish();
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}
