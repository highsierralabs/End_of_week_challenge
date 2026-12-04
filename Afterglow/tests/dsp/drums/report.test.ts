// A printed measurement of every lane at its defaults, room off, velocity 1: peak, onset, length
// to -60 and -80 dBFS, spectral centroid and the strongest component. Printed rather than asserted
// (the assertions live in lanes.test.ts); the numbers go into the plan's Decision log.
// Before changing anything here, know that the lengths are absolute (dBFS), as the plan's
// "decays to below -80 dB" is.

import { describe, expect, it } from 'vitest';
import { DRUM_LANES } from '../../../src/contracts';
import { SR, centroid, db, energyFraction, hit, lastAbove, mid, onset, peakDb, strongestHz } from './helpers';

describe('lane report', () => {
  it('prints each lane at its defaults', () => {
    const lines: string[] = [];
    for (let k = 0; k < DRUM_LANES.length; k++) {
      const name = DRUM_LANES[k]!;
      const long = name === 'crash' || name === 'ride';
      const s = hit(k, {}, long ? 6.5 : 3);
      const m = mid(s);
      const pk = peakDb(s);
      const on = onset(m, 1e-3);
      const l60 = lastAbove(m, 1e-3) / SR;
      const l80 = lastAbove(m, 1e-4) / SR;
      const c = centroid(m.subarray(0, Math.min(m.length, 32768)));
      const f = strongestHz(m, 20, 20000);
      const lo = energyFraction(m, 0, 150);
      const below2k = energyFraction(m, 0, 2000);
      const above3k = energyFraction(m, 3000, 24000);
      lines.push(`${name.padEnd(10)} peak ${pk.toFixed(1).padStart(6)} dBFS  onset ${(on / SR * 1000).toFixed(2)} ms  -60 dB at ${l60.toFixed(3)} s  -80 dB at ${l80.toFixed(3)} s  centroid ${c.toFixed(0).padStart(5)} Hz  strongest ${f.toFixed(0).padStart(5)} Hz  <150 ${(lo * 100).toFixed(0)}%  <2k ${(below2k * 100).toFixed(1)}%  >3k ${(above3k * 100).toFixed(0)}%`);
      expect(Number.isFinite(db(pk))).toBe(true);
    }
    console.log(`drums report:\n${lines.join('\n')}`);
  });
});
