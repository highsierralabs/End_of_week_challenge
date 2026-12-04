// The Newtonian force, the weights that share gravity between the three laws, and the
// diagnostics: what they compute for bodies placed by hand. The orbits they produce are tested
// in pn.test.ts and kerr.test.ts.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { LIGHT_RATIO, PN_COMPACTNESS_OFF, PN_COMPACTNESS_ON, lawWeights } from '../../../src/contracts/physics';
import { BODY_KINDS, type BodyKind } from '../../../src/contracts/scene';
import { createIntegrator, diagnostics, diagnosticsInto, DIAG_ENERGY, DIAG_SIZE, geodesicShare, inverseCube, kerrGeodesic, newton, pairEnergy1pn, pairPotential, pnPairs, pnShare, standardForces } from '../../../src/physics/nbody';
import { orbitalPeriod, stateFromElements } from '../../../src/physics/orbits';
import { makeWorld, newtonianEnergy, pairWorld } from './world';

describe('the shares of the three laws', () => {
  it('are exactly the contract\'s lawWeights, in and out of the blend bands', () => {
    // weights.ts answers by itself outside the bands and asks `lawWeights` inside them. This is
    // the proof that the two never differ: random pairs across every regime, and pairs placed
    // exactly on and beside each band edge.
    const rng = createRng(20261204);
    const kind = (): BodyKind => BODY_KINDS[Math.floor(rng.next() * BODY_KINDS.length)]!;
    const logUniform = (lo: number, hi: number): number => Math.pow(10, lo + (hi - lo) * rng.next());
    let checked = 0;
    const check = (mi: number, ki: BodyKind, mj: number, kj: BodyKind, d: number): void => {
      const w = lawWeights(mi, ki, mj, kj, d);
      expect(geodesicShare(mi, ki, mj, kj, d)).toBe(w.geodesic);
      expect(pnShare(mi, ki, mj, kj, d)).toBe(w.pn);
      checked++;
    };
    for (let n = 0; n < 100_000; n++) {
      const mj = logUniform(-8, 10);
      const mi = rng.next() < 0.1 ? 0 : mj * logUniform(-9, 3);
      check(mi, kind(), mj, kind(), mj * logUniform(-1, 13));
    }
    // The geodesic band and the mass ratio, to the last bit either side. The band was 1,000 to
    // 2,000 gravitational radii when this was written; Rev 2 asks for it to go, and the
    // comparison holds either way.
    const beside = (x: number): number[] => [x * (1 - 2e-16), x, x * (1 + 2e-16), x * 0.999, x * 1.001];
    for (const mj of [1, 37.5, 4.3e6]) {
      for (const edge of [1000, 2000, 1500, 1e9]) {
        for (const x of beside(edge)) {
          for (const mi of [0, ...beside(LIGHT_RATIO * mj)]) {
            check(mi, 'star', mj, 'blackhole', x * mj);
            check(mj, 'blackhole', mi, 'star', x * mj);
            check(mi, 'blackhole', mj, 'blackhole', x * mj);
          }
        }
      }
      // The compactness band: distance = (mi + mj) / compactness.
      for (const edge of [PN_COMPACTNESS_OFF, PN_COMPACTNESS_ON, 3e-10]) {
        for (const c of beside(edge)) {
          check(mj, 'star', mj, 'star', (2 * mj) / c);
          check(1e-6 * mj, 'planet', mj, 'star', (1.000001 * mj) / c);
          check(1e-6 * mj, 'planet', mj, 'blackhole', (1.000001 * mj) / c);
        }
      }
    }
    check(1, 'star', 1, 'star', 0);
    check(0, 'probe', 0, 'probe', 1);
    expect(checked).toBeGreaterThan(100_000);
  });
});

