// The effective potential, turning points and verdict of plan T35, against T02's R(r), T19's
// turning points and the textbook values of the Schwarzschild potential.
import { describe, expect, it } from 'vitest';
import { createRng } from '../../../src/contracts/math';
import { circularOrbit, circularOrbitState, horizonRadius, iscoRadius, kerrHole, ksRadius, marginallyBoundRadius } from '../../../src/physics/kerr/index';
import { orbitFacts } from '../../../src/physics/probe/orbit';
import { analyseRadial, effectivePotential, radialQuartic, radialR, radialRHorner, turningPoints } from '../../../src/physics/radial/potential';
import { constantsOf, isOutward } from '../../../src/physics/radial/state';
import { randomState } from '../probe/states';
import { constantsForTurningPoints } from './helpers';

describe('the radial function and its rearrangements', () => {
  it('the quartic equals T02\'s radialPotential', () => {
    const rng = createRng(5);
    for (let k = 0; k < 300; k++) {
      const hole = kerrHole(1 + 9 * rng.next(), 0.998 * rng.next());
      const c = { energy: 0.8 + 0.5 * rng.next(), lz: 10 * (rng.next() - 0.5) * hole.mass, carter: 20 * rng.next() * hole.mass * hole.mass };
      const r = hole.mass * (1.1 + 50 * rng.next());
      const t02 = radialR(r, c, hole);
      const mine = radialRHorner(r, radialQuartic(c, hole));
      expect(Math.abs(t02 - mine)).toBeLessThan(1e-11 * c.energy * c.energy * r ** 4);
    }
  });

  it('R vanishes at the effective potential, and is positive above it', () => {
    const rng = createRng(9);
    for (let k = 0; k < 300; k++) {
      const hole = kerrHole(1, 0.998 * rng.next());
      const lz = 8 * (rng.next() - 0.5);
      const carter = rng.next() < 0.5 ? 0 : 15 * rng.next();
      const r = horizonRadius(hole) * (1.05 + 30 * rng.next());
      const V = effectivePotential(r, lz, carter, hole);
      const scale = r ** 4 * Math.max(1, V * V);
      expect(Math.abs(radialR(r, { energy: V, lz, carter }, hole)) / scale).toBeLessThan(1e-12);
      expect(radialR(r, { energy: V + 1e-3, lz, carter }, hole)).toBeGreaterThan(0);
    }
  });

  it('is sqrt((1 - 2M/r)(1 + L^2/r^2)) without spin (Misner, Thorne and Wheeler 1973, eq 25.16)', () => {
    const hole = kerrHole(1, 0);
    for (const r of [2.5, 4, 6, 10, 100]) {
      for (const L of [0, 3, Math.sqrt(12), 4, 6]) {
        expect(effectivePotential(r, L, 0, hole)).toBeCloseTo(Math.sqrt((1 - 2 / r) * (1 + (L * L) / (r * r))), 14);
      }
    }
  });
});

describe('Schwarzschild landmarks', () => {
  const hole = kerrHole(1, 0);
  it('L = sqrt(12) M: an inflection at the innermost stable orbit, 6 M, with E = sqrt(8/9)', () => {
    // Misner, Thorne and Wheeler 1973, section 25.6; Bardeen, Press and Teukolsky 1972 eq 2.21 at a = 0.
    const L = Math.sqrt(12);
    const V = (r: number): number => effectivePotential(r, L, 0, hole);
    expect(V(6)).toBeCloseTo(Math.sqrt(8 / 9), 14);
    const h = 1e-3;
    expect(Math.abs((V(6 + h) - V(6 - h)) / (2 * h))).toBeLessThan(1e-8);
    expect(Math.abs((V(6 + h) - 2 * V(6) + V(6 - h)) / (h * h))).toBeLessThan(1e-6);
    expect(iscoRadius(hole, 1)).toBeCloseTo(6, 12);
  });

  it('L = 4 M: the barrier top is E = 1 at 4 M, the marginally bound orbit', () => {
    // Bardeen, Press and Teukolsky 1972, eq 2.19 at a = 0: r_mb = 4M, and the orbit there has E = 1, L = 4M.
    const an = analyseRadial(20, { energy: 1 - 1e-9, lz: 4, carter: 0 }, hole, false);
    expect(an.barrier).not.toBeNull();
    expect(an.barrier!.r).toBeCloseTo(4, 5);
    expect(an.barrier!.energy).toBeCloseTo(1, 12);
    expect(marginallyBoundRadius(hole, 1)).toBeCloseTo(4, 12);
    const c = circularOrbit(4, hole, 1);
    expect(c.energy).toBeCloseTo(1, 12);
    expect(c.lz).toBeCloseTo(4, 12);
  });
});

