// The spin system in the worker (plan T07 Rev 6): a misaligned pair of 30 and 20 solar masses
// turns its spins in the snapshots, keeps its total angular momentum (orbit plus spins, Kidder
// 1995 equation 2.8) pointing the same way, takes a spin edit, and costs the integrator about nothing in steps.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../../src/contracts/math';
import { OFF_CHI, OFF_POS, OFF_VEL, indexOfBody, vecOf, type SimSnapshot } from '../../../../src/contracts/sim';
import { spinCircularOmega } from '../../../../src/physics/nbody';
import { SimCore } from '../../../../src/sim/core/core';
import { holdSpins } from '../../../../src/sim/systems/spin/hold';
import { SPIN_SYSTEM_ID, createSpinSystem, systems } from '../../../../src/sim/systems/spin/system';
import { hole, run, sceneOf } from '../../core/scenes';

const M1 = 30;
const M2 = 20;
const M = M1 + M2;
const CHI1: Vec3 = [0.9 * Math.sin(1), 0, 0.9 * Math.cos(1)];
const CHI2: Vec3 = [0.8 * Math.sin(0.7) * Math.cos(2), 0.8 * Math.sin(0.7) * Math.sin(2), 0.8 * Math.cos(0.7)];

/** The pair 30 M apart (M = 50 solar masses) on Kidder's circular orbit (his equation 4.5), centre of mass at rest. */
function pairScene(r = 30 * M) {
  const v = spinCircularOmega(M1, M2, CHI1, CHI2, [0, 0, 1], r) * r;
  return sceneOf([
    hole('a', M1, [(M2 / M) * r, 0, 0], [0, (M2 / M) * v, 0], CHI1),
    hole('b', M2, [(-M1 / M) * r, 0, 0], [0, (-M1 / M) * v, 0], CHI2),
  ]);
}

const angle = (a: Vec3, b: Vec3): number => Math.acos(Math.min(1, (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b))));
const len = (a: Vec3): number => Math.hypot(...a);

/** The axis of the pair's orbit, (x_a - x_b) x (v_a - v_b). */
function orbitAxis(snap: SimSnapshot): Vec3 {
  const ia = indexOfBody(snap, 'a');
  const ib = indexOfBody(snap, 'b');
  const pa = vecOf(snap, ia, OFF_POS);
  const pb = vecOf(snap, ib, OFF_POS);
  const va = vecOf(snap, ia, OFF_VEL);
  const vb = vecOf(snap, ib, OFF_VEL);
  const x: Vec3 = [pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]];
  const v: Vec3 = [va[0] - vb[0], va[1] - vb[1], va[2] - vb[2]];
  return [x[1] * v[2] - x[2] * v[1], x[2] * v[0] - x[0] * v[2], x[0] * v[1] - x[1] * v[0]];
}

