// One attempt at a mission (plan T30): feed it the frames the worker sends and it says how each
// goal stands and whether the attempt is won, lost or still running. It never changes the world.
//
// The one thing to know before changing anything: the verdict is final. Once an attempt is won
// or lost, later frames change nothing, so a result card cannot flicker and a goal that was met
// once (a pass, an event) stays met even if the quantity behind it moves on afterwards. A goal
// that has to be held is held inside its own tracker (`clockHeld`), not by the engine. A goal
// that reports a failure loses the attempt even after it was met: that is how a rule works.
import { type Frame, type GoalDef, type GoalStatus, type GoalTracker, type Levers, type MissionDef } from './types';

export type RunState = 'running' | 'won' | 'lost';

export interface GoalView {
  readonly id: string;
  readonly text: string;
  readonly progress: number;
  readonly met: boolean;
  readonly detail: string | null;
}

export interface RunStatus {
  readonly state: RunState;
  readonly goals: readonly GoalView[];
  readonly bonus: readonly GoalView[];
  /** Why the attempt was lost, in a sentence; null otherwise. */
  readonly reason: string | null;
  /** Simulation time since the start of the attempt, and the limit. */
  readonly elapsed: number;
  readonly limit: number;
  /** Rev 4: the mission's score as it stands (its tracker's last number), or null for a mission without one or before it has one. */
  readonly score: number | null;
}

export interface MissionRun {
  readonly mission: MissionDef;
  readonly levers: Levers;
  update(frame: Frame): RunStatus;
  /** End the attempt from outside (an edit that was not allowed, the scene changed): lost, with this reason. */
  abandon(reason: string): RunStatus;
  readonly status: RunStatus;
}

interface Live {
  readonly def: GoalDef;
  readonly tracker: GoalTracker;
  last: GoalStatus;
  met: boolean;
}

const fresh = (def: GoalDef): Live => ({ def, tracker: def.create(), last: { progress: 0, met: false, failed: null, detail: null }, met: false });
const view = (g: Live): GoalView => ({ id: g.def.id, text: g.def.text, progress: g.met ? 1 : g.last.progress, met: g.met, detail: g.last.detail });

/** Start an attempt. The first frame given fixes the attempt's start time. */
export function startRun(mission: MissionDef, levers: Levers): MissionRun {
  const goals = mission.goals.map(fresh);
  const bonus = mission.bonus.map(fresh);
  const limit = mission.timeLimit(levers);
  let t0: number | null = null;
  let elapsed = 0;
  let state: RunState = 'running';
  let reason: string | null = null;
  const scorer = mission.score ? mission.score.create() : null;
  let score: number | null = null;

  // A bonus is not latched: it counts if it stands met when the goals are (a delta-v budget that
  // was kept for a while and then spent does not count).
  const bonusView = (g: Live): GoalView => ({ id: g.def.id, text: g.def.text, progress: g.last.progress, met: g.last.met, detail: g.last.detail });
  const snapshotStatus = (): RunStatus => ({ state, goals: goals.map(view), bonus: bonus.map(bonusView), reason, elapsed, limit, score });
  let current = snapshotStatus();

  const step = (g: Live, frame: Frame): void => {
    let s: GoalStatus;
    try {
      s = g.tracker.update(frame);
    } catch (e) {
      // A goal that throws is a defect of this plan; it must not take the panel down with it.
      s = { progress: 0, met: false, failed: `This mission could not judge "${g.def.text}" (${e instanceof Error ? e.message : String(e)}).`, detail: null };
    }
    g.last = s;
    if (s.met) g.met = true;
  };

  return {
    mission,
    levers,
    get status() { return current; },
    update(frame) {
      if (state !== 'running') return current;
      if (t0 === null) t0 = frame.snapshot.t;
      elapsed = frame.snapshot.t - t0;
      for (const g of goals) step(g, frame);
      for (const g of bonus) step(g, frame);
      if (scorer) {
        try {
          const x = scorer.update(frame);
          if (x !== null && Number.isFinite(x)) score = x;
        } catch {
          // A score that cannot be read leaves the last one standing; it never decides the attempt.
        }
      }
      // A failure is read first: a rule (keep the probe, keep to the budget) is met from the first
      // frame, and breaking it later must still lose the attempt.
      const failed = goals.find((g) => g.last.failed !== null);
      if (failed) {
        state = 'lost';
        reason = failed.last.failed;
      } else if (goals.every((g) => g.met)) state = 'won';
      else if (elapsed > limit) {
        state = 'lost';
        reason = 'Time ran out before every goal was met.';
      }
      current = snapshotStatus();
      return current;
    },
    abandon(why) {
      if (state === 'running') {
        state = 'lost';
        reason = why;
        current = snapshotStatus();
      }
      return current;
    },
  };
}

/** The values a mission starts with, with any given ones that are valid laid over them. */
export function leversFor(mission: MissionDef, given: Levers = {}): Levers {
  const out: Record<string, number | string> = {};
  for (const lever of mission.levers) {
    const x = given[lever.id];
    if (lever.kind === 'slider') out[lever.id] = typeof x === 'number' && Number.isFinite(x) ? Math.min(lever.max, Math.max(lever.min, x)) : lever.initial;
    else out[lever.id] = typeof x === 'string' && lever.options.some((o) => o.value === x) ? x : lever.initial;
  }
  return out;
}

/** A lever's number, or its starting value. */
export function num(levers: Levers, id: string, fallback: number): number {
  const x = levers[id];
  return typeof x === 'number' && Number.isFinite(x) ? x : fallback;
}

/** A lever's choice, or the fallback. */
export function choice<T extends string>(levers: Levers, id: string, options: readonly T[], fallback: T): T {
  const x = levers[id];
  return typeof x === 'string' && (options as readonly string[]).includes(x) ? (x as T) : fallback;
}

/** The missions a build can offer: those whose needs are all present. */
export function available(missions: readonly MissionDef[], has: (feature: string) => boolean): MissionDef[] {
  return missions.filter((m) => m.needs.every((n) => has(n)));
}
