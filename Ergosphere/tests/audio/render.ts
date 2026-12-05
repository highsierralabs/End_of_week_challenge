// Rendering the sound engine offline for the tests of plan T28, fed as the host feeds it: strain
// samples on an even grid of simulation time arrive frame by frame (60 a second) as the
// simulation reaches them, each frame with the clock message, and the engine renders the audio
// between frames in blocks of 128.
//
// The one thing to know before changing anything: this file is not named *.test.ts on purpose,
// so importing it registers no tests twice.
import { SoundEngine } from '../../src/audio/engine';
import { type ToSound } from '../../src/audio/protocol';
import { SIM_TIME_S } from '../../src/contracts/units';

export const FS = 48000;
const FRAME_S = 1 / 60;

export interface RenderOptions {
  /** The strain (plus, cross) at simulation time t (sim units). */
  readonly strain: (t: number) => readonly [number, number];
  /** Grid step and the simulation time the scene starts at (sim units). */
  readonly dt: number;
  readonly tStart: number;
  /** Samples of history before tStart that the host sends at once (as it does when sound starts). */
  readonly prefill: number;
  /** Simulation seconds per wall second. */
  readonly warp: number;
  /** Wall seconds of audio to render. */
  readonly seconds: number;
  /** Wall time intervals during which the simulation is paused. */
  readonly pauses?: readonly (readonly [number, number])[];
  /** Wall time intervals during which the audio context is suspended: the simulation and its messages go on, the engine renders nothing (the output is silent there). */
  readonly suspends?: readonly (readonly [number, number])[];
  /** Messages sent before anything else (a mix, ambient targets). */
  readonly init?: readonly ToSound[];
  readonly engine?: SoundEngine;
}

export interface Rendered {
  readonly left: Float32Array;
  readonly right: Float32Array;
  /** Per block of 128: the simulation time being read at the block's start (sim units), and the shift. */
  readonly tRead: Float64Array;
  readonly shift: Int16Array;
  readonly started: Uint8Array;
  readonly engine: SoundEngine;
}

export function render(o: RenderOptions): Rendered {
  const engine = o.engine ?? new SoundEngine(FS);
  for (const m of o.init ?? []) engine.handle(m);
  const blocks = Math.ceil((o.seconds * FS) / 128);
  const left = new Float32Array(blocks * 128);
  const right = new Float32Array(blocks * 128);
  const tRead = new Float64Array(blocks);
  const shift = new Int16Array(blocks);
  const started = new Uint8Array(blocks);
  let next = 0;
  let sent = -o.prefill;
  let simT = o.tStart;
  let nextFrame = 0;
  let first = true;
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  for (let b = 0; b < blocks; b++) {
    const wall = (b * 128) / FS;
    if (wall >= nextFrame) {
      nextFrame += FRAME_S;
      const paused = (o.pauses ?? []).some(([a, z]) => wall >= a && wall < z);
      if (!paused && !first) simT += (o.warp * FRAME_S) / SIM_TIME_S;
      // Every grid sample the simulation has reached.
      const upTo = Math.floor((simT - o.tStart) / o.dt + 1e-9);
      if (upTo >= sent) {
        const n = upTo - sent + 1;
        const plus = new Float64Array(n);
        const cross = new Float64Array(n);
        for (let i = 0; i < n; i++) {
          const [p, x] = o.strain(o.tStart + (sent + i) * o.dt);
          plus[i] = p;
          cross[i] = x;
        }
        engine.handle({ type: 'grid', reset: first ? 'hard' : 'none', t0: o.tStart + sent * o.dt, dt: o.dt, plus, cross });
        sent = upTo + 1;
      }
      engine.handle({ type: 'clock', rate: paused ? 0 : o.warp / SIM_TIME_S, hold: false });
      first = false;
    }
    tRead[b] = engine.chirp.tRead;
    l.fill(0);
    r.fill(0);
    if (!(o.suspends ?? []).some(([a, z]) => wall >= a && wall < z)) engine.process(l, r);
    shift[b] = engine.chirp.shift;
    started[b] = engine.chirp.state === 'playing' ? 1 : 0;
    left.set(l, next);
    right.set(r, next);
    next += 128;
  }
  return { left, right, tRead, shift, started, engine };
}

/** The simulation time being read at audio sample `i` (linear between block starts). */
export function readTimeAt(run: Rendered, i: number): number {
  const b = Math.min(Math.floor(i / 128), run.tRead.length - 2);
  const f = (i - b * 128) / 128;
  return run.tRead[b]! * (1 - f) + run.tRead[b + 1]! * f;
}
