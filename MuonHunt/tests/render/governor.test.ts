// The frame-time governor (plan T04, follow-up 5), on its own: frame times in, a level out, with a
// clock the test moves. Closed-loop runs use a made-up machine whose frame time depends on the level.
import { describe, expect, it } from 'vitest';
import { createGovernor, type Governor } from '../../src/render/governor';

interface Rig {
  gov: Governor;
  /** feed one frame of this many ms, advancing the clock by it */
  frame(ms: number): number;
  /** the clock moves with no frames (a hidden tab, an idle sleep) */
  wait(ms: number): void;
  now(): number;
}

function rig(options: Partial<Parameters<typeof createGovernor>[0]> = {}): Rig {
  let t = 1000;
  const gov = createGovernor({ levels: 6, now: () => t, cost: [1, 0.85, 0.65, 0.45, 0.3, 0.2], ...options });
  return {
    gov,
    frame(ms) {
      t += ms;
      return gov.frame(ms);
    },
    wait(ms) {
      t += ms;
    },
    now: () => t,
  };
}

/** run a made-up machine for this many seconds: frame time is f(level, seconds since start); returns the levels seen, one per change */
function run(r: Rig, seconds: number, machine: (level: number, t: number) => number, refresh = 6): { changes: { at: number; level: number }[]; level: number } {
  const t0 = r.now();
  const changes: { at: number; level: number }[] = [];
  let level = r.gov.level();
  while (r.now() - t0 < seconds * 1000) {
    const ms = Math.max(refresh, machine(level, (r.now() - t0) / 1000));
    const next = r.frame(ms);
    if (next !== level) {
      changes.push({ at: (r.now() - t0) / 1000, level: next });
      level = next;
    }
  }
  return { changes, level };
}

describe('governor: a machine that keeps up', () => {
  it('stays at level 0 for five minutes of fast frames', () => {
    const r = rig();
    const out = run(r, 300, () => 6);
    expect(out.level).toBe(0);
    expect(out.changes).toEqual([]);
  });

  it('is not moved by one hitch among many frames', () => {
    const r = rig();
    for (let i = 0; i < 400; i++) r.frame(6);
    r.frame(900);
    for (let i = 0; i < 400; i++) r.frame(6);
    expect(r.gov.level()).toBe(0);
  });

  it('a frame time at the 60 Hz refresh is healthy, not slow', () => {
    const r = rig();
    const out = run(r, 120, () => 16.7, 16.7);
    expect(out.changes).toEqual([]);
  });
});

