// GW190412 heard (plan T28 Rev 5): an unequal pair, whose wave carries the (3,3) harmonic at one
// and a half times the main (2,2) wave's frequency (and the weaker (2,1) at half of it). The real
// simulation core plays the scenario frame by frame at its own warp (0.05), the host's feed splits
// each frame's history into the main wave and the harmonics, and the engine renders the audio.
// The listen-test proxies: the short-time spectrum of the output shows two ridges at a ratio of
// 1.5, the second as strong against the first as the computed strain says, and neither ridge
// wobbles at the orbital rate (the flutter the single-tone demodulator of Revs 1 to 4 made of the
// sum, measured here on the same run for comparison).
import { describe, expect, it } from 'vitest';
import { Captioner, OVERTONE_SAY } from '../../src/audio/captions';
import { SoundEngine } from '../../src/audio/engine';
import { ChirpFeed } from '../../src/audio/feed';
import { type GridMsg } from '../../src/audio/protocol';
import { type SimSnapshot } from '../../src/contracts/sim';
import { SIM_TIME_S } from '../../src/contracts/units';
import { MERGER_SYSTEM_ID, SimCore } from '../../src/sim/core/core';
import { waveSystemDef } from '../../src/sim/systems/gw/engine';
import { GW_SYSTEM_ID, isGwExtra } from '../../src/sim/systems/gw/wire';
import { mergerSystemDef } from '../../src/sim/systems/merger/engine';
import { scenarios } from '../../src/sim/systems/merger/scenarios';
import { isMergerExtra } from '../../src/sim/systems/merger/wire';
import { detrend2, hannSpectrum, peakIn, rippleAt } from './spectrum';

const FS = 48000;
const FRAME = 800;
const WARP = 0.05;

interface Sent {
  t: number;
  /** |h| of the main wave, the (3,3) and the (2,1), each polarisation. */
  readonly v: readonly [number, number, number, number, number, number];
}

interface Run {
  /** Mono (left plus right) of Rev 5's engine and of an engine fed the full strain as one wave (Revs 1 to 4). */
  readonly now: Float32Array;
  readonly before: Float32Array;
  /** Per block of 128: the simulation time being read, the shift, the engine's (3,3) and (2,1) ratios. */
  readonly tRead: number[];
  readonly shift: number[];
  readonly overtone: number[];
  readonly lowVoice: number[];
  readonly sent: Sent[];
  /** The captions the controller's captioner would raise from the engine's reports. */
  readonly captions: string[];
  tHandOver: number;
  tPeak: number;
  ringRatio33: number;
}

