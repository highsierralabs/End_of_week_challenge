// No mission is won by doing nothing (plan T30's checks): its starting levers, with no command
// sent, replayed on the headless core to the end of its time limit, do not meet its goals. Slow
// because an orbit mission left alone runs the whole limit, some thousands of looks.
//
// Rev 4: each untouched start runs to its own time limit (the starting levers', not the recorded
// solution's, which can be far shorter: a hole through the planets at 3,000 km/s against one at
// 30), looking about 3,000 times over it, roughly what the app's frames give at the mission's
// warp; and it must end lost, not merely unfinished. The daily challenge's templates are held to
// the same at both ends of what they can draw.
import { describe, expect, it } from 'vitest';
import { DAILY_TEMPLATES } from '../../src/missions/daily';
import { leversFor } from '../../src/missions/engine';
import { MISSIONS } from '../../src/missions/list';
import { type MissionDef } from '../../src/missions/types';
import { replay, summary } from './replay';

const cases: (readonly [string, MissionDef])[] = [
  ...MISSIONS.map((m) => [m.id, m] as const),
  ...DAILY_TEMPLATES.flatMap((t) => t.range.map((p) => [`daily ${t.id} ${p}`, t.mission(p)] as const)),
];

describe.each(cases)('mission %s', (_id, mission) => {
  it('is not won from its starting levers untouched', () => {
    const within = mission.timeLimit(leversFor(mission));
    const r = replay(mission, {}, [], 1.01 * within, within / 3000);
    console.log(summary(mission, r));
    expect(r.repairs).toEqual([]);
    expect(r.status.state).toBe('lost');
  });
});
