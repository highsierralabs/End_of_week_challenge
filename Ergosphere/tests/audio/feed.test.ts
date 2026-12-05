// The host's feed of the chirp (src/audio/feed.ts): it sends the strain `strainAt` gives, only
// what is new, and says truthfully whether the grid continues, was re-sampled, or the wave changed.
import { describe, expect, it } from 'vitest';
import { ChirpFeed } from '../../src/audio/feed';
import { type GridMsg } from '../../src/audio/protocol';
import { strainAt } from '../../src/contracts/gw';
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
});
