// The tour's live lines (plan T29 Rev 3): what a set piece is doing now, read from what the
// panels read, so the card never says a star is torn apart while the panel says it is whole.
import { describe, expect, it } from 'vitest';
import { emptyScene } from '../../src/contracts/scene';
import { disruptionLine, remnantLive, shortTime, spinLive, suns } from '../../src/tour/live';
import { fakeApp } from './fake';
import { STOPS } from '../../src/tour/stops';
import { type MassBudget } from '../../src/ui/tde/model';
import { type TdeEncounter } from '../../src/sim/systems/tde/protocol';

const budget = (core: number, bound: number, unbound: number): MassBudget => {
  const parts = { core, bound, unbound, swallowed: 0, lost: 0 };
  const total = core + bound + unbound;
  return { parts, total, initial: total, shares: { core: core / total, bound: bound / total, unbound: unbound / total, swallowed: 0, lost: 0 } };
};
const encounter = (fate: TdeEncounter['fate'], state: TdeEncounter['state']): TdeEncounter => ({ bodyId: 'star', heavyId: 'hole', tidalRadius: 47, periapsis: 47, beta: 1, fate, state, t: 0 } as TdeEncounter);

describe('the disruption line', () => {
  it('says the star is still a star while the panel does (the QA case: 96 percent)', () => {
    const line = disruptionLine(encounter('disrupted', 'resolved'), budget(0.964, 0.0181, 0.0184))!;
    expect(line).toMatch(/about 96 percent is still a star/);
    expect(line).not.toMatch(/torn apart\./i);
  });

  it('says it is torn apart only once most of it is gas, with the shares the panel shows', () => {
    const line = disruptionLine(encounter('disrupted', 'resolved'), budget(0.05, 0.47, 0.48))!;
    expect(line).toMatch(/^Now: torn apart/);
    expect(line.toLowerCase()).toContain('about 47 percent is bound');
    expect(line.toLowerCase()).toContain('about 48 percent is leaving');
  });

  it('follows a star swallowed whole, and says nothing with nothing to read', () => {
    expect(disruptionLine(encounter('swallowed-whole', 'approaching'), null)).toMatch(/still whole/);
    expect(disruptionLine(encounter('swallowed-whole', 'swallowed'), null)).toMatch(/crossed the horizon whole/);
    expect(disruptionLine(null, null)).toBeNull();
  });
});

describe('the stops with set pieces', () => {
  it('read the live scene where the caption describes something that takes time', () => {
    for (const id of ['torn', 'whole', 'inspiral', 'chirp', 'remnant', 'kick']) {
      expect(STOPS.find((s) => s.id === id)?.live, id).toBeTypeOf('function');
    }
  });

  it('Rev 4: say times at every pace, from a merger\'s milliseconds to a giant pair\'s days', () => {
    expect(shortTime(0.16)).toBe('about 160 ms');
    expect(shortTime(1.2)).toBe('about 1.2 s');
    expect(shortTime(600)).toBe('about 10 minutes');
    expect(shortTime(3.5 * 3600)).toBe('about 3.5 hours');
    expect(shortTime(1.5 * 86400)).toBe('about 1.5 days');
  });

  it('Rev 4: read the hole\'s spin and its horizon from the scene', () => {
    const fake = fakeApp([]);
    fake.replaceScene({ ...emptyScene('Spin'), bodies: [{ id: 'h', kind: 'blackhole', name: 'h', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0.998], disk: null }], focus: 'h' });
    // r+ = M (1 + sqrt(1 - a^2)) (Visser 2007, eq. for the outer horizon): 1.063 M at a = 0.998.
    expect(spinLive(fake.app)).toBe('Now: a hole of about 10 Suns spinning at about 0.998 of the most it can, its horizon about 1.06 M from the centre.');
    expect(remnantLive(fake.app)).toBe('Now: one hole of about 10 Suns, spinning at about 1.00 of the most it can.');
    expect(suns(4.297e6)).toBe('4.3 million');
  });

  it('do not say the star has come apart before it has', () => {
    const torn = STOPS.find((s) => s.id === 'torn')!;
    expect(torn.caption).toContain('It will come apart');
    expect(torn.caption.length).toBeLessThanOrEqual(320);
  });
});
