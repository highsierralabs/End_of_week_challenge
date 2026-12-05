// The lens pass's notes: well formed for the registry and the panel, and saying the same
// numbers the code uses.
import { describe, expect, it } from 'vitest';
import { TIER_BUDGET } from '../../../src/contracts/render';
import { MAX_SPHERES } from '../../../src/contracts/physics';
import { kerrHole, photonOrbitImpact } from '../../../src/physics/kerr/index';
import { LENS } from '../../../src/render/lens/constants';
import { notes } from '../../../src/render/lens/notes';

describe('the lens notes', () => {
  it('have unique ids, text, and a way to find every source', () => {
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.id).toMatch(/^lens-[a-z-]+$/);
      expect(n.feature).toBe('picture');
      expect(n.title.length).toBeGreaterThan(3);
      expect(n.body.length).toBeGreaterThan(100);
      expect(n.approximations.length).toBeGreaterThanOrEqual(1);
      expect(n.sources.length).toBeGreaterThanOrEqual(1);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      // Plain text only: the panel does not render HTML.
      expect(n.body).not.toMatch(/[<>]/);
      for (const a of n.approximations) expect(a).not.toMatch(/[<>]/);
      // No absolute path, host name or address in visitor text.
      expect(n.body).not.toMatch(/[A-Za-z]:\\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
    const orders = notes.map((n) => n.order);
    expect(new Set(orders).size).toBe(orders.length);
  });

  it('quote the numbers the code uses', () => {
    const text = notes.map((n) => `${n.body}\n${n.approximations.join('\n')}`).join('\n');
    expect(photonOrbitImpact(kerrHole(1, 0), 1)).toBeCloseTo(5.2, 1);
    expect(text).toContain('the square root of 27, about 5.2 M');
    expect(LENS.zoneM).toBe(150);
    expect(text).toContain('a ball of 150 M');
    expect(text).toContain('Beyond 150 M');
    expect(LENS.stepK).toBe(0.2);
    expect(text).toContain('about a fifth of the distance to the hole');
    expect(TIER_BUDGET.phone.farLimitM).toBe(20);
    expect(TIER_BUDGET.ultra.farLimitM).toBe(40);
    expect(text).toContain('closer than 20 to 40 M');
    expect(TIER_BUDGET.phone.maxSteps).toBe(128);
    expect(TIER_BUDGET.ultra.maxSteps).toBe(400);
    expect(text).toContain('128 to 400 steps');
    expect(LENS.blendBand).toBe(0.25);
    expect(text).toContain('the last quarter of that distance');
    expect(LENS.captureFraction).toBe(0.9);
    expect(text).toContain('nine tenths of the way from the horizon');
    expect(LENS.skipPixels).toBe(0.5);
    expect(text).toContain('under half a pixel wide');
    expect(LENS.diskEdgeFade).toBe(0.03);
    expect(text).toContain('its outermost few hundredths fade out');
    expect(MAX_SPHERES).toBe(8);
    expect(text).toContain('At most eight nearby bodies');
  });
});
