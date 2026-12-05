// Plays a mission on the headless simulation core, as the app would: build the scene from the
// levers, load it, advance by about a frame's worth of simulation time at a time, send the
// recorded solution's commands when their moment comes, and feed every snapshot to the
// mission's engine. Shared by the tests of plan T30; not a test file itself.
//
// The one thing to know before changing anything: the core gets the build's own systems (the
// registry's list), so a mission is judged here by the same probe, disruption and merger
// systems as in the app. No fluid runs in Node: a star the disruption system would turn into
// gas stays a point, but its fate is decided all the same, and that fate is what is judged.
import { validateScene } from '../../src/contracts/scene';
import { type SimSnapshot } from '../../src/contracts/sim';
import { startRun, leversFor, type RunStatus } from '../../src/missions/engine';
import { type Format, type Frame, type Levers, type MissionDef, type SolutionStep } from '../../src/missions/types';
import { systems } from '../../src/registry/systems';
import { SimCore } from '../../src/sim/core/core';

export const plainFormat: Format = (value, dimension, digits = 3) => `${value.toPrecision(digits)} (${dimension})`;

export interface Replay {
  readonly status: RunStatus;
  readonly frames: number;
  readonly sent: readonly string[];
  readonly last: SimSnapshot;
  readonly repairs: readonly string[];
}

/** Play `mission` with these levers and steps until it is decided or `within` sim times have passed. */
export function replay(mission: MissionDef, given: Levers, steps: readonly SolutionStep[], within: number, look: number): Replay {
  const levers = leversFor(mission, given);
  const scene = mission.build(levers);
  const repairs = validateScene(scene).repairs;
  const core = new SimCore({ systems });
  let last = core.handle({ type: 'load', scene }) as SimSnapshot;
  const run = startRun(mission, levers);
  const fired = new Set<SolutionStep>();
  const sent: string[] = [];
  const feed = (snapshot: SimSnapshot): RunStatus => {
    const frame: Frame = { snapshot, events: snapshot.events, format: plainFormat };
    for (const step of steps) {
      if (fired.has(step) || !step.when(frame)) continue;
      fired.add(step);
      sent.push(`${step.what} at t = ${snapshot.t.toPrecision(4)}`);
      core.handle(step.command(frame));
    }
    return run.update(frame);
  };
  let status = feed(last);
  let frames = 1;
  const t0 = scene.t;
  for (let k = 1; status.state === 'running' && k * look <= within; k++) {
    last = core.handle({ type: 'advance', until: t0 + k * look, budgetMs: Infinity }) as SimSnapshot;
    status = feed(last);
    frames++;
  }
  return { status, frames, sent, last, repairs };
}

/** One line on how a replay went, for the test's output. */
export function summary(mission: MissionDef, r: Replay): string {
  const goals = [...r.status.goals, ...r.status.bonus].map((g) => `${g.met ? 'met' : 'not met'}: ${g.text}${g.detail ? ` (${g.detail})` : ''}`).join('; ');
  return `${mission.id}: ${r.status.state}${r.status.reason ? ` (${r.status.reason})` : ''} after ${r.frames} looks; ${goals}${r.sent.length ? `; sent ${r.sent.join(', ')}` : ''}`;
}
