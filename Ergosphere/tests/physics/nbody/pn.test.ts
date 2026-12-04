// Law 3, the post-Newtonian pair terms, against measurements: the perihelion advance of
// Mercury, the precession of the star S2, the orbital decay of the Hulse-Taylor pulsar, and
// Peters' decay rate (plan T07, Checks). The masses and orbits are plan T09's sourced data.
import { describe, expect, it } from 'vitest';
import { DAY_S, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { DAYS_PER_CENTURY, planet } from '../../../src/data/solarsystem';
import { S_STARS, sStarOrbit } from '../../../src/data/sstars';
import { inSimUnits } from '../../../src/data/types';
import { createIntegrator, geodesicShare, newton, pnCircularOmega, pnPairs, pnShare, standardForces, type Force } from '../../../src/physics/nbody';
import { elementsFromState, orbitalPeriod, periapsisAdvancePerOrbit, periodDecayRate, petersDaDt, petersDeDt, semiMajorAxis, semiMajorAxisForPeriod, stateFromElements, type OrbitElements } from '../../../src/physics/orbits';
import { meanStep, trackPassages } from './track';
import { pairWorld, relPos, relVel, separation } from './world';

const ARCSEC = Math.PI / 648000;
const planar = (a: number, e: number, nu: number): OrbitElements => ({ p: a * (1 - e * e), e, inc: 0, node: 0, argp: 0, nu });

describe('first post-Newtonian order', () => {
  it('advances the perihelion of Mercury by 42.98 arcseconds per century', () => {
    // Will 2014, "The Confrontation between General Relativity and Experiment", Living Rev.
    // Relativ. 17, 4 (arXiv:1403.7377), equation 65: "the rate of perihelion shift ... in
    // seconds of arc per century, 42.98" for general relativity; his equation 64 is 6 pi m / p
    // per orbit. Plan T07 asks for 0.1 percent.
    const mercury = planet('mercury');
    const a = inSimUnits({ value: mercury.elements.a.at, unit: 'au', source: mercury.elementsSource, status: 'measured' });
    const e = mercury.elements.e.at;
    const mass = inSimUnits(mercury.gm);
    const world = pairWorld({ kind: 'star', mass: 1 }, { kind: 'planet', mass }, stateFromElements(planar(a, e, Math.PI), 1 + mass));
    // The contract's rule gives this pair the post-Newtonian terms at full weight.
    expect(pnShare(mass, 'planet', 1, 'star', a)).toBe(1);
    const passages = trackPassages(world, standardForces(), 1, 0, 20.6 * orbitalPeriod(a, 1 + mass));
    expect(passages.times.length).toBe(21);
    const advance = meanStep(passages.angles);
    const orbitsPerCentury = (DAYS_PER_CENTURY * DAY_S) / SIM_TIME_S / meanStep(passages.times);
    const arcsecPerCentury = (advance * orbitsPerCentury) / ARCSEC;
    expect(Math.abs(arcsecPerCentury / 42.98 - 1)).toBeLessThan(1e-3);
    // And the formula the number comes from, with the same orbit.
    expect(advance / periapsisAdvancePerOrbit(a, e, 1 + mass)).toBeCloseTo(1, 5);
  });

  it('turns the orbit of S2 round Sagittarius A* by about 12 arcminutes per orbit, under law 3 and under law 2', () => {
    // GRAVITY Collaboration 2020, A&A 636, L5 (arXiv:2004.07187), abstract and equation 1: "we
    // robustly detect the SP of S2, delta phi = 12' per orbital period", from
    // 3 pi R_S / (a (1 - e^2)) = 12.1'. The orbit and the hole here are plan T09's (GRAVITY
    // Collaboration 2022), for which the same formula gives 12.2'. S2's own mass, some ten
    // suns against four million, is left out: it moves as a probe.
    const hole = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;
    const s2 = S_STARS.find((s) => s.id === 's2')!;
    const mass = inSimUnits(hole.mass);
    const orbit = sStarOrbit(s2, hole.mass.value, hole.distance.value);
    const e = s2.eccentricity.value;
    expect(orbit.periapsis / mass).toBeGreaterThan(2000);
    const formula = periapsisAdvancePerOrbit(orbit.semiMajorAxis, e, mass) / ARCSEC / 60;
    // Since the contract change of Rev 2 the contract's rule puts S2, a light body, on the
    // hole's geodesics (law 2) at any distance. Law 3 in its test-body limit is forced here by
    // replacing the rule, so that both are measured: the turning of an orbit does not depend on
    // the coordinates, and the two laws must give the same.
    const laws: [string, readonly Force[]][] = [
      ['law 3', [newton({ geodesic: () => 0 }), pnPairs({ weight: () => 1 })]],
      ['law 2', standardForces()],
    ];
    expect(geodesicShare(0, 'probe', mass, 'blackhole', orbit.periapsis)).toBe(1);
    const found: number[] = [];
    for (const [, forces] of laws) {
      // The published elements describe the orbit near its far point; start there.
      const world = pairWorld({ kind: 'blackhole', mass }, { kind: 'probe', mass: 0 }, stateFromElements(planar(orbit.semiMajorAxis, e, Math.PI), mass));
      const passages = trackPassages(world, forces, 1, 0, 2.6 * orbit.period);
      expect(passages.times.length).toBe(3);
      const arcmin = meanStep(passages.angles) / ARCSEC / 60;
      expect(arcmin).toBeGreaterThan(11.9);
      expect(arcmin).toBeLessThan(12.4);
      // The formula is first order; at eccentricity 0.88 the next order is a few tenths of a percent.
      expect(Math.abs(arcmin / formula - 1)).toBeLessThan(5e-3);
      // The orbit takes 16 years (Gillessen et al. 2017, in T09's table).
      expect(meanStep(passages.times) / orbit.period).toBeCloseTo(1, 2);
      found.push(arcmin);
    }
    // Law 3 stops at second order in the turning; law 2 has every order. They differ by a part in a thousand here.
    expect(Math.abs(found[0]! / found[1]! - 1)).toBeLessThan(3e-3);
  });
});

describe('radiation reaction at lowest order (2.5PN)', () => {
  /** Mean rate of change of the separation of a circular pair over `orbits` orbits. */
  function circularDecay(m1: number, m2: number, r0: number, orbits: number): { rate: number; mean: number } {
    const world = pairWorld({ kind: 'blackhole', mass: m1 }, { kind: 'blackhole', mass: m2 }, stateFromElements(planar(r0, 0, 0), m1 + m2));
    const integrator = createIntegrator(world, [newton(), pnPairs({ conservative: false, higher: false })]);
    const until = orbits * orbitalPeriod(r0, m1 + m2);
    integrator.step(until);
    const r1 = separation(world, 1, 0);
    return { rate: (r1 - r0) / until, mean: 0.5 * (r0 + r1) };
  }

  it('shrinks a circular pair at Peters\' rate to 1 percent, down to a separation of 50 M', () => {
    // Plan T07, Checks. Peters 1964 (Phys. Rev. 136, B1224): da/dt = -(64/5) m1 m2 (m1 + m2) / a^3
    // (as quoted by Weisberg and Huang 2016, equation 22, through Kepler's third law). The
    // radiation-reaction terms are tested here on a Newtonian orbit, which is what Peters
    // assumed; `m` is the total mass, so 50 M for two unit masses is a separation of 100.
    for (const [m1, m2, r0] of [[1, 1, 100], [1, 1, 400], [3, 1, 400], [10, 0.5, 1050]] as const) {
      const { rate, mean } = circularDecay(m1, m2, r0, 10);
      expect(Math.abs(rate / petersDaDt(mean, 0, m1, m2) - 1)).toBeLessThan(0.01);
    }
  });

  it('shrinks and rounds an eccentric orbit at Peters\' rates', () => {
    // The same paper's da/dt and de/dt for eccentricity 0.5 (Weisberg and Huang 2016, equations
    // 22 and 19): the terms along the line between the bodies matter here, not only the drag
    // along the velocity that a circular orbit feels.
    const m1 = 1.2;
    const m2 = 0.8;
    const a0 = 600;
    const e0 = 0.5;
    const world = pairWorld({ kind: 'blackhole', mass: m1 }, { kind: 'blackhole', mass: m2 }, stateFromElements(planar(a0, e0, Math.PI), m1 + m2));
    const integrator = createIntegrator(world, [newton(), pnPairs({ conservative: false, higher: false })]);
    const until = 12 * orbitalPeriod(a0, m1 + m2);
    const before = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), m1 + m2);
    integrator.step(until);
    const after = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), m1 + m2);
    const aMid = 0.5 * (semiMajorAxis(before) + semiMajorAxis(after));
    const eMid = 0.5 * (before.e + after.e);
    expect(((semiMajorAxis(after) - semiMajorAxis(before)) / until) / petersDaDt(aMid, eMid, m1, m2)).toBeCloseTo(1, 2);
    expect(((after.e - before.e) / until) / petersDeDt(aMid, eMid, m1, m2)).toBeCloseTo(1, 2);
  });

  it('gives the Hulse-Taylor pulsar its measured rate of orbital decay', () => {
    // Weisberg and Huang 2016, ApJ 829, 55 (arXiv:1606.02744). Table 2: orbital period
    // 0.322997448918 d, eccentricity 0.6171340; abstract: masses 1.438 and 1.390 suns; equation
    // 22 and the text after it: the general-relativistic prediction for dP/dt is
    // (-2.40263 +/- 0.00005) x 10^-12, and the measured value agrees with it to 0.16 percent.
    // The orbit is simulated with 1PN and 2.5PN terms and timed as the pulsar was: the moments
    // of closest approach fall behind a steady clock by (1/2) (dP/dt) P k^2 after k orbits.
    const m1 = 1.438;
    const m2 = 1.390;
    const period = (0.322997448918 * DAY_S) / SIM_TIME_S;
    const e = 0.6171340;
    const a = semiMajorAxisForPeriod(period, m1 + m2);
    const world = pairWorld({ kind: 'star', mass: m1 }, { kind: 'star', mass: m2 }, stateFromElements(planar(a, e, Math.PI), m1 + m2));
    expect(pnShare(m1, 'star', m2, 'star', a)).toBe(1);
    const orbits = 160;
    const { times } = trackPassages(world, standardForces(), 1, 0, (orbits + 0.6) * period);
    expect(times.length).toBe(orbits + 1);
    // Least squares for t_k = c0 + c1 x + c2 x^2, x = k - (n - 1) / 2 (odd sums vanish).
    const n = times.length;
    let s2 = 0;
    let s4 = 0;
    let y0 = 0;
    let y2 = 0;
    for (let k = 0; k < n; k++) {
      const x = k - (n - 1) / 2;
      const y = times[k]! - times[0]! - k * period;
      s2 += x * x;
      s4 += x * x * x * x;
      y0 += y;
      y2 += x * x * y;
    }
    const c2 = (y2 * n - y0 * s2) / (s4 * n - s2 * s2);
    const pDot = (2 * c2) / meanStep(times);
    expect(Math.abs(pDot / -2.40263e-12 - 1)).toBeLessThan(0.01);
    // The formula with these rounded masses gives -2.4021e-12; the simulation is closer still to that.
    expect(Math.abs(pDot / periodDecayRate(meanStep(times), e, m1, m2) - 1)).toBeLessThan(2e-3);
  });
});

