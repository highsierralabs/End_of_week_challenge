// The disk's physics notes: well formed for the notes panel, and saying the numbers the code
// computes. A note that disagrees with the code is a defect (AGENTS.md, "Say what is approximate").
import { describe, expect, it } from 'vitest';
import { type HoleParams } from '../../../src/contracts/physics';
import { blackbodyXYZ, xyzToLinearSrgb } from '../../../src/physics/disk/blackbody';
import { DISPLAY_REFERENCE_MDOT, efficiency, fluxPeak, peakTemperature } from '../../../src/physics/disk/flux';
import { DISK_MODULATION_AMOUNT, DISK_PATTERN_LIFE_ORBITS } from '../../../src/physics/disk/modulation';
import { notes } from '../../../src/physics/disk/notes';
import { orbitIscoRadius } from '../../../src/physics/disk/orbit';

const hole = (mass: number): HoleParams => ({ mass, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] });
const text = notes.map((n) => `${n.title}\n${n.body}\n${n.approximations.join('\n')}`).join('\n');

describe('the disk notes', () => {
  it('are well formed', () => {
    expect(notes.length).toBeGreaterThanOrEqual(5);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    expect(new Set(notes.map((n) => n.order)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.feature).toBe('disk');
      expect(n.id).toMatch(/^disk-[a-z-]+$/);
      expect(n.title.length).toBeGreaterThan(10);
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length).toBeGreaterThan(0);
      expect(n.sources.length).toBeGreaterThan(0);
      for (const s of n.sources) {
        expect(s.cite.length).toBeGreaterThan(3);
        expect(s.where.length).toBeGreaterThan(10);
        expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
        if (s.url) expect(s.url).toMatch(/^https:\/\//);
      }
      // Plain text only: the panel never treats a note as HTML, and nothing here should try.
      expect(n.body).not.toMatch(/[<>]/);
      // Sentence case: no title in capitals after its first word, apart from proper names.
      expect(n.title).toMatch(/^[A-Z][^A-Z]*(Interstellar)?[^A-Z]*$/);
    }
  });

  it('cover what the plan promised to explain', () => {
    const ids = notes.map((n) => n.id);
    for (const id of ['disk-light', 'disk-inner-edge', 'disk-brighter-side', 'disk-over-the-top', 'disk-colour', 'disk-pattern']) expect(ids).toContain(id);
  });

  it('quote the numbers the code computes', () => {
    // "about 9.5 times the hole's gravitational radius"
    expect(text).toContain('about 9.5 times');
    expect(fluxPeak(0).radius).toBeCloseTo(9.55, 1);
    // "about 5.7 percent for no spin, about 32 percent at ... 0.998"
    expect(text).toContain('about 5.7 percent');
    expect(100 * efficiency(0)).toBeCloseTo(5.7, 1);
    expect(text).toContain('about 32 percent');
    expect(100 * efficiency(0.998)).toBeCloseTo(32, 0);
    // "at spin 0.998 the edge is at about 1.24 gravitational radii", and 6 without spin
    expect(text).toContain('about 1.24 gravitational radii');
    expect(orbitIscoRadius(0.998)).toBeCloseTo(1.24, 2);
    expect(orbitIscoRadius(0)).toBeCloseTo(6, 12);
    // "peaks at about 7 million kelvin" and "about 280,000 kelvin"
    expect(text).toContain('about 7 million kelvin');
    expect(peakTemperature({ mdot: 1, outer: 1e6, displayKelvin: null }, hole(10)) / 7e6).toBeCloseTo(1, 1);
    expect(text).toContain('about 280,000 kelvin');
    expect(peakTemperature({ mdot: 1, outer: 1e6, displayKelvin: null }, hole(4e6)) / 2.8e5).toBeCloseTo(1, 1);
    // "Below about 1,900 kelvin ... a deeper red than a screen can show"
    expect(text).toContain('Below about 1,900 kelvin');
    expect(Math.min(...xyzToLinearSrgb(...blackbodyXYZ(1850)))).toBeLessThan(0);
    expect(Math.min(...xyzToLinearSrgb(...blackbodyXYZ(1950)))).toBeGreaterThan(0);
    // "typically about a fifth brighter or dimmer, the brightest filaments up to about two and a
    // half times": modulation.test.ts prints the rms of the factor (0.16 to 0.30 over the radii,
    // spins and times it samples) and its range (0.66 to 2.58) for this amount.
    expect(text).toContain('typically about a fifth brighter or dimmer');
    expect(text).toContain('up to about two and a half times');
    expect(DISK_MODULATION_AMOUNT).toBe(0.3);
    // "a tenth of the Eddington rate ... ten times as bright and about 1.8 times as hot" (Rev 3)
    expect(text).toContain('a tenth of the Eddington rate');
    expect(DISPLAY_REFERENCE_MDOT).toBe(0.1);
    expect(text).toContain('about 1.8 times as hot');
    expect(10 ** 0.25).toBeCloseTo(1.78, 2);
    // "about half an orbit", "up to about 3 percent"
    expect(text).toContain('about half an orbit');
    expect(DISK_PATTERN_LIFE_ORBITS).toBe(0.5);
    expect(text).toContain('up to about 3 percent');
  });
});
