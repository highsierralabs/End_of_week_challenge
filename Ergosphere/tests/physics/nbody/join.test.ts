// Rev 2 of plan T07: the join between the geodesic law and the others must not drain or pump an
// orbit. Two defects of the first version are pinned here by the numbers that showed them:
// a light body with weight lost energy in proportion to its mass (scene "A precessing orbit
// close in": the far point fell 9e-5 M per loop), and a body crossing the blend band at 1,000 M
// to 2,000 M lost energy at every pass (the star S14: 0.3 percent of its orbit's size per pass).
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { LIGHT_RATIO, lawWeights } from '../../../src/contracts/physics';
import { type World } from '../../../src/contracts/sim';
import { SIM_TIME_S, YEAR_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { J2000_JD, planet, planetState } from '../../../src/data/solarsystem';
import { S_STARS, sStarOrbit } from '../../../src/data/sstars';
import { inSimUnits } from '../../../src/data/types';
import { kerrHole } from '../../../src/physics/kerr/field';
import { constantsOfMotion, momentumFromVelocity } from '../../../src/physics/kerr/geodesic';
import { createIntegrator, diagnostics, geodesicBindingEnergy, kerrGeodesic, newton, pnPairs, pnShare, standardForces, type Force, type ShareRule } from '../../../src/physics/nbody';
import { harmonicToKerrSchild, kerrSchildToHarmonic, orbitalPeriod, stateFromElements, type OrbitElements } from '../../../src/physics/orbits';
import { trackPassages } from './track';
import { makeWorld, pairWorld, relPos, relVel, type TestBody } from './world';

const planar = (a: number, e: number, nu: number): OrbitElements => ({ p: a * (1 - e * e), e, inc: 0, node: 0, argp: 0, nu });

/**
 * The rule Rev 2 asks the contract for: a body a thousand times lighter than a hole is on that
 * hole's geodesics at every distance, with no band in which the law is mixed with another.
 */
const everywhere: ShareRule = (mi, _ki, mj, kj) => (kj === 'blackhole' && mj > 0 && mi < LIGHT_RATIO * mj ? 1 : 0);
const pnElsewhere: ShareRule = (mi, ki, mj, kj, d) => (everywhere(mi, ki, mj, kj, d) > 0 || everywhere(mj, kj, mi, ki, d) > 0 ? 0 : pnShare(mi, ki, mj, kj, d));
const asked = (): Force[] => [newton({ geodesic: everywhere }), kerrGeodesic({ geodesic: everywhere }), pnPairs({ weight: pnElsewhere })];
/** True while the contract still mixes the laws in a band of radius. */
const contractHasBand = lawWeights(0, 'probe', 1, 'blackhole', 1500).geodesic < 1;

/** Fractional change of the orbit's size from one closest approach to the next: (2/3) of the change of the period. */
function sizeDriftPerPass(world: World, forces: readonly Force[], period: number): number {
  const { times } = trackPassages(world, forces, 1, 0, 3.6 * period);
  expect(times.length).toBe(4);
  const first = times[1]! - times[0]!;
  const second = times[2]! - times[1]!;
  const third = times[3]! - times[2]!;
  return Math.max(Math.abs(second / first - 1), Math.abs(third / second - 1)) * (2 / 3);
}

describe('the energy of a geodesic', () => {
  it('is T02\'s, with the rest mass taken off without losing digits', () => {
    const hole = kerrHole(2, 0.7);
    const x: Vec3 = [9, -4, 3];
    const v: Vec3 = [0.1, 0.25, -0.05];
    const exact = constantsOfMotion(x, momentumFromVelocity(x, v, hole), hole).energy - 1;
    expect(geodesicBindingEnergy(x[0], x[1], x[2], v[0], v[1], v[2], hole.mass, hole.a)).toBeCloseTo(exact, 14);
    // Far away and slow it is the Newtonian v^2 / 2 - M / r, where "energy minus one" has no digits left.
    const far = geodesicBindingEnergy(3e9, 0, 0, 0, 2e-5, 0, 2, 1.4);
    expect(far / (0.5 * 4e-10 - 2 / 3e9)).toBeCloseTo(1, 8);
    // Faster than light there is no such energy: zero, not NaN.
    expect(geodesicBindingEnergy(5, 0, 0, 2, 0, 0, 1, 0)).toBe(0);
  });
});

describe('a light body with weight, close to a hole', () => {
  it('keeps its energy to rounding whatever it weighs', () => {
    // The scene of plan T10 that showed the defect: a hole of a million solar masses with spin
    // 0.9, a body on a tilted orbit between about 10 M and 40 M, here 0.08 percent of the
    // hole's mass (the heaviest the geodesic law takes), ten loops. In the first version the
    // far point of this orbit fell by 0.07 M per loop. Now the separation follows a geodesic of
    // a hole with the mass of both, whose energy is conserved exactly.
    const big = 1e6;
    const small = 800;
    const a = 0.9 * big;
    const tilt = Math.PI / 6;
    const world = pairWorld({ kind: 'blackhole', mass: big, chi: [0, 0, 0.9] }, { kind: 'star', mass: small }, { pos: [Math.hypot(10 * big, a), 0, 0], vel: [0, 0.37 * Math.cos(tilt), 0.37 * Math.sin(tilt)] });
    const energy = (): number => {
      const x = relPos(world, 1, 0);
      const v = relVel(world, 1, 0);
      return geodesicBindingEnergy(x[0], x[1], x[2], v[0], v[1], v[2], big + small, a);
    };
    const e0 = energy();
    const total0 = diagnostics(world);
    let worst = 0;
    let nearest = Infinity;
    let farthest = 0;
    const integrator = createIntegrator(world, standardForces(), {
      onStep: () => {
        worst = Math.max(worst, Math.abs(energy() / e0 - 1));
        const d = Math.hypot(...relPos(world, 1, 0)) / big;
        nearest = Math.min(nearest, d);
        farthest = Math.max(farthest, d);
      },
    });
    integrator.step(10 * orbitalPeriod(25 * big, big));
    // A bound orbit deep in the field: it comes within about 10 M and goes out beyond 30 M.
    expect(e0).toBeLessThan(-0.01);
    expect(nearest).toBeLessThan(11);
    expect(farthest).toBeGreaterThan(30);
    expect(worst).toBeLessThan(1e-11);
    // The diagnostics' total is the same thing plus the motion of the pair as a whole.
    const total1 = diagnostics(world);
    expect(Math.abs(total1.energy / total0.energy - 1)).toBeLessThan(1e-11);
    // The hole has been swung round by the body, and the pair's momentum has not changed.
    expect(Math.hypot(world.pos[0]!, world.pos[1]!, world.pos[2]!)).toBeGreaterThan(1e-4 * big);
    for (let c = 0; c < 3; c++) expect(Math.abs(total1.momentum[c]! - total0.momentum[c]!)).toBeLessThan(1e-10);
  });
});

describe('a body that passes between 1,000 and 2,000 gravitational radii', () => {
  const hole = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star')!;
  const s14 = S_STARS.find((s) => s.id === 's14')!;
  const mass = inSimUnits(hole.mass);
  const orbit = sStarOrbit(s14, hole.mass.value, hole.distance.value);
  // The stand-in mass plan T10 gives the S stars is a few suns; the value moves nothing here.
  const s14World = (): World => pairWorld({ kind: 'blackhole', mass }, { kind: 'star', mass: 3.5 }, stateFromElements(planar(orbit.semiMajorAxis, s14.eccentricity.value, Math.PI), mass + 3.5));

  it('S14 keeps the size of its orbit to 1e-5 per pass under the rule Rev 2 asks for', () => {
    // S14 (Gillessen et al. 2017, in T09's table) passes Sagittarius A* at 1,335 gravitational
    // radii. Target of Rev 2: the semi-major axis changes by less than 1e-5 per pass. Measured
    // with the geodesic law at every distance: 3e-15.
    expect(orbit.periapsis / mass).toBeGreaterThan(1300);
    expect(orbit.periapsis / mass).toBeLessThan(1400);
    expect(sizeDriftPerPass(s14World(), asked(), orbit.period)).toBeLessThan(1e-9);
  });

  it('S14 under the contract\'s rule as it stands', () => {
    // While the contract mixes the laws between 1,000 M and 2,000 M, S14 loses 0.32 percent of
    // its orbit's size at every pass: the defect, kept here so that it is seen to go when the
    // contract change of Rev 2 is applied. From then on this is the same test as the one above.
    const drift = sizeDriftPerPass(s14World(), standardForces(), orbit.period);
    if (contractHasBand) {
      expect(drift).toBeGreaterThan(2e-3);
      expect(drift).toBeLessThan(5e-3);
    } else {
      expect(drift).toBeLessThan(1e-9);
    }
  });

  it('an orbit from 500 M to 3,000 M keeps its energy to 1e-6 of itself per orbit', () => {
    // Target of Rev 2, on the orbit of the first version's blend test, which lost 1.6e-4 of its
    // energy per orbit. Read at each far point, where the first version had handed the body to
    // the other law.
    const a = 1750;
    const e = 2500 / 3500;
    const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'probe', mass: 0 }, stateFromElements(planar(a, e, Math.PI), 1));
    const energy = (): number => {
      const x = relPos(world, 1, 0);
      const v = relVel(world, 1, 0);
      return geodesicBindingEnergy(x[0], x[1], x[2], v[0], v[1], v[2], 1, 0);
    };
    const e0 = energy();
    const integrator = createIntegrator(world, asked());
    let worst = 0;
    for (let k = 1; k <= 5; k++) {
      integrator.step(k * orbitalPeriod(a, 1));
      worst = Math.max(worst, Math.abs(energy() / e0 - 1));
    }
    expect(worst).toBeLessThan(1e-10);
  });

  it('and the geodesic law is as good a hundred million radii out as close in', () => {
    // "At every distance" must not cost accuracy far away: a Mercury-sized orbit, 4e7
    // gravitational radii from a hole of one solar mass, twenty turns.
    const a = 4e7;
    const world = pairWorld({ kind: 'blackhole', mass: 1 }, { kind: 'planet', mass: 1.7e-7 }, stateFromElements(planar(a, 0.2, 0), 1 + 1.7e-7));
    const energy = (): number => {
      const x = relPos(world, 1, 0);
      const v = relVel(world, 1, 0);
      return geodesicBindingEnergy(x[0], x[1], x[2], v[0], v[1], v[2], 1 + 1.7e-7, 0);
    };
    const e0 = energy();
    createIntegrator(world, asked()).step(20 * orbitalPeriod(a, 1));
    expect(Math.abs(energy() / e0 - 1)).toBeLessThan(1e-10);
  });
});