describe('governor: stepping down', () => {
  it('steps down one level at a time for a mildly slow machine, within a few seconds', () => {
    const r = rig();
    // 32 ms at level 0, each level 12 percent cheaper: level 1 is 28 ms (still slow), level 2 is 25 ms
    const out = run(r, 20, (level) => 32 * 0.88 ** level);
    expect(out.level).toBe(2);
    expect(out.changes.map((c) => c.level)).toEqual([1, 2]);
    expect(out.changes.at(-1)!.at).toBeLessThan(6);
  });

  it('reaches the bottom in a few frames on a software renderer (1.3 s a frame)', () => {
    const r = rig();
    let frames = 0;
    while (r.gov.level() < 5 && frames < 20) {
      r.frame(1300);
      frames++;
    }
    expect(r.gov.level()).toBe(5);
    expect(frames).toBeLessThanOrEqual(4);
  });

  it('judges on about 1.5 s of frames, and on two such windows in a row, not on the first slow one', () => {
    const r = rig();
    for (let i = 0; i < 4; i++) r.frame(6); // the settle frames
    for (let i = 0; i < 20; i++) r.frame(40); // 0.8 s of slow frames
    expect(r.gov.level()).toBe(0);
    for (let i = 0; i < 40; i++) r.frame(40); // a whole window slow, but the first
    expect(r.gov.level()).toBe(0);
    for (let i = 0; i < 40; i++) r.frame(40); // and a second
    expect(r.gov.level()).toBeGreaterThan(0);
  });

  it('a second or two of slow frames (a screen opening) that then clears is not a verdict', () => {
    const r = rig();
    for (let i = 0; i < 300; i++) r.frame(6);
    for (let i = 0; i < 24; i++) r.frame(74); // 1.8 s at 74 ms
    for (let i = 0; i < 600; i++) r.frame(6);
    expect(r.gov.level()).toBe(0);
    expect(r.gov.stats().changes).toBe(0);
  });

  it('terrible frames (a software renderer) are acted on at once, without waiting for a second window', () => {
    const r = rig();
    for (let i = 0; i < 4; i++) r.frame(6);
    r.frame(1300);
    r.frame(1300);
    expect(r.gov.level()).toBeGreaterThan(0);
  });

  it('once a step down has been taken for lasting slowness the next slow window steps again without waiting for a second', () => {
    // each level 10 percent cheaper than the one above: 45, 40.5, 36, 31.5, 27, 22.5 ms
    const cost = [1, 0.9, 0.8, 0.7, 0.6, 0.5];
    const r = rig({ cost });
    const out = run(r, 40, (level) => 45 * cost[level]!);
    expect(out.level).toBe(5);
    const at = out.changes.map((c) => c.at);
    // the first needs two windows; each later one about one (a window is 1.5 s, and four frames settle after each change)
    expect(at[0]!).toBeGreaterThan(2.5);
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeLessThan(2.4);
    expect(at.at(-1)!).toBeLessThan(13);
  });
});

describe('governor: gaps that are not frames', () => {
  it('hold(ms) ignores every frame for that long, however slow', () => {
    const r = rig();
    for (let i = 0; i < 100; i++) r.frame(6);
    r.gov.hold(2000);
    for (let i = 0; i < 18; i++) r.frame(100); // 1.8 s of very slow frames inside the hold
    for (let i = 0; i < 400; i++) r.frame(6);
    expect(r.gov.level()).toBe(0);
    expect(r.gov.stats().changes).toBe(0);
  });

  it('hold() forgets the window and ignores the next frames', () => {
    const r = rig();
    for (let i = 0; i < 100; i++) r.frame(6);
    r.gov.hold();
    // the first frames after a wake are slow: they must not count
    for (let i = 0; i < 4; i++) r.frame(120);
    for (let i = 0; i < 400; i++) r.frame(6);
    expect(r.gov.level()).toBe(0);
    expect(r.gov.stats().changes).toBe(0);
  });

  it('a hidden tab (a long clock gap and a hold) changes nothing', () => {
    const r = rig();
    run(r, 5, () => 6);
    r.gov.hold();
    r.wait(10 * 60 * 1000);
    r.gov.hold();
    run(r, 5, () => 6);
    expect(r.gov.stats().changes).toBe(0);
  });

  it('a stall longer than the stall limit is not a frame time', () => {
    const r = rig();
    for (let i = 0; i < 4; i++) r.frame(6);
    for (let i = 0; i < 10; i++) r.frame(20000);
    expect(r.gov.level()).toBe(0);
  });

  it('a verdict is made only on frames of the last 1.5 s: old slow ones age out', () => {
    const r = rig();
    for (let i = 0; i < 4; i++) r.frame(6);
    for (let i = 0; i < 6; i++) r.frame(35); // 0.2 s of slowness
    r.wait(5000);
    for (let i = 0; i < 400; i++) r.frame(6);
    expect(r.gov.level()).toBe(0);
  });
});

