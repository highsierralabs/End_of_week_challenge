// GW150914 heard (plan T28's checks): the real simulation core with the merger and wave systems
// (plan T25) plays the scenario frame by frame, the host's feed (src/audio/feed.ts) turns each
// frame's wave history into the chirp's messages, and the engine renders the audio between
// frames. At warp 1 the output must sweep from tens of hertz to about 250 Hz in the last two
// tenths of a second before the peak, at true pitch (shift 0), following the wave's own
// frequency. At the scenario's own warp (0.02) it is shifted by a power of two and its loudness
// follows the wave smoothly, with no burst.
import { describe, expect, it } from 'vitest';
import { SoundEngine } from '../../src/audio/engine';
import { ChirpFeed } from '../../src/audio/feed';
import { type SimSnapshot } from '../../src/contracts/sim';
import { SIM_TIME_S } from '../../src/contracts/units';
import { MERGER_SYSTEM_ID, SimCore } from '../../src/sim/core/core';
import { waveSystemDef } from '../../src/sim/systems/gw/engine';
import { GW_SYSTEM_ID, isGwExtra } from '../../src/sim/systems/gw/wire';
import { mergerSystemDef } from '../../src/sim/systems/merger/engine';
import { scenarios } from '../../src/sim/systems/merger/scenarios';
import { isMergerExtra } from '../../src/sim/systems/merger/wire';
import { zeroCrossingFrequency } from './analyse';

const FS = 48000;
const FRAME = 800; // samples a frame at 60 frames a second
/** Blocks are 128 samples except the last of each frame (800 = 6 x 128 + 32). */
const sampleOf = (b: number): number => Math.floor(b / 7) * FRAME + (b % 7) * 128;
const blockAt = (sample: number): number => Math.floor(sample / FRAME) * 7 + Math.min(6, Math.floor((sample % FRAME) / 128));

interface Played {
  readonly left: Float32Array;
  readonly right: Float32Array;
  /** Per block: the simulation time being read, and the shift. */
  readonly tRead: number[];
  readonly shift: number[];
  /** The wave system's frequency, frame by frame (hertz). */
  readonly waveHz: { t: number; f: number }[];
  readonly tPeak: number;
}

/** The scenario at this warp for this many wall seconds, as the app would play it. */
function play(warp: number, seconds: number): Played {
  const scene = scenarios.find((s) => s.id === 'gw150914')!.build();
  const core = new SimCore({ systems: [mergerSystemDef, waveSystemDef] });
  core.handle({ type: 'load', scene });
  const engine = new SoundEngine(FS);
  const feed = new ChirpFeed();
  const frames = Math.ceil(seconds * 60);
  const left = new Float32Array(frames * FRAME);
  const right = new Float32Array(frames * FRAME);
  const tRead: number[] = [];
  const shift: number[] = [];
  const waveHz: { t: number; f: number }[] = [];
  let tPeak = Number.NaN;
  let snap = core.handle({ type: 'advance', until: core.world.t, budgetMs: Infinity }) as SimSnapshot;
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  let at = 0;
  for (let f = 0; f < frames; f++) {
    if (f > 0) snap = core.handle({ type: 'advance', until: core.world.t + warp / 60 / SIM_TIME_S, budgetMs: Infinity }) as SimSnapshot;
    const gw = snap.extras[GW_SYSTEM_ID];
    const merger = snap.extras[MERGER_SYSTEM_ID];
    if (!isGwExtra(gw) || !isMergerExtra(merger)) throw new Error('the scenario lacks its systems');
    waveHz.push({ t: snap.t, f: gw.waveOmega / (2 * Math.PI) / SIM_TIME_S });
    if (merger.last) tPeak = merger.last.tPeak;
    const msg = feed.update(gw, scene.observer);
    if (msg) engine.handle(msg);
    engine.handle({ type: 'clock', rate: warp / SIM_TIME_S, hold: merger.active.length > 0 });
    for (let k = 0; k < FRAME; k += 128) {
      const n = Math.min(128, FRAME - k);
      tRead.push(engine.chirp.tRead);
      l.fill(0);
      r.fill(0);
      engine.process(l.subarray(0, n), r.subarray(0, n));
      shift.push(engine.chirp.shift);
      left.set(l.subarray(0, n), at);
      right.set(r.subarray(0, n), at);
      at += n;
    }
  }
  return { left, right, tRead, shift, waveHz, tPeak };
}

/** The first block whose read time reaches `t` (sim units). */
function blockReading(p: Played, t: number): number {
  return p.tRead.findIndex((x) => x >= t);
}