describe('what each law still does', () => {
  it('radiation reaction still acts on a pair of comparable masses, and nothing dissipates a light body', () => {
    // Two holes of 30 and 20: the pair's post-Newtonian weight is 1 under either rule, and its
    // 2.5PN term takes energy out. A probe round a hole gets no post-Newtonian term at all.
    for (const forces of [standardForces(), asked()]) {
      const pair = makeWorld([
        { kind: 'blackhole', mass: 30, pos: [0, 0, 0], vel: [0, -0.02, 0] },
        { kind: 'blackhole', mass: 20, pos: [5000, 0, 0], vel: [0, 0.03, 0.01] },
      ]);
      const out = new Float64Array(6);
      forces[2]!.accel(pair, out);
      expect(Math.hypot(out[0]!, out[1]!, out[2]!)).toBeGreaterThan(0);
      const light = makeWorld([
        { kind: 'blackhole', mass: 30, pos: [0, 0, 0], vel: [0, 0, 0] },
        { kind: 'probe', mass: 0, pos: [500, 0, 0], vel: [0, 0.2, 0] },
      ]);
      const none = new Float64Array(6);
      forces[2]!.accel(light, none);
      expect(Array.from(none)).toEqual([0, 0, 0, 0, 0, 0]);
    }
  });
});

