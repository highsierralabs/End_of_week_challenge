// The wave history with the higher harmonics of a merger (plan T25 Rev 5, CCR-11): the wave system
// attaches the mass octupole and current quadrupole that the merger model gives the (3,3) and
// (2,1) modes, on the history's own grid, only while the history holds some of them; readers that
// know only the quadrupole see exactly what they saw before.
import { describe, expect, it } from 'vitest';
import { strainAt, type GwHistory } from '../../../../src/contracts/gw';
import { higherStrain, SYM3_STRIDE } from '../../../../src/physics/merger/index';
import { scenarios } from '../../../../src/sim/systems/merger/scenarios';
import { gwOf, hosted, mergerOf, pairScene, runLogged } from '../merger/scenes';

describe('the higher multipoles in the wave history (CCR-11)', () => {
  it('are absent before hand-over and for an equal pair, present while an unequal merger plays, and match the model', () => {
    const def = scenarios.find((s) => s.id === 'gw190412')!;
    const scene = def.build();
    const total = scene.bodies[0]!.mass + scene.bodies[1]!.mass;
    const { core, merger } = hosted(scene);
    let before = 0;
    let withHigher = 0;
    let checked = 0;
    let worst = 0;
    let largest = 0;
    let handedOver = false;
    const obs = scene.observer;
    runLogged(core, 100000 * total, 25 * total, (snap) => {
      const g = gwOf(snap);
      if (snap.events.some((e) => e.type === 'merger-start')) handedOver = true;
      if (!handedOver) {
        before++;
        expect(g.i3).toBeUndefined();
        expect(g.j2).toBeUndefined();
      } else if (g.i3 && g.j2) {
        withHigher++;
        expect(g.i3.length).toBe(g.count * SYM3_STRIDE);
        expect(g.j2.length).toBe(g.count * 6);
        expect(g.i3.every(Number.isFinite) && g.j2.every(Number.isFinite)).toBe(true);
        // The newest sample against the model itself, with the fade-in over the first orbit.
        const latest = merger().latest!;
        const k = g.count - 1;
        const t = g.t0 + k * g.dt;
        const tau = t - latest.t0;
        const fade = latest.wave.omega0 > 0 ? (2 * Math.PI) / latest.wave.omega0 : 0;
        if (tau > fade && tau < latest.wave.duration) {
          const want = latest.wave.sampleHigher(tau);
          const got = higherStrain(Array.from(g.i3.subarray(k * SYM3_STRIDE, (k + 1) * SYM3_STRIDE)), Array.from(g.j2.subarray(k * 6, (k + 1) * 6)), obs.inclination, obs.azimuth, 1);
          const ref = higherStrain(want.i3, want.j2, obs.inclination, obs.azimuth, 1);
          const size = Math.hypot(ref.plus, ref.cross);
          largest = Math.max(largest, size);
          worst = Math.max(worst, Math.hypot(got.plus - ref.plus, got.cross - ref.cross));
          checked++;
        }
        // Through the contract: the history's strain is the quadrupole's plus the harmonics'.
        const quadOnly: GwHistory = { dt: g.dt, t0: g.t0, count: g.count, q2: g.q2, origin: g.origin };
        const all = strainAt(g, { ...obs, distance: 1 }, t);
        const quad = strainAt(quadOnly, { ...obs, distance: 1 }, t);
        const high = higherStrain(Array.from(g.i3.subarray(k * SYM3_STRIDE, (k + 1) * SYM3_STRIDE)), Array.from(g.j2.subarray(k * 6, (k + 1) * 6)), obs.inclination, obs.azimuth, 1);
        expect(all.plus).toBeCloseTo(quad.plus + high.plus, 9);
        expect(all.cross).toBeCloseTo(quad.cross + high.cross, 9);
      }
      return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
    });
    console.log(`gw190412: ${before} snapshots before hand-over without i3/j2, ${withHigher} with them; newest sample against the model at ${checked} snapshots, worst ${(worst / largest).toExponential(2)} of the largest`);
    expect(before).toBeGreaterThan(3);
    expect(withHigher).toBeGreaterThan(10);
    expect(checked).toBeGreaterThan(5);
    // Float32 storage: a part in a million of the largest, with room.
    expect(worst).toBeLessThan(1e-5 * largest);
  });

  it('stay away from an equal pair\'s history: its model has no odd modes', () => {
    const scene = pairScene(30, 30, 2);
    const { core } = hosted(scene, { spins: false });
    let snapshots = 0;
    runLogged(core, 100000 * 60, 25 * 60, (snap) => {
      const g = gwOf(snap);
      expect(g.i3).toBeUndefined();
      expect(g.j2).toBeUndefined();
      snapshots++;
      return mergerOf(snap).last !== null && mergerOf(snap).active.length === 0;
    });
    expect(snapshots).toBeGreaterThan(10);
  });
});
