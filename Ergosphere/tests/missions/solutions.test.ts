// Every mission can be won (plan T30's checks): its recorded solution, replayed on the headless
// core with the build's own systems, meets every goal. That no mission is won by doing nothing
// is shown in untouched.slow.test.ts, which has to run each untouched start to its time limit.
import { describe, expect, it } from 'vitest';
import { MISSIONS } from '../../src/missions/list';
import { replay, summary } from './replay';

describe.each(MISSIONS.map((m) => [m.id, m] as const))('mission %s', (_id, mission) => {
  it('is won by its recorded solution', () => {
    const s = mission.solution;
    const r = replay(mission, s.levers, s.steps(), s.within, s.look);
    console.log(summary(mission, r));
    expect(r.repairs).toEqual([]);
    expect(r.status.state).toBe('won');
  });
});
