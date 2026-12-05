// The chirp rendered through the engine in Node, fed as the host feeds it (plan T28's checks):
// the output's instantaneous frequency follows the input's times the warp times the published
// power of two; a wave at 1 mHz lands between 30 Hz and 3 kHz; nothing is NaN or past the
// limiter's ceiling; silence stays silence; a pause and a resume do not click.
import { describe, expect, it } from 'vitest';
import { BAND_HIGH, BAND_LOW, TRUE_LOW, chooseShift } from '../../src/audio/chirp';
import { CEILING } from '../../src/audio/engine';
import { SIM_TIME_S } from '../../src/contracts/units';
import { createRng } from '../../src/contracts/math';
import { upCrossings, zeroCrossingFrequency } from './analyse';
import { FS, readTimeAt, render, type Rendered } from './render';

// A Newtonian chirp with the time to coalescence TC: f = FC (TC - t)^(-3/8), amplitude rising as
// f^(2/3) (Peters and Mathews 1963 to lowest order; only the shape matters here, it is a test
// signal). It sweeps 40 Hz at t = 0 to 200 Hz at t = 1.184 s.
const TC = 1.2;
const FC = 40 * Math.pow(TC, 3 / 8);
const fTrue = (tPhys: number): number => FC * Math.pow(TC - tPhys, -3 / 8);
const phase = (tPhys: number): number => (-16 * Math.PI * FC * Math.pow(TC - tPhys, 5 / 8)) / 5;
const chirp = (tSim: number): [number, number] => {
  const t = tSim * SIM_TIME_S;
  const a = 1e-21 * Math.pow(fTrue(t) / 40, 2 / 3);
  return [a * Math.cos(phase(t)), 0];
};
/** 32 samples to a cycle at 250 Hz, as the wave history keeps at least. */
const DT = 1 / (32 * 250) / SIM_TIME_S;

/** Worst relative error of the output's zero-crossing frequency against the input's at the time being read, times warp and shift. */
function trackError(run: Rendered, warp: number, from: number, to: number): { worst: number; points: number; shifts: Set<number> } {
  let worst = 0;
  let points = 0;
  const shifts = new Set<number>();
  for (const p of zeroCrossingFrequency(run.left, FS, Math.floor(from * FS), Math.floor(to * FS))) {
    const i = Math.round(p.t * FS);
    const b = Math.floor(i / 128);
    if (!run.started[b]) continue;
    const s = run.shift[b]!;
    shifts.add(s);
    const expected = fTrue(readTimeAt(run, i) * SIM_TIME_S) * warp * Math.pow(2, s);
    worst = Math.max(worst, Math.abs(p.f / expected - 1));
    points++;
  }
  return { worst, points, shifts };
}

describe('choosing the pitch shift', () => {
  it('leaves 15 Hz to 3 kHz alone and moves anything else into 60 Hz to 3 kHz by whole octaves', () => {
    expect(chooseShift(30)).toBe(0);
    // GW150914 at warp 1 starts near 18 Hz: true pitch.
    expect(chooseShift(18)).toBe(0);
    expect(chooseShift(TRUE_LOW)).toBe(0);
    expect(chooseShift(14)).toBe(3);
    expect(chooseShift(3000)).toBe(0);
    expect(chooseShift(250)).toBe(0);
    // 1 mHz needs 2^15: 32.8 Hz.
    expect(chooseShift(1e-3)).toBe(16);
    expect(chooseShift(25000)).toBe(-4);
    for (let e = -9; e <= 6; e += 0.37) {
      const f = Math.pow(10, e);
      const k = chooseShift(f);
      const out = f * Math.pow(2, k);
      expect(out).toBeGreaterThanOrEqual((k === 0 ? TRUE_LOW : BAND_LOW) * (1 - 1e-12));
      expect(out).toBeLessThanOrEqual(BAND_HIGH * (1 + 1e-12));
    }
  });
});

