// When the simulation hands a pair of holes to the merger model, and the "skip to the last N
// orbits" helper (plan T24, Checks).
import { describe, expect, it } from 'vitest';
import { cross, norm, type Vec3 } from '../../../src/contracts/math';
import { circularOmega, iscoRadius, kerrHole } from '../../../src/physics/kerr';
import { HANDOVER_SPEED, handOverReason, orbitalFrequency, remnant, remnantIscoFrequency, shouldHandOver, skipTo } from '../../../src/physics/merger';
import { createIntegrator, standardForces } from '../../../src/physics/nbody';
import { petersBeta } from '../../../src/physics/orbits';
import { pairWorld, relPos, relVel } from '../nbody/world';
import { inspiralToHandOver } from './helpers';

/** A Newtonian circular orbit of separation r (in units of the total mass) in the xy plane. */
const circular = (m1: number, m2: number, rOverM: number): { m1: number; m2: number; pos: Vec3; vel: Vec3 } => {
  const total = m1 + m2;
  const r = rOverM * total;
  return { m1, m2, pos: [r, 0, 0], vel: [0, Math.sqrt(total / r), 0] };
};

describe('hand-over criterion', () => {
  it('leaves a wide pair alone and takes a close one', () => {
    expect(handOverReason(circular(30, 30, 50))).toBeNull();
    expect(handOverReason(circular(30, 30, 8.3))).toBeNull();
    // The expansion parameter sqrt(M / r) passes 0.35 at r = M / 0.35^2 = 8.16 M.
    expect(handOverReason(circular(30, 30, 8.1))).toBe('speed');
    expect(shouldHandOver(circular(30, 30, 8.1))).toBe(true);
    expect(1 / HANDOVER_SPEED ** 2).toBeCloseTo(8.163, 3);
    // Speed alone does it too: an eccentric pair at its closest.
    expect(handOverReason({ m1: 30, m2: 30, pos: [600, 0, 0], vel: [0, 0.36, 0] })).toBe('speed');
    // The horizons of two holes without spin, 2 m each, touch at 2 M.
    expect(handOverReason({ m1: 30, m2: 30, pos: [119, 0, 0], vel: [-0.9, 0, 0] })).toBe('contact');
  });

  it('leaves a fly-by, a light body and nonsense alone', () => {
    // Unbound: faster than the escape speed sqrt(2 M / r) at that separation.
    expect(handOverReason({ m1: 30, m2: 30, pos: [300, 0, 0], vel: [0, 0.7, 0] })).toBeNull();
    // A body under a thousandth of the hole's mass moves on its geodesics (the contract's
    // LIGHT_RATIO) and is the dynamics' to absorb.
    expect(handOverReason(circular(1e6, 10, 5))).toBeNull();
    expect(handOverReason({ m1: 0, m2: 30, pos: [10, 0, 0], vel: [0, 0.3, 0] })).toBeNull();
    expect(handOverReason({ m1: 30, m2: 30, pos: [NaN, 0, 0], vel: [0, 0.3, 0] })).toBeNull();
  });

  it('knows the innermost stable orbit of the remnant', () => {
    // Equal masses without spin: a remnant of 0.9517 of the total mass and spin 0.6865 (the
    // fits), whose prograde innermost stable orbit turns at M Omega = 0.148 (plan T02's
    // formulas, Bardeen, Press and Teukolsky 1972).
    const state = circular(30, 30, 20);
    const rem = remnant(30, 30, [0, 0, 0], [0, 0, 0], state);
    const hole = kerrHole(rem.mass, rem.spin);
    const omega = remnantIscoFrequency(state);
    expect(omega).toBeCloseTo(circularOmega(iscoRadius(hole, 1), hole, 1), 14);
    expect(omega * 60).toBeCloseTo(0.148, 3);
    // A light hole falling against the spin of a fast spinner leaves a remnant that still
    // spins against the orbit; its innermost stable orbit is far out and slow, and the
    // frequency test fires before the expansion parameter reaches its threshold.
    const retro = { ...circular(100, 1, 8.5), chi1: [0, 0, -0.998] as Vec3, chi2: [0, 0, 0] as Vec3 };
    expect(Math.sqrt(101 / retro.pos[0])).toBeLessThan(HANDOVER_SPEED);
    expect(orbitalFrequency(retro.pos, retro.vel)).toBeGreaterThan(remnantIscoFrequency(retro));
    expect(handOverReason(retro)).toBe('isco-frequency');
    expect(handOverReason({ ...retro, chi1: [0, 0, 0.998] })).toBeNull();
  });

  it('fires before the truncated post-Newtonian orbit goes wrong', () => {
    // Measured with plan T07's forces (1PN and 2.5PN): an equal-mass pair never moves faster
    // than about 0.265 c. Its speed peaks near 8 M and then falls, the orbital frequency peaks
    // at M Omega of about 0.041 near 6 M, and the pair drifts to a halt near 4.5 M, where the
    // 1PN force changes sign. So a test on the speed alone, or on the frequency of the
    // remnant's innermost stable orbit (0.148), would never fire.
    const m = 30;
    const total = 60;
    const start = skipTo({ m1: m, m2: m }, 1);
    const world = pairWorld({ kind: 'blackhole', mass: m }, { kind: 'blackhole', mass: m }, start);
    const integrator = createIntegrator(world, standardForces());
    let fastest = 0;
    let fastestAt = 0;
    let highest = 0;
    let handedOverAt = 0;
    for (let look = 0; look < 400; look++) {
      const pos = relPos(world, 1, 0);
      const vel = relVel(world, 1, 0);
      const r = norm(pos);
      if (r < 5.2 * total) break;
      if (!handedOverAt && shouldHandOver({ m1: m, m2: m, pos, vel })) handedOverAt = r;
      if (norm(vel) > fastest) {
        fastest = norm(vel);
        fastestAt = r;
      }
      const omega = orbitalFrequency(pos, vel);
      highest = Math.max(highest, omega);
      integrator.step(world.t + (2 * Math.PI) / (omega * 24));
    }
    console.log(`equal masses under 1PN + 2.5PN: fastest ${fastest.toFixed(4)} c at ${(fastestAt / total).toFixed(2)} M; highest M Omega ${(highest * total).toFixed(4)}; handed over at ${(handedOverAt / total).toFixed(2)} M`);
    expect(fastest).toBeLessThan(0.28);
    expect(fastest).toBeGreaterThan(0.25);
    expect(highest * total).toBeLessThan(0.05);
    expect(handedOverAt / total).toBeGreaterThan(7.9);
    expect(handedOverAt / total).toBeLessThan(8.2);
    // The hand-over comes no later than the fastest point: the orbit is still an inspiral there.
    expect(handedOverAt).toBeGreaterThanOrEqual(fastestAt * 0.97);
  });
});

