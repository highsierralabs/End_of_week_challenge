// The AudioWorklet processor: one engine (src/dsp/engine) playing in the audio thread. Port
// messages go to `engine.handle`, each 128-frame block goes to `engine.process`, and whatever
// `engine.drain()` returns is posted back in one message per block, stamped with the audio frame.
//
// Before changing: this file is bundled into one self-contained script (browser.ts loads it with
// Vite's `?worker&url`), and it runs in an AudioWorkletGlobalScope, which has no DOM, no
// `performance`, no timers and no `TextDecoder`. Import only pure layers, and allocate nothing in
// `process` beyond what the engine's own `drain()` returns and the post itself.

import { type ToEngine } from '../contracts';
import { createEngine } from '../dsp/engine';
import { REGISTRY } from '../dsp/registry';
import { PROCESSOR_NAME, type FromWorklet } from './protocol';

declare const sampleRate: number;
declare const currentFrame: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

class EngineProcessor extends AudioWorkletProcessor {
  private readonly engine = createEngine(sampleRate, REGISTRY);
  /** Used when the output has one channel, so the engine always gets a stereo pair. */
  private scratchR = new Float32Array(128);
  private faulted = false;
  /** Song messages taken in so far; each batch carries it (protocol.ts, WorkletBatch.songs). */
  private songs = 0;

  constructor() {
    super();
    this.port.onmessage = (e: MessageEvent<ToEngine>) => {
      try {
        if (e.data.type === 'song') this.songs++;
        this.engine.handle(e.data);
      } catch (err) {
        this.fault(err);
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    if (!out || out.length === 0 || this.faulted) return true;
    const l = out[0]!;
    const n = l.length;
    let r = out[1];
    if (!r) r = n === this.scratchR.length ? this.scratchR : (this.scratchR = new Float32Array(n));
    try {
      this.engine.process(l, r);
      const msgs = this.engine.drain();
      if (msgs.length > 0) {
        const batch: FromWorklet = { at: currentFrame + n, msgs, songs: this.songs };
        this.port.postMessage(batch);
      }
    } catch (err) {
      // An engine bug must not take the page's audio down with an endless stream of errors:
      // report once, then output silence.
      l.fill(0);
      r.fill(0);
      this.fault(err);
    }
    return true;
  }

  private fault(err: unknown): void {
    if (this.faulted) return;
    this.faulted = true;
    const fault: FromWorklet = { fault: err instanceof Error ? `${err.name}: ${err.message}` : String(err) };
    this.port.postMessage(fault);
  }
}

registerProcessor(PROCESSOR_NAME, EngineProcessor);
