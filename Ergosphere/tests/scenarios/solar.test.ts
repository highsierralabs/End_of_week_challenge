// The solar-system scenes run headless with plan T07's integrator: the undisturbed system keeps
// its orbits, swapping the Sun for a hole changes nothing, the intruder changes a great deal
// without the books failing to balance, and every number a caption or blurb states is the
// scene's own.
import { describe, expect, it } from 'vitest';
import { type BlackHoleBody } from '../../src/contracts/scene';
import { SIM_LENGTH_M, YEAR_S } from '../../src/contracts/units';
import { PLANETS } from '../../src/data/solarsystem';
import { apoapsisDistance, periapsisDistance, semiMajorAxis, specificEnergy } from '../../src/physics/orbits';
import { AU, DEG, KM_PER_S, YEAR } from '../../src/scenarios/helpers';
import { scenarios } from '../../src/scenarios/scenarios';
import { INTRUDER, JUPITER_HOLE, KUIPER_HOLE, OUTER_PLANETS, buildIntruder, buildJupiterAsHole, buildKuiperHole, buildSolarSystem, buildSunAsHole } from '../../src/scenarios/solar';
import { allFinite, at, distance, energyAbout, energyOf, jacobiOrbit, jacobiSemiMajorAxis, orbitAbout, posOf, relative, start } from './run';

const def = (id: string) => scenarios.find((s) => s.id === id)!;
const PLANET_IDS = PLANETS.map((p) => p.id);

describe('the solar system, undisturbed', () => {
  it('is the Sun and nine planets, a year passing in about three seconds', () => {
    const scene = buildSolarSystem();
    expect(scene.bodies.map((b) => b.id)).toEqual(['sun', ...PLANET_IDS]);
    expect(scene.focus).toBe('sun');
    expect(scene.view.overlays).toMatchObject({ orbitPaths: true, trails: true, labels: true });
    expect(YEAR_S / def('solar-system').warp).toBeCloseTo(3.16, 2);
    expect(def('solar-system').blurb).toContain('A year passes in about three seconds.');
  });

  it('keeps every planet\'s semi-major axis within 0.1 percent over ten years', () => {
    const { world, integrator } = start(buildSolarSystem());
    const lo = PLANET_IDS.map(() => Infinity);
    const hi = PLANET_IDS.map(() => -Infinity);
    const first = PLANET_IDS.map((id) => jacobiSemiMajorAxis(world, at(world, id)));
    const e0 = energyOf(world);
    let steps = 0;
    // Looked at every day and a half: the fastest wobble, Mercury's own orbit, is 88 days long.
    for (let k = 0; k <= 2400; k++) {
      steps += integrator.step((k * 10 * YEAR) / 2400);
      PLANET_IDS.forEach((id, p) => {
        const a = jacobiSemiMajorAxis(world, at(world, id));
        lo[p] = Math.min(lo[p]!, a);
        hi[p] = Math.max(hi[p]!, a);
      });
    }
    // The orbit is taken about the centre of mass of the Sun and the planets inside (see
    // run.ts): about the Sun alone the outer planets' orbits appear to change by up to a
    // percent, which is the Sun's own wobble and not theirs. Measured here on 2026-12-04, the
    // whole range each axis moves through: Mercury 1e-5, Venus 4e-5, Earth 4e-5, Mars 1e-4,
    // Jupiter 2e-4, Saturn 5e-4, Uranus 2e-4, Neptune 3e-5, Pluto 8e-6.
    const spread = PLANET_IDS.map((id, p) => `${id} ${(Math.max(hi[p]! - first[p]!, first[p]! - lo[p]!) / first[p]!).toExponential(1)}`);
    console.log(`ten years in ${steps} steps; largest departure of each semi-major axis from its start: ${spread.join(', ')}; energy ${((energyOf(world) - e0) / e0).toExponential(1)}`);
    PLANET_IDS.forEach((id, p) => {
      expect((hi[p]! - first[p]!) / first[p]!, id).toBeLessThan(1e-3);
      expect((first[p]! - lo[p]!) / first[p]!, id).toBeLessThan(1e-3);
    });
    expect(Math.abs((energyOf(world) - e0) / e0)).toBeLessThan(1e-10);
    expect(allFinite(world)).toBe(true);
  });
});

