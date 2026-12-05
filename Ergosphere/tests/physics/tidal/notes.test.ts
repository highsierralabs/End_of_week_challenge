// The tidal module's notes: well formed for the registry and the panel, and saying the same
// numbers the code computes. A note that disagrees with the code is a defect (AGENTS.md).
import { describe, expect, it } from 'vitest';
import { SPIN_MAX } from '../../../src/contracts/physics';
import { TIER_BUDGET } from '../../../src/contracts/render';
import { GM_EARTH_M3_S2, GM_SUN_M3_S2, fromSim, toSim } from '../../../src/contracts/units';
import { KNOWN_HOLES, STAR_TYPES, inSimUnits } from '../../../src/data/index';
import { BETA_THRESHOLDS, hillsMass, hillsMassRelativistic, mostBoundReturnTime, peakFallbackEddington, solveLaneEmden, tidalRadius } from '../../../src/physics/tidal/index';
import { notes } from '../../../src/physics/tidal/notes';

const RSUN = toSim(1, 'rsun');
const text = notes.map((n) => `${n.title}\n${n.body}\n${n.approximations.join('\n')}`).join('\n');

describe('the tidal notes', () => {
  it('are well formed', () => {
    expect(notes.length).toBe(5);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    expect(new Set(notes.map((n) => n.order)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.feature).toBe('fluid');
      expect(n.id).toMatch(/^tidal-[a-z-]+$/);
      expect(n.title.length).toBeGreaterThan(10);
      // Sentence case.
      expect(n.title).toMatch(/^[A-Z][^A-Z]*$/);
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length).toBeGreaterThanOrEqual(3);
      expect(n.sources.length).toBeGreaterThanOrEqual(3);
      for (const s of n.sources) {
        expect(s.cite.length).toBeGreaterThan(3);
        expect(s.where.length).toBeGreaterThan(10);
        expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
        if (s.url) expect(s.url).toMatch(/^https:\/\//);
      }
      // Plain text only: the panel does not render HTML.
      expect(`${n.body}${n.approximations.join('')}`).not.toMatch(/[<>]/);
      // No absolute path, host name or address in visitor text.
      expect(n.body).not.toMatch(/[A-Za-z]:\\|localhost|\d+\.\d+\.\d+\.\d+/);
    }
  });

  it('cover what the plan promised to explain', () => {
    expect(notes.map((n) => n.id)).toEqual(['tidal-radius', 'tidal-swallowed-whole', 'tidal-debris', 'tidal-star-model', 'tidal-sph']);
    expect(text).toContain('tidal radius');
    expect(text).toContain('half the star escapes');
    expect(text).toContain('swallows a star whole');
    expect(text).toContain('smoothed-particle hydrodynamics');
  });

  it('quote the numbers the code gives', () => {
    // The Sun at Sagittarius A*.
    const sgr = inSimUnits(KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!.mass);
    const rt = tidalRadius(sgr, 1, RSUN);
    expect(fromSim(rt, 'au')).toBeCloseTo(0.76, 2);
    expect(Math.round(rt / (2 * sgr))).toBe(9);
    expect(text).toContain('about 0.76 au');
    expect(text).toContain('about 9 times the size of the hole\'s horizon');
    // The thresholds of a pass.
    expect(BETA_THRESHOLDS['3']).toEqual({ onset: 0.6, full: 1.85 });
    expect(BETA_THRESHOLDS['1.5']).toEqual({ onset: 0.5, full: 0.9 });
    expect(text).toContain('starts to lose gas at about 0.6 and is destroyed completely from about 1.85');
    expect(text).toContain('starts to lose gas at about 0.5 and is destroyed from about 0.9');
    // Hills masses.
    expect(Math.round(hillsMass(1, RSUN) / 1e7)).toBe(11);
    expect(text).toContain('about 110 million solar masses');
    const sirius = STAR_TYPES.find((s) => s.id === 'white-dwarf')!;
    expect(Math.round(hillsMass(inSimUnits(sirius.mass), inSimUnits(sirius.radius)) / 1e4)).toBe(8);
    expect(text).toContain('about 80,000');
    expect(Math.round(hillsMassRelativistic(1, RSUN, 0) / 1e7)).toBe(9);
    expect(Math.round(hillsMassRelativistic(1, RSUN, SPIN_MAX) / 1e7)).toBe(63);
    expect(SPIN_MAX).toBe(0.998);
    expect(text).toContain('about 90 million solar masses for the Sun with no spin and about 630 million at a spin of 0.998');
    // Mummery 2024: up to sqrt(11/5) = 1.48 for an inclined orbit at full spin.
    expect(Math.sqrt(11 / 5)).toBeCloseTo(1.5, 1);
    expect(text).toContain('about one and a half times heavier');
    // The debris.
    expect(Math.round(fromSim(mostBoundReturnTime(1e6, 1, RSUN), 'd'))).toBe(41);
    expect(text).toContain('about 41 days');
    expect(Math.round(peakFallbackEddington(1e6, 1, RSUN))).toBe(77);
    expect(text).toContain('about 77 times faster');
    expect(text).toContain('power -5/3');
    // The star model.
    expect(Math.round(solveLaneEmden(1.5).centralToMean)).toBe(6);
    expect(Math.round(solveLaneEmden(3).centralToMean)).toBe(54);
    expect(text).toContain('about 6 times denser');
    expect(text).toContain('about 54 times denser');
    // The particle numbers of the two tiers, and what one particle of the Sun weighs.
    expect(TIER_BUDGET.desktop.fluidParticles).toBe(8192);
    expect(TIER_BUDGET.phone.fluidParticles).toBe(2048);
    expect(text).toContain('8,192 particles (16,384 at the ultra quality setting); on a phone, 2,048');
    expect(Math.round(GM_SUN_M3_S2 / GM_EARTH_M3_S2 / 8192)).toBe(41);
    expect(text).toContain('about 41 times the mass of the Earth');
  });
});