describe('GW150914', () => {
  it('at warp 1 sweeps from tens of hertz to about 250 Hz in the last 0.2 s, at true pitch', () => {
    const p = play(1, 1.6);
    const { left, tRead, waveHz, tPeak } = p;
    expect(Number.isFinite(tPeak)).toBe(true);
    const peakBlock = blockReading(p, tPeak);
    expect(peakBlock).toBeGreaterThan(0);
    const peakSample = sampleOf(peakBlock);
    const from = peakSample - Math.round(0.2 * FS);
    const points = zeroCrossingFrequency(left, FS, from, peakSample);
    // The cycle that straddles the peak, and the first of the ringdown, count as reaching it.
    const reached = Math.max(...zeroCrossingFrequency(left, FS, from, peakSample + Math.round(0.006 * FS)).map((q) => q.f));
    const shifts = new Set(p.shift.slice(Math.floor(peakBlock - (0.3 * FS) / 115), peakBlock));
    const first = points[0]!;
    const last = points[points.length - 1]!;
    // The wave system's own frequency at the time each crossing reads, against what is heard.
    const waveAt = (t: number): number => {
      let best = waveHz[0]!;
      for (const w of waveHz) if (Math.abs(w.t - t) < Math.abs(best.t - t)) best = w;
      return best.f;
    };
    let worst = 0;
    const rows: string[] = [];
    for (const q of points.slice(0, -3)) {
      const t = tRead[blockAt(Math.round(q.t * FS))]!;
      worst = Math.max(worst, Math.abs(q.f / waveAt(t) - 1));
      rows.push(`${q.f.toFixed(0)}/${waveAt(t).toFixed(0)}`);
    }
    console.log(`heard / wave system, hertz, cycle by cycle: ${rows.join(' ')}`);
    console.log('heard around the peak (ms from it: hertz)', zeroCrossingFrequency(left, FS, peakSample - 2400, peakSample + 4800).map((q) => `${(((q.t * FS - peakSample) / FS) * 1000).toFixed(1)}ms:${q.f.toFixed(0)}`).join(' '));
    console.log(`GW150914 at warp 1: shifts in the last 0.3 s ${[...shifts].join(',')}; ${points.length} cycles in the last 0.2 s before the peak, from ${first.f.toFixed(1)} Hz to ${last.f.toFixed(1)} Hz, reaching ${reached.toFixed(0)} Hz at the peak; worst difference from the wave system's frame-by-frame frequency ${(100 * worst).toFixed(1)} percent`);
    // True pitch: the shift is 0 throughout.
    expect(shifts).toEqual(new Set([0]));
    // Abbott et al. 2016 (PRL 116, 061102), abstract: the signal "sweeps upwards in frequency from 35 to 250 Hz"
    // (in the detector, lower than at the source by 1 + z = 1.09). Tens of hertz at the start of the
    // last 0.2 s, about 250 Hz at the end.
    expect(first.f).toBeGreaterThan(20);
    expect(first.f).toBeLessThan(90);
    expect(last.f).toBeGreaterThan(2 * first.f);
    expect(reached).toBeGreaterThan(200);
    expect(reached).toBeLessThan(350);
    // The sound follows the wave: within 15 percent of the wave system's frequency, read once a
    // frame (the comparison's own coarseness, near the peak a frame is several cycles).
    expect(worst).toBeLessThan(0.15);
  });

  it('at the scenario\'s warp 0.02 is raised 2^8 times and its loudness follows the wave without a burst', () => {
    // 56 s of wall time: the inspiral, the hand-over to the merger model, the peak.
    const p = play(0.02, 56);
    const start = p.shift.findIndex((s, i) => s !== 0 && p.tRead[i]! > 0);
    // 18 Hz at the start (nine orbits a second, the scenario's text) times 0.02 is 0.36 Hz: eight octaves up is 92 Hz (Rev 3: the band starts at 60 Hz).
    const shifts = new Set(p.shift.slice(start));
    // The loudest sample in each 50 ms of audio, once the chirp has started; neighbours compared.
    const peaks: number[] = [];
    // Up to a tenth of a second of the scene before the peak: from there the merger's own rise and the ringdown change the loudness fast.
    const lastBlock = blockReading(p, p.tPeak - 0.1 / SIM_TIME_S);
    for (let b = blockReading(p, p.tRead[start]! + 1e-9) + 40; b + 19 < lastBlock; b += 19) {
      let pk = 0;
      for (let i = sampleOf(b); i < sampleOf(b + 19); i++) pk = Math.max(pk, Math.abs(p.left[i]!));
      peaks.push(pk);
    }
    let worstJump = 0;
    for (let i = 1; i < peaks.length; i++) worstJump = Math.max(worstJump, Math.abs(peaks[i]! / peaks[i - 1]! - 1));
    // Cycle-to-cycle steadiness of the pitch over the last 4 s before the peak (the fastest part of the sweep).
    const peakSample = sampleOf(blockReading(p, p.tPeak));
    const cyc = zeroCrossingFrequency(p.left, FS, peakSample - 4 * FS, peakSample - Math.round(0.05 * FS));
    let jitter = 0;
    for (let i = 2; i < cyc.length; i++) {
      // Against the straight line through its neighbours, so the sweep itself does not count.
      const mid = (cyc[i - 2]!.f + cyc[i]!.f) / 2;
      jitter = Math.max(jitter, Math.abs(cyc[i - 1]!.f / mid - 1));
    }
    console.log(`GW150914 at warp 0.02: ${cyc.length} cycles in the last 4 s before the peak, ${cyc[0]!.f.toFixed(0)} Hz to ${cyc[cyc.length - 1]!.f.toFixed(0)} Hz, largest cycle-to-cycle wobble ${(100 * jitter).toFixed(1)} percent`);
    console.log(`GW150914 at warp 0.02: shifts ${[...shifts].join(',')}; ${peaks.length} windows of 50 ms, loudness ${Math.min(...peaks).toFixed(3)} to ${Math.max(...peaks).toFixed(3)}, largest change between neighbours ${(100 * worstJump).toFixed(1)} percent`);
    expect(shifts).toEqual(new Set([8]));
    // Stated tolerance: the pitch wobbles less than 8 percent from cycle to cycle even where the
    // sweep is fastest (each small error in the wave's phase is multiplied by 2^8 here).
    expect(jitter).toBeLessThan(0.08);
    expect(peaks.length).toBeGreaterThan(500);
    // A chirp rises slowly here (seconds per octave); a burst or a dropout would be a jump.
    expect(worstJump).toBeLessThan(0.1);
  });
});
