// A stand-in for the AudioWorkletGlobalScope (plan T28), so the worklet wrapper (src/audio/worklet.ts)
// runs in Node: `sampleRate`, `AudioWorkletProcessor` with a port that records what is posted, and
// `registerProcessor`, which keeps the class it is given. Used by worklet.test.ts and by the
// allocation probe (alloc-probe.ts).
//
// The one thing to know before changing anything: import this before the worklet module, which
// registers its processor while it loads. This file is not named *.test.ts on purpose, so
// importing it registers no tests twice.

export class FakePort {
  /** Messages posted so far, and the last one (kept by reference: the browser would clone it). */
  posted = 0;
  last: unknown = null;
  /** When true every message is kept in `log`; off in the allocation probe. */
  keep = false;
  readonly log: unknown[] = [];
  onmessage: ((e: { readonly data: unknown }) => void) | null = null;
  postMessage(msg: unknown): void {
    this.posted++;
    this.last = msg;
    if (this.keep) this.log.push(msg);
  }
}

export interface ProcessorLike {
  readonly port: FakePort;
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

export type ProcessorCtor = new (options?: unknown) => ProcessorLike;

/** The class the worklet registered, and the name it registered it under. */
export const registered: { ctor: ProcessorCtor | null; name: string } = { ctor: null, name: '' };

const g = globalThis as Record<string, unknown>;
g['sampleRate'] = 48000;
g['AudioWorkletProcessor'] = class {
  readonly port = new FakePort();
};
g['registerProcessor'] = (name: string, ctor: ProcessorCtor): void => {
  registered.ctor = ctor;
  registered.name = name;
};
