// The host's feed of the chirp (src/audio/feed.ts): it sends the strain `strainAt` gives, only
// what is new, and says truthfully whether the grid continues, was re-sampled, or the wave changed.
import { describe, expect, it } from 'vitest';
import { ChirpFeed } from '../../src/audio/feed';
import { type GridMsg } from '../../src/audio/protocol';
import { GW_STRIDE, GW_STRIDE3, strainAt } from '../../src/contracts/gw';
import { DEFAULT_OBSERVER } from '../../src/contracts/scene';
import { circularHistory } from './fakes';

const grid = (m: ReturnType<ChirpFeed['update']>): GridMsg => {
  if (!m || m.type !== 'grid') throw new Error('expected a grid message');
  return m;
};

describe('the chirp feed', () => {
  it('sends the whole history first, then only the new samples, each strainAt exactly', () => {
    const feed = new ChirpFeed();
    const h1 = circularHistory(100, 2, 10, 0.1, 1e-19);
    const m1 = grid(feed.update(h1, DEFAULT_OBSERVER));
    expect(m1.reset).toBe('hard');
    expect(m1.plus.length).toBe(100);
    expect(m1.t0).toBe(10);
    const s = strainAt(h1, DEFAULT_OBSERVER, 10 + 37 * 2);
    expect(m1.plus[37]).toBe(s.plus);
    expect(m1.cross[37]).toBe(s.cross);
    expect(feed.update(h1, DEFAULT_OBSERVER)).toBeNull();
    // The history slid on by 5 samples (the ring dropped 5 at its start).
    const h2 = circularHistory(100, 2, 20, 0.1, 1e-19);
    const m2 = grid(feed.update(h2, DEFAULT_OBSERVER));
    expect(m2.reset).toBe('none');
    expect(m2.plus.length).toBe(5);
    expect(m2.t0).toBe(10 + 100 * 2);
  });

  it('calls a new grid soft, and time going back, another observer or a restart hard', () => {
    const feed = new ChirpFeed();
    feed.update(circularHistory(100, 2, 0, 0.1), DEFAULT_OBSERVER);
    expect(grid(feed.update(circularHistory(150, 1, 100, 0.1, 1, { epoch: 2 }), DEFAULT_OBSERVER)).reset).toBe('soft');
    expect(grid(feed.update(circularHistory(10, 1, 0, 0.1, 1, { epoch: 2 }), DEFAULT_OBSERVER)).reset).toBe('hard');
    expect(grid(feed.update(circularHistory(12, 1, 0, 0.1, 1, { epoch: 2 }), { ...DEFAULT_OBSERVER, inclination: 1 })).reset).toBe('hard');
    feed.restart();
    expect(grid(feed.update(circularHistory(13, 1, 0, 0.1, 1, { epoch: 2 }), { ...DEFAULT_OBSERVER, inclination: 1 })).reset).toBe('hard');
  });

  it('never sends a zero for the newest sample, whatever rounding does to its time', () => {
    // A circular wave face on has |h+| + |hx| equal to its amplitude at every instant. Times on
    // awkward grids (t0 and dt with no exact binary form) once put the newest sample just past
    // the end of the history, where strainAt answers zero: a click every few frames.
    const feed = new ChirpFeed();
    let zeros = 0;
    let sent = 0;
    for (let count = 20; count < 600; count += 7) {
      const m = feed.update(circularHistory(count, 0.1 / 3, 0.7 / 3, 0.37, 1e-21), { ...DEFAULT_OBSERVER, distance: 1 });
      if (!m || m.type !== 'grid') continue;
      for (let i = 0; i < m.plus.length; i++) {
        sent++;
        if (Math.abs(m.plus[i]!) + Math.abs(m.cross[i]!) === 0) zeros++;
      }
    }
    expect(sent).toBeGreaterThan(500);
    expect(zeros).toBe(0);
  });

  it('clears when the history goes away', () => {
    const feed = new ChirpFeed();
    expect(feed.update(null, DEFAULT_OBSERVER)).toBeNull();
    feed.update(circularHistory(10, 1, 0, 0.1), DEFAULT_OBSERVER);
    expect(feed.update(null, DEFAULT_OBSERVER)).toEqual({ type: 'clear' });
  });

  it('splits a history with the harmonics into three strains that add up to strainAt (Rev 5)', () => {
    const plain = circularHistory(64, 2, 0, 0.1, 1e-19);
    expect(Object.keys(grid(new ChirpFeed().update(plain, DEFAULT_OBSERVER)))).not.toContain('plus3');
    // Octupole and current-quadrupole series of a fixed pattern (no physics needed: the split is linear).
    const i3 = new Float32Array(64 * GW_STRIDE3).map((_, i) => 1e-19 * Math.sin(0.7 * i + 0.3));
    const j2 = new Float32Array(64 * GW_STRIDE).map((_, i) => 1e-19 * Math.cos(1.3 * i));
    const h = { ...plain, i3, j2 };
    const observer = { ...DEFAULT_OBSERVER, inclination: 1.0, azimuth: 0.4 };
    const m = grid(new ChirpFeed().update(h, observer));
    const quadrupole = { ...plain };
    let worst = 0;
    for (const k of [0, 17, 40, 62]) {
      const t = plain.t0 + k * plain.dt;
      const full = strainAt(h, observer, t);
      // The main wave is the quadrupole's strain exactly, as for a history without the harmonics.
      expect(m.plus[k]).toBe(strainAt(quadrupole, observer, t).plus);
      expect(m.cross[k]).toBe(strainAt(quadrupole, observer, t).cross);
      worst = Math.max(worst, Math.abs(m.plus[k]! + m.plus3![k]! + m.plus21![k]! - full.plus) / Math.abs(full.plus), Math.abs(m.cross[k]! + m.cross3![k]! + m.cross21![k]! - full.cross) / Math.abs(full.cross));
      expect(Math.abs(m.plus3![k]!)).toBeGreaterThan(0);
      expect(Math.abs(m.plus21![k]!)).toBeGreaterThan(0);
    }
    // The sum is the full strain to rounding.
    expect(worst).toBeLessThan(1e-12);
  });
});
