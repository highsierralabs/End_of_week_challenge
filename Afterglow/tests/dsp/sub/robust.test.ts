// Determinism, block-size independence, the from/to contract, a fuzz of random calls, and the
// speed report (plan T02, Checks 9 to 13).
// Before changing anything here, know that the block-size test expects identical samples: the
// synth's control grid is counted from reset, so a difference here means some state moved on
// process-call boundaries instead of on the grid.

import { describe, expect, it } from 'vitest';
import { Rng } from '../../../src/dsp/core';
import { SUB_PARAMS, type SubSynth } from '../../../src/dsp/sub';
import { SR, Tape, make, peakOf } from './helpers';

type Step = [frame: number, act: (s: SubSynth) => void];

/** A short phrase with chords, a knob move, a mode change and releases. */
const SCRIPT: Step[] = [
  [0, (s) => s.noteOn(48, 0.9)],
  [0, (s) => s.noteOn(55, 0.7)],
  [1003, (s) => s.noteOn(60, 1)],
  [2501, (s) => s.setParam('filter.cutoff', 600)],
  [4097, (s) => s.setParam('lfo.pw', 0.6)],
  [6000, (s) => s.noteOff(55)],
  [7777, (s) => s.noteOn(67, 0.5)],
  [9001, (s) => s.setParam('osc1.shape', 1)],
  [12000, (s) => s.allNotesOff()],
  [15013, (s) => s.setParam('voice.mode', 2)],
  [15013, (s) => s.noteOn(45, 1)],
  [16500, (s) => s.noteOn(52, 1)],
  [19999, (s) => s.noteOff(52)],
  [21000, (s) => s.noteOff(45)],
];
const LENGTH = 40000;

function play(block: number, seed = 7): { L: Float32Array; R: Float32Array } {
  const s = make({ 'voice.glide': 0.05, 'lfo.pitch': 0.3, 'lfo.delay': 0.05 }, seed);
  const L = new Float32Array(LENGTH);
  const R = new Float32Array(LENGTH);
  let pos = 0;
  let k = 0;
  while (pos < LENGTH) {
    while (k < SCRIPT.length && SCRIPT[k]![0] === pos) SCRIPT[k++]![1](s);
    const nextEvent = k < SCRIPT.length ? SCRIPT[k]![0] : LENGTH;
    const n = Math.min(block, nextEvent - pos, LENGTH - pos);
    s.process(L, R, pos, pos + n);
    pos += n;
  }
  return { L, R };
}

function maxDiff(a: Float32Array, b: Float32Array): number {
  let m = 0;
  for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i]! - b[i]!));
  return m;
}

describe('determinism', () => {
  it('gives identical buffers for the same seed and calls', () => {
    const a = play(128);
    const b = play(128);
    expect(maxDiff(a.L, b.L)).toBe(0);
    expect(maxDiff(a.R, b.R)).toBe(0);
  });

  it('differs slightly for different seeds (drift and start phase)', () => {
    const a = play(128, 1);
    const b = play(128, 2);
    expect(maxDiff(a.L, b.L)).toBeGreaterThan(0);
    const db = 20 * Math.log10(peakOf(a.L, a.R) / peakOf(b.L, b.R));
    expect(Math.abs(db)).toBeLessThan(2);
  });

  it('reset makes it as new: the same phrase after reset gives the same samples', () => {
    const s = make({}, 3);
    const t1 = new Tape(0.5);
    s.noteOn(60, 1);
    t1.run(s, 0.5);
    s.reset();
    expect(s.activeVoices()).toBe(0);
    const t2 = new Tape(0.5);
    s.noteOn(60, 1);
    t2.run(s, 0.5);
    expect(maxDiff(t1.L, t2.L)).toBe(0);
  });
});

describe('process contract', () => {
  it('renders the same samples in blocks of 1, 7 and 128 frames', () => {
    const ref = play(128);
    for (const block of [1, 7, 33]) {
      const x = play(block);
      expect(maxDiff(ref.L, x.L), `block ${block}`).toBeLessThan(1e-9);
      expect(maxDiff(ref.R, x.R), `block ${block}`).toBeLessThan(1e-9);
    }
  });

  it('writes only frames [from, to) and overwrites them', () => {
    const s = make();
    s.noteOn(60, 1);
    const L = new Float32Array(200).fill(7);
    const R = new Float32Array(200).fill(7);
    for (let k = 0; k < 20; k++) s.process(L, R, 10, 138);
    for (let i = 0; i < 200; i++) {
      if (i < 10 || i >= 138) {
        expect(L[i]).toBe(7);
        expect(R[i]).toBe(7);
      } else {
        expect(Math.abs(L[i]!)).toBeLessThan(2);
      }
    }
    // Silence overwrites too.
    const q = make();
    const Q = new Float32Array(64).fill(3);
    q.process(Q, Q, 0, 64);
    expect(peakOf(Q)).toBe(0);
  });
});

