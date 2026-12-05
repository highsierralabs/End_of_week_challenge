// The Kerr module's notes: well formed for the registry and the panel, and saying the same
// numbers the code computes.
import { describe, expect, it } from 'vitest';
import { horizonRadius, iscoRadius, kerrHole, photonOrbitImpact, photonOrbitRadius, weakDeflection } from '../../../src/physics/kerr/index';
import { notes } from '../../../src/physics/kerr/notes';

describe('the Kerr notes', () => {
  it('have unique ids, text, and a way to find every source', () => {
    expect(notes.length).toBeGreaterThanOrEqual(6);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.id).toMatch(/^kerr-[a-z-]+$/);
      expect(n.title.length).toBeGreaterThan(3);
      expect(n.body.length).toBeGreaterThan(100);
      expect(n.approximations.length).toBeGreaterThanOrEqual(1);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      // Plain text only: the panel does not render HTML.
      expect(n.body).not.toMatch(/[<>]/);
      // No absolute path, host name or address in visitor text.
      expect(n.body).not.toMatch(/[A-Za-z]:\\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
  });

  it('quote the numbers the code gives', () => {
    const text = notes.map((n) => n.body).join('\n');
    const still = kerrHole(1, 0);
    const fast = kerrHole(1, 1);
    // Each number in the notes, with the function that stands behind it.
    expect(horizonRadius(still)).toBe(2);
    expect(horizonRadius(fast)).toBe(1);
    expect(text).toContain('Without spin it sits at 2 M');
    expect(photonOrbitRadius(still, 1)).toBeCloseTo(3, 12);
    expect(photonOrbitRadius(fast, -1)).toBeCloseTo(4, 12);
    expect(text).toContain('1 M and 4 M at the fastest spin');
    expect(photonOrbitImpact(still, 1)).toBeCloseTo(5.2, 1);
    expect(photonOrbitImpact(fast, -1)).toBeCloseTo(-7, 9);
    expect(text).toContain('2 M from the centre on one side and 7 M on the other');
    expect(iscoRadius(still, 1)).toBeCloseTo(6, 12);
    expect(iscoRadius(fast, -1)).toBeCloseTo(9, 12);
    expect(text).toContain('to 9 M');
    expect(weakDeflection(30, 1)).toBeCloseTo(0.148, 4);
    expect(text).toContain('about 0.1480 radians');
  });
});
