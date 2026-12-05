// The AudioWorklet processor (plan T28): one SoundEngine playing in the audio thread. Port
// messages go to `engine.handle`, each 128-frame block to `engine.process`, and about ten times
// a second the engine's status goes back to the host (never in quiet mode, which the offline
// browser check uses).
//
// The one thing to know before changing anything: this file is bundled into one self-contained
// script (browser.ts loads it with Vite's `?worker&url`, the way ../Afterglow/src/audio does), and
// it runs in an AudioWorkletGlobalScope, which has no DOM, no `performance` and no timers. Import
// only the engine and its pure pieces. Messages given in `processorOptions.init` are applied in
// the constructor, before the first block: an OfflineAudioContext renders without waiting for
// the port, so that is how the offline browser check feeds it. `process` allocates nothing: the
// status is one record the engine refills (postMessage clones it), and a one-channel output is
// handed to the engine with no right channel instead of a scratch array of its length.
import { SoundEngine } from './engine';
import { PROCESSOR_NAME, type FromSound, type ToSound } from './protocol';

declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}

interface Options {
  readonly processorOptions?: { readonly init?: readonly ToSound[]; readonly seed?: number; readonly quiet?: boolean };
}

class SoundProcessor extends AudioWorkletProcessor {
  private readonly engine: SoundEngine;
  private faulted = false;
  private readonly quiet: boolean;

  constructor(options?: Options) {
    super(options);
    const opts = options?.processorOptions;
    this.engine = new SoundEngine(sampleRate, opts?.seed ?? 1);
    this.quiet = opts?.quiet === true;
    try {
      for (const msg of opts?.init ?? []) this.engine.handle(msg);
    } catch (err) {
      this.fault(err);
    }
    this.port.onmessage = (e: MessageEvent<ToSound>) => {
      try {
        this.engine.handle(e.data);
      } catch (err) {
        this.fault(err);
      }
    };
  }

  process(_inputs: Float32Array[][], outputs: Float32Array[][]): boolean {
    const out = outputs[0];
    if (!out || out.length === 0) return true;
    const l = out[0]!;
    const r = out[1] ?? null;
    if (this.faulted) return true;
    try {
      this.engine.process(l, r);
      if (this.engine.statusDue) {
        if (this.quiet) this.engine.skipStatus();
        else this.port.postMessage(this.engine.status() satisfies FromSound);
      }
    } catch (err) {
      // An engine bug must not flood the console: report once, then stay silent.
      l.fill(0);
      r?.fill(0);
      this.fault(err);
    }
    return true;
  }

  private fault(err: unknown): void {
    if (this.faulted) return;
    this.faulted = true;
    const msg: FromSound = { type: 'fault', detail: err instanceof Error ? `${err.name}: ${err.message}` : String(err) };
    this.port.postMessage(msg);
  }
}

registerProcessor(PROCESSOR_NAME, SoundProcessor);