describe('governor: stepping up', () => {
  it('does not step up before the dwell has passed, then does, one level at a time', () => {
    const r = rig({ dwellMs: 10000 });
    // slow for a while, then the machine is fast again at every level
    const out = run(r, 120, (level, t) => (t < 3 ? 60 : 8));
    expect(out.changes[0]!.level).toBeGreaterThan(0);
    const first = out.changes[0]!;
    const up = out.changes.find((c) => c.level < first.level)!;
    expect(up).toBeDefined();
    expect(up.at - first.at).toBeGreaterThanOrEqual(10);
    // each step up is one level
    let level = first.level;
    for (const c of out.changes) {
      if (c.level < level) expect(level - c.level).toBe(1);
      level = c.level;
    }
    expect(out.level).toBe(0);
  });

  it('a step up that turns out slow goes back, and that level waits longer next time', () => {
    const r = rig({ dwellMs: 10000 });
    // level 0 costs 40 ms, anything below it 10 ms
    const out = run(r, 600, (level) => (level === 0 ? 40 : 10));
    const ups = out.changes.filter((c, i) => c.level === 0 && i > 0);
    expect(ups.length).toBeGreaterThanOrEqual(3);
    // the gaps between tries grow
    const gaps = ups.slice(1).map((u, i) => u.at - ups[i]!.at);
    // (until the wait reaches its longest, which is 240 s)
    for (let i = 1; i < gaps.length; i++) {
      if (gaps[i - 1]! < 150) expect(gaps[i]!).toBeGreaterThan(gaps[i - 1]! * 1.5);
      else expect(gaps[i]!).toBeGreaterThanOrEqual(gaps[i - 1]! - 5);
    }
    expect(r.gov.stats().failures).toBe(ups.length);
    // and it is at level 1 nearly all the time
    expect(out.level).toBe(1);
  });

  it('never settles into a cycle: over ten minutes a borderline machine changes level only a handful of times', () => {
    const r = rig();
    // level 0: 30 ms, level 1: 22 ms (inside the dead band, neither slow nor healthy)
    const out = run(r, 600, (level) => (level === 0 ? 30 : 22));
    expect(out.level).toBe(1);
    expect(out.changes.length).toBeLessThanOrEqual(2);
  });

  it('a level that is fine at first and slow later waits longer before it is tried again', () => {
    const r = rig({ dwellMs: 10000 });
    // the machine is fine until 60 s, slow at level 0 afterwards (a heavier scene), always fine below
    const out = run(r, 900, (level, t) => (level === 0 && t > 60 ? 45 : 9));
    const downs = out.changes.filter((c) => c.level === 1);
    const ups = out.changes.filter((c) => c.level === 0);
    expect(downs.length).toBeGreaterThanOrEqual(2);
    expect(ups.length).toBeLessThanOrEqual(downs.length);
    const spans = ups.slice(1).map((u, i) => u.at - ups[i]!.at);
    for (let i = 1; i < spans.length; i++) expect(spans[i]!).toBeGreaterThanOrEqual(spans[i - 1]! - 1);
    expect(out.changes.length).toBeLessThan(14);
  });
});

describe('governor: time that is not the picture\'s', () => {
  it('a display held at 30 Hz: the steps that buy nothing are taken back and no more are taken', () => {
    const r = rig();
    // the frame is 33.3 ms whatever the level
    const out = run(r, 120, () => 33.3, 33.3);
    expect(out.level).toBe(0);
    expect(out.changes.length).toBeLessThanOrEqual(4);
    expect(r.gov.stats().futile).toBe(true);
    // and it stays there
    const more = run(r, 120, () => 33.3, 33.3);
    expect(more.changes).toEqual([]);
  });

  it('steps down again once the frames get a quarter slower than the futile ones', () => {
    const r = rig();
    run(r, 60, () => 33.3, 33.3);
    const out = run(r, 30, (level) => 60 * 0.8 ** level);
    expect(out.level).toBeGreaterThan(0);
  });

  it('steps that do help are not taken back', () => {
    const r = rig();
    const out = run(r, 60, (level) => 120 * 0.5 ** level);
    expect(out.level).toBeGreaterThanOrEqual(3);
    expect(r.gov.stats().futile).toBe(false);
  });
});

