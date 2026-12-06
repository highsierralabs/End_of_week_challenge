// The frame-time governor (plan T04, follow-up 5): decides, from how long frames take, how much of
// the picture the scene can afford. A pure state machine: no DOM, no three, time comes from the
// `now` function it is given, so a test can run minutes of frames in a moment.
//
// Level 0 is the full picture, higher levels are cheaper. What a level changes is src/render/
// quality.ts; this file only picks the level.
//
// What it is fed: the time a draw cost, taken as the gap between the animation frame that drew and
// the next one (so it holds the JavaScript, the graphics driver and any back-pressure from a slow
// GPU, and is never shorter than one refresh). Gaps that are not draws (a hidden tab, the idle
// sleep, a window being resized, a first frame on a new site) are not given to `frame`; the caller
// says `hold()` for them and the next few frames are ignored.
//
// Rules:
//  - A verdict needs about 1.5 s of frames (or two frames that are clearly terrible), and is the
//    mean of the frames with the worst tenth left out, so one hitch cannot move it.
//  - Smoothed above `slowMs`: step down, but only when the window before it was slow too (a screen
//    opening or a page busy with something else is a second of slow frames, not a verdict on the
//    picture), or when frames are terrible (8 times over: a software renderer). Mildly slow, one
//    level; far over, as many levels as the cost table says are needed.
//  - Two steps down in a row that each bought less than 8 percent mean the time is not ours to cut
//    (a display held at 30 Hz, a busy machine): they are taken back and no more are taken until
//    the frames get a quarter slower. Every step down is judged by the window after it, at the
//    floor too, and a step that helped moves the place a rollback returns to up to where it landed.
//  - Healthy (at or under `healthyMs`) for `dwellMs` of sampled time in a row at a level: try one
//    level up. Only frames that were fed count: a hidden tab, a hold, a slow or merely middling
//    verdict start the count again. The first window after a step up is a probation: slow again and
//    it goes back, and that level waits twice as long as it did before it is tried again (up to
//    `maxDwellMs`). A level that turns slow later, after its probation, counts as a failure too. A
//    level that fails again after a wait of the longest length is not tried again until the healthy
//    frame time has fallen by a fifth or the workload changes (`forget`). So the changes get rarer,
//    they never settle into a cycle.
export interface GovernorOptions {
  /** how many levels; 0 is the best picture */
  levels: number;
  /** the level it begins at (default 0) */
  start?: number;
  /** milliseconds; a test supplies its own clock (default: performance.now) */
  now?: () => number;
  /** how much of the past one verdict looks at (default 1500) */
  windowMs?: number;
  /** a smoothed frame slower than this steps down (default 26: under about 38 frames a second) */
  slowMs?: number;
  /** slow verdicts in a row before a step down, unless frames are 8 times over slowMs (default 2) */
  confirm?: number;
  /** at or under this a step up may be tried (default 19: over about 52 frames a second) */
  healthyMs?: number;
  /** healthy time, in a row and sampled, at a level before the one above is tried (default 10000) */
  dwellMs?: number;
  /** the longest that wait grows to (default 240000) */
  maxDwellMs?: number;
  /** frames ignored after a hold (default 4) */
  settleFrames?: number;
  /** ...but not for longer than this, so that a slow machine is not made to wait for frames to ignore (default 600) */
  settleMs?: number;
  /** a frame longer than this is a stall of the page, not a cost, and is dropped (default 6000) */
  stallMs?: number;
  /** what a frame costs at each level relative to level 0, decreasing; picks how far to step down */
  cost?: number[];
}

export interface GovernorStats {
  level: number;
  /** smoothed frame time of the last verdict, ms (0 before the first) */
  smoothedMs: number;
  /** how many times the level changed */
  changes: number;
  /** step ups that were taken back */
  failures: number;
  /** true while no step down is being taken because the last ones did not help */
  futile: boolean;
  /** levels that failed again after the longest wait and are not tried again until the frames get cheaper or the workload changes */
  held: number;
}

export interface Governor {
  /** one drawn frame's cost in ms; returns the level to draw at from now on */
  frame(ms: number): number;
  /** the next frames are not comparable (hidden tab, wake from idle, resize, a new site): forget the window; with `ms`, ignore every frame for that long */
  hold(ms?: number): void;
  /** the workload changed (a resize, a new site or mode): forget what was learned about which levels failed, and every count of healthy time */
  forget(): void;
  /** set the level from outside (the page asked for one); it is held there for a settle */
  force(level: number): void;
  level(): number;
  stats(): GovernorStats;
}

