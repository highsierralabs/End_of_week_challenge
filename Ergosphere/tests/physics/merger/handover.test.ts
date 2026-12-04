// When the simulation hands a pair of holes to the merger model, and the "skip to the last N
// orbits" helper (plan T24, Checks; Rev 2 for the dynamics of plan T07's Rev 2).
import { describe, expect, it } from 'vitest';
import { cross, norm, type Vec3 } from '../../../src/contracts/math';
import { circularOmega, iscoRadius, kerrHole } from '../../../src/physics/kerr';
import { HANDOVER_RADII, HANDOVER_SPEED, handOverReason, orbitalFrequency, remnant, remnantIscoFrequency, shouldHandOver, skipTo } from '../../../src/physics/merger';
import { petersBeta, petersDaDt } from '../../../src/physics/orbits';
import { inspiralToHandOver } from './helpers';

/** A Newtonian circular orbit of separation r (in units of the total mass) in the xy plane. */
const circular = (m1: number, m2: number, rOverM: number): { m1: number; m2: number; pos: Vec3; vel: Vec3 } => {
  const total = m1 + m2;
  const r = rOverM * total;
  return { m1, m2, pos: [r, 0, 0], vel: [0, Math.sqrt(total / r), 0] };
};
/** Peters' lowest-order rate of the orbital frequency at frequency `omega`: -(3/2) Omega (da/dt) / a on the Kepler orbit of that frequency. */
const petersRate = (omega: number, m1: number, m2: number): number => {
  const a = Math.cbrt((m1 + m2) / (omega * omega));
  return (-1.5 * omega * petersDaDt(a, 0, m1, m2)) / a;
};

