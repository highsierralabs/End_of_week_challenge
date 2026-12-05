// No mission is won by doing nothing (plan T30's checks): its starting levers, with no command
// sent, replayed on the headless core to the end of its time limit, do not meet its goals. Slow
// because an orbit mission left alone runs the whole limit, some thousands of looks.
import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../../src/missions/list';
import { replay, summary } from './replay';

describe.each(MISSIONS.map((m) => [m.id, m] as const))('mission %s', (_id, mission) => {
  it('is not won from its starting levers untouched', () => {
    const s = mission.solution;
    const r = replay(mission, {}, [], s.within, s.look);
    console.log(summary(mission, r));
    expect(r.repairs).toEqual([]);
    expect(r.status.state).not.toBe('won');
  });
});