describe('the Sun as a black hole', () => {
  it('differs from the undisturbed scene in the Sun\'s kind and name and in nothing else', () => {
    const plain = buildSolarSystem();
    const swapped = buildSunAsHole();
    const hole = swapped.bodies[0] as BlackHoleBody;
    expect(hole).toEqual({ id: 'sun', kind: 'blackhole', name: 'Black hole of one solar mass', mass: 1, pos: plain.bodies[0]!.pos, vel: plain.bodies[0]!.vel, chi: [0, 0, 0], disk: null });
    expect(swapped.bodies.slice(1)).toEqual(plain.bodies.slice(1));
    // "About 6 km across": the horizon of a hole without spin has radius 2 G M / c^2, so it is 4 sim lengths wide per solar mass.
    expect((4 * hole.mass * SIM_LENGTH_M) / 1e3).toBeCloseTo(5.9, 1);
    expect(def('sun-black-hole').blurb).toContain('about 6 km across');
  });

  it('leaves the planets\' paths as they were: within a part in a million after ten years', () => {
    const plain = start(buildSolarSystem());
    const swapped = start(buildSunAsHole());
    plain.integrator.step(10 * YEAR);
    swapped.integrator.step(10 * YEAR);
    let worst = 0;
    for (const id of ['sun', ...PLANET_IDS]) {
      const a = posOf(plain.world, at(plain.world, id));
      const b = posOf(swapped.world, at(swapped.world, id));
      const sun = posOf(plain.world, 0);
      // The difference in position, over the planet's distance from the Sun (for the Sun itself, over an astronomical unit).
      const scale = id === 'sun' ? AU : Math.hypot(a[0] - sun[0], a[1] - sun[1], a[2] - sun[2]);
      worst = Math.max(worst, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) / scale);
    }
    // Measured here on 2026-12-04: exactly zero. The laws of motion ask a body's kind only close
    // to a hole (within 2,000 gravitational radii, 3,000 km here) and Mercury is 58 million km out.
    console.log(`Sun as a hole against the Sun, ten years: largest relative difference in any position ${worst.toExponential(1)}`);
    expect(worst).toBeLessThan(1e-6);
    expect(def('sun-black-hole').blurb).toContain('their paths agree to better than a part in a million after ten years');
  });
});

describe('the intruder', () => {
  it('is the solar system at rest and a hole of ten solar masses coming in as the texts say', () => {
    const scene = buildIntruder();
    const plain = buildSolarSystem();
    expect(scene.bodies.slice(0, 10)).toEqual(plain.bodies);
    const hole = scene.bodies[10] as BlackHoleBody;
    expect(hole).toMatchObject({ id: 'intruder', kind: 'blackhole', mass: 10, chi: [0, 0, 0], disk: null });
    expect(INTRUDER).toMatchObject({ mass: 10, speedKmPerS: 30, periapsisAu: 8, yearsToPass: 6, inclinationDeg: 30 });
    // Plan T10: closest approach inside Saturn's orbit. Saturn's semi-major axis is 9.54 au (JPL's elements, plan T09's table).
    expect(INTRUDER.periapsisAu).toBeLessThan(PLANETS.find((p) => p.id === 'saturn')!.elements.a.at);
    const total = 1 + PLANETS.reduce((sum, p) => sum + scene.bodies.find((b) => b.id === p.id)!.mass, 0) + 10;
    // "From about 50 au", "at 30 km/s before the Sun's pull speeds it up", "tilted 30 degrees".
    expect(Math.hypot(...hole.pos) / AU).toBeCloseTo(50.1, 1);
    expect(Math.sqrt(2 * specificEnergy(hole.pos, hole.vel, total)) / KM_PER_S).toBeCloseTo(30, 6);
    const { world } = start(scene);
    expect(orbitAbout(world, 10, 0).inc / DEG).toBeCloseTo(30, 0);
    // "Six years after the start, about 40 seconds at this scene's speed"; "about 60 km across".
    expect((INTRUDER.yearsToPass * YEAR_S) / def('intruder').warp).toBeCloseTo(37.9, 1);
    expect((4 * hole.mass * SIM_LENGTH_M) / 1e3).toBeCloseTo(59.1, 1);
  });

  it('passes the Sun at about 8 au after six years, changes orbits by far more than a tenth, and loses no energy doing it', () => {
    const { world, integrator } = start(buildIntruder());
    const sun = at(world, 'sun');
    const hole = at(world, 'intruder');
    const before = PLANET_IDS.map((id) => energyAbout(world, at(world, id), sun));
    const e0 = energyOf(world);
    let closest = Infinity;
    let when = 0;
    let nearestPlanet = Infinity;
    let steps = 0;
    for (let k = 1; k <= 2400; k++) {
      steps += integrator.step((k * 12 * YEAR) / 2400);
      const d = distance(world, hole, sun);
      if (d < closest) {
        closest = d;
        when = world.t;
      }
      for (const id of PLANET_IDS) nearestPlanet = Math.min(nearestPlanet, distance(world, at(world, id), hole));
    }
    const after = PLANET_IDS.map((id) => energyAbout(world, at(world, id), sun));
    const change = PLANET_IDS.map((_, p) => (after[p]! - before[p]!) / Math.abs(before[p]!));
    const drift = (energyOf(world) - e0) / e0;
    console.log(`intruder, twelve years in ${steps} steps: closest to the Sun ${(closest / AU).toFixed(2)} au at ${(when / YEAR).toFixed(2)} years; nearest it came to a planet ${(nearestPlanet / AU).toFixed(2)} au; energy ${drift.toExponential(1)}`);
    console.log(`  change of each planet's orbital energy about the Sun, as a fraction of its size before: ${PLANET_IDS.map((id, p) => `${id} ${change[p]!.toFixed(2)}`).join(', ')}`);
    expect(closest / AU).toBeGreaterThan(7.5);
    expect(closest / AU).toBeLessThan(8.5);
    expect(when / YEAR).toBeGreaterThan(5.8);
    expect(when / YEAR).toBeLessThan(6.2);
    // Plan T10's checks: at least one planet's orbital energy changes by more than 10 percent, and the whole system's energy holds to 1e-8.
    expect(change.filter((c) => Math.abs(c) > 0.1).length).toBeGreaterThanOrEqual(1);
    expect(Math.abs(drift)).toBeLessThan(1e-8);
    expect(allFinite(world)).toBe(true);
    // Nothing was thrown out or swallowed by a failure of the arithmetic: no planet came within
    // a hundredth of an astronomical unit of the hole, whose horizon is 30 km and whose
    // relativistic law of motion begins 30,000 km out, so this run needed no capture at all.
    expect(nearestPlanet / AU).toBeGreaterThan(0.01);
    // Mercury, deep in the Sun's pull, goes where the Sun goes: still bound, its orbit's size within a few percent.
    expect(after[0]!).toBeLessThan(0);
    expect(Math.abs(change[0]!)).toBeLessThan(0.05);
    // "It leaves with the four inner ones and loses the other five": bound to the Sun or not, six years after the pass.
    expect(PLANET_IDS.filter((_, p) => after[p]! < 0)).toEqual(['mercury', 'venus', 'earth', 'mars']);
    expect(def('intruder').blurb).toContain('it leaves with the four inner ones and loses the other five');
  });
});

