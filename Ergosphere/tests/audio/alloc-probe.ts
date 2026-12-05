// An entry point, not a test: engine.slow.test.ts bundles it and runs it in a plain Node process
// with the collector exposed, and reads the line it prints. Under vitest every import is reached
// through a module object, which keeps the JIT from inlining the small DSP calls, so numbers are
// boxed there that are not boxed in a browser's audio thread; plain Node measures the real thing.
//
// The one thing to know before changing anything: it prints one line, "bytes-per-block <n>", and
// nothing else, for the test to parse. Argument: 'all', 'chirp' or 'bed'.
import { SoundEngine } from '../../src/audio/engine';
import { SIM_TIME_S } from '../../src/contracts/units';

const gc = (globalThis as { gc?: () => void }).gc;
if (!gc) throw new Error('run with --expose-gc');
const which = process.argv[2] ?? 'all';
const engine = new SoundEngine(48000);
const f = 1e-3;
const dt = 1 / (32 * f) / SIM_TIME_S;
const n = 4096;
const plus = new Float64Array(n);
const cross = new Float64Array(n);
for (let i = 0; i < n; i++) {
  plus[i] = 1e-21 * Math.cos(2 * Math.PI * f * i * dt * SIM_TIME_S);
  cross[i] = 0.5 * plus[i]!;
}
if (which !== 'bed') {
  engine.handle({ type: 'grid', reset: 'hard', t0: 0, dt, plus, cross });
  engine.handle({ type: 'clock', rate: 1 / SIM_TIME_S, hold: false });
}
if (which !== 'chirp') engine.handle({ type: 'ambient', drone: 1, droneHz: 60, bright: 1, roar: 1, creak: 1, wind: 1 });
const l = new Float32Array(128);
const r = new Float32Array(128);
// Long enough for the optimising compiler to take over, as it does in a worklet that runs for minutes.
for (let b = 0; b < 40000; b++) engine.process(l, r);
gc();
const before = process.memoryUsage().heapUsed;
const blocks = 2000;
for (let b = 0; b < blocks; b++) engine.process(l, r);
console.log(`bytes-per-block ${(process.memoryUsage().heapUsed - before) / blocks}`);
