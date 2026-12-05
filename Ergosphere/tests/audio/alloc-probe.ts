// An entry point, not a test: engine.slow.test.ts bundles it and runs it in a plain Node process
// with the collector exposed, and reads the line it prints. Under vitest every import is reached
// through a module object, which keeps the JIT from inlining the small DSP calls, so numbers are
// boxed there that are not boxed in a browser's audio thread; plain Node measures the real thing.
//
// The one thing to know before changing anything: it prints one line, "bytes-per-block <n>", and
// nothing else, for the test to parse. Argument: 'all', 'chirp', 'voices' (the chirp with the (3,3)
// and (2,1) voices of Rev 5 sounding) or 'bed' (the engine alone), or
// 'worklet-quiet', 'worklet-report' or 'worklet-mono' (the AudioWorklet wrapper around it, in a
// stand-in global scope: quiet, reporting ten times a second to a port that drops the message,
// and a one-channel output whose block length changes from call to call). The stand-in globals
// are imported before the worklet module, which registers its processor as it loads.
import { SoundEngine } from '../../src/audio/engine';
import { type ToSound } from '../../src/audio/protocol';
import { SIM_TIME_S } from '../../src/contracts/units';
import { registered } from './worklet-globals';
import '../../src/audio/worklet';

const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) throw new Error('run with --expose-gc');
const which = process.argv[2] ?? 'all';
const f = 1e-3;
const dt = 1 / (32 * f) / SIM_TIME_S;
const n = 4096;
const plus = new Float64Array(n);
const cross = new Float64Array(n);
for (let i = 0; i < n; i++) {
  plus[i] = 1e-21 * Math.cos(2 * Math.PI * f * i * dt * SIM_TIME_S);
  cross[i] = 0.5 * plus[i]!;
}
const msgs: ToSound[] = [];
if (which !== 'bed') {
  if (which === 'voices') {
    // Rev 5: an overtone at 1.5 times the main wave and a low voice at half of it, on the same grid.
    const tone = (r: number, a: number): Float64Array => plus.map((_, i) => a * 1e-21 * Math.cos(2 * Math.PI * r * f * i * dt * SIM_TIME_S));
    msgs.push({ type: 'grid', reset: 'hard', t0: 0, dt, plus, cross, plus3: tone(1.5, 0.25), cross3: tone(1.5, 0.2), plus21: tone(0.5, 0.1), cross21: tone(0.5, 0.08) });
  } else msgs.push({ type: 'grid', reset: 'hard', t0: 0, dt, plus, cross });
  msgs.push({ type: 'clock', rate: 1 / SIM_TIME_S, hold: false });
}
if (which !== 'chirp' && which !== 'voices') msgs.push({ type: 'ambient', drone: 1, droneHz: 60, bright: 1, roar: 1, creak: 1, wind: 1 });

const l = new Float32Array(128);
const r = new Float32Array(128);
let run: () => void;
if (which.startsWith('worklet')) {
  const proc = new registered.ctor!({ processorOptions: { init: msgs, quiet: which === 'worklet-quiet' } });
  const stereo = [[l, r]];
  const monos = [[[new Float32Array(128)]], [[new Float32Array(256)]], [[new Float32Array(384)]]];
  let k = 0;
  const none: Float32Array[][] = [];
  run =
    which === 'worklet-mono'
      ? () => {
          proc.process(none, monos[k]!);
          k = k === 2 ? 0 : k + 1;
        }
      : () => {
          proc.process(none, stereo);
        };
} else {
  const engine = new SoundEngine(48000);
  for (const m of msgs) engine.handle(m);
  run = () => engine.process(l, r);
}
// Long enough for the optimising compiler to take over, as it does in a worklet that runs for minutes.
for (let b = 0; b < 40000; b++) run();
gc();
const before = process.memoryUsage().heapUsed;
const blocks = 4000;
for (let b = 0; b < blocks; b++) run();
console.log(`bytes-per-block ${(process.memoryUsage().heapUsed - before) / blocks}`);