describe('hand-over criterion', () => {
  it('leaves a wide pair alone and takes a close one', () => {
    expect(handOverReason(circular(30, 30, 50))).toBeNull();
    expect(handOverReason(circular(30, 30, 12.2))).toBeNull();
    // The expansion parameter sqrt(M / r) passes sqrt(1/12) = 0.289 at r = 12 M.
    expect(handOverReason(circular(30, 30, 11.9))).toBe('speed');
    expect(shouldHandOver(circular(30, 30, 11.9))).toBe(true);
    expect(HANDOVER_RADII).toBe(12);
    expect(HANDOVER_SPEED).toBeCloseTo(0.2887, 4);
    // Speed alone does it too: an eccentric pair at its closest, still bound.
    expect(handOverReason({ m1: 30, m2: 30, pos: [1200, 0, 0], vel: [0, 0.3, 0] })).toBe('speed');
    expect(handOverReason({ m1: 30, m2: 30, pos: [1200, 0, 0], vel: [0, 0.28, 0] })).toBeNull();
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
    // A pair that is found already turning that fast (a late hand-over, or a scene built that
    // close) is reported as such. With the hand-over at 12 M no bound orbit gets there first:
    // outside 12 M the frequency is at most 0.289 / 12 = 0.024, below any hole's innermost
    // stable orbit.
    const retro = { ...circular(100, 1, 8.5), chi1: [0, 0, -0.998] as Vec3, chi2: [0, 0, 0] as Vec3 };
    expect(orbitalFrequency(retro.pos, retro.vel)).toBeGreaterThan(remnantIscoFrequency(retro));
    expect(handOverReason(retro)).toBe('isco-frequency');
    expect(handOverReason({ ...retro, chi1: [0, 0, 0.998] })).toBe('speed');
    expect(HANDOVER_SPEED / HANDOVER_RADII).toBeLessThan(remnantIscoFrequency(retro) * 101);
  });

  it('fires where the simulated inspiral is last at its full order', () => {
    // Plan T07 (Rev 2) fades its 3.5PN and tail terms out between 12 M and 8 M. Measured here
    // for two holes of 30 solar masses: at 12 M the pair closes, averaged over eight orbits, at
    // close to Peters' rate for its frequency; left to the simulation, by 8.16 M (where Rev 1
    // of this plan handed over) it is closing three times faster than Peters' rate and touches
    // about one orbit later.
    const m = 30;
    const total = 60;
    const start = skipTo({ m1: m, m2: m }, 14);
    const at12 = inspiralToHandOver(m, m, start);
    expect(at12.reached).toBe(true);
    const r12 = norm(at12.pos) / total;
    const omega12 = orbitalFrequency(at12.pos, at12.vel);
    const ratio12 = at12.omegaDot / petersRate(omega12, m, m);
    const further = inspiralToHandOver(m, m, at12, 48, 50, (pos) => norm(pos) <= 8.16 * total);
    const omega8 = orbitalFrequency(further.pos, further.vel);
    const ratio8Last = further.omegaDotLast / petersRate(omega8, m, m);
    const toContact = inspiralToHandOver(m, m, further, 48, 50, (pos) => norm(pos) <= 2 * total);
    console.log(`equal masses, T07 Rev 2 forces: handed over at ${r12.toFixed(2)} M, M Omega ${(omega12 * total).toFixed(4)}, speed ${norm(at12.vel).toFixed(4)} c, rate ${ratio12.toFixed(3)} of Peters' (averaged over eight orbits; ${(at12.omegaDotLast / petersRate(omega12, m, m)).toFixed(3)} from the last sixth of an orbit)`);
    console.log(`left to the simulation: 8.16 M after ${(further.time / total).toFixed(0)} M and ${further.orbits.toFixed(2)} orbits, M Omega ${(omega8 * total).toFixed(4)}, speed ${norm(further.vel).toFixed(4)} c, rate ${ratio8Last.toFixed(2)} of Peters' at the end; contact (2 M) ${(toContact.time / total).toFixed(0)} M and ${toContact.orbits.toFixed(2)} orbits later at ${norm(toContact.vel).toFixed(2)} c`);
    expect(r12).toBeGreaterThan(11.85);
    expect(r12).toBeLessThanOrEqual(12);
    // At hand-over: within 15 percent of Peters' rate, which is what the model starts from
    // when the caller measures nothing.
    expect(Math.abs(ratio12 - 1)).toBeLessThan(0.15);
    // Inside, the simulated pair runs ahead: more than twice Peters' rate at the end of the stretch.
    expect(ratio8Last).toBeGreaterThan(2);
    // And it does reach contact now (T07 Rev 2), within a few hundred M.
    expect(toContact.reached).toBe(true);
    expect(toContact.time / total).toBeLessThan(400);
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
      const rEnd = total * HANDOVER_RADII;
      const peters = (Math.sqrt(total) * 0.4 * (state.separation ** 2.5 - rEnd ** 2.5)) / (2 * Math.PI * petersBeta(m1, m2));
      console.log(`skipTo ${m1}+${m2}, ${wanted} orbits: starts at ${(state.separation / total).toFixed(2)} M, says ${state.orbits.toFixed(2)} orbits and ${(state.timeToHandOver / total).toFixed(0)} M; integrating forward took ${run.orbits.toFixed(2)} orbits and ${(run.time / total).toFixed(0)} M; Peters' formula would count ${peters.toFixed(2)} orbits from there`);
      expect(run.reached).toBe(true);
      // Plan T24: within one orbit. It is within a tenth.
      expect(Math.abs(run.orbits - wanted)).toBeLessThan(0.15);
      expect(Math.abs(state.orbits - wanted)).toBeLessThan(0.1);
      expect(Math.abs(run.time / state.timeToHandOver - 1)).toBeLessThan(0.03);
      // Peters' lowest-order count from the same distance is of the same size but not the same:
      // the reason the answer is integrated, not computed.
      expect(peters / run.orbits).toBeGreaterThan(0.6);
      expect(peters / run.orbits).toBeLessThan(1.6);
    }
  });

  it('places the pair as asked', () => {
    const flat = skipTo({ m1: 20, m2: 10 }, 2);
    expect(flat.pos[1]).toBeCloseTo(0, 9);
    expect(flat.pos[2]).toBe(0);
    expect(flat.pos[0]).toBeCloseTo(flat.separation, 9);
    // It turns about +z, almost on a circle: the radial speed is a hundredth of the orbital.
    expect(cross(flat.pos, flat.vel)[2]).toBeGreaterThan(0);
    expect(Math.abs(flat.vel[0])).toBeLessThan(0.01 * flat.vel[1]);
    // Another axis and phase: the same orbit, turned.
    const turned = skipTo({ m1: 20, m2: 10, axis: [1, 0, 0], phase: Math.PI / 2 }, 2);
    expect(turned.separation).toBeCloseTo(flat.separation, 9);
    const l = cross(turned.pos, turned.vel);
    expect(l[0] / norm(l)).toBeCloseTo(1, 12);
    expect(norm(turned.vel)).toBeCloseTo(norm(flat.vel), 12);
    // No orbits to go: the hand-over point itself, 12 M.
    const now = skipTo({ m1: 20, m2: 10 }, 0);
    expect(now.separation / 30).toBeGreaterThan(11.8);
    expect(now.separation / 30).toBeLessThan(12.4);
    expect(now.orbits).toBeLessThan(0.1);
  });

  it('falls back to Peters\' estimate where the simulation would not bring the pair in', () => {
    // A hole a hundred thousand times lighter than its partner moves on geodesics, with no
    // radiation reaction in the dynamics: nothing to integrate.
    const light = skipTo({ m1: 1e6, m2: 10 }, 5);
    expect(light.exact).toBe(false);
    expect(light.orbits).toBe(5);
    expect(light.separation).toBeGreaterThan((1e6 + 10) * HANDOVER_RADII);
    expect([...light.pos, ...light.vel].every(Number.isFinite)).toBe(true);
    // Too many orbits to integrate in a blink.
    expect(skipTo({ m1: 30, m2: 30 }, 1e5).exact).toBe(false);
    // Nonsense in, zeros out.
    expect(skipTo({ m1: 0, m2: 30 }, 5).separation).toBe(0);
    expect(skipTo({ m1: 30, m2: 30 }, NaN).exact).toBe(true);
  });
});