describe('the Sun as a star and as a black hole (Rev 3)', () => {
  // Plan T10's scene, cut down to three planets: with the Sun a hole, each planet is on its
  // geodesics (law 2, in Kerr-Schild coordinates); with the Sun a star, each is a
  // post-Newtonian pair with it (law 3, in harmonic coordinates). Mercury for the strongest
  // field, Venus, and Jupiter because it has weight enough to move the Sun.
  const ids = ['mercury', 'venus', 'jupiter'] as const;
  const YEARS_10 = (10 * YEAR_S) / SIM_TIME_S;
  const build = (sun: 'star' | 'blackhole', convert: boolean): World => {
    const bodies: TestBody[] = [{ kind: sun, mass: 1, pos: [0, 0, 0], vel: [0, 0, 0] }];
    for (const id of ids) {
      const mass = inSimUnits(planet(id).gm);
      const s = planetState(id, J2000_JD);
      const state = convert ? harmonicToKerrSchild(s.pos, s.vel, 1 + mass) : { pos: s.pos, vel: s.vel };
      bodies.push({ kind: 'planet', mass, pos: [state.pos[0], state.pos[1], state.pos[2]], vel: [state.vel[0], state.vel[1], state.vel[2]] });
    }
    return makeWorld(bodies);
  };
  const after = (world: World): World => {
    createIntegrator(world, standardForces()).step(YEARS_10);
    return world;
  };

  it('are the same physics in two sets of coordinates: converted, the planets agree to 1e-9 after ten years', () => {
    const star = after(build('star', false));
    const hole = after(build('blackhole', true));
    ids.forEach((id, k) => {
      const i = k + 1;
      const a = relPos(star, i, 0);
      const mass = 1 + star.mass[i]!;
      const b = kerrSchildToHarmonic(relPos(hole, i, 0), relVel(hole, i, 0), mass).pos;
      const difference = Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / Math.hypot(...a);
      // Measured: Mercury 8e-12, Venus 9e-11, Jupiter 2e-11 (in T10's full scene).
      expect(difference, id).toBeLessThan(1e-9);
    });
  });

  it('given the same numbers they are two slightly different orbits: Mercury ends 4e-5 of its orbit away', () => {
    // A harmonic radius is one gravitational radius (1.5 km for the Sun) less than the
    // Kerr-Schild one. The same numbers under law 2 are therefore an orbit smaller by M with the
    // same speed, whose period is shorter by 6 M / a: after N orbits the planet is ahead by
    // 12 pi N M / a radians. For Mercury in ten years (41.5 orbits, M / a = 2.6e-8) that is
    // 4e-5; for Venus 8e-6; for Jupiter 6e-8. This is what a comparison of the two scenes with
    // unconverted starting values must allow for; it grows in proportion to the time.
    const star = after(build('star', false));
    const hole = after(build('blackhole', false));
    const found = ids.map((_, k) => {
      const a = relPos(star, k + 1, 0);
      const b = relPos(hole, k + 1, 0);
      return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / Math.hypot(...a);
    });
    const predicted = ids.map((id) => {
      const a = inSimUnits({ value: planet(id).elements.a.at, unit: 'au', source: planet(id).elementsSource, status: 'measured' });
      return (12 * Math.PI * YEARS_10) / (a * orbitalPeriod(a, 1));
    });
    // Mercury's orbit is eccentric and the estimate is for a circle: within a quarter.
    expect(found[0]! / predicted[0]!).toBeGreaterThan(0.75);
    expect(found[0]! / predicted[0]!).toBeLessThan(1.25);
    expect(found[1]! / predicted[1]!).toBeCloseTo(1, 1);
    expect(found[0]!).toBeGreaterThan(2e-5);
    expect(found[0]!).toBeLessThan(6e-5);
    // Jupiter, in step with the others to parts in ten million either way.
    expect(found[2]!).toBeLessThan(2e-7);
  });

  it('converts there and back', () => {
    const s = planetState('mercury', J2000_JD);
    for (const mass of [1, 3e5]) {
      const there = harmonicToKerrSchild(s.pos, s.vel, mass);
      const back = kerrSchildToHarmonic(there.pos, there.vel, mass);
      for (let c = 0; c < 3; c++) {
        expect(back.pos[c]! / s.pos[c]!).toBeCloseTo(1, 12);
        expect(back.vel[c]! / s.vel[c]!).toBeCloseTo(1, 12);
      }
    }
    // The radius grows by exactly one gravitational radius.
    const out = harmonicToKerrSchild([100, 0, 0], [0, 0.1, 0], 2);
    expect(out.pos[0]).toBeCloseTo(102, 12);
    expect(out.vel[1]).toBeCloseTo(0.102, 12);
  });
});
