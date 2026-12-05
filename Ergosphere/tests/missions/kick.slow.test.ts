// "Kick it out" is fair under spinning dynamics (plan T30 Rev 3): since plan T07 Rev 6 the spins
// turn on the way in, so the angle the visitor sets is not the angle at the merger. With the pair
// four orbits out, the kick changes smoothly with the starting angle and most angles win at a
// large spin, as the third hint says; the brief's 2,000 km/s is then a matter of choosing opposite
// in-plane spins and spinning them hard, which is the lesson.
import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../../src/missions/list';
import { replay } from './replay';

const mission = MISSIONS.find((m) => m.id === 'kick-out')!;

/** The kick of the first remnant of a replay, km/s, as the goal reports it to the visitor; 0 if none came. */
function kickOf(levers: Record<string, number | string>): number {
  const r = replay(mission, levers, [], mission.solution.within, mission.solution.look);
  let kick = 0;
  for (const g of r.status.goals) if (g.detail) kick = Number(/about ([\d,]+) km\/s/.exec(g.detail)?.[1]?.replace(/,/g, '') ?? 0);
  return kick;
}

describe('mission kick-out across the angle lever', () => {
  it('wins at most angles with spins of 0.9, smoothly, with one narrow dip near 130 degrees', () => {
    const angles = [0, 20, 40, 60, 80, 100, 120, 130, 140, 160, 180];
    const kicks = angles.map((angle) => kickOf({ size: 0.9, direction: 'plane-opposite', angle }));
    console.log(angles.map((a, k) => `${a} deg: ${kicks[k]} km/s`).join('; '));
    const wins = kicks.filter((k) => k > 2000).length;
    expect(wins).toBeGreaterThanOrEqual(8);
    // The dip the hint names.
    expect(kicks[angles.indexOf(130)]!).toBeLessThan(2000);
    // Smooth: no neighbouring 20-degree steps outside the dip differ by more than 600 km/s.
    for (let k = 0; k + 1 < 6; k++) expect(Math.abs(kicks[k + 1]! - kicks[k]!)).toBeLessThan(600);
    // Never above the fit's best for these spins: chi V11 = 0.9 x 3677.76 km/s (Gerosa and Kesden
    // 2016, equations 44 to 47).
    for (const k of kicks) expect(k).toBeLessThanOrEqual(Math.ceil(0.9 * 3677.76));
  });

  it('is lost with spins along the axis or in the plane the same way', () => {
    expect(kickOf({ size: 0.9, direction: 'aligned', angle: 0 })).toBeLessThan(2000);
    expect(kickOf({ size: 0.9, direction: 'plane-same', angle: 0 })).toBeLessThan(2000);
  });
});