describe('a black hole in Jupiter\'s place', () => {
  it('is a hole of one solar mass on Jupiter\'s ellipse, with the other planets where they were about the Sun', () => {
    const scene = buildJupiterAsHole();
    const plain = start(buildSolarSystem()).world;
    const { world } = start(scene);
    expect(scene.bodies.map((b) => b.id)).toEqual(['sun', ...PLANET_IDS]);
    const hole = scene.bodies.find((b) => b.id === 'jupiter') as BlackHoleBody;
    expect(hole).toMatchObject({ kind: 'blackhole', mass: 1, chi: [0, 0, 0], disk: null });
    expect(JUPITER_HOLE.mass).toBe(1);
    // "About a thousand times heavier": Jupiter with its moons is 1/1047.3 of the Sun.
    expect(hole.mass / plain.mass[at(plain, 'jupiter')]!).toBeCloseTo(1047.3, 0);
    // The same ellipse about the Sun as Jupiter's, in size, shape and place.
    const was = orbitAbout(plain, at(plain, 'jupiter'), 0);
    const is = orbitAbout(world, at(world, 'jupiter'), 0);
    expect(semiMajorAxis(is) / semiMajorAxis(was)).toBeCloseTo(1, 12);
    expect(is.e).toBeCloseTo(was.e, 12);
    expect(is.argp).toBeCloseTo(was.argp, 9);
    expect(is.nu).toBeCloseTo(was.nu, 9);
    // "About every eight and a half years": Kepler's third law for two solar masses.
    const a = semiMajorAxis(is);
    expect((2 * Math.PI * Math.sqrt((a * a * a) / 2)) / YEAR).toBeCloseTo(8.4, 1);
    // Every other planet starts where and as it was, relative to the Sun.
    for (const id of PLANET_IDS.filter((x) => x !== 'jupiter')) {
      const p = relative(world, at(world, id), 0);
      const q = relative(plain, at(plain, id), 0);
      for (let d = 0; d < 3; d++) {
        expect(Math.abs(p.pos[d]! - q.pos[d]!) / AU, id).toBeLessThan(1e-11);
        expect(Math.abs(p.vel[d]! - q.vel[d]!), id).toBeLessThan(1e-17);
      }
    }
  });

  it('runs for twenty years with its energy held and the two heavy bodies on their ellipse', () => {
    const { world, integrator } = start(buildJupiterAsHole());
    const hole = at(world, 'jupiter');
    const el = orbitAbout(world, hole, 0);
    const e0 = energyOf(world);
    let lo = Infinity;
    let hi = 0;
    for (let k = 1; k <= 800; k++) {
      integrator.step((k * 20 * YEAR) / 800);
      const d = distance(world, hole, 0);
      lo = Math.min(lo, d);
      hi = Math.max(hi, d);
    }
    const drift = (energyOf(world) - e0) / e0;
    console.log(`hole in Jupiter's place, twenty years: Sun and hole between ${(lo / AU).toFixed(3)} and ${(hi / AU).toFixed(3)} au (ellipse ${(periapsisDistance(el) / AU).toFixed(3)} to ${(apoapsisDistance(el) / AU).toFixed(3)}); energy ${drift.toExponential(1)}`);
    expect(Math.abs(drift)).toBeLessThan(1e-9);
    expect(lo / periapsisDistance(el)).toBeGreaterThan(0.99);
    expect(hi / apoapsisDistance(el)).toBeLessThan(1.01);
    expect(allFinite(world)).toBe(true);
  });
});