describe('Newtonian gravity', () => {
  it('is the inverse square law, equal and opposite', () => {
    const world = makeWorld([
      { kind: 'star', mass: 3, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'planet', mass: 2, pos: [0, 4, 3], vel: [0, 0, 0] },
    ], 2);
    const out = new Float64Array(6);
    newton().accel(world, out);
    // Distance 5: body 0 is pulled with 2 / 25 along (0, 4, 3) / 5.
    expect(out[0]).toBe(0);
    expect(out[1]!).toBeCloseTo((2 / 25) * 0.8, 15);
    expect(out[2]!).toBeCloseTo((2 / 25) * 0.6, 15);
    for (let c = 0; c < 3; c++) expect(3 * out[c]! + 2 * out[3 + c]!).toBeCloseTo(0, 15);
  });

  it('softens only overlapping ordinary bodies, without a jump where they touch', () => {
    const radii = 2;
    const touch = radii * radii;
    expect(inverseCube(touch * (1 + 1e-12), radii)).toBeCloseTo(inverseCube(touch * (1 - 1e-12), radii), 10);
    expect(pairPotential(touch * (1 + 1e-12), radii)).toBeCloseTo(pairPotential(touch * (1 - 1e-12), radii), 10);
    // Inside, the pull m d / R^3 falls to zero at the centre; the potential is finite there.
    expect(inverseCube(1e-20, radii)).toBe(1 / 8);
    expect(pairPotential(0, radii)).toBeCloseTo(-1.5 / radii, 15);
    // Outside it is exactly the point-mass law.
    expect(inverseCube(9, radii)).toBeCloseTo(1 / 27, 15);
    // A black hole is never softened: a body deep inside a star-sized radius of it feels 1 / d^2.
    const world = makeWorld([
      { kind: 'blackhole', mass: 1e4, pos: [0, 0, 0], vel: [0, 0, 0], radius: 5 },
      { kind: 'star', mass: 1e4, pos: [1, 0, 0], vel: [0, 0, 0], radius: 5 },
    ]);
    const out = new Float64Array(6);
    newton().accel(world, out);
    expect(out[3]!).toBeCloseTo(-1e4, 9);
    // Two bodies at the same point pull in no direction: nothing, and no NaN.
    const same = makeWorld([{ mass: 1, pos: [1, 1, 1], vel: [0, 0, 0] }, { mass: 1, pos: [1, 1, 1], vel: [0, 0, 0] }]);
    const zero = new Float64Array(6);
    for (const f of standardForces()) f.accel(same, zero);
    expect(Array.from(zero)).toEqual([0, 0, 0, 0, 0, 0]);
    // Nor do two that are absurdly close: every law stays finite or adds nothing.
    for (const kinds of [['star', 'star'], ['blackhole', 'blackhole'], ['blackhole', 'probe']] as const) {
      const close = makeWorld([{ kind: kinds[0], mass: 1, pos: [0, 0, 0], vel: [0.1, 0, 0] }, { kind: kinds[1], mass: kinds[1] === 'probe' ? 0 : 1, pos: [1e-120, 0, 1e-200], vel: [0, 0.2, 0] }]);
      const out = new Float64Array(6);
      for (const f of standardForces()) f.accel(close, out);
      expect(Array.from(out).every((x) => !Number.isNaN(x))).toBe(true);
    }
  });

  it('lets a probe feel everything and pull on nothing', () => {
    const world = makeWorld([
      { kind: 'star', mass: 2, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'probe', mass: 0, pos: [2, 0, 0], vel: [0, 0, 0] },
      { kind: 'probe', mass: 0, pos: [2, 1, 0], vel: [0, 0, 0] },
    ]);
    const out = new Float64Array(9);
    newton().accel(world, out);
    expect(Array.from(out.slice(0, 3))).toEqual([0, 0, 0]);
    expect(out[3]!).toBeCloseTo(-0.5, 15);
    expect(out[4]).toBe(0);
  });

  it('hands a light body and a hole to the geodesic law together, with equal and opposite pulls', () => {
    // 100 M from a hole of 1e6. Rev 2: the pair's separation follows the geodesic, and each body
    // gets its part of that acceleration, so nothing of the pair is left to Newton's law and the
    // pair's momentum does not change (architecture.md section 5.5; plan T07, Rev 2).
    const world = makeWorld([
      { kind: 'blackhole', mass: 1e6, pos: [0, 0, 0], vel: [0, 0, 0] },
      { kind: 'star', mass: 1, pos: [1e8, 0, 0], vel: [0, 0, 0] },
    ]);
    const fromNewton = new Float64Array(6);
    newton().accel(world, fromNewton);
    expect(Array.from(fromNewton)).toEqual([0, 0, 0, 0, 0, 0]);
    const fromKerr = new Float64Array(6);
    kerrGeodesic().accel(world, fromKerr);
    // At rest far from a hole the geodesic acceleration is Newton's to within a few M / r.
    expect(fromKerr[3]! / (-1e6 / 1e16)).toBeCloseTo(1, 1);
    expect(fromKerr[0]! / (1 / 1e16)).toBeCloseTo(1, 1);
    expect(1e6 * fromKerr[0]! + 1 * fromKerr[3]!).toBeCloseTo(0, 24);
    const fromPn = new Float64Array(6);
    pnPairs().accel(world, fromPn);
    // Nothing relativistic is counted twice.
    expect(Array.from(fromPn)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('post-Newtonian pairs', () => {
  it('leave the pair\'s Newtonian momentum alone', () => {
    const world = makeWorld([
      { kind: 'blackhole', mass: 30, pos: [0, 0, 0], vel: [0.01, -0.02, 0] },
      { kind: 'blackhole', mass: 20, pos: [300, 100, -50], vel: [-0.03, 0.05, 0.01] },
    ]);
    const out = new Float64Array(6);
    pnPairs().accel(world, out);
    expect(Math.hypot(out[0]!, out[1]!, out[2]!)).toBeGreaterThan(0);
    for (let c = 0; c < 3; c++) expect(30 * out[c]! + 20 * out[3 + c]!).toBeCloseTo(0, 18);
  });

  it('conserve the first post-Newtonian energy to the next order', () => {
    // The 1PN acceleration (Blanchet's equations 358a and 359a) and the 1PN energy (from his
    // Lagrangian, equation 366b) are separate formulas. If both are right, the energy with its
    // 1PN part varies only at the next order: relative to the binding energy, the Newtonian
    // energy wobbles in proportion to m / a and the corrected one in proportion to (m / a)^2.
    // So making the orbit ten times wider must shrink the first wobble about ten times and the
    // second about a hundred times.
    const m1 = 1.4;
    const m2 = 0.9;
    const spreads = [2000, 20000].map((a) => {
      const world = pairWorld({ kind: 'star', mass: m1 }, { kind: 'star', mass: m2 }, stateFromElements({ p: a * (1 - 0.36), e: 0.6, inc: 0, node: 0, argp: 0, nu: 0 }, m1 + m2));
      const integrator = createIntegrator(world, [newton(), pnPairs({ radiation: false })]);
      const period = orbitalPeriod(a, m1 + m2);
      const newtonian: number[] = [];
      const corrected: number[] = [];
      for (let k = 0; k <= 60; k++) {
        integrator.step((k * 2 * period) / 60);
        newtonian.push(newtonianEnergy(world));
        corrected.push(diagnostics(world).energy);
      }
      const spread = (xs: number[]): number => (Math.max(...xs) - Math.min(...xs)) / Math.abs(xs[0]!);
      return { newtonian: spread(newtonian), corrected: spread(corrected) };
    });
    const [near, far] = spreads as [typeof spreads[0], typeof spreads[0]];
    expect(near.corrected).toBeLessThan(near.newtonian / 50);
    expect(near.newtonian / far.newtonian).toBeGreaterThan(7);
    expect(near.newtonian / far.newtonian).toBeLessThan(14);
    expect(near.corrected / far.corrected).toBeGreaterThan(60);
    expect(near.corrected / far.corrected).toBeLessThan(160);
  });

  it('give the energy of a slow circular pair that the algebra gives', () => {
    // A check of `pairEnergy1pn` against algebra done by hand, not against a second source. On a
    // circular orbit Blanchet's equation 358a gives v^2 = (m / r)(1 - (3 - nu) m / r); putting
    // that into the energy of his Lagrangian (equation 366b) gives, per reduced mass,
    // -(m / 2r)(1 - (7 - nu)(m / r) / 4). (That is the familiar -(x / 2)(1 - (9 + nu) x / 12) with
    // x = (m Omega)^(2/3); the familiar form is quoted from memory.)
    const m = 3;
    const nu = 0.2;
    const r = 3000;
    const gamma = m / r;
    const v2 = gamma * (1 - (3 - nu) * gamma);
    const energy = 0.5 * v2 - gamma + pairEnergy1pn(m, nu, r, v2, 0);
    // The two agree up to terms of order gamma^2, about 1e-5 here; the 1PN term itself is 1.7e-3.
    expect(energy / (-0.5 * gamma * (1 - ((7 - nu) * gamma) / 4))).toBeCloseTo(1, 4);
  });
});

describe('diagnostics', () => {
  it('add up energy, momentum and angular momentum', () => {
    // Far apart and slow, so that no post-Newtonian weight is on: plain Newtonian sums.
    const world = makeWorld([
      { mass: 2, pos: [1e12, 0, 0], vel: [0, 3e-6, 0] },
      { mass: 3, pos: [0, 2e12, 0], vel: [0, 0, -1e-6] },
      { mass: 0, pos: [5, 5, 5], vel: [1, 1, 1] },
    ]);
    const d = diagnostics(world);
    expect(d.energy).toBeCloseTo(newtonianEnergy(world), 20);
    expect(d.momentum).toEqual([0, 6e-6, -3e-6]);
    // L = sum of m x cross v.
    expect(d.angMom[0]).toBeCloseTo(3 * (2e12 * -1e-6), 3);
    expect(d.angMom[2]).toBeCloseTo(2 * (1e12 * 3e-6), 3);
    const out = new Float64Array(DIAG_SIZE);
    diagnosticsInto(world, out);
    expect(out[DIAG_ENERGY]).toBe(d.energy);
  });

  it('are constant for an isolated system under Newtonian gravity', () => {
    const world = makeWorld([
      { mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] },
      { mass: 1e-3, pos: [1e10, 0, 0], vel: [0, 1e-5, 1e-6] },
      { mass: 2e-3, pos: [0, 3e10, 1e9], vel: [-6e-6, 0, 0] },
    ]);
    const before = diagnostics(world);
    createIntegrator(world, [newton()]).step(5e16);
    const after = diagnostics(world);
    expect(Math.abs(after.energy / before.energy - 1)).toBeLessThan(1e-12);
    for (let c = 0; c < 3; c++) {
      expect(Math.abs(after.momentum[c]! - before.momentum[c]!)).toBeLessThan(1e-22);
      expect(Math.abs(after.angMom[c]! - before.angMom[c]!)).toBeLessThan(1e-12 * Math.hypot(...before.angMom));
    }
  });
});
