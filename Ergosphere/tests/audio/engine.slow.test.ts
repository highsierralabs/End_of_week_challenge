// The engine's `process` allocates nothing (plan T28's check; AGENTS.md: an audio `process` is a
// hot loop), and what a second of audio costs on this machine.
//
// Two measurements. In this process: a minute of audio with the chirp shifted and every ambient
// voice on, the heap compared before and after (retained growth). In a plain Node process with
// the collector exposed (alloc-probe.ts, bundled first): the bytes a block allocates with no
// collection in between, after the optimising compiler has taken over. The second is the strict
// one; vitest's own module wrapping boxes numbers that a browser's audio thread does not (see
// alloc-probe.ts), so it is measured outside vitest.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../../src/audio/engine';
import { SIM_TIME_S } from '../../src/contracts/units';

describe('the engine in the audio thread', () => {
  it('keeps no memory while processing, and runs far faster than real time', () => {
    const fs = 48000;
    const engine = new SoundEngine(fs);
    const f = 1e-3;
    const dt = 1 / (32 * f) / SIM_TIME_S;
    const n = 4096;
    const plus = new Float64Array(n);
    const cross = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      plus[i] = 1e-21 * Math.cos(2 * Math.PI * f * i * dt * SIM_TIME_S);
      cross[i] = 1e-21 * Math.sin(2 * Math.PI * f * i * dt * SIM_TIME_S);
    }
    engine.handle({ type: 'grid', reset: 'hard', t0: 0, dt, plus, cross });
    engine.handle({ type: 'clock', rate: 1 / SIM_TIME_S, hold: false });
    engine.handle({ type: 'ambient', drone: 1, droneHz: 60, bright: 1, roar: 1, creak: 1, wind: 1 });
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    for (let b = 0; b < 4000; b++) engine.process(l, r);
    const gc = (globalThis as { gc?: () => void }).gc;
    gc?.();
    const before = process.memoryUsage().heapUsed;
    const blocks = Math.round((60 * fs) / 128);
    const began = performance.now();
    for (let b = 0; b < blocks; b++) engine.process(l, r);
    const ms = performance.now() - began;
    gc?.();
    const after = process.memoryUsage().heapUsed;
    console.log(`engine: 60 s of audio in ${ms.toFixed(0)} ms (${((ms / 60000) * 100).toFixed(2)} percent of real time); retained heap ${after - before} bytes (gc ${gc ? 'forced' : 'not exposed: run with NODE_OPTIONS=--expose-gc for this figure'})`);
    expect(engine.chirp.shift).toBe(16);
    if (gc) expect(after - before).toBeLessThan(64 * 1024);
    // Wide margin: the audio thread has 2.7 ms for a block; this asks for under 25 percent of real time.
    expect(ms).toBeLessThan(15000);
  });

  it('allocates nothing per block once optimised (plain Node, collector exposed)', async () => {
    const { build } = await import('rolldown');
    const dir = mkdtempSync(join(tmpdir(), 'ergosphere-t28-'));
    try {
      const file = join(dir, 'probe.mjs');
      await build({ input: join(import.meta.dirname, 'alloc-probe.ts'), platform: 'node', output: { file, format: 'esm' }, logLevel: 'silent' });
      const measured = new Map<string, number>();
      for (const which of ['chirp', 'voices', 'bed', 'all', 'worklet-quiet', 'worklet-report', 'worklet-mono']) {
        const run = spawnSync(process.execPath, ['--expose-gc', file, which], { encoding: 'utf8' });
        const m = /bytes-per-block (\S+)/.exec(run.stdout);
        expect(m, run.stderr).not.toBeNull();
        const bytes = Number(m![1]);
        measured.set(which, bytes);
        console.log(`${which.startsWith('worklet') ? which : `engine (${which})`}: ${bytes.toFixed(1)} bytes allocated a call (128 samples; 128 to 384 for worklet-mono)`);
        // One boxed number a block is 16 bytes; anything per sample would be 2,000 or more. The
        // one-channel calls average two blocks (about 34 bytes now); a new scratch array per call,
        // as before the review of 2026-12-05, measured 244.
        expect(bytes).toBeLessThan(64);
      }
      // The wrapper adds nothing to the engine's own figure. Before the review of 2026-12-05 a new
      // status object about ten times a second added about 4 bytes a block (21.7 against 17.5),
      // quiet or not; the same-run figures agree to about 0.1 byte, so 2 bytes is a wide margin.
      expect(measured.get('worklet-report')! - measured.get('all')!).toBeLessThan(2);
      expect(measured.get('worklet-quiet')! - measured.get('all')!).toBeLessThan(2);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