function play(seconds: number): Run {
  const scene = scenarios.find((s) => s.id === 'gw190412')!.build();
  const core = new SimCore({ systems: [mergerSystemDef, waveSystemDef] });
  core.handle({ type: 'load', scene });
  const engine = new SoundEngine(FS);
  const old = new SoundEngine(FS);
  const feed = new ChirpFeed();
  const captions = new Captioner();
  const frames = Math.ceil(seconds * 60);
  const run: Run = { now: new Float32Array(frames * FRAME), before: new Float32Array(frames * FRAME), tRead: [], shift: [], overtone: [], lowVoice: [], sent: [], captions: [], tHandOver: Number.NaN, tPeak: Number.NaN, ringRatio33: Number.NaN };
  let snap = core.handle({ type: 'advance', until: core.world.t, budgetMs: Infinity }) as SimSnapshot;
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  const l2 = new Float32Array(128);
  const r2 = new Float32Array(128);
  let at = 0;
  for (let f = 0; f < frames; f++) {
    if (f > 0) snap = core.handle({ type: 'advance', until: core.world.t + WARP / 60 / SIM_TIME_S, budgetMs: Infinity }) as SimSnapshot;
    const gw = snap.extras[GW_SYSTEM_ID];
    const merger = snap.extras[MERGER_SYSTEM_ID];
    if (!isGwExtra(gw) || !isMergerExtra(merger)) throw new Error('the scenario lacks its systems');
    const a = merger.active[0];
    if (a) {
      run.tHandOver = a.tHandOver;
      run.tPeak = a.tPeak;
    }
    const ring = merger.last?.rings?.find((m) => m.l === 3 && m.m === 3);
    if (ring) run.ringRatio33 = ring.ratio;
    const msg = feed.update(gw, scene.observer);
    if (msg) {
      engine.handle(msg);
      if (msg.type === 'grid') {
        // Revs 1 to 4 sent the full strain as one wave: the sum of the three.
        const add = (x: Float64Array, y?: Float64Array, z?: Float64Array): Float64Array => x.map((v, i) => v + (y?.[i] ?? 0) + (z?.[i] ?? 0));
        const whole: GridMsg = { type: 'grid', reset: msg.reset, t0: msg.t0, dt: msg.dt, plus: add(msg.plus, msg.plus3, msg.plus21), cross: add(msg.cross, msg.cross3, msg.cross21) };
        old.handle(whole);
        for (let i = 0; i < msg.plus.length; i++) {
          run.sent.push({ t: msg.t0 + i * msg.dt, v: [Math.abs(msg.plus[i]!), Math.abs(msg.cross[i]!), Math.abs(msg.plus3?.[i] ?? 0), Math.abs(msg.cross3?.[i] ?? 0), Math.abs(msg.plus21?.[i] ?? 0), Math.abs(msg.cross21?.[i] ?? 0)] });
        }
      } else old.handle(msg);
    }
    const clock = { type: 'clock', rate: WARP / SIM_TIME_S, hold: merger.active.length > 0 } as const;
    engine.handle(clock);
    old.handle(clock);
    for (let k = 0; k < FRAME; k += 128) {
      const n = Math.min(128, FRAME - k);
      run.tRead.push(engine.chirp.tRead);
      for (const b of [l, r, l2, r2]) b.fill(0);
      engine.process(l.subarray(0, n), r.subarray(0, n));
      old.process(l2.subarray(0, n), r2.subarray(0, n));
      run.shift.push(engine.chirp.shift);
      const st = engine.status();
      run.overtone.push(st.overtone ?? 0);
      run.lowVoice.push(st.lowVoice ?? 0);
      const said = captions.status(st, WARP, at / FS);
      if (said) run.captions.push(said);
      for (let i = 0; i < n; i++) {
        run.now[at + i] = l[i]! + r[i]!;
        run.before[at + i] = l2[i]! + r2[i]!;
      }
      at += n;
    }
  }
  return run;
}

/** Block index to its first sample (blocks are 128 samples except the last of each 800-sample frame). */
const sampleOf = (b: number): number => Math.floor(b / 7) * FRAME + (b % 7) * 128;

interface Frame {
  readonly t: number;
  readonly f1: number;
  readonly a1: number;
  readonly f2: number;
  readonly a2: number;
  readonly f0: number;
  readonly a0: number;
}

/** Ridges of the main wave (f1), the (3,3) (f2, near 1.5 f1) and the (2,1) (f0, near 0.5 f1), frame by frame. */
function ridges(x: Float32Array, from: number, to: number, win: number, hop: number): Frame[] {
  const size = 4 * win;
  const out: Frame[] = [];
  for (let s = from; s + win <= to; s += hop) {
    const mag = hannSpectrum(x, s, win, size);
    const p1 = peakIn(mag, FS, size, 40, 4000);
    const p2 = peakIn(mag, FS, size, 1.3 * p1.f, 1.7 * p1.f);
    const p0 = peakIn(mag, FS, size, 0.35 * p1.f, 0.65 * p1.f);
    out.push({ t: (s + win / 2) / FS, f1: p1.f, a1: p1.amp, f2: p2.f, a2: p2.amp, f0: p0.f, a0: p0.amp });
  }
  return out;
}

/**
 * The flutter of one ridge: its log-amplitude and its frequency, less a slow quadratic trend over
 * the stretch, fitted against the orbit's own phase as heard. A ripple of depth m in amplitude
 * puts sidebands m/2 beside the line; a frequency ripple of deviation d at rate fm puts beta/2,
 * beta = d / fm (small-index FM). Returned in decibels against the line.
 */