describe('the spin system', () => {
  it('is a worker system with extra state and nothing else', () => {
    expect(systems.map((s) => s.id)).toEqual([SPIN_SYSTEM_ID]);
  });

  it('turns the spins of a misaligned pair in the snapshots, and the orbit with them', () => {
    // In the worker the pair also radiates (2.5PN and up), which carries angular momentum away
    // along the orbit's axis; tests/physics/nbody/spin.test.ts checks the conservation without
    // radiation. Here: the total's direction stays put while the orbit's axis turns round it,
    // and holding the spins still (no spin system: the forces turn the orbit alone) breaks that.
    const orbit = 2 * Math.PI * Math.pow(30 * M, 1.5) / Math.sqrt(M);
    const tiltOfJ = (withSpin: boolean): { snap: SimSnapshot; jTurn: number; lTurn: number } => {
      const core = new SimCore({ systems: withSpin ? systems : [] });
      const first = core.handle({ type: 'load', scene: pairScene() }) as SimSnapshot;
      const j0 = first.diag.angMom;
      const l0 = orbitAxis(first);
      let snap = first;
      let jTurn = 0;
      let lTurn = 0;
      for (let k = 1; k <= 40; k++) {
        snap = run(core, k * orbit);
        jTurn = Math.max(jTurn, angle(snap.diag.angMom, j0));
        lTurn = Math.max(lTurn, angle(orbitAxis(snap), l0));
      }
      expect(core.disabled).toEqual([]);
      return { snap, jTurn, lTurn };
    };
    const turning = tiltOfJ(true);
    const held = tiltOfJ(false);
    const snap = turning.snap;
    const a = vecOf(snap, indexOfBody(snap, 'a'), OFF_CHI);
    const b = vecOf(snap, indexOfBody(snap, 'b'), OFF_CHI);
    const turnA = angle(a, CHI1);
    const turnB = angle(b, CHI2);
    const deg = (x: number): string => (x * 180 / Math.PI).toFixed(2);
    console.log(`40 orbits at 30 M: spin a turned ${deg(turnA)} deg, spin b ${deg(turnB)} deg, the orbit's axis ${deg(turning.lTurn)} deg; the total's direction ${deg(turning.jTurn)} deg (${deg(held.jTurn)} deg with the spins held still)`);
    expect(turnA).toBeGreaterThan(0.3);
    expect(turnB).toBeGreaterThan(0.3);
    expect(turning.lTurn).toBeGreaterThan(0.1);
    expect(Math.abs(len(a) / 0.9 - 1)).toBeLessThan(1e-9);
    expect(Math.abs(len(b) / 0.8 - 1)).toBeLessThan(1e-9);
    expect(turning.jTurn).toBeLessThan(held.jTurn / 5);
  });

  it('costs about no steps: the integrator is not restarted by the spins it advances itself', () => {
    // Before T08 Rev 5 the core took every change of chi for an edit and restarted the
    // integrator after each step, from a guessed step.
    const orbit = 2 * Math.PI * Math.pow(30 * M, 1.5) / Math.sqrt(M);
    const count = (withSpin: boolean): number => {
      const core = new SimCore({ systems: withSpin ? systems : [] });
      core.handle({ type: 'load', scene: pairScene() });
      let steps = 0;
      for (let k = 1; k <= 10; k++) steps += run(core, k * orbit).diag.steps;
      return steps;
    };
    const fixed = count(false);
    const turning = count(true);
    console.log(`10 orbits: ${fixed} steps with the spins held, ${turning} with them turning`);
    expect(turning).toBeLessThan(1.25 * fixed);
  });

  it('takes a spin edited by the visitor as the new starting spin', () => {
    const orbit = 2 * Math.PI * Math.pow(30 * M, 1.5) / Math.sqrt(M);
    const core = new SimCore({ systems });
    core.handle({ type: 'load', scene: pairScene() });
    run(core, 5 * orbit);
    core.handle({ type: 'editBody', id: 'a', patch: { chi: [0, 0, 0.5] } });
    const snap = run(core, 5.01 * orbit);
    const a = vecOf(snap, indexOfBody(snap, 'a'), OFF_CHI);
    expect(Math.abs(len(a) - 0.5)).toBeLessThan(1e-9);
    expect(angle(a, [0, 0, 1])).toBeLessThan(0.05);
  });

  it('gives a hole whose spin another system holds a rate of exactly zero, and still turns the other (Rev 7)', () => {
    // Codex review of 2026-12-05: the merger's held pair kept precessing inside each step.
    const core = new SimCore({ systems: [] });
    core.handle({ type: 'load', scene: pairScene() });
    const world = core.world;
    const spin = createSpinSystem(world);
    const out = new Float64Array(3 * world.count);
    spin.rates!.rate(world, out);
    const free = Array.from(out);
    expect(Math.hypot(free[0]!, free[1]!, free[2]!)).toBeGreaterThan(0);
    expect(Math.hypot(free[3]!, free[4]!, free[5]!)).toBeGreaterThan(0);
    const a = world.indexOf('a');
    holdSpins(world, 'test-holder', (w, i) => w.meta[i]!.id === 'a');
    spin.rates!.rate(world, out);
    for (let c = 0; c < 3; c++) {
      expect(out[3 * a + c]).toBe(0);
      // Hole a's spin is still a source: b's rate is what it was.
      expect(out[3 * (1 - a) + c]).toBe(free[3 * (1 - a) + c]);
    }
    // A second registration under the same key replaces the first.
    holdSpins(world, 'test-holder', () => false);
    spin.rates!.rate(world, out);
    expect(Array.from(out)).toEqual(free);
  });
});
