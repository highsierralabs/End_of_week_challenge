// The fluid's note: well formed, and quoting the numbers the code uses.
import { describe, expect, it } from 'vitest';
import { CORE_SETTLED_TIMES, FLUID_ALL_PAIRS_MAX } from '../../src/sph/index';
import { notes } from '../../src/sph/notes';
import { HEAVY_RATIO, WATCH_RADII } from '../../src/sim/systems/tde/system';

const text = notes.map((n) => `${n.title}\n${n.body}\n${n.approximations.join('\n')}`).join('\n');

describe('the fluid note', () => {
  it('is well formed', () => {
    for (const n of notes) {
      expect(n.feature).toBe('fluid');
      expect(n.title).toMatch(/^[A-Z][^A-Z]*$/);
      expect(n.approximations.length).toBeGreaterThanOrEqual(3);
      expect(n.sources.length).toBeGreaterThanOrEqual(2);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
    }
  });
  it('quotes the code\'s numbers', () => {
    expect(text).toContain(`within ${WATCH_RADII} tidal radii`);
    expect(text).toContain(`at least ${HEAVY_RATIO} times heavier`);
    expect(text).toContain(`for ${CORE_SETTLED_TIMES} of its own dynamical times`);
    expect(text).toContain(FLUID_ALL_PAIRS_MAX.toLocaleString('en-US'));
  });
});
