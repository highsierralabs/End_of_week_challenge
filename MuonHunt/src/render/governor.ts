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
//    the frames get a quarter slower.
//  - Smoothed at or under `healthyMs` for `dwellMs`: try one level up. The first window after a
//    step up is a probation: slow again and it goes back, and that level waits twice as long as it
//    did before it is tried again (up to `maxDwellMs`). A level that turns slow later, after its
//    probation, counts as a failure too. So the changes get rarer, they never settle into a cycle.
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
  /** time at a level before the one above is tried (default 10000) */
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
}

export interface Governor {
  /** one drawn frame's cost in ms; returns the level to draw at from now on */
  frame(ms: number): number;
  /** the next frames are not comparable (hidden tab, wake from idle, resize, a new site): forget the window; with `ms`, ignore every frame for that long */
  hold(ms?: number): void;
  /** the window changed shape (resize, a new site): forget what was learned about which levels failed */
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
  let since = now();
  let smoothed = 0;
  let changes = 0;
  let failures = 0;
  /** per level: how many times trying it failed, and when it may be tried again */
  const fails: number[] = Array.from({ length: o.levels }, () => 0);
  const blocked: number[] = Array.from({ length: o.levels }, () => 0);
  /** set for the first window after a step up */
  let probe: { from: number } | null = null;
  /** a run of steps down: the level it began at, the time before the latest step, how many in a row did not help */
  let run: { origin: number; before: number; unhelpful: number } | null = null;
  let futileAt = 0;

  const dwellFor = (target: number): number => Math.min(o.maxDwellMs, o.dwellMs * 2 ** Math.min(fails[target]!, 10));

  function change(to: number): void {
    if (to === level) return;
    level = to;
    changes++;
    window = [];
    streak = 0;
    settle();
    since = now();
  }

  function settle(): void {
    skip = o.settleFrames;
    skipUntil = now() + o.settleMs;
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
      smoothed = sm;
      window = [];

      // the probation of a step up
      if (probe) {
        const back = probe.from;
        probe = null;
        if (sm > o.slowMs) {
          fails[level] = (fails[level] ?? 0) + 1;
          blocked[level] = t + dwellFor(level);
          failures++;
          change(back);
          return level;
        }
      }

      if (sm > o.slowMs) {
        streak++;
        if (futileAt && sm < futileAt * 1.25) return level;
        futileAt = 0;
        if (level >= top) return level;
        // one slow window is not yet a verdict, unless it is a terrible one
        if (streak < o.confirm && sm < 8 * o.slowMs) return level;
        if (run) {
          // the step down that brought us here is judged now: did it help?
          run.unhelpful = sm > run.before * (1 - HELPS) ? run.unhelpful + 1 : 0;
          if (run.unhelpful >= 2) {
            const home = run.origin;
            futileAt = sm;
            run = null;
            change(home);
            return level;
          }
          run.before = sm;
        } else run = { origin: level, before: sm, unhelpful: 0 };
        // a level that held up for a while and now turns slow has failed: wait longer before it is tried again
        if (t - since > o.windowMs * 4) fails[level] = (fails[level] ?? 0) + 1;
        blocked[level] = t + dwellFor(level);
        change(Math.min(top, level + stepsFor(sm)));
        // the slowness is established: if the next window is slow too, no second confirmation is wanted
        streak = o.confirm - 1;
        return level;
      }

      // fine: a run of steps down that is no longer slow has done its work
      streak = 0;
      run = null;
      futileAt = 0;
      if (sm <= o.healthyMs && level > 0 && t - since >= dwellFor(level - 1) && t >= blocked[level - 1]!) {
        probe = { from: level };
        change(level - 1);
      }
      return level;
    },
    hold(ms) {
      window = [];
      streak = 0;
      settle();
      if (ms) hardUntil = Math.max(hardUntil, now() + ms);
    },
    forget() {
      window = [];
      streak = 0;
      hardUntil = 0;
      settle();
      fails.fill(0);
      blocked.fill(0);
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
    stats: () => ({ level, smoothedMs: smoothed, changes, failures, futile: futileAt > 0 }),
  };
}