describe('a black hole in the Kuiper belt', () => {
  it('is the Sun, the five outer planets and a hole of a tenth of a solar mass between 48 and 72 au', () => {
    const scene = buildKuiperHole();
    expect(scene.bodies.map((b) => b.id)).toEqual(['sun', ...OUTER_PLANETS, 'kuiper-hole']);
    expect(OUTER_PLANETS).toEqual(['jupiter', 'saturn', 'uranus', 'neptune', 'pluto']);
    const { world } = start(scene);
    const hole = at(world, 'kuiper-hole');
    expect(world.mass[hole]).toBe(KUIPER_HOLE.mass);
    // "About a hundred Jupiters."
    expect(world.mass[hole]! / world.mass[at(world, 'jupiter')]!).toBeCloseTo(104.7, 0);
    // Its orbit about the centre of mass of the rest: 48 to 72 au, tilted 20 degrees, starting at the far point.
    const orbit = jacobiOrbit(world, hole);
    const a = semiMajorAxis(orbit);
    expect(a / AU).toBeCloseTo(60, 9);
    expect(periapsisDistance(orbit) / AU).toBeCloseTo(48, 9);
    expect(apoapsisDistance(orbit) / AU).toBeCloseTo(72, 9);
    expect(orbit.inc / DEG).toBeCloseTo(20, 9);
    expect(orbit.nu).toBeCloseTo(Math.PI, 9);
    // "About 440 years" a turn, and "about 16 years pass each second".
    let inside = 0;
    for (let i = 0; i < hole; i++) inside += world.mass[i]!;
    expect((2 * Math.PI * Math.sqrt((a * a * a) / (inside + KUIPER_HOLE.mass))) / YEAR).toBeCloseTo(443, 0);
    expect(def('kuiper-black-hole').warp / YEAR_S).toBeCloseTo(15.8, 1);
    expect(KUIPER_HOLE.inclinationDeg).toBe(20);
  });

  it('runs for two centuries with its energy held, Neptune already off its circle and Jupiter not', () => {
    const { world, integrator } = start(buildKuiperHole());
    const e0 = energyOf(world);
    const neptune = at(world, 'neptune');
    const jupiter = at(world, 'jupiter');
    const a0 = jacobiSemiMajorAxis(world, jupiter);
    const steps = integrator.step(200 * YEAR);
    const drift = (energyOf(world) - e0) / e0;
    // Neptune's orbit about the centre of mass of the Sun and the planets inside it, so the Sun's own swing round the hole is not mistaken for a change of the orbit.
    const e = jacobiOrbit(world, neptune).e;
    console.log(`hole in the Kuiper belt, two centuries in ${steps} steps: Neptune's eccentricity ${e.toFixed(3)} (0.009 at the start), Jupiter's semi-major axis changed by ${((jacobiSemiMajorAxis(world, jupiter) - a0) / a0).toExponential(1)}; energy ${drift.toExponential(1)}`);
    expect(Math.abs(drift)).toBeLessThan(1e-8);
    expect(e).toBeGreaterThan(0.05);
    expect(Math.abs(jacobiSemiMajorAxis(world, jupiter) - a0) / a0).toBeLessThan(5e-3);
    expect(allFinite(world)).toBe(true);
  });
});