interface Sample {
  t: number;
  ms: number;
}

const DEFAULTS = {
  windowMs: 1500,
  slowMs: 26,
  confirm: 2,
  healthyMs: 19,
  dwellMs: 10000,
  maxDwellMs: 240000,
  settleFrames: 4,
  settleMs: 600,
  stallMs: 6000,
};

/** a step down that bought less than this share of its time did not help */
const HELPS = 0.08;
/** a level held at the longest wait is tried again only when the healthy frame time is this much shorter than it was */
const MATERIAL = 0.2;
/** how fast the healthy frame time follows the verdicts (about 10 s at 1.5 s a verdict) */
const FOLLOW = 0.15;

export function createGovernor(options: GovernorOptions): Governor {
  const o = { ...DEFAULTS, ...options };
  const now = options.now ?? (() => performance.now());
  const top = Math.max(0, o.levels - 1);
  const cost = options.cost && options.cost.length === o.levels ? options.cost : Array.from({ length: o.levels }, (_, i) => 1 - 0.1 * i);
  let level = Math.min(top, Math.max(0, options.start ?? 0));
  let window: Sample[] = [];
  let skip = o.settleFrames;
  let skipUntil = now() + o.settleMs;
  /** every frame before this is ignored, however slow */
  let hardUntil = 0;
  /** slow verdicts in a row */
  let streak = 0;
  /** sampled time at this level since it began (every verdict counts; time not fed does not) */
  let atLevel = 0;
  /** sampled time in a row that was healthy, and the healthy frame time as it has been lately */
  let fine = 0;
  let fineMs = 0;
  let smoothed = 0;
  let changes = 0;
  let failures = 0;
  /** per level: how many times trying it failed, and when it may be tried again */
  const fails: number[] = Array.from({ length: o.levels }, () => 0);
  const blocked: number[] = Array.from({ length: o.levels }, () => 0);
  /** per level: it failed again after a wait of the longest length; `ref` is the healthy frame time when that was first looked at again (null until then) */
  const held: ({ ref: number | null } | null)[] = Array.from({ length: o.levels }, () => null);
  /** set for the first window after a step up */
  let probe: { from: number } | null = null;
  /**
   * A run of steps down: the level a rollback returns to (the level the latest step that helped
   * landed on, else where the run began), the time before the latest step, how many steps in a row
   * did not help, and whether the latest step is still to be judged.
   */
  let run: { origin: number; before: number; unhelpful: number; pending: boolean } | null = null;
  let futileAt = 0;

  const dwellFor = (target: number): number => Math.min(o.maxDwellMs, o.dwellMs * 2 ** Math.min(fails[target]!, 10));

  function change(to: number): void {
    if (to === level) return;
    level = to;
    changes++;
    window = [];
    streak = 0;
    atLevel = 0;
    notFine();
    settle();
  }

  function settle(): void {
    skip = o.settleFrames;
    skipUntil = now() + o.settleMs;
  }

  /** the healthy stretch is over (or was never begun) */
  function notFine(): void {
    fine = 0;
    fineMs = 0;
  }

  /** this level failed: it waits longer next time, and at the longest wait it is let alone until the frames get cheaper */
  function fail(target: number, t: number): void {
    const atLongest = o.dwellMs * 2 ** Math.min(fails[target]!, 10) >= o.maxDwellMs;
    fails[target] = (fails[target] ?? 0) + 1;
    blocked[target] = t + dwellFor(target);
    if (atLongest) held[target] = { ref: null };
  }

  function verdict(list: Sample[]): number {
    const ms = list.map((s) => s.ms).sort((a, b) => a - b);
    if (ms.length < 6) return ms[Math.floor((ms.length - 1) / 2)]!;
    const keep = ms.length - Math.max(1, Math.floor(ms.length * 0.1));
    let sum = 0;
    for (let i = 0; i < keep; i++) sum += ms[i]!;
    return sum / keep;
  }

  /** how many levels down are needed to bring `ms` under the slow line, from the cost table */
  function stepsFor(ms: number): number {
    if (ms < 2 * o.slowMs) return 1;
    const wanted = (o.slowMs * 0.8) / ms;
    for (let j = level + 1; j <= top; j++) if (cost[j]! / cost[level]! <= wanted) return j - level;
    return top - level;
  }

  return {
    frame(ms) {
      const t = now();
      if (t < hardUntil) return level;
      if (skip > 0) {
        // the first frame after a hold is always ignored; the rest only while they are quick
        skip = t >= skipUntil ? 0 : skip - 1;
        return level;
      }
      if (!(ms >= 0) || ms > o.stallMs) return level;
      window.push({ t, ms });
      while (window.length && t - window[0]!.t > o.windowMs) window.shift();
      const count = window.length;
      const span = t - window[0]!.t;
      const everySlow = count >= 2 && window.every((s) => s.ms >= 4 * o.slowMs);
      const earlyFail = probe !== null && count >= 3 && span >= 500 && verdict(window) > 1.6 * o.slowMs;
      const ready = (count >= 3 && span >= o.windowMs * 0.9) || everySlow || earlyFail;
      if (!ready) return level;

      const sm = verdict(window);
      // the time these frames cover: from the start of the first to the end of the last
      const covered = span + window[0]!.ms;
      smoothed = sm;
      window = [];
      atLevel += covered;

      // the probation of a step up
      if (probe) {
        const back = probe.from;
        probe = null;
        if (sm > o.slowMs) {
          fail(level, t);
          failures++;
          change(back);
          return level;
        }
        // it works: whatever held it at the longest wait is over
        held[level] = null;
      }

      if (sm > o.slowMs) {
        notFine();
        streak++;
        if (futileAt && sm < futileAt * 1.25) return level;
        futileAt = 0;
        // one slow window is not yet a verdict, unless it is a terrible one
        if (streak < o.confirm && sm < 8 * o.slowMs) return level;
        if (run) {
          if (run.pending) {
            // the step down that brought us here is judged now, at the floor as anywhere: did it help?
            run.pending = false;
            if (sm > run.before * (1 - HELPS)) run.unhelpful++;
            else {
              run.unhelpful = 0;
              run.origin = level;
            }
            if (run.unhelpful >= 2) {
              const home = run.origin;
              futileAt = sm;
              run = null;
              change(home);
              return level;
            }
          }
          run.before = sm;
        }
        if (level >= top) return level;
        if (!run) run = { origin: level, before: sm, unhelpful: 0, pending: false };
        run.pending = true;
        // a level that held up for a while and now turns slow has failed: wait longer before it is tried again
        if (atLevel > o.windowMs * 4) fail(level, t);
        else blocked[level] = t + dwellFor(level);
        change(Math.min(top, level + stepsFor(sm)));
        // the slowness is established: if the next window is slow too, no second confirmation is wanted
        streak = o.confirm - 1;
        return level;
      }

      // fine: a run of steps down that is no longer slow has done its work
      streak = 0;
      run = null;
      futileAt = 0;
      if (sm <= o.healthyMs) {
        const first = fine === 0;
        fine += covered;
        fineMs = first ? sm : fineMs + (sm - fineMs) * FOLLOW;
      } else notFine();
      if (sm <= o.healthyMs && level > 0 && fine >= dwellFor(level - 1) && t >= blocked[level - 1]!) {
        const stuck = held[level - 1];
        if (stuck) {
          // it failed again after the longest wait: only frames that are clearly cheaper than they were try it again
          stuck.ref ??= fineMs;
          if (fineMs > stuck.ref * (1 - MATERIAL)) return level;
        }
        probe = { from: level };
        change(level - 1);
      }
      return level;
    },
    hold(ms) {
      window = [];
      streak = 0;
      notFine();
      settle();
      if (ms) hardUntil = Math.max(hardUntil, now() + ms);
    },
    forget() {
      window = [];
      streak = 0;
      hardUntil = 0;
      atLevel = 0;
      notFine();
      settle();
      fails.fill(0);
      blocked.fill(0);
      held.fill(null);
      futileAt = 0;
      probe = null;
      run = null;
    },
    force(next) {
      probe = null;
      run = null;
      futileAt = 0;
      const to = Math.min(top, Math.max(0, Math.round(next)));
      if (to === level) {
        window = [];
        settle();
      } else change(to);
    },
    level: () => level,
    stats: () => ({ level, smoothedMs: smoothed, changes, failures, futile: futileAt > 0, held: held.filter(Boolean).length }),
  };
}