describe('governor: from outside', () => {
  it('forget() lets a level that failed be tried again at once', () => {
    const r = rig({ dwellMs: 10000 });
    run(r, 200, (level) => (level === 0 ? 40 : 10));
    expect(r.gov.stats().failures).toBeGreaterThan(0);
    r.gov.forget();
    const out = run(r, 40, (level) => (level === 0 ? 10 : 10));
    expect(out.level).toBe(0);
  });

  it('force() sets the level and the governor carries on from there', () => {
    const r = rig();
    r.gov.force(4);
    expect(r.gov.level()).toBe(4);
    const out = run(r, 10, () => 8);
    expect(out.level).toBe(4);
    r.gov.force(99);
    expect(r.gov.level()).toBe(5);
  });

  it('begins where it is told (a phone starts one level down) and never above the top', () => {
    expect(rig({ start: 1 }).gov.level()).toBe(1);
    expect(rig({ start: 40 }).gov.level()).toBe(5);
    expect(rig({ start: -3 }).gov.level()).toBe(0);
  });

  it('works with the default clock', () => {
    const gov = createGovernor({ levels: 3 });
    expect(gov.frame(6)).toBe(0);
  });
});

describe('governor: settling under load', () => {
  it('a machine six times slower than a fast one settles within a few seconds and does not oscillate', () => {
    // 6 ms at level 0 on the fast machine; six times slower is 36 ms; the levels buy the cost table's share
    const cost = [1, 0.85, 0.65, 0.45, 0.3, 0.2];
    const r = rig({ cost });
    const out = run(r, 60, (level) => 36 * cost[level]!, 6);
    const last = out.changes.at(-1)!;
    expect(last.at).toBeLessThan(8);
    expect(out.changes.length).toBeLessThanOrEqual(3);
    expect(36 * cost[out.level]!).toBeLessThanOrEqual(26);
  });
});

describe('governor: the latest step down is judged, at the floor too (review 5)', () => {
  it('a display held at 30 Hz, starting at level 3: 3, 4, 5 and then back to 3, not stuck at the floor', () => {
    const r = rig({ start: 3 });
    const out = run(r, 120, () => 33.3, 33.3);
    expect(out.changes.map((c) => c.level)).toEqual([4, 5, 3]);
    expect(out.level).toBe(3);
    expect(r.gov.stats().futile).toBe(true);
    // and it stays
    expect(run(r, 120, () => 33.3, 33.3).changes).toEqual([]);
  });

  it('a first drop that helped by more than 8 percent is kept: 45 ms, then 34 ms whatever the level', () => {
    const r = rig();
    // level 0 costs 45 ms; the first step down buys a quarter, and nothing after it buys anything
    const out = run(r, 120, (level) => (level === 0 ? 45 : 34));
    expect(out.changes.map((c) => c.level)).toEqual([1, 2, 3, 1]);
    expect(out.level).toBe(1);
    expect(r.gov.stats().futile).toBe(true);
  });

  it('the place a rollback returns to moves up with every step that helps', () => {
    const r = rig();
    // 50, 40 and 33 ms at levels 0, 1 and 2 (each helped by more than 8 percent), then 33 ms below
    const ms = [50, 40, 33, 33, 33, 33];
    const out = run(r, 200, (level) => ms[level]!);
    expect(out.changes.map((c) => c.level)).toEqual([1, 2, 3, 4, 2]);
    expect(out.level).toBe(2);
  });

  it('a step that helped and was the last one possible is not rolled back by the windows that follow it', () => {
    const r = rig({ start: 4 });
    // 50 ms at level 4 and 35 ms at the floor: the step helped, but it is still slow
    const out = run(r, 300, (level) => (level === 4 ? 50 : 35));
    expect(out.changes.map((c) => c.level)).toEqual([5]);
    expect(out.level).toBe(5);
    expect(r.gov.stats().futile).toBe(false);
  });

  it('the cheapest level of a slow machine stays put: nothing to judge, nothing to roll back', () => {
    const r = rig({ start: 5 });
    const out = run(r, 300, () => 40);
    expect(out.changes).toEqual([]);
    expect(r.gov.stats().futile).toBe(false);
  });

  it('one step that bought nothing is not yet two in a row: it stays at the floor', () => {
    const r = rig({ start: 4 });
    const out = run(r, 120, () => 33.3, 33.3);
    // 4 -> 5 is the only step there is
    expect(out.changes.map((c) => c.level)).toEqual([5]);
  });
});