describe('the chirp, rendered', () => {
  it('plays a stellar-mass chirp at warp 1 at its true pitch, following its sweep', () => {
    const run = render({ strain: chirp, dt: DT, tStart: 0, prefill: 200, warp: 1, seconds: 1.17 });
    const e = trackError(run, 1, 0.1, 1.15);
    console.log(`warp 1: ${e.points} cycles compared, worst frequency error ${(100 * e.worst).toFixed(3)} percent, shifts ${[...e.shifts].join(',')}`);
    expect(e.shifts).toEqual(new Set([0]));
    expect(e.points).toBeGreaterThan(40);
    // Stated tolerance: 1 percent, cycle by cycle (the read clock may run up to 1 percent off to hold its lag).
    expect(e.worst).toBeLessThan(0.01);
  });

  it('follows the sweep times the warp, shifted by the power of two it reports, at warp 0.05', () => {
    const run = render({ strain: chirp, dt: DT, tStart: 0.8 / SIM_TIME_S, prefill: 2000, warp: 0.05, seconds: 7 });
    const e = trackError(run, 0.05, 0.3, 6.9);
    console.log(`warp 0.05: ${e.points} cycles compared, worst frequency error ${(100 * e.worst).toFixed(3)} percent, shifts ${[...e.shifts].join(',')}`);
    // 60 Hz times 0.05 is 3 Hz: five octaves up lands it at 96 Hz (Rev 3: the band starts at 60 Hz).
    expect(e.shifts).toEqual(new Set([5]));
    expect(e.points).toBeGreaterThan(300);
    expect(e.worst).toBeLessThan(0.01);
  });

  it('brings a 1 mHz wave at warp 1 into the band and applies the shift it publishes', () => {
    const f = 1e-3;
    const dt = 1 / (32 * f) / SIM_TIME_S;
    const run = render({ strain: (t) => [1e-21 * Math.cos(2 * Math.PI * f * t * SIM_TIME_S), 0], dt, tStart: 4096 * dt, prefill: 4096, warp: 1, seconds: 3 });
    const status = run.engine.status();
    const z = upCrossings(run.left, FS);
    const measured = (FS * (z.length - 1)) / (z[z.length - 1]! - z[0]!);
    console.log(`1 mHz at warp 1: shift ${status.shift}, measured ${measured.toFixed(3)} Hz, expected ${(f * Math.pow(2, status.shift)).toFixed(3)} Hz, status says ${status.outHz.toFixed(3)} Hz`);
    expect(status.shift).toBe(16);
    expect(measured).toBeGreaterThanOrEqual(BAND_LOW);
    expect(measured).toBeLessThanOrEqual(BAND_HIGH);
    expect(Math.abs(measured / (f * Math.pow(2, status.shift)) - 1)).toBeLessThan(0.005);
    expect(Math.abs(status.outHz / measured - 1)).toBeLessThan(0.01);
  });
});