describe('skip to the last N orbits', () => {
  it('returns a state from which the simulation reaches hand-over after N orbits', () => {
    for (const [m1, m2, wanted] of [[30, 30, 3], [36, 29, 6], [40, 14, 5]] as const) {
      const state = skipTo({ m1, m2 }, wanted);
      expect(state.exact).toBe(true);
      const run = inspiralToHandOver(m1, m2, state);
      const total = m1 + m2;
      // Peters' count from the same separation, for comparison: the integral of Omega / (2 pi)
      // along da/dt = -beta / a^3 down to the hand-over radius.
      const rEnd = total / HANDOVER_SPEED ** 2;
      const peters = (Math.sqrt(total) * 0.4 * (state.separation ** 2.5 - rEnd ** 2.5)) / (2 * Math.PI * petersBeta(m1, m2));
      console.log(`skipTo ${m1}+${m2}, ${wanted} orbits: starts at ${(state.separation / total).toFixed(2)} M, says ${state.orbits.toFixed(2)} orbits and ${(state.timeToHandOver / total).toFixed(0)} M; integrating forward took ${run.orbits.toFixed(2)} orbits and ${(run.time / total).toFixed(0)} M; Peters' formula would count ${peters.toFixed(2)} orbits from there`);
      expect(run.reached).toBe(true);
      // Plan T24: within one orbit. It is within a tenth.
      expect(Math.abs(run.orbits - wanted)).toBeLessThan(0.15);
      expect(Math.abs(state.orbits - wanted)).toBeLessThan(0.1);
      expect(Math.abs(run.time / state.timeToHandOver - 1)).toBeLessThan(0.03);
      // The simulated pair needs fewer orbits than Peters' lowest order from the same distance
      // (plan T07's finding: it spirals in faster).
      expect(peters).toBeGreaterThan(run.orbits);
    }
  });

  it('places the pair as asked', () => {
    const flat = skipTo({ m1: 20, m2: 10 }, 2);
    expect(flat.pos[1]).toBeCloseTo(0, 9);
    expect(flat.pos[2]).toBe(0);
    expect(flat.pos[0]).toBeCloseTo(flat.separation, 9);
    // It turns about +z and drifts inwards.
    expect(cross(flat.pos, flat.vel)[2]).toBeGreaterThan(0);
    expect(flat.vel[0]).toBeLessThan(0);
    // Another axis and phase: the same orbit, turned.
    const turned = skipTo({ m1: 20, m2: 10, axis: [1, 0, 0], phase: Math.PI / 2 }, 2);
    expect(turned.separation).toBeCloseTo(flat.separation, 9);
    const l = cross(turned.pos, turned.vel);
    expect(l[0] / norm(l)).toBeCloseTo(1, 12);
    expect(norm(turned.vel)).toBeCloseTo(norm(flat.vel), 12);
    // No orbits to go: the hand-over point itself, 8.16 M.
    const now = skipTo({ m1: 20, m2: 10 }, 0);
    expect(now.separation / 30).toBeGreaterThan(8.0);
    expect(now.separation / 30).toBeLessThan(8.6);
    expect(now.orbits).toBeLessThan(0.1);
  });

  it('falls back to Peters\' estimate where the simulation would not bring the pair in', () => {
    // A hole a hundred thousand times lighter than its partner moves on geodesics, with no
    // radiation reaction in the dynamics: nothing to integrate.
    const light = skipTo({ m1: 1e6, m2: 10 }, 5);
    expect(light.exact).toBe(false);
    expect(light.orbits).toBe(5);
    expect(light.separation).toBeGreaterThan((1e6 + 10) / HANDOVER_SPEED ** 2);
    expect([...light.pos, ...light.vel].every(Number.isFinite)).toBe(true);
    // Too many orbits to integrate in a blink.
    expect(skipTo({ m1: 30, m2: 30 }, 1e5).exact).toBe(false);
    // Nonsense in, zeros out.
    expect(skipTo({ m1: 0, m2: 30 }, 5).separation).toBe(0);
    expect(skipTo({ m1: 30, m2: 30 }, NaN).exact).toBe(true);
  });
});