describe('governor: the wait before a step up is healthy time that was sampled (review 5)', () => {
  it('24 ms frames are not healthy: the 10 s count begins with the first healthy verdict, not with the level', () => {
    const r = rig({ start: 1 });
    run(r, 15, () => 24);
    expect(r.gov.level()).toBe(1);
    const t0 = r.now();
    const out = run(r, 40, () => 17, 16.7);
    expect(out.level).toBe(0);
    const up = out.changes[0]!;
    expect(up.level).toBe(0);
    // ten seconds of healthy frames, and a window or two to say so
    expect(r.now() - t0).toBeGreaterThan(0);
    expect(up.at).toBeGreaterThanOrEqual(10);
    expect(up.at).toBeLessThan(14);
  });

  it('a minute hidden does not count: the wait starts again when the frames come back', () => {
    const r = rig({ start: 1 });
    run(r, 4, () => 8);
    // hidden: the scene stops its animation (a hold), the clock runs, and it starts again (a hold)
    r.gov.hold();
    r.wait(60_000);
    r.gov.hold();
    const out = run(r, 40, () => 8);
    expect(out.level).toBe(0);
    expect(out.changes[0]!.at).toBeGreaterThanOrEqual(10);
  });

  it('a hold starts the count again: 8 s, a hold, 8 s is not 10 s of healthy frames', () => {
    const r = rig({ start: 1 });
    run(r, 8, () => 8);
    r.gov.hold();
    expect(run(r, 8, () => 8).changes).toEqual([]);
    expect(run(r, 6, () => 8).changes.length).toBe(1);
  });

  it('a middling verdict (between healthy and slow) starts the count again', () => {
    const r = rig({ start: 1 });
    run(r, 8, () => 8);
    run(r, 3, () => 22);
    expect(run(r, 8, () => 8).changes).toEqual([]);
    expect(run(r, 6, () => 8).changes.length).toBe(1);
  });

  it('a window of sparse frames (one drawn in five, as in the quiet play mode) still covers its whole 1.5 s', () => {
    const r = rig({ start: 1 });
    const t0 = r.now();
    let level = 1;
    while (level === 1 && r.now() - t0 < 60_000) {
      // a frame is drawn, the next animation frame comes 6 ms later, and the next draw is 30 ms after the last
      level = r.frame(6);
      r.wait(24);
    }
    expect(level).toBe(0);
    expect(r.now() - t0).toBeGreaterThanOrEqual(10_000);
    expect(r.now() - t0).toBeLessThan(16_000);
  });

  it('a level that turns slow after a hidden minute is not counted as having held up for a while', () => {
    const r = rig();
    run(r, 2, () => 8);
    r.gov.hold();
    r.wait(60_000);
    r.gov.hold();
    // slow at level 0, fine below: it steps down once, then is tried again after the plain 10 s, not 20
    const out = run(r, 60, (level) => (level === 0 ? 40 : 8));
    const down = out.changes.find((c) => c.level === 1)!;
    const up = out.changes.find((c) => c.level === 0)!;
    expect(up.at - down.at).toBeLessThan(18);
  });
});

