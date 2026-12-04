// Every lane on its own (room off): onset, peak, length and idle; the character of each sound by
// its spectrum; velocity; and the direction in which tune and decay move pitch and length.
// Before changing anything here, know that these are the plan's Checks (plans/T04-drums.md) and
// that the windows are measured, not invented: report.test.ts prints the numbers they bound.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES } from '../../../src/contracts';
import { DRUM_PARAMS } from '../../../src/dsp/drums';
import {
  SR,
  centroid,
  db,
  energyFraction,
  hit,
  lane,
  lastAbove,
  lengthS,
  machine,
  mid,
  onset,
  peakAbs,
  peakDb,
  play,
  rmsBetween,
  slice,
  spectralPeaks,
  strongestHz,
  zeroCrossHz,
  ROOM_OFF,
} from './helpers';

const LONG = new Set(['crash', 'ride']);

describe('every lane at its defaults', () => {
  for (let k = 0; k < DRUM_LANES.length; k++) {
    const name = DRUM_LANES[k]!;
    it(`${name}: starts within 2 ms, peaks in -14..-2 dBFS, decays below -80 dB in time, then idles`, () => {
      const limit = LONG.has(name) ? 6 : 2.5;
      const d = machine(ROOM_OFF);
      const s = play(d, limit + 0.25, [{ at: 0, lane: k, velocity: 1 }]);
      const m = mid(s);
      const pk = peakDb(s);
      expect(pk).toBeGreaterThan(-14);
      expect(pk).toBeLessThan(-2);
      const first = Math.min(onset(s.l, 1e-3), onset(s.r, 1e-3));
      expect(first).toBeGreaterThanOrEqual(0);
      expect(first).toBeLessThanOrEqual(0.002 * SR);
      // Below -80 dBFS (1e-4) in both channels before the limit.
      expect(lastAbove(s.l, 1e-4) / SR).toBeLessThan(limit);
      expect(lastAbove(s.r, 1e-4) / SR).toBeLessThan(limit);
      // Idle, and exactly silent, once it has died away.
      expect(d.idle).toBe(true);
      expect(peakAbs(m, Math.round(limit * SR))).toBe(0);
    });
  }

  it('every lane sounds exactly 1 ms after its noteOn (48 samples at 48 kHz, 44 at 44.1 kHz), soft or loud', () => {
    // The pre-roll rule in machine.ts: silence before it, sound on its first sample.
    for (const sr of [48000, 44100]) {
      const pre = Math.round(0.001 * sr);
      for (let k = 0; k < DRUM_LANES.length; k++) {
        for (const velocity of [1, 0.3]) {
          const s = play(machine({}, 1, sr), 0.01, [{ at: 0, lane: k, velocity }], 128, sr);
          let first = -1;
          for (let i = 0; i < s.l.length && first < 0; i++) if (s.l[i] !== 0 || s.r[i] !== 0) first = i;
          expect(first, `${DRUM_LANES[k]} at ${sr} Hz, velocity ${velocity}`).toBe(pre);
        }
      }
    }
  });
});

describe('character by spectrum', () => {
  it('kick: mostly below 150 Hz, a 45..60 Hz fundamental, pitch falling over the first 80 ms', () => {
    const m = mid(hit(lane('kick')));
    const low = energyFraction(m, 0, 150);
    expect(low).toBeGreaterThan(0.65);
    const f0 = strongestHz(slice(m, 0.1, 1), 20, 300);
    expect(f0).toBeGreaterThan(45);
    expect(f0).toBeLessThan(60);
    const early = zeroCrossHz(m, 0.002, 0.015);
    const midway = zeroCrossHz(m, 0.03, 0.08);
    const late = zeroCrossHz(m, 0.1, 0.4);
    expect(early).toBeGreaterThan(midway * 1.3);
    expect(midway).toBeGreaterThan(late);
    // The click: the click control puts energy up where the body has none.
    const front = (click: number): number => energyFraction(slice(mid(hit(lane('kick'), { 'kick.click': click })), 0, 0.01), 2000, 8000);
    expect(db(front(1)) - db(front(0))).toBeGreaterThan(20);
    expect(db(front(0.4)) - db(front(0))).toBeGreaterThan(6);
  });

  it('snare: a body peak between 120 and 400 Hz and noise above 3 kHz', () => {
    const m = mid(hit(lane('snare')));
    const body = strongestHz(m, 60, 1500);
    expect(body).toBeGreaterThan(120);
    expect(body).toBeLessThan(400);
    expect(energyFraction(m, 120, 400)).toBeGreaterThan(0.15);
    expect(energyFraction(m, 3000, 24000)).toBeGreaterThan(0.3);
    // The crack: plenty of the first 30 ms lies between 2 and 8 kHz.
    expect(energyFraction(slice(m, 0, 0.03), 2000, 8000)).toBeGreaterThan(0.25);
  });

  it('hats: less than 5% of their energy below 2 kHz, and bright', () => {
    for (const name of ['hatClosed', 'hatOpen'] as const) {
      const m = mid(hit(lane(name)));
      expect(energyFraction(m, 0, 2000)).toBeLessThan(0.05);
      expect(centroid(m)).toBeGreaterThan(7000);
    }
    // Tight: the closed hat is gone to 60 dB under its peak within 120 ms.
    expect(lengthS(mid(hit(lane('hatClosed'))))).toBeLessThan(0.12);
  });

  it('cowbell: two clear partials near 545 and 807 Hz', () => {
    const m = mid(hit(lane('cowbell')));
    const peaks = spectralPeaks(m, 200, 6000);
    const [a, b] = [peaks[0]!, peaks[1]!].sort((x, y) => x[0] - y[0]);
    expect(Math.abs(a![0] / 545 - 1)).toBeLessThan(0.02);
    expect(Math.abs(b![0] / 807 - 1)).toBeLessThan(0.02);
    // Clear: both well above whatever comes third.
    const third = peaks[2]![1];
    expect(10 * Math.log10(Math.min(a![1], b![1]) / third)).toBeGreaterThan(6);
  });

  it('toms are ordered low, mid, high by pitch', () => {
    const f = (['tomLow', 'tomMid', 'tomHigh'] as const).map((n) => strongestHz(mid(hit(lane(n))), 30, 1000));
    expect(f[0]!).toBeLessThan(f[1]!);
    expect(f[1]!).toBeLessThan(f[2]!);
  });

  it('ride: a defined ping above its wash', () => {
    const m = mid(hit(lane('ride'), {}, 3));
    const ping = strongestHz(m, 1000, 20000);
    expect(Math.abs(ping / 2950 - 1)).toBeLessThan(0.02);
  });

  it('clap: several bursts before the tail', () => {
    const m = mid(hit(lane('clap')));
    // Envelope peaks in 2 ms windows over the first 40 ms: at least three separate rises.
    const win = Math.round(0.002 * SR);
    const env: number[] = [];
    for (let i = 0; i < Math.round(0.04 * SR); i += win) env.push(peakAbs(m, i, i + win));
    let rises = 0;
    for (let i = 1; i < env.length; i++) if (env[i]! > env[i - 1]! * 1.6) rises++;
    expect(rises).toBeGreaterThanOrEqual(3);
  });
});

