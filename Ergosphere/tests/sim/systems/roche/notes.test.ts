// The Roche system's notes (plan T34): well formed for the registry and the panel, and quoting
// the numbers the code computes.
import { describe, expect, it } from 'vitest';
import { fromSim } from '../../../../src/contracts/units';
import { GIANT_MAX_DENSITY, GIANT_MIN_EARTH_MASSES, ROCHE_FLUID, ROCHE_RIGID, planetRocheLimit, tidalRadius } from '../../../../src/physics/tidal/index';
import { DEBRIS_INDEX } from '../../../../src/swarm/debris';
import { DEBRIS_CLOUDS } from '../../../../src/render/swarm/debris';
import { START_JD, planetBody } from '../../../../src/scenarios/helpers';
import { notes } from '../../../../src/sim/systems/roche/notes';

const text = notes.map((n) => `${n.title}\n${n.body}\n${n.approximations.join('\n')}`).join('\n');

describe('the Roche notes', () => {
  it('are well formed', () => {
    expect(notes.map((n) => n.id)).toEqual(['roche-limit', 'roche-debris']);
    for (const n of notes) {
      expect(n.feature).toBe('fluid');
      expect(n.title).toMatch(/^[A-Z][^A-Z]*$/);
      expect(n.approximations.length).toBeGreaterThanOrEqual(3);
      expect(n.sources.length).toBeGreaterThanOrEqual(2);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url)).toBe(true);
      expect(`${n.body}${n.approximations.join('')}`).not.toMatch(/[<>]/);
    }
  });

  it('quote the numbers the code uses', () => {
    expect(text).toContain(`about ${ROCHE_FLUID} times`);
    expect(text).toContain(`about ${ROCHE_RIGID.toFixed(2)} times`);
    expect(text).toContain(`at least ${GIANT_MIN_EARTH_MASSES} Earth masses`);
    expect(text).toContain(`below ${GIANT_MAX_DENSITY} grams per cubic centimetre`);
    expect(DEBRIS_INDEX.fluid).toBe(1);
    expect(text).toContain('a polytrope of index 1');
    expect(DEBRIS_CLOUDS).toBe(4);
    expect(text).toContain('At most four torn planets');
    const jupiter = planetBody('jupiter', START_JD);
    const limit = fromSim(planetRocheLimit(10, jupiter.mass, jupiter.radius), 'km') / 1e6;
    const rt = fromSim(tidalRadius(10, jupiter.mass, jupiter.radius), 'km') / 1e6;
    expect(text).toContain(`the fluid limit is about ${limit.toFixed(1)} million km and the planet comes apart at about ${rt.toFixed(1)} million km`);
  });
});
