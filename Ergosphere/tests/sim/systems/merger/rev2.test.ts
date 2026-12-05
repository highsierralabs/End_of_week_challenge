// Plan T25 Rev 2 on the real core: a long step across the end of a ringdown keeps the ringdown
// in the wave history, and probes (which have no active gravitational mass) neither make waves
// nor pull on a pair the merger model holds.
//
// The one thing to know before changing anything: the merger system runs before the wave system
// after every step (orders 500 and 900), so whatever the merger system drops in its `afterStep`
// is already gone when the wave system samples the step that was just taken. The first test
// takes one step over the whole rest of the ringdown to catch exactly that.
import { describe, expect, it } from 'vitest';
import { GW_STRIDE } from '../../../../src/contracts/gw';
import { type SimSnapshot } from '../../../../src/contracts/sim';
import { hole, probe, sceneOf } from '../../core/scenes';
import { gwOf, hosted, mergerOf, pairScene, runLogged } from './scenes';

describe('merger system: the end of a ringdown', () => {
  it('stays in the wave history when one step crosses it', () => {
    const m = 60;
    const { core, merger } = hosted(pairScene(30, 30, 0.5));
    // Small slices up to just after the peak, then one advance far beyond the ringdown's end.
    runLogged(core, 6000 * m, 2 * m, (snap) => mergerOf(snap).active.some((a) => a.stage === 'ringdown'));
    const active = mergerOf(core.handle({ type: 'advance', until: core.world.t, budgetMs: Infinity }) as SimSnapshot).active[0]!;
    expect(active.stage).toBe('ringdown');
    const { t0, wave } = merger().latest!;
    const tEnd = active.tEnd;
    const snap = core.handle({ type: 'advance', until: tEnd + 200 * m, budgetMs: Infinity }) as SimSnapshot;
    expect(mergerOf(snap).active).toHaveLength(0);
    const g = gwOf(snap);
    // After the peak the remnant is alone and at rest: the history is the model's ringdown and nothing else.
    let compared = 0;
    let worst = 0;
    let scale = 0;
    for (let k = 0; k < g.count; k++) {
      const t = g.t0 + k * g.dt;
      if (!(t > snap.t - 200 * m - 0.5 * (tEnd - t0 - wave.peakTime)) || !(t < tEnd)) continue;
      const want = wave.sample(t - t0).q2;
      for (let c = 0; c < GW_STRIDE; c++) {
        worst = Math.max(worst, Math.abs(g.q2[k * GW_STRIDE + c]! - want[c]!));
        scale = Math.max(scale, Math.abs(want[c]!));
      }
      compared++;
    }
    console.log(`ringdown end crossed by one step: ${compared} samples of the history against the model, worst ${(worst / scale).toExponential(2)} of the largest`);
    expect(compared).toBeGreaterThan(10);
    expect(scale).toBeGreaterThan(0);
    // The history is stored as Float32 for the wire.
    expect(worst).toBeLessThan(1e-5 * scale);
  });
});

describe('wave system: probes', () => {
  it('leaves probes out of the wave history, whatever mass they were given', () => {
    const two = [hole('a', 10, [-100, 0, 0], [0, -0.1, 0]), hole('b', 10, [100, 0, 0], [0, 0.1, 0])];
    // A probe at rest far out, given a mass: if it counted, its fall towards the pair would add
    // m x a to the quadrupole, about a fifth of the pair's own. Its pull on the pair (if the laws
    // of motion still give it one) is nearly the same on both holes and moves only their centre.
    const far = { ...probe('p', [0, 1e4, 0]), mass: 5 };
    const histories = [[], [far]].map((extra) => {
      const { core } = hosted(sceneOf([...two, ...extra]));
      return gwOf(core.handle({ type: 'advance', until: 2000, budgetMs: Infinity }) as SimSnapshot);
    });
    const [plain, withProbe] = histories as [ReturnType<typeof gwOf>, ReturnType<typeof gwOf>];
    expect(withProbe.count).toBe(plain.count);
    let worst = 0;
    let scale = 0;
    for (let k = 0; k < plain.q2.length; k++) {
      worst = Math.max(worst, Math.abs(withProbe.q2[k]! - plain.q2[k]!));
      scale = Math.max(scale, Math.abs(plain.q2[k]!));
    }
    console.log(`probe of mass 5 beside a pair: history differs by ${(worst / scale).toExponential(2)} of the largest sample`);
    expect(worst).toBeLessThan(1e-3 * scale);
  });
});