describe('the engine is safe', () => {
  it('never puts out NaN or passes the ceiling, whatever the history', () => {
    const rng = createRng(28);
    for (let trial = 0; trial < 6; trial++) {
      const scale = Math.pow(10, -30 + 20 * rng.next());
      const warp = Math.pow(10, -3 + 6 * rng.next());
      const dt = Math.pow(10, -6 + 6 * rng.next()) / SIM_TIME_S;
      const noise = new Float64Array(70000);
      for (let i = 0; i < noise.length; i++) noise[i] = scale * (rng.next() * 2 - 1) * (rng.next() < 0.01 ? 1e3 : 1);
      const run = render({
        strain: (t) => {
          const i = Math.abs(Math.round(t / dt)) % noise.length;
          return [noise[i]!, noise[(i * 7) % noise.length]!];
        },
        dt, tStart: 0, prefill: 1000, warp, seconds: 0.5,
        init: [{ type: 'ambient', drone: rng.next(), droneHz: 30 + 90 * rng.next(), bright: rng.next(), roar: rng.next(), creak: rng.next(), wind: rng.next() }],
      });
      for (const ch of [run.left, run.right]) {
        for (const v of ch) {
          expect(Number.isFinite(v)).toBe(true);
          expect(Math.abs(v)).toBeLessThanOrEqual(CEILING);
        }
      }
    }
  });

  it('gives silence for silence', () => {
    const run = render({ strain: () => [0, 0], dt: DT, tStart: 0, prefill: 500, warp: 1, seconds: 0.5 });
    expect(run.left.every((v) => v === 0)).toBe(true);
    expect(run.right.every((v) => v === 0)).toBe(true);
  });

  it('survives a suspended context: after two seconds away it catches up with the scene, fades in and follows the wave again', () => {
    // The chirp of the first test at warp 0.05; the context is suspended from 2 s to 4 s of wall time.
    const run = render({ strain: chirp, dt: DT, tStart: 0.8 / SIM_TIME_S, prefill: 2000, warp: 0.05, seconds: 7, suspends: [[2, 4]] });
    const before = trackError(run, 0.05, 0.4, 1.95);
    const after = trackError(run, 0.05, 4.3, 6.9);
    // The read clock jumped: after the suspension it reads what the scene shows, not what it showed two seconds ago.
    const behind = (0.8 + 5 * 0.05 - readTimeAt(run, Math.floor(5 * FS)) * SIM_TIME_S) / 0.05;
    let steady = 0;
    for (let i = Math.floor(1.0 * FS); i < Math.floor(1.9 * FS); i++) steady = Math.max(steady, Math.abs(run.left[i]! - run.left[i - 1]!));
    // The engine's own stream skips the suspension (the context makes no samples then); the host
    // brings its gain down before it suspends and up after, so the speaker hears no edge either.
    const cut = Math.round((2 * FS) / 128) * 128;
    const back = Math.round((4 * FS) / 128) * 128;
    let resume = Math.abs(run.left[back]! - run.left[cut - 1]!);
    for (let i = back + 1; i < Math.floor(4.5 * FS); i++) resume = Math.max(resume, Math.abs(run.left[i]! - run.left[i - 1]!));
    console.log(`suspended 2 s: worst frequency error before ${(100 * before.worst).toFixed(2)} percent, after ${(100 * after.worst).toFixed(2)} percent; the sound trails the scene by ${(behind * 1000).toFixed(0)} ms of wall time after; largest step while playing ${steady.toExponential(2)}, at the resume ${resume.toExponential(2)}`);
    expect(after.points).toBeGreaterThan(100);
    expect(after.worst).toBeLessThan(0.01);
    expect(behind).toBeLessThan(0.3);
    expect(resume).toBeLessThanOrEqual(steady * 1.5);
  });

  it('pauses and resumes without a click: no step bigger than the tone itself makes', () => {
    // A steady 100 Hz wave at warp 1, paused from 0.5 s to 0.8 s of wall time.
    const f = 100;
    const run = render({ strain: (t) => [1e-21 * Math.cos(2 * Math.PI * f * t * SIM_TIME_S), 0], dt: DT, tStart: 0, prefill: 500, warp: 1, seconds: 1.2, pauses: [[0.5, 0.8]] });
    let steady = 0;
    for (let i = Math.floor(0.2 * FS); i < Math.floor(0.45 * FS); i++) steady = Math.max(steady, Math.abs(run.left[i]! - run.left[i - 1]!));
    let around = 0;
    for (let i = Math.floor(0.45 * FS); i < Math.floor(1.1 * FS); i++) around = Math.max(around, Math.abs(run.left[i]! - run.left[i - 1]!));
    let quiet = 0;
    for (let i = Math.floor(0.65 * FS); i < Math.floor(0.79 * FS); i++) quiet = Math.max(quiet, Math.abs(run.left[i]!));
    console.log(`pause: largest step while playing ${steady.toExponential(3)}, around the pause and resume ${around.toExponential(3)}, level while paused ${quiet.toExponential(2)}`);
    expect(steady).toBeGreaterThan(0);
    expect(around).toBeLessThanOrEqual(steady * 1.05);
    // A paused simulation is silent, once the 20 ms fade and the DC blocker's 20 ms settling are over.
    expect(quiet).toBeLessThan(1e-3);
  });

  it('does not click when the stronger polarisation changes while shifted (review 2026-12-05)', () => {
    // A 4 Hz wave at warp 1 is shifted up three octaves (32 Hz). Plus and cross are in quadrature;
    // the cross amplitude rises from half the plus to twice it, so the leading polarisation (whose
    // phase both channels sound at) changes over to cross at about 1.4 s, a quarter turn away.
    const f = 4;
    const T = 3;
    const crossAmp = (t: number): number => 0.5 + (1.5 * Math.min(Math.max(t, 0), T)) / T;
    const strain = (tSim: number): [number, number] => {
      const t = tSim * SIM_TIME_S;
      const ph = 2 * Math.PI * f * t;
      return [1e-21 * Math.cos(ph), 1e-21 * crossAmp(t) * Math.sin(ph)];
    };
    const run = render({ strain, dt: 1 / (32 * f) / SIM_TIME_S, tStart: 0, prefill: 200, warp: 1, seconds: 3 });
    const playing = (i: number): boolean => run.started[Math.floor(i / 128)] === 1 && run.shift[Math.floor(i / 128)] === 3;
    // The steady step is measured on the left channel (mostly plus) before the handoff; the right
    // (mostly cross) grows louder with the cross amplitude, so each channel is held to the largest
    // step its own level makes, with a margin: 2 pi f_out A / fs, A its peak in the window.
    let worstRatio = 0;
    let worstAt = 0;
    for (const ch of [run.left, run.right]) {
      for (let w = Math.floor(0.8 * FS); w + 4800 < Math.floor(2.9 * FS); w += 4800) {
        let peak = 0;
        let step = 0;
        for (let i = w; i < w + 4800; i++) {
          if (!playing(i) || !playing(i - 1)) continue;
          peak = Math.max(peak, Math.abs(ch[i]!));
          step = Math.max(step, Math.abs(ch[i]! - ch[i - 1]!));
        }
        if (peak === 0) continue;
        const expected = (2 * Math.PI * f * 8 * peak) / FS;
        if (step / expected > worstRatio) {
          worstRatio = step / expected;
          worstAt = w / FS;
        }
      }
    }
    console.log(`polarisation handoff at x8: largest step ${worstRatio.toFixed(2)} times what the tone's own level makes (window at ${worstAt.toFixed(1)} s)`);
    expect(run.shift[run.shift.length - 1]).toBe(4);
    expect(worstRatio).toBeLessThan(1.5);
  });
});

describe('the shift prefers the true pitch', () => {
  it('goes back to true pitch once a shifted wave rises into hearing', () => {
    // A wave at 12 Hz at warp 1 is shifted up three octaves (Rev 3: into 60 Hz and up); when it has risen to 40 Hz it plays as it is.
    const f0 = 12;
    const f1 = 40;
    const T = 3;
    const ph = (t: number): number => 2 * Math.PI * (f0 * t + ((f1 - f0) * t * t) / (2 * T));
    const run = render({ strain: (t) => [1e-21 * Math.cos(ph(Math.max(0, t * SIM_TIME_S))), 0], dt: 1 / (32 * 60) / SIM_TIME_S, tStart: 0, prefill: 200, warp: 1, seconds: 3 });
    const early = run.shift[Math.floor((0.5 * FS) / 128)]!;
    const late = run.shift[run.shift.length - 1]!;
    console.log(`rising wave: shift ${early} at 0.5 s (about ${(f0 + ((f1 - f0) * 0.4) / T).toFixed(0)} Hz), ${late} at the end (${f1} Hz)`);
    expect(early).toBe(3);
    expect(late).toBe(0);
  });
});
