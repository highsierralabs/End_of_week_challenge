// The swarm's Float64 reference integrator in frozen potentials (plan T33): energy about a fixed
// Sun, the Jacobi constant of the circular restricted three-body problem, a close pass by a
// hole against a tight-step reference, and capture.
import { describe, expect, it } from 'vitest';
import { AU_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { geodesicAccel } from '../../src/physics/kerr/geodesic';
import { circularOrbit, circularOrbitState } from '../../src/physics/kerr/radii';
import { swarmAdvance, swarmBodyAt, swarmStepSize, type SwarmField, type SwarmParticle } from '../../src/swarm/integrate';
import { atPericentre, binary, binaryField, jacobi, keplerEnergy, staticBody, staticHole } from './frozen';

const SUN = SIM_LENGTH_M / AU_M; // the Sun's mass in au
const SUN_R = 6.957e8 / AU_M;

function particle(x: number[], v: number[]): SwarmParticle {
  return { x: [...x], v: [...v], lag: 0, alive: true };
}

describe('Hermite path of a body between snapshots', () => {
  it('is exact for a straight line and meets both ends', () => {
    const b = { p0: [1, 2, 3] as const, v0: [0.5, 0, -1] as const, p1: [1 + 0.5 * 4, 2, 3 - 4] as const, v1: [0.5, 0, -1] as const };
    const p = [0, 0, 0];
    const v = [0, 0, 0];
    for (const tau of [-4, -3, -1.5, 0]) {
      swarmBodyAt(b, 4, tau, p, v);
      expect(p[0]).toBeCloseTo(1 + 0.5 * (tau + 4), 12);
      expect(p[2]).toBeCloseTo(3 - (tau + 4), 12);
      expect(v[0]).toBeCloseTo(0.5, 12);
    }
  });
});

describe('energy about a fixed Sun (Kepler problem, Newtonian)', () => {
  // Energy of a Kepler orbit is conserved exactly by the true motion (any mechanics text); the
  // leapfrog keeps it to an error that oscillates with the orbit and does not grow when the step
  // is fixed. Here the step adapts to r, as the GPU's does.
  const field = (span: number): SwarmField => ({ span, holes: [], bodies: [staticBody([0, 0, 0], SUN, SUN_R)] });
  for (const e of [0, 0.15, 0.3]) {
    it(`e = ${e}, a = 2.7 au, 100 orbits with frames of a fiftieth of an orbit`, () => {
      const a = 2.7;
      const period = 2 * Math.PI * Math.sqrt((a * a * a) / SUN);
      const span = period / 50;
      const s = atPericentre(SUN, a * (1 - e), e);
      const p = particle(s.x, s.v);
      const e0 = keplerEnergy(SUN, p.x, p.v);
      let worst = 0;
      let steps = 0;
      for (let f = 0; f < 5000; f++) {
        steps += swarmAdvance(field(span), p, 64);
        worst = Math.max(worst, Math.abs(keplerEnergy(SUN, p.x, p.v) / e0 - 1));
      }
      console.log(`kepler e=${e}: worst |dE/E| ${worst.toExponential(2)}, ${(steps / 100).toFixed(0)} steps per orbit, lag ${p.lag}`);
      expect(p.alive).toBe(true);
      expect(p.lag).toBe(0);
      expect(worst).toBeLessThan(e === 0 ? 1e-6 : 2e-3);
    });
  }
});

describe('Jacobi constant in the circular restricted three-body problem', () => {
  // The Jacobi integral E - omega L_z of a test particle is conserved when the two masses move
  // on circles (Murray and Dermott 1999, Solar System Dynamics, section 3.3).
  it('Sun and a Jupiter of 1e-3 solar masses at 5.2 au, particle at 3 au, 20 orbits of Jupiter', () => {
    const b = binary(SUN * (1 - 1e-3), SUN * 1e-3, 5.2, SUN_R, 4.8e-4);
    const pj = (2 * Math.PI) / b.omega;
    const span = pj / 1000;
    const v = Math.sqrt(SUN / 3);
    const p = particle([3, 0, 0.05], [0, v, 0]);
    const c0 = jacobi(b, 0, p.x, p.v);
    let worst = 0;
    for (let f = 1; f <= 20000; f++) {
      swarmAdvance(binaryField(b, (f - 1) * span, f * span), p, 64);
      worst = Math.max(worst, Math.abs(jacobi(b, f * span, p.x, p.v) / c0 - 1));
    }
    console.log(`jacobi: worst |dC/C| ${worst.toExponential(2)} over 20 orbits of Jupiter`);
    expect(p.alive).toBe(true);
    expect(worst).toBeLessThan(1e-4);
  });
});

describe('a close pass by a hole', () => {
  // Units of the hole's mass. The particle comes in at 0.05 c with impact parameter 400 M and
  // passes at about 50 M. The reference takes steps forty times shorter and no frame limit.
  const hole = staticHole(1, 0.7);
  const run = (span: number, eta: number, cap: number): SwarmParticle => {
    const p = particle([-4000, 400, 30], [0.05, 0, 0]);
    const field: SwarmField = { span, holes: [hole], bodies: [] };
    let guard = 0;
    while (p.x[0]! < 4000 && guard++ < 1e6) swarmAdvance(field, p, cap, eta);
    return p;
  };
  it('the outgoing velocity agrees with a tight-step reference to a few parts in a thousand', () => {
    const coarse = run(2000, 0.03, 64);
    const fine = run(50, 0.00075, 1 << 20);
    const dv = Math.hypot(coarse.v[0]! - fine.v[0]!, coarse.v[1]! - fine.v[1]!, coarse.v[2]! - fine.v[2]!) / Math.hypot(fine.v[0]!, fine.v[1]!, fine.v[2]!);
    const turn = Math.atan2(fine.v[1]!, fine.v[0]!);
    console.log(`close pass: turned ${(turn * 180 / Math.PI).toFixed(2)} deg, coarse against fine |dv|/|v| ${dv.toExponential(2)}`);
    expect(coarse.alive && fine.alive).toBe(true);
    expect(Math.abs(turn)).toBeGreaterThan(0.1);
    // Measured 1.9e-3 (2026-12-04) for a 99 degree turn; the bound leaves room, not slack.
    // Measured 2.4e-4 since Rev 3 (second-order closing kick; 1.9e-3 before).
    expect(dv).toBeLessThan(5e-3);
  });
  it('a particle aimed at the hole is swallowed', () => {
    const p = particle([-200, 0.5, 0], [0.2, 0, 0]);
    const field: SwarmField = { span: 100, holes: [hole], bodies: [] };
    for (let f = 0; f < 20 && p.alive; f++) swarmAdvance(field, p, 64);
    expect(p.alive).toBe(false);
  });
  it('the reference acceleration far out is Newtonian (T02 geodesicAccel at 1e5 M)', () => {
    const a = geodesicAccel([1e5, 0, 0], [0, 0.003, 0], { mass: 1, a: 0 });
    // -M / r^2 along x to within the 1PN terms, of order M / r = 1e-5.
    expect(a[0] / -1e-10).toBeCloseTo(1, 4);
  });
});

describe('second order about a spinning hole (Rev 3)', () => {
  // A prograde circular equatorial orbit at r = 10 M about a hole of a = 0.9 M. Its angular
  // velocity is Omega = M^(1/2) / (r^(3/2) + a M^(1/2)) (Bardeen, Press and Teukolsky 1972,
  // ApJ 178, 347, eq 2.16), and T02's `circularOrbitState` places it in Kerr-Schild coordinates,
  // so the exact position at any time is known. The geodesic acceleration depends on the
  // velocity: a kick that uses the half-kicked velocity there is only first order (the review
  // measured 0.926, 0.456, 0.226 M at 256, 512, 1,024 steps an orbit). A second-order step
  // quarters the error when the steps double.
  const hole = staticHole(1, 0.9);
  const kerr = { mass: 1, a: 0.9 };
  const r = 10;
  const omega = circularOrbit(r, kerr, 1).omega;
  const period = (2 * Math.PI) / omega;
  const orbits = 10;
  const errorAt = (perOrbit: number): number => {
    const s = circularOrbitState(r, kerr, 1, 0);
    const p = particle([...s.pos], [...s.vel]);
    const field: SwarmField = { span: period, holes: [hole], bodies: [] };
    // The step the integrator would take at eta = 1, so eta gives perOrbit steps an orbit.
    const h1 = swarmStepSize(field, p.x, p.v, -period, 1);
    const eta = period / perOrbit / h1;
    let steps = 0;
    for (let f = 0; f < orbits; f++) steps += swarmAdvance(field, p, 1 << 20, eta);
    const exact = circularOrbitState(r, kerr, 1, omega * period * orbits).pos;
    expect(p.alive).toBe(true);
    expect(Math.abs(steps / orbits - perOrbit)).toBeLessThan(2);
    return Math.hypot(p.x[0]! - exact[0], p.x[1]! - exact[1], p.x[2]! - exact[2]);
  };
  it('halving the step quarters the position error after ten orbits', () => {
    const e = [256, 512, 1024].map(errorAt);
    const order = [Math.log2(e[0]! / e[1]!), Math.log2(e[1]! / e[2]!)];
    console.log(`kerr circular r=10M a=0.9M, 10 orbits: error ${e.map((x) => x.toExponential(3)).join(', ')} M at 256, 512, 1024 steps an orbit; order ${order.map((x) => x.toFixed(2)).join(', ')}`);
    for (const o of order) expect(o).toBeGreaterThan(1.8);
    // Measured 2026-12-05: 1.887, 0.477, 0.120 M after ten orbits (order 1.98, 1.99); before the
    // fix, after ONE orbit, 1.79, 0.897, 0.448 M (order 1.0) and the radius wandered by 0.4 M.
    expect(e[2]!).toBeLessThan(0.2);
  });
});