describe('turning points and the verdict', () => {
  it('a circular orbit is circular, at its own radius', () => {
    // Not closer to the innermost stable orbit than this: at 6.0001 M the well is about 1e-13 deep,
    // below the rounding of E, and the orbit is honestly on the edge of plunging.
    for (const [chi, sense, r] of [[0, 1, 8], [0, 1, 6.02], [0.9, 1, 3], [0.9, -1, 12], [0.998, 1, 1.5]] as const) {
      const hole = kerrHole(1, chi);
      const { pos, vel } = circularOrbitState(r, hole, sense, 0.3);
      const c = constantsOf(pos, vel, hole)!;
      const an = analyseRadial(r, c, hole, isOutward(pos, vel, hole));
      expect(an.verdict).toBe('circular');
      expect(an.periapsis!).toBeCloseTo(r, 3);
      expect(an.apoapsis!).toBeCloseTo(r, 3);
    }
  });

  it('agree with T19\'s orbitFacts at random states', () => {
    const rng = createRng(77);
    let compared = 0;
    for (let k = 0; k < 300; k++) {
      const { x, v, hole } = randomState(rng);
      const facts = orbitFacts(x, v, hole);
      const c = constantsOf(x, v, hole);
      if (!c || !facts.timelike) continue;
      const r = ksRadius(x, hole.a);
      const tp = turningPoints(r, c, hole);
      // T19 searches with 240 points, this module with 1200: a narrow gap seen by one only is skipped.
      if ((tp.inner === null) !== (facts.periapsis === null) || (tp.outer === null) !== (facts.apoapsis === null)) continue;
      if (tp.inner !== null) expect(Math.abs(tp.inner - facts.periapsis!)).toBeLessThan(1e-7 * r);
      if (tp.outer !== null) expect(Math.abs(tp.outer - facts.apoapsis!)).toBeLessThan(1e-7 * tp.outer);
      const an = analyseRadial(r, c, hole, isOutward(x, v, hole));
      const t19 = facts.kind === 'unbound' ? 'escaping' : facts.kind;
      const mine = an.verdict === 'circular' ? 'bound' : an.verdict;
      expect(mine).toBe(t19);
      compared++;
    }
    expect(compared).toBeGreaterThan(250);
  });

  it('an eccentric orbit turns where it was built to', () => {
    for (const chi of [0, 0.5, 0.95]) {
      const hole = kerrHole(3, chi);
      const c = constantsForTurningPoints(30, 90, hole, 1);
      const an = analyseRadial(50, c, hole, true);
      expect(an.verdict).toBe('bound');
      expect(an.periapsis!).toBeCloseTo(30, 8);
      expect(an.apoapsis!).toBeCloseTo(90, 8);
    }
  });

  it('the barrier is the hump near the hole, even where V climbs higher further out', () => {
    // Schwarzschild, L = 3.9 M: the unstable circular orbit, where dV/dr = 0 on the inside, is at
    // r = (L^2 / 2M)(1 - sqrt(1 - 12 M^2 / L^2)) (Misner, Thorne and Wheeler 1973, section 25.5,
    // from memory; it is the root of dV/dr = 0 for the V of eq 25.16, checked here by V itself).
    const hole = kerrHole(1, 0);
    const L = 3.9;
    const rTop = ((L * L) / 2) * (1 - Math.sqrt(1 - 12 / (L * L)));
    const vTop = Math.sqrt((1 - 2 / rTop) * (1 + (L * L) / (rTop * rTop)));
    // At 200 M the potential (about 0.995) is above the barrier's top (about 0.988).
    const an = analyseRadial(200, { energy: 0.999, lz: L, carter: 0 }, hole, false);
    expect(an.verdict).toBe('plunging');
    expect(an.barrier!.r).toBeCloseTo(rTop, 5);
    expect(an.barrier!.energy).toBeCloseTo(vTop, 12);
  });

  it('plunging, escaping, forbidden and inside', () => {
    const hole = kerrHole(1, 0);
    // L = 3 M is below the least L of a circular orbit (sqrt(12) M), so no barrier stops a slow body.
    expect(analyseRadial(20, { energy: 0.97, lz: 3, carter: 0 }, hole, false).verdict).toBe('plunging');
    // E > 1 with a high barrier: it swings by and leaves.
    const fly = analyseRadial(100, { energy: 1.01, lz: 8, carter: 0 }, hole, false);
    expect(fly.verdict).toBe('escaping');
    expect(fly.periapsis).not.toBeNull();
    // Rest at infinity, no angular momentum, moving outwards: escaping; inwards: plunging.
    expect(analyseRadial(20, { energy: 1, lz: 0, carter: 0 }, hole, true).verdict).toBe('escaping');
    expect(analyseRadial(20, { energy: 1, lz: 0, carter: 0 }, hole, false).verdict).toBe('plunging');
    // An energy below the potential where the body is.
    expect(analyseRadial(20, { energy: 0.9, lz: 4, carter: 0 }, hole, false).verdict).toBe('forbidden');
    expect(analyseRadial(1.5, { energy: 0.9, lz: 4, carter: 0 }, hole, false).verdict).toBe('inside');
  });

  it('collides with a star whose surface lies above the periapsis', () => {
    const star = kerrHole(1, 0);
    const c = constantsForTurningPoints(1e5, 3e5, star, 1);
    expect(analyseRadial(2e5, c, star, true, 5e4).verdict).toBe('bound');
    expect(analyseRadial(2e5, c, star, true, 2e5 * 0.6).verdict).toBe('collides');
  });
});