describe('robustness', () => {
  it('survives 20 000 random calls without NaN, Infinity or a sample beyond 4', () => {
    const rng = new Rng(2026);
    const s = make({}, 11);
    const L = new Float32Array(128);
    const R = new Float32Array(128);
    const wild = [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1e9, 1e9];
    let worst = 0;
    let processed = 0;
    for (let k = 0; k < 20000; k++) {
      const r = rng.next();
      if (r < 0.45) {
        const spec = SUB_PARAMS[rng.int(SUB_PARAMS.length)]!;
        const span = spec.max - spec.min;
        const v = rng.next() < 0.1 ? wild[rng.int(wild.length)]! : spec.min - span + 3 * span * rng.next();
        s.setParam(spec.id, v);
      } else if (r < 0.6) {
        const p = rng.next() < 0.05 ? wild[rng.int(wild.length)]! : rng.int(140) - 6;
        const vel = rng.next() < 0.05 ? wild[rng.int(wild.length)]! : rng.next() * 1.4 - 0.2;
        s.noteOn(p, vel);
      } else if (r < 0.72) {
        s.noteOff(rng.int(128));
      } else if (r < 0.73) {
        s.allNotesOff();
      } else if (r < 0.735) {
        s.reset();
      } else {
        const from = rng.int(64);
        const to = from + 1 + rng.int(128 - from);
        s.process(L, R, from, to);
        processed += to - from;
        for (let i = from; i < to; i++) {
          const a = L[i]!;
          const b = R[i]!;
          if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error(`non-finite at call ${k}`);
          worst = Math.max(worst, Math.abs(a), Math.abs(b));
        }
      }
    }
    expect(processed).toBeGreaterThan(SR * 5);
    expect(worst).toBeLessThanOrEqual(4);
    expect(worst).toBeGreaterThan(0.01);
  });

  it('stays finite with the most extreme patch held for 5 seconds', () => {
    const extreme: Record<string, number> = {};
    for (const p of SUB_PARAMS) extreme[p.id] = p.max;
    extreme['filter.cutoff'] = 30;
    const s = make(extreme);
    for (const p of [0, 24, 60, 100, 127]) s.noteOn(p, 1);
    const t = new Tape(5).run(s, 5);
    for (let i = 0; i < t.L.length; i++) if (!Number.isFinite(t.L[i]!) || !Number.isFinite(t.R[i]!)) throw new Error(`non-finite at ${i}`);
    expect(peakOf(t.L, t.R)).toBeLessThan(1.6);
  });
});

describe('speed', () => {
  it('prints the time to render 10 s of an 8-voice chord', () => {
    const run = (patch: Record<string, number>, label: string): number => {
      const s = make(patch);
      const L = new Float32Array(128);
      const R = new Float32Array(128);
      const blocks = Math.round((10 * SR) / 128);
      const chord = (): void => {
        for (const p of [48, 52, 55, 59, 62, 64, 67, 71]) s.noteOn(p, 0.9);
      };
      chord();
      for (let i = 0; i < blocks / 4; i++) s.process(L, R, 0, 128); // warm up the JIT
      s.reset();
      chord();
      const t0 = performance.now();
      for (let i = 0; i < blocks; i++) s.process(L, R, 0, 128);
      const ms = performance.now() - t0;
      const ns = (ms * 1e6) / (8 * blocks * 128);
      console.log(`speed: ${label}: ${ms.toFixed(0)} ms for 10 s of 8 voices, ${ns.toFixed(0)} ns per voice-sample`);
      expect(s.activeVoices()).toBe(8);
      return ns;
    };
    // A pad with a slow filter sweep (cutoff moves every sample) and PWM, and the default patch.
    const pad = run({ 'osc1.shape': 1, 'osc2.shape': 1, 'lfo.pw': 0.5, 'lfo.rate': 0.5, 'fenv.a': 3, 'fenv.d': 5, 'fenv.s': 0.5, 'aenv.a': 0.5 }, 'PWM pad, filter sweeping');
    const def = run({}, 'default patch');
    const full = run({ 'level.sub': 0.8, 'level.noise': 0.2, 'osc2.sync': 1, 'lfo.cutoff': 0.4 }, 'every source, sync, LFO on cutoff');
    // The plan's budget is 1.2 us per voice-sample; assert a looser bound so a busy machine does not fail the gate.
    for (const ns of [pad, def, full]) expect(ns).toBeLessThan(2400);
  });
});