describe('velocity', () => {
  for (let k = 0; k < DRUM_LANES.length; k++) {
    const name = DRUM_LANES[k]!;
    it(`${name}: velocity 0.5 is 4 to 12 dB under velocity 1`, () => {
      const secs = LONG.has(name) ? 2 : 1;
      const loud = mid(hit(k, {}, secs, 1));
      const soft = mid(hit(k, {}, secs, 0.5));
      const diff = db(rmsBetween(loud, 0, secs)) - db(rmsBetween(soft, 0, secs));
      expect(diff).toBeGreaterThan(4);
      expect(diff).toBeLessThan(12);
    });
  }

  it('an accent is louder than a hit just under it', () => {
    const k = lane('snare');
    const accent = db(rmsBetween(mid(hit(k, {}, 0.5, 110 / 127)), 0, 0.5));
    const plain = db(rmsBetween(mid(hit(k, {}, 0.5, 105 / 127)), 0, 0.5));
    expect(accent - plain).toBeGreaterThan(1);
  });
});

/** How each lane's pitch is measured when its tune moves. */
function pitchOf(name: string, m: Float64Array): number {
  switch (name) {
    case 'kick':
      return strongestHz(slice(m, 0.1, 1), 20, 300);
    case 'snare':
      return strongestHz(m, 60, 1000);
    case 'tomLow':
    case 'tomMid':
    case 'tomHigh':
      return strongestHz(m, 30, 1000);
    case 'rim':
    case 'cowbell':
    case 'clap':
      return strongestHz(m, 200, 6000);
    case 'ride':
      return strongestHz(m, 1000, 20000);
    default:
      return centroid(m);
  }
}

describe('tune and decay move pitch and length the right way', () => {
  const tuneId: Record<string, string> = { clap: 'clap.tone' };
  for (let k = 0; k < DRUM_LANES.length; k++) {
    const name = DRUM_LANES[k]!;
    const secs = LONG.has(name) ? 6 : 2.5;
    it(`${name}: tune`, () => {
      const id = tuneId[name] ?? `${name}.tune`;
      const spec = DRUM_PARAMS.find((s) => s.id === id)!;
      const lo = spec.curve === 'exp' ? Math.sqrt(spec.min * spec.def) : (spec.min + spec.def) / 2;
      const hi = spec.curve === 'exp' ? Math.sqrt(spec.max * spec.def) : (spec.max + spec.def) / 2;
      const fLo = pitchOf(name, mid(hit(k, { [id]: lo }, 1)));
      const fHi = pitchOf(name, mid(hit(k, { [id]: hi }, 1)));
      expect(fHi).toBeGreaterThan(fLo * 1.05);
    });
    it(`${name}: decay`, () => {
      const id = `${name}.decay`;
      const spec = DRUM_PARAMS.find((s) => s.id === id)!;
      const lo = Math.sqrt(spec.min * spec.def);
      const hi = Math.sqrt(spec.max * spec.def);
      const short = lengthS(mid(hit(k, { [id]: lo }, secs)));
      const long = lengthS(mid(hit(k, { [id]: hi }, secs)));
      expect(long).toBeGreaterThan(short * 1.2);
    });
  }
});
