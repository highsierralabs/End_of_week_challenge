// The gas notes (src/render/gas/notes.ts) quote the code's numbers: each is recomputed here and
// looked for in the text, so a changed constant cannot leave a sentence behind.
import { describe, expect, it } from 'vitest';
import { LENSMAP_MIN_RADIUS_M } from '../../../src/physics/kerr/lensmap';
import { notes } from '../../../src/render/gas/notes';
import { EMISSIVITY, GAS_DISPLAY_POWER, GAS_MEAN_MOLECULAR_WEIGHT } from '../../../src/render/gas/physics';
import { FLUID_ALL_PAIRS_MAX } from '../../../src/sph/index';

const all = notes.map((n) => [n.body, ...n.approximations].join('\n')).join('\n');
const root = (p: number): string => ({ 0.5: 'square root', 0.25: 'fourth root', 0.125: 'eighth root' } as Record<number, string>)[p] ?? `power ${p}`;

describe('gas notes', () => {
  it('quote the numbers the code uses', () => {
    expect(all).toContain(`${GAS_MEAN_MOLECULAR_WEIGHT} proton masses`);
    expect(all).toContain(root(GAS_DISPLAY_POWER));
    expect(all).toContain(root(EMISSIVITY.temperature));
    expect(all).toContain(FLUID_ALL_PAIRS_MAX.toLocaleString('en-US'));
    expect(all).toContain(`${LENSMAP_MIN_RADIUS_M} gravitational radii`);
  });
  it('have unique ids, a feature and sources that say where they are', () => {
    const ids = new Set(notes.map((n) => n.id));
    expect(ids.size).toBe(notes.length);
    for (const n of notes) {
      expect(n.feature).toBe('fluid');
      expect(n.approximations.length).toBeGreaterThan(0);
      for (const s of n.sources) expect(Boolean(s.doi || s.arxiv || s.url)).toBe(true);
    }
  });
});
