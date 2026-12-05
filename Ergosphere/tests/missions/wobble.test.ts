// The tilt of "Make it wobble" must not depend on how often the app looks (plan T30 Rev 5). One
// inspiral of the wobbling pair is computed once on the headless core, looking at the mission's own
// cadence, and its snapshots are fed to two tilt watches: one sees every snapshot, the other only
// every 32nd (with the events of the skipped ones carried on, as a slow screen would see them).
// Both must read nearly the same largest tilt and give the same verdict. Before Rev 5 they read
// 25.104 and 24.960 degrees against a target of 25: won when the app looked often, lost when not.
import { describe, expect, it } from 'vitest';
import { type SimEvent, type SimSnapshot } from '../../src/contracts/sim';
import { planeTilts, tiltWatch } from '../../src/missions/goals';
import { wobblePair } from '../../src/missions/more';
import { wobbleTime } from '../../src/missions/scenes';
import { systems } from '../../src/registry/systems';
import { SimCore } from '../../src/sim/core/core';
import { frame } from './fake';

/** Every snapshot of the pair from its start to the first one carrying the merger's start. */
function inspiral(spin: number, tilt: number, per = 2000): SimSnapshot[] {
  const scene = wobblePair('wobble')({ spin, tilt });
  const core = new SimCore({ systems });
  const look = wobbleTime() / per;
  const out: SimSnapshot[] = [core.handle({ type: 'load', scene }) as SimSnapshot];
  for (let k = 1; k <= per; k++) {
    const s = core.handle({ type: 'advance', until: scene.t + k * look, budgetMs: Infinity }) as SimSnapshot;
    out.push(s);
    if (s.events.some((e) => e.type === 'merger-start' || e.type === 'remnant' || e.type === 'collision')) break;
  }
  return out;
}

/** The same stream seen every `every`-th snapshot, the skipped snapshots' events carried into the next one seen. */
function decimate(all: readonly SimSnapshot[], every: number): SimSnapshot[] {
  const out: SimSnapshot[] = [];
  let carried: SimEvent[] = [];
  all.forEach((s, k) => {
    carried = carried.concat(s.events);
    if (k % every === 0 || k === all.length - 1) {
      out.push({ ...s, events: carried });
      carried = [];
    }
  });
  return out;
}

const most = (stream: readonly SimSnapshot[]): number => {
  const w = tiltWatch('primary', 'secondary');
  for (const s of stream) w.update(frame(s));
  expect(w.done).toBe(true);
  return w.most;
};

describe('the wobble\'s tilt does not depend on the cadence of the looks', () => {
  it('spin 0.85, tilt 50 degrees: every snapshot and every 32nd read the same largest tilt and verdict', () => {
    const all = inspiral(0.85, 50);
    const coarse = decimate(all, 32);
    const fine = most(all);
    const sparse = most(coarse);
    console.log(`largest tilt: ${fine.toFixed(3)} deg from ${all.length} looks, ${sparse.toFixed(3)} deg from ${coarse.length} looks`);
    // Both are measurements of one inspiral; a coarse stream may differ by interpolation only.
    expect(Math.abs(sparse - fine)).toBeLessThan(0.05);
    const verdict = (stream: readonly SimSnapshot[]) => {
      const g = planeTilts({ id: 'w', text: 'Tip', a: 'primary', b: 'secondary', degrees: 25 }).create();
      let met = false;
      for (const s of stream) met = g.update(frame(s)).met;
      return met;
    };
    expect(verdict(coarse)).toBe(verdict(all));
  });
  // The third pair tips furthest in its very last orbit, so a stream that looks every 32nd time
  // misses most of a degree before the merger: nothing on the main thread can recover it (plan T30
  // Rev 5 names the worker change that would). The arcs between looks catch every earlier peak.
  // Reference values from a run looking 16 times as often: 24.997, 41.391 and 25.103 degrees.
  it.each([[0.85, 50, [8, 32]], [0.95, 120, [8, 32]], [0.6, 80, [8]]] as const)('spin %s, tilt %s degrees: no cadence reads more than every look; these read within a tenth of a degree: %s', (spin, tilt, close) => {
    const all = inspiral(spin, tilt);
    const fine = most(all);
    const cadences = [8, 32, 64, 128];
    const seen = cadences.map((every) => most(decimate(all, every)));
    console.log(`spin ${spin}, tilt ${tilt}: ${fine.toFixed(3)} deg every look; ${seen.map((x) => x.toFixed(3)).join(', ')} deg every ${cadences.join(', ')}th`);
    // A coarse stream may read a little less (the arc between looks holds the smaller polar angle),
    // never more than a hundredth of a degree above: the goal is never met falsely.
    for (const x of seen) expect(x - fine).toBeLessThan(0.01);
    cadences.forEach((every, k) => {
      if ((close as readonly number[]).includes(every)) expect(fine - seen[k]!).toBeLessThan(0.1);
    });
  });
});