function flutterDb(fr: readonly Frame[], pick: (q: Frame) => [number, number], orbitHz: (q: Frame) => number): number {
  const t = fr.map((q) => q.t);
  const la = fr.map((q) => Math.log(pick(q)[1]));
  const f = fr.map((q) => pick(q)[0]);
  const phase: number[] = [];
  let ph = 0;
  for (let i = 0; i < fr.length; i++) {
    if (i > 0) ph += 2 * Math.PI * 0.5 * (orbitHz(fr[i]!) + orbitHz(fr[i - 1]!)) * (t[i]! - t[i - 1]!);
    phase.push(ph);
  }
  const m = rippleAt(phase, detrend2(t, la));
  const fm = fr.reduce((s, q) => s + orbitHz(q), 0) / fr.length;
  const beta = rippleAt(phase, detrend2(t, f)) / fm;
  return 20 * Math.log10(Math.max((m + beta) / 2, 1e-12));
}

describe('GW190412 at the scenario\'s warp', () => {
  it('sounds the (3,3) overtone as a second voice a fifth up, as strong as the strain says, with no flutter', () => {
    const run = play(23);
    expect(Number.isFinite(run.tHandOver)).toBe(true);
    expect(Number.isFinite(run.tPeak)).toBe(true);
    const blockAt = (t: number): number => run.tRead.findIndex((x) => x >= t);
    // From two orbits after the hand-over (the history fades the harmonics in over the first,
    // plan T25 Rev 5) to 0.1 s of source time before the peak, where the sweep gets fast.
    const orbitSim = 1 / 15.5 / SIM_TIME_S;
    const b0 = blockAt(run.tHandOver + 2 * orbitSim);
    const b1 = blockAt(run.tPeak - 0.1 / SIM_TIME_S);
    expect(b0).toBeGreaterThan(0);
    expect(b1).toBeGreaterThan(b0);
    const shifts = new Set(run.shift.slice(b0, b1));
    expect(shifts.size).toBe(1);
    const k = [...shifts][0]!;
    const win = 8192;
    const hop = 960;
    const now = ridges(run.now, sampleOf(b0), sampleOf(b1), win, hop);
    const before = ridges(run.before, sampleOf(b0), sampleOf(b1), win, hop);
    // The read time of a frame's middle, and what the strain sent says there: the harmonic's
    // amplitude against the main wave's, as the mono sum of the shifted output carries them
    // (both polarisations of a voice sound in one phase, so their amplitudes add).
    const readAt = (tWall: number): number => {
      const b = Math.min(run.tRead.length - 1, Math.floor((tWall * FS) / FRAME) * 7);
      return run.tRead[b]!;
    };
    const sent = run.sent.slice().sort((p, q) => p.t - q.t);
    const strainRatio = (tc: number, cycle: number): [number, number] => {
      const e = [0, 0, 0, 0, 0, 0];
      let lo = 0;
      let hi = sent.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sent[mid]!.t < tc - cycle) lo = mid + 1;
        else hi = mid;
      }
      for (let i = lo; i < sent.length && sent[i]!.t <= tc + cycle; i++) for (let c = 0; c < 6; c++) e[c] = Math.max(e[c]!, sent[i]!.v[c]!);
      return [(e[2]! + e[3]!) / (e[0]! + e[1]!), (e[4]! + e[5]!) / (e[0]! + e[1]!)];
    };
    const s = Math.pow(2, k);
    const rows: string[] = [];
    let worstRatio = 0;
    let worstAmp = 0;
    let worstAmp21 = 0;
    for (const q of now) {
      const tc = readAt(q.t);
      // One cycle of the main wave, in simulation time, from its heard frequency.
      const cycle = s / (q.f1 / WARP) / SIM_TIME_S;
      const [want, want21] = strainRatio(tc, cycle);
      worstRatio = Math.max(worstRatio, Math.abs(q.f2 / q.f1 / 1.5 - 1));
      worstAmp = Math.max(worstAmp, Math.abs(q.a2 / q.a1 / want - 1));
      worstAmp21 = Math.max(worstAmp21, Math.abs(q.a0 / q.a1 / want21 - 1));
      rows.push(`${q.f1.toFixed(0)}/${q.f2.toFixed(0)} Hz ${(q.a2 / q.a1).toFixed(3)} (${want.toFixed(3)})`);
    }
    const every = Math.max(1, Math.floor(rows.length / 8));
    console.log(`GW190412 at warp ${WARP}: shift ${k}; ${now.length} frames of ${((win / FS) * 1000).toFixed(0)} ms from ${now[0]!.t.toFixed(2)} s to ${now[now.length - 1]!.t.toFixed(2)} s; main/overtone, overtone strength against main (strain says): ${rows.filter((_, i) => i % every === 0).join('; ')}`);
    console.log(`GW190412: overtone at ${(1.5 * (1 - worstRatio)).toFixed(4)} to ${(1.5 * (1 + worstRatio)).toFixed(4)} times the main pitch (worst ${(100 * worstRatio).toFixed(2)} percent from 1.5); strength against the strain's ratio worst ${(100 * worstAmp).toFixed(1)} percent, the (2,1) voice ${(100 * worstAmp21).toFixed(1)} percent`);
    // The orbit as heard: half the main wave's heard frequency, before the shift.
    const orbit = (q: Frame): number => q.f1 / s / 2;
    // In stretches of 2.5 s (two to four orbits as heard), each with its own slow trend; the worst stretch counts.
    const worst = (fr: readonly Frame[], pick: (q: Frame) => [number, number]): number => {
      let w = -Infinity;
      const per = Math.round(2.5 / (hop / FS));
      for (let i = 0; i + per <= fr.length; i += Math.round(per / 2)) w = Math.max(w, flutterDb(fr.slice(i, i + per), pick, orbit));
      return w;
    };
    const fl = {
      main: worst(now, (q) => [q.f1, q.a1]),
      overtone: worst(now, (q) => [q.f2, q.a2]),
      mainBefore: worst(before, (q) => [q.f1, q.a1]),
      overtoneBefore: worst(before, (q) => [q.f2, q.a2]),
    };
    console.log(`GW190412: flutter sidebands at the orbital rate (${orbit(now[0]!).toFixed(2)} to ${orbit(now[now.length - 1]!).toFixed(2)} Hz heard), dB against the line: main ${fl.main.toFixed(1)}, overtone ${fl.overtone.toFixed(1)}; the single-wave demodulator of Revs 1 to 4 on the same run: main ${fl.mainBefore.toFixed(1)}, overtone ridge ${fl.overtoneBefore.toFixed(1)}`);
    const peakOver = Math.max(...run.overtone.slice(b0, b1));
    const peakLow = Math.max(...run.lowVoice.slice(b0, b1));
    console.log(`GW190412 captions: ${run.captions.map((c) => JSON.stringify(c)).join(' | ')}`);
    console.log(`GW190412: the engine's reported strengths up to 0.1 s before the peak: (3,3) up to ${peakOver.toFixed(3)}, (2,1) up to ${peakLow.toFixed(3)}; the model's ringdown ratio of (3,3) to (2,2) ${run.ringRatio33.toFixed(4)} (Kamaretsos et al. 2012, arXiv:1107.0854, table II: 0.247 at q = 3, 0.267 at q = 4)`);
    // Plan T25 Rev 5 and T24 Rev 4: the (3,3) wave is at 1.5 times the (2,2) frequency in the
    // chirp (m Omega for m = 3 against m = 2). Stated tolerance: 2 percent.
    expect(worstRatio).toBeLessThan(0.02);
    // The overtone's strength in the sound is the computed strain's (the model's mode amplitudes,
    // Blanchet arXiv:1310.1528v6 eq. 493 in the chirp and Kamaretsos et al. eqs. 32 to 34 towards the
    // ringdown, through T24's `higherStrain`), to the precision this measurement has (envelopes read
    // as the largest |h| over a cycle either side, a spectral peak over 170 ms of a chirp).
    expect(worstAmp).toBeLessThan(0.1);
    // No flutter: sidebands at the orbital rate below -30 dB (the brief's listening proxy).
    expect(fl.main).toBeLessThan(-30);
    expect(fl.overtone).toBeLessThan(-30);
    // Strong enough for the caption to speak of it, and it does, once, after the pitch caption.
    expect(peakOver).toBeGreaterThan(OVERTONE_SAY);
    expect(run.captions.filter((c) => c.includes('a fifth above'))).toHaveLength(1);
    expect(run.captions[0]).toMatch(/^Chirp: pitch raised/);
  });
});