describe('the next orders (2PN and 3.5PN, Rev 2)', () => {
  it('keep a circular orbit circular at the angular velocity of Blanchet\'s equation 373', () => {
    // Omega^2 = (m / r^3)(1 + (-3 + nu) gamma + (6 + 41 nu / 4 + nu^2) gamma^2), gamma = m / r:
    // "Kepler's third law" in harmonic coordinates, which the 1PN and 2PN accelerations must
    // reproduce. Started with that speed at 100 M, the separation must stay put to the next
    // order (the equation's third-order term is about -25 gamma^3 here, 2.5e-5); with the 1PN
    // speed alone it wobbles tens of times more.
    const m1 = 3;
    const m2 = 1;
    const m = m1 + m2;
    const nu = (m1 * m2) / (m * m);
    const r0 = 100 * m;
    const wobble = (speed: number): number => {
      const world = pairWorld({ kind: 'blackhole', mass: m1 }, { kind: 'blackhole', mass: m2 }, { pos: [r0, 0, 0], vel: [0, speed, 0] });
      let worst = 0;
      createIntegrator(world, [newton(), pnPairs({ radiation: false })], { onStep: () => { worst = Math.max(worst, Math.abs(separation(world, 1, 0) / r0 - 1)); } }).step(3 * orbitalPeriod(r0, m));
      return worst;
    };
    const second = wobble(r0 * pnCircularOmega(m, nu, r0));
    const first = wobble(r0 * Math.sqrt((m / (r0 * r0 * r0)) * (1 + (-3 + nu) * (m / r0))));
    expect(second).toBeLessThan(1e-4);
    expect(first).toBeGreaterThan(10 * second);
  });

  it('shrink a circular pair at the rate of Blanchet\'s equation 372a, at 50 M and at 500 M', () => {
    // dr/dt = -(64/5)(m^3 nu / r^3)(1 + gamma (-1751/336 - 7 nu / 4) + 4 pi gamma^(3/2)): Peters'
    // rate with its first two corrections, which is what the accelerations up to 3.5PN and the
    // circular-orbit form of the tail give together. At 50 M the corrections come to -7.8
    // percent. The first version, with 1PN and 2.5PN alone, was 7 percent faster than Peters
    // there: 16 percent off this. Measured now: 0.3 percent off at 50 M, 0.02 percent at 500 M.
    // A least-squares slope over 30 orbits averages out the small eccentricity the start leaves.
    for (const rOverM of [50, 500]) {
      const r0 = 2 * rOverM;
      const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'blackhole', mass: 1 }, { pos: [r0, 0, 0], vel: [0, r0 * pnCircularOmega(2, 0.25, r0), 0] });
      const integrator = createIntegrator(world, standardForces());
      const period = orbitalPeriod(r0, 2);
      let n = 0;
      let st = 0;
      let sr = 0;
      let stt = 0;
      let str = 0;
      for (let k = 0; k <= 30 * 64; k++) {
        const t = (k * period) / 64;
        integrator.step(t);
        const r = separation(world, 1, 0);
        n++;
        st += t;
        sr += r;
        stt += t * t;
        str += t * r;
      }
      const slope = (n * str - st * sr) / (n * stt - st * st);
      const mean = sr / n;
      const gamma = 2 / mean;
      const expected = petersDaDt(mean, 0, 1, 1) * (1 + gamma * (-1751 / 336 - 1.75 * 0.25) + 4 * Math.PI * gamma * Math.sqrt(gamma));
      expect(Math.abs(slope / expected - 1)).toBeLessThan(0.01);
    }
  });

  it('never turn gravity round: two bodies at rest attract at every separation', () => {
    // The first version's 1PN term alone made two holes at rest repel inside 4.5 total masses
    // (1 - (4 + 2 nu) m / r changes sign), and a pair falling together turned back at 2.9. With
    // the 2PN term, 1 - (4 + 2 nu) gamma + (9 + 87 nu / 4) gamma^2 has no zero for any mass ratio.
    for (const [m1, m2] of [[1, 1], [5, 1], [1, 1e-6]] as const) {
      for (let rOverM = 1; rOverM <= 40; rOverM += 0.25) {
        // Stars, so that the pair is the post-Newtonian law's at every mass ratio.
        const world = pairWorld({ kind: 'star', mass: m1 }, { kind: 'star', mass: m2 }, { pos: [rOverM * (m1 + m2), 0, 0], vel: [0, 0, 0] });
        const out = new Float64Array(6);
        newton().accel(world, out);
        pnPairs({ weight: () => 1 }).accel(world, out);
        // Body 1 is at +x: it must be pulled towards -x, and body 0 towards +x.
        expect(out[3]!).toBeLessThan(0);
        expect(out[0]!).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('let a close pair keep falling in: a circular pair from 12 M and a pair from rest both reach contact', () => {
    // Routed from plans T24 and T08: with 1PN and 2.5PN alone a circular pair of equal masses
    // stalled near 4 M and flew apart, and a pair released from rest turned back at 2.9 M.
    // Contact is where the horizons of two holes without spin touch, a separation of 2 total
    // masses. (With the 3.5PN terms at full strength the inspiral stopped at 6.1 M: that is why
    // they are faded out inside 12 M to 8 M.)
    const m = 2;
    const fall = (pos: [number, number, number], vel: [number, number, number]): { reached: boolean; farthestAfter8: number } => {
      const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'blackhole', mass: 1 }, { pos, vel });
      let inside8 = false;
      let farthestAfter8 = 0;
      let reached = false;
      const integrator = createIntegrator(world, standardForces(), {
        onStep: () => {
          const r = separation(world, 1, 0) / m;
          if (r < 8) inside8 = true;
          if (inside8) farthestAfter8 = Math.max(farthestAfter8, r);
          reached = r < 2.05;
          return reached || integrator.steps > 20000;
        },
      });
      integrator.step(1e6);
      return { reached, farthestAfter8 };
    };
    const circular = fall([12 * m, 0, 0], [0, 12 * m * pnCircularOmega(m, 0.25, 12 * m), 0]);
    expect(circular.reached).toBe(true);
    // Once inside 8 M it never comes back out.
    expect(circular.farthestAfter8).toBeLessThan(8.5);
    for (const start of [20, 100]) {
      const dropped = fall([start * m, 0, 0], [0, 0, 0]);
      expect(dropped.reached).toBe(true);
      expect(dropped.farthestAfter8).toBeLessThan(8.5);
    }
  });
});
