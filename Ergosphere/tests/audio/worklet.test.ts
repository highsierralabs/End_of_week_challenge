// The AudioWorklet wrapper (src/audio/worklet.ts, plan T28), run in Node against a stand-in for
// the worklet's global scope: a quiet processor makes no reports at all, a reporting one posts the
// same status record each time instead of a new object, and a one-channel output of any block
// length is filled without a scratch array (review 2026-12-05). Whether the wrapper allocates is
// measured in engine.slow.test.ts, outside vitest.
import { describe, expect, it, vi } from 'vitest';
import { SoundEngine } from '../../src/audio/engine';
import { PROCESSOR_NAME, type ToSound } from '../../src/audio/protocol';
import { SIM_TIME_S } from '../../src/contracts/units';
import { registered, type ProcessorLike } from './worklet-globals';

await import('../../src/audio/worklet');

const f = 1e-3;
const dt = 1 / (32 * f) / SIM_TIME_S;
function init(): ToSound[] {
  const n = 4096;
  const plus = new Float64Array(n);
  const cross = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    plus[i] = 1e-21 * Math.cos(2 * Math.PI * f * i * dt * SIM_TIME_S);
    cross[i] = 1e-21 * Math.sin(2 * Math.PI * f * i * dt * SIM_TIME_S);
  }
  return [
    { type: 'grid', reset: 'hard', t0: 0, dt, plus, cross },
    { type: 'clock', rate: 1 / SIM_TIME_S, hold: false },
    { type: 'ambient', drone: 1, droneHz: 60, bright: 1, roar: 1, creak: 1, wind: 1 },
  ];
}

function make(quiet: boolean): { proc: ProcessorLike; engine: SoundEngine } {
  const Ctor = registered.ctor!;
  const proc = new Ctor({ processorOptions: { init: init(), quiet } });
  const engine = (proc as unknown as { engine: SoundEngine }).engine;
  proc.port.keep = true;
  return { proc, engine };
}

/** One second of 128-frame stereo blocks. */
function second(proc: ProcessorLike): void {
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  for (let b = 0; b < 375; b++) proc.process([], [[l, r]]);
}

describe('the worklet wrapper', () => {
  it('registers under the protocol name', () => {
    expect(registered.name).toBe(PROCESSOR_NAME);
  });

  it('in quiet mode neither builds nor posts a status report', () => {
    const { proc, engine } = make(true);
    const status = vi.spyOn(engine, 'status');
    second(proc);
    expect(status).not.toHaveBeenCalled();
    expect(proc.port.posted).toBe(0);
  });

  it('reports about ten times a second, reusing one status record', () => {
    const { proc } = make(false);
    second(proc);
    const log = proc.port.log;
    console.log(`worklet: ${log.length} reports in one second, ${new Set(log).size} distinct objects`);
    expect(log.length).toBeGreaterThanOrEqual(9);
    expect(log.length).toBeLessThanOrEqual(11);
    // In the browser postMessage clones the record; the audio thread itself builds none.
    expect(new Set(log).size).toBe(1);
    expect((log[0] as { type: string }).type).toBe('status');
  });

  it('fills a one-channel output of any block length, as the engine fills its left channel', () => {
    const { proc } = make(true);
    const ref = new SoundEngine(48000, 1);
    for (const m of init()) ref.handle(m);
    const lengths = [128, 256, 128, 384, 512, 128];
    for (const n of lengths) {
      const mono = new Float32Array(n);
      proc.process([], [[mono]]);
      const l = new Float32Array(n);
      const r = new Float32Array(n);
      ref.process(l, r);
      expect(Array.from(mono)).toEqual(Array.from(l));
    }
  });
});
