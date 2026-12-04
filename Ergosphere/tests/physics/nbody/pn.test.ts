// Law 3, the post-Newtonian pair terms, against measurements: the perihelion advance of
// Mercury, the precession of the star S2, the orbital decay of the Hulse-Taylor pulsar, and
// Peters' decay rate (plan T07, Checks). The masses and orbits are plan T09's sourced data.
import { describe, expect, it } from 'vitest';
import { DAY_S, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { DAYS_PER_CENTURY, planet } from '../../../src/data/solarsystem';
import { S_STARS, sStarOrbit } from '../../../src/data/sstars';
import { inSimUnits } from '../../../src/data/types';
import { createIntegrator, newton, pnPairs, pnShare, standardForces } from '../../../src/physics/nbody';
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

  it('turns the orbit of S2 round Sagittarius A* by about 12 arcminutes per orbit', () => {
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
    // The published elements describe the orbit near its far point; start there.
    const world = pairWorld({ kind: 'blackhole', mass }, { kind: 'probe', mass: 0 }, stateFromElements(planar(orbit.semiMajorAxis, e, Math.PI), mass));
    // At its closest S2 is about 2,800 gravitational radii out: beyond the blend band, so this
    // is law 3 in its test-body limit, not the geodesic law (contracts/physics.ts).
    expect(orbit.periapsis / mass).toBeGreaterThan(2000);
    expect(pnShare(0, 'probe', mass, 'blackhole', orbit.periapsis)).toBe(1);
    const passages = trackPassages(world, standardForces(), 1, 0, 2.6 * orbit.period);
    expect(passages.times.length).toBe(3);
    const arcmin = meanStep(passages.angles) / ARCSEC / 60;
    expect(arcmin).toBeGreaterThan(11.9);
    expect(arcmin).toBeLessThan(12.4);
    const formula = periapsisAdvancePerOrbit(orbit.semiMajorAxis, e, mass) / ARCSEC / 60;
    // The formula is first order; at eccentricity 0.88 the next order is a few tenths of a percent.
    expect(Math.abs(arcmin / formula - 1)).toBeLessThan(5e-3);
    // The orbit takes 16 years (Gillessen et al. 2017, in T09's table).
    expect(meanStep(passages.times) / orbit.period).toBeCloseTo(1, 2);
  });
});

describe('radiation reaction (2.5PN)', () => {
  /** Mean rate of change of the separation of a circular pair over `orbits` orbits. */
  function circularDecay(m1: number, m2: number, r0: number, orbits: number): { rate: number; mean: number } {
    const world = pairWorld({ kind: 'blackhole', mass: m1 }, { kind: 'blackhole', mass: m2 }, stateFromElements(planar(r0, 0, 0), m1 + m2));
    const integrator = createIntegrator(world, [newton(), pnPairs({ conservative: false })]);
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
    const integrator = createIntegrator(world, [newton(), pnPairs({ conservative: false })]);
    const until = 12 * orbitalPeriod(a0, m1 + m2);
    const before = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), m1 + m2);
    integrator.step(until);
    const after = elementsFromState(relPos(world, 1, 0), relVel(world, 1, 0), m1 + m2);
    const aMid = 0.5 * (semiMajorAxis(before) + semiMajorAxis(after));
    const eMid = 0.5 * (before.e + after.e);
    expect(((semiMajorAxis(after) - semiMajorAxis(before)) / until) / petersDaDt(aMid, eMid, m1, m2)).toBeCloseTo(1, 2);
    expect(((after.e - before.e) / until) / petersDeDt(aMid, eMid, m1, m2)).toBeCloseTo(1, 2);
  });

  it('with the first-order terms on as well, still decays at Peters\' rate where they are small', () => {
    // At a separation of 500 M the first-order corrections to the decay are below a percent.
    // Closer in they are not: with 1PN and 2.5PN terms only, the decay at 50 M is about 7
    // percent faster than Peters' (the plan's Decision log has the algebra). A least-squares
    // slope over 30 orbits averages out the small eccentricity the start leaves.
    const r0 = 1000;
    const speed = Math.sqrt((2 / r0) * (1 - 2.75 * (2 / r0)));
    const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'blackhole', mass: 1 }, { pos: [r0, 0, 0], vel: [0, speed, 0] });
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
    expect(Math.abs(slope / petersDaDt(sr / n, 0, 1, 1) - 1)).toBeLessThan(0.01);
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