describe('an unstable circular orbit (Rev 2, final review finding 3)', () => {
  it('a body exactly on a circular orbit between the photon orbit and the innermost stable orbit is unstable circular, not plunging', () => {
    // Between the photon orbit and the innermost stable orbit a circular orbit sits on the top of
    // the potential barrier: R(r) has a double root there with R'' > 0 (Bardeen, Press and
    // Teukolsky 1972, section II: circular orbits exist down to the photon orbit, and are stable
    // only outside r_ms, eq 2.21). Schwarzschild: photon orbit 3 M, r_ms 6 M; Kerr chi = 0.9
    // prograde: photon orbit about 1.56 M, r_ms about 2.32 M.
    for (const [chi, sense, r] of [[0, 1, 5], [0, 1, 4], [0.9, 1, 2], [0.9, -1, 7]] as const) {
      const hole = kerrHole(1, chi);
      const exact = circularOrbit(r, hole, sense);
      for (const c of [{ energy: exact.energy, lz: exact.lz, carter: 0 }, constantsOf(circularOrbitState(r, hole, sense, 0.3).pos, circularOrbitState(r, hole, sense, 0.3).vel, hole)!]) {
        const an = analyseRadial(r, c, hole, false);
        expect(an.verdict).toBe('unstable');
        expect(an.periapsis!).toBeCloseTo(r, 6);
        expect(an.apoapsis!).toBeCloseTo(r, 6);
        // The barrier is the orbit itself: its top at r, at the orbit's energy.
        expect(an.barrier!.r).toBeCloseTo(r, 6);
        expect(an.barrier!.energy).toBeCloseTo(c.energy, 12);
      }
    }
    // Stable ones stay circular.
    expect(analyseRadial(8, { energy: circularOrbit(8, kerrHole(1, 0), 1).energy, lz: circularOrbit(8, kerrHole(1, 0), 1).lz, carter: 0 }, kerrHole(1, 0), false).verdict).toBe('circular');
  });
});