describe('governor: a level that keeps failing at the longest wait (review 5)', () => {
  it('is tried six times, then let alone for as long as the frames are no cheaper', () => {
    const r = rig();
    // level 0 is always 40 ms, anything below it 10 ms
    run(r, 3000, (level) => (level === 0 ? 40 : 10));
    const s = r.gov.stats();
    expect(s.failures).toBe(6);
    expect(s.held).toBe(1);
    const later = run(r, 5000, (level) => (level === 0 ? 40 : 10));
    expect(later.changes).toEqual([]);
    expect(r.gov.level()).toBe(1);
    expect(r.gov.stats().failures).toBe(6);
  });

  it('is tried again when the healthy frame time has fallen by more than a fifth, and the retry then works', () => {
    const r = rig();
    let improved = false;
    const machine = (level: number) => (level === 0 ? (improved ? 12 : 40) : improved ? 8 : 16);
    // until it is held
    for (let i = 0; i < 60 && r.gov.stats().held === 0; i++) run(r, 100, machine);
    expect(r.gov.stats().held).toBe(1);
    // the baseline is taken once the wait has passed, and nothing changes while the frames stay as they were
    expect(run(r, 400, machine).changes).toEqual([]);
    improved = true;
    const out = run(r, 120, machine);
    expect(out.level).toBe(0);
    expect(r.gov.stats().held).toBe(0);
  });

  it('is not tried again for a small improvement (a tenth)', () => {
    const r = rig();
    let eased = false;
    const machine = (level: number) => (level === 0 ? 40 : eased ? 14.4 : 16);
    for (let i = 0; i < 60 && r.gov.stats().held === 0; i++) run(r, 100, machine);
    expect(r.gov.stats().held).toBe(1);
    run(r, 400, machine);
    eased = true;
    expect(run(r, 2000, machine).changes).toEqual([]);
    expect(r.gov.level()).toBe(1);
  });

  it('a workload change (forget) lets it be tried again at once', () => {
    const r = rig();
    for (let i = 0; i < 60 && r.gov.stats().held === 0; i++) run(r, 100, (level) => (level === 0 ? 40 : 10));
    expect(r.gov.stats().held).toBe(1);
    r.gov.forget();
    expect(r.gov.stats().held).toBe(0);
    // level 0 is fine now
    const out = run(r, 40, () => 10);
    expect(out.level).toBe(0);
  });

  it('a level that failed fewer times than that keeps its growing wait and is not held', () => {
    const r = rig();
    run(r, 200, (level) => (level === 0 ? 40 : 10));
    expect(r.gov.stats().held).toBe(0);
    expect(r.gov.stats().failures).toBeGreaterThanOrEqual(3);
  });
});

describe('governor: a new site or mode is a new workload (review 5)', () => {
  it('after a 30 Hz stretch set the cutoff, a site at 35 ms stays blocked without forget() and steps down with it', () => {
    const blocked = rig();
    run(blocked, 120, () => 33.3, 33.3);
    expect(blocked.gov.stats().futile).toBe(true);
    // what the scene did before: a hold of two seconds, nothing forgotten
    blocked.gov.hold(2000);
    expect(run(blocked, 60, (level) => 35 * 0.8 ** level).level).toBe(0);

    const fresh = rig();
    run(fresh, 120, () => 33.3, 33.3);
    // what it does now: forget, then the hold
    fresh.gov.forget();
    fresh.gov.hold(2000);
    expect(run(fresh, 60, (level) => 35 * 0.8 ** level).level).toBeGreaterThan(0);
    expect(fresh.gov.stats().futile).toBe(false);
  });

  it('forget() then hold(ms) ignores every frame for that long, however slow', () => {
    const r = rig();
    for (let i = 0; i < 100; i++) r.frame(6);
    r.gov.forget();
    r.gov.hold(2000);
    for (let i = 0; i < 18; i++) r.frame(100);
    for (let i = 0; i < 400; i++) r.frame(6);
    expect(r.gov.stats().changes).toBe(0);
  });
});
