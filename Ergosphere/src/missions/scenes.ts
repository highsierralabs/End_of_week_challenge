// The starting scenes of the missions (plan T30), each built from the values of the mission's
// levers. They are made with the tools the catalog's scenes use (plan T10's helpers, plan T19's
// circular orbits, plan T25's placement of a merging pair), so a mission starts from the same
// physics as the sandbox.
//
// The one thing to know before changing anything: a lever sets up the start and nothing else.
// What the visitor gets judged on is what the simulation then does, so a scene here may make a
// mission easy or hard but can never make it pass by itself. Every builder is pure and gives a
// scene that `validateScene` accepts unchanged (tests/missions holds them to it).
import { scale, sub, type Vec3 } from '../contracts/math';
import { type BlackHoleBody, type Body, type PlanetBody, type ProbeBody, type Scene, type StarBody } from '../contracts/scene';
import { C_M_S, R_SUN_M, SIM_LENGTH_M, T_EFF_SUN_K } from '../contracts/units';
import { STAR_TYPES } from '../data/stars';
import { inSimUnits } from '../data/types';
import { kerrHole } from '../physics/kerr/field';
import { inverseMetricAt, metricAt } from '../physics/kerr/observers';
import { circularOrbitState, ergosphereRadius, horizonRadius } from '../physics/kerr/radii';
import { spinCircularOmega } from '../physics/nbody/spin';
import { tidalRadius } from '../physics/tidal/index';
import { AU, DEG, KM_PER_S, START_JD, YEAR, atDate, centreOfMass, defaultView, flyby, sceneOf, viewFrom } from '../scenarios/helpers';
import { buildSolarSystem } from '../scenarios/solar';
import { buildSwing } from '../ship/scenarios';
import { startOf } from '../sim/systems/merger/scenes';

/** A scene's name says it is a mission's, so a saved or shared copy is recognisable. */
const named = (title: string): string => `Mission: ${title}`;

/** No negative zero: a scene must come back from JSON as the same scene. */
const tidy = (v: Vec3): Vec3 => [v[0] + 0, v[1] + 0, v[2] + 0];

export const hole = (id: string, name: string, mass: number, spin = 0): BlackHoleBody =>
  ({ kind: 'blackhole', id, name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, spin], disk: null });

const probe = (id: string, name: string, pos: Vec3, vel: Vec3, piloted: boolean): ProbeBody =>
  ({ kind: 'probe', id, name, mass: 0, pos: tidy(pos), vel: tidy(vel), tau: 0, piloted });

/** The Sun's radius in sim lengths (IAU 2015 nominal value, contracts/units.ts). */
export const R_SUN = R_SUN_M / SIM_LENGTH_M;

/** A star like the Sun: one solar mass, its radius and temperature, the n = 3 polytrope its interior is closest to. */
export const sunLike = (pos: Vec3, vel: Vec3): StarBody =>
  ({ kind: 'star', id: 'star', name: 'Star like the Sun', mass: 1, pos: tidy(pos), vel: tidy(vel), radius: R_SUN, teff: T_EFF_SUN_K, polytrope: 3 });

// ----- Orbits -----

/** The hole of the orbit missions: a million suns, no spin, so its gravitational radius is about 1.5 million km. */
export const ORBIT_HOLE_MASS = 1e6;

/**
 * A probe launched sideways at `startM` gravitational radii from the hole, at `fraction` of the
 * speed of a circular orbit there (plan T02's exact circular speed): below 1 it falls inwards,
 * so the launch point is the farthest point of its orbit.
 */
export function buildLaunch(title: string, startM: number, fraction: number): Scene {
  const M = ORBIT_HOLE_MASS;
  const s = circularOrbitState(startM * M, kerrHole(M, 0), 1);
  const bodies: Body[] = [hole('hole', 'Black hole', M), probe('probe', 'Probe', s.pos, scale(s.vel, fraction), false)];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 2.6 * startM * M, polar: 25 * DEG }), defaultView(bodies, { orbitPaths: true, isco: true, horizon: true }));
}

/** Time of one circular orbit at `rM` gravitational radii of a hole of mass `M`, sim times (Kepler, exact for Schwarzschild in coordinate time). */
export const circularPeriod = (rM: number, M: number): number => 2 * Math.PI * Math.pow(rM, 1.5) * M;

// ----- A planet stolen -----

/** The planets the thief can choose from, and how far out it must get before the result is read. */
export const STEAL_PLANETS = ['jupiter', 'saturn', 'uranus', 'neptune'] as const;
export const THIEF_MASS = 10;
/** Years from the start to the thief's closest approach to the Sun. */
export const THIEF_ARRIVAL_YEARS = 15;

/**
 * The Sun and the four giant planets where they stood at the catalog's date, and a hole of ten
 * solar masses coming in on an open path in the plane of the planets. Its closest approach
 * falls where Neptune will be when the hole gets there, so the levers choose only how close to
 * the Sun it passes and how fast it comes.
 */
export function buildThief(title: string, closestAu: number, speedKmS: number): Scene {
  const all = buildSolarSystem().bodies;
  const keep = all.filter((b) => b.id === 'sun' || (STEAL_PLANETS as readonly string[]).includes(b.id));
  const sun = keep.find((b) => b.id === 'sun')!;
  const neptune = keep.find((b) => b.id === 'neptune')! as PlanetBody;
  const rel = sub(neptune.pos, sun.pos);
  const v = sub(neptune.vel, sun.vel);
  const r = Math.hypot(rel[0], rel[1]);
  // Neptune's angular speed about the Sun now, carried forward to the hole's arrival.
  const rate = (rel[0] * v[1] - rel[1] * v[0]) / (r * r);
  const arrival = THIEF_ARRIVAL_YEARS * YEAR;
  const meetAngle = Math.atan2(rel[1], rel[0]) + rate * arrival;
  const thief = flyby(hole('hole', 'Black hole', THIEF_MASS), sun, {
    periapsis: closestAu * AU,
    speedAtInfinity: speedKmS * KM_PER_S,
    timeToPeriapsis: arrival,
    argPeri: meetAngle,
  });
  const bodies: Body[] = [...keep, { ...thief, pos: tidy(thief.pos), vel: tidy(thief.vel) }];
  return sceneOf(named(title), bodies, 'sun', viewFrom({ target: 'sun', distance: 160 * AU, polar: 35 * DEG }), defaultView(bodies, { orbitPaths: true }));
}

// ----- The ship -----

/** The ship's pass by Sagittarius A* from the catalog (plan T19), as a mission. */
export function buildSwingMission(title: string): Scene {
  return { ...buildSwing(), name: named(title) };
}

/** Mass of the spinning giant of the clock mission (Sagittarius A*'s, plan T09) and the spin it is given. */
export const CLOCK_HOLE = { mass: 4.297e6, spin: 0.9 } as const;
/** The ship starts on a circular orbit this many gravitational radii out, going round with the spin. */
export const CLOCK_START_M = 20;

export function buildClockStart(title: string): Scene {
  const { mass, spin } = CLOCK_HOLE;
  const s = circularOrbitState(CLOCK_START_M * mass, kerrHole(mass, spin), 1);
  const bodies: Body[] = [hole('hole', 'Spinning black hole', mass, spin), probe('ship', 'Ship', s.pos, s.vel, true)];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 70 * mass, polar: 40 * DEG }), defaultView(bodies, { orbitPaths: true, horizon: true, isco: true, ergosphere: true }));
}

// ----- Tidal disruption -----

/** The hole the disruption missions throw a star at: a million suns, like many that are seen to tear stars apart. */
export const TDE_HOLE_MASS = 1e6;

/** Time to come in on a parabola from `r` to the closest point, sim times: t = sqrt(2 r^3 / (9 M)) far out (Kepler's equation for a parabola). */
const parabolaTime = (r: number, M: number): number => Math.sqrt((2 * r * r * r) / (9 * M));

/** Start distance of the thrown star: six tidal radii out, so the star is judged on its way in. */
export const START_TIDAL_RADII = 6;

/** A star like the Sun on a nearly parabolic path past the hole, with its closest approach at `periapsisM` gravitational radii. */
export function buildStarPass(title: string, periapsisM: number): Scene {
  const M = TDE_HOLE_MASS;
  const rt = tidalRadius(M, 1, R_SUN);
  const h = hole('hole', 'Black hole', M);
  // 30 km/s far away: a star of the galaxy's centre falling in from far, as good as a parabola.
  const star = flyby(sunLike([0, 0, 0], [0, 0, 0]), h, { periapsis: periapsisM * M, speedAtInfinity: 30 * KM_PER_S, timeToPeriapsis: parabolaTime(START_TIDAL_RADII * rt, M) });
  const bodies: Body[] = [h, sunLike(star.pos, star.vel)];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 4 * rt, polar: 20 * DEG }), defaultView(bodies, { orbitPaths: true, tidalRadius: true, horizon: true }));
}

/** Time of the pass, sim times, for the warp and the time limit. */
export const starPassTime = (): number => 2 * parabolaTime(START_TIDAL_RADII * tidalRadius(TDE_HOLE_MASS, 1, R_SUN), TDE_HOLE_MASS);

/** Where the falling star starts: six tidal radii out, or 40 gravitational radii if that is farther. */
export const fallStart = (M: number): number => Math.max(START_TIDAL_RADII * tidalRadius(M, 1, R_SUN), 40 * M);
/** Time to fall from rest at `r` into a point mass: (pi / 2) sqrt(r^3 / (2 M)) (the free-fall time). */
export const fallTime = (M: number): number => (Math.PI / 2) * Math.sqrt(Math.pow(fallStart(M), 3) / (2 * M));

/** A star like the Sun let go at rest from `fallStart` above a hole of mass `M`: it falls straight in. */
export function buildStarFall(title: string, M: number): Scene {
  const h = hole('hole', 'Black hole', M);
  const d = fallStart(M);
  const bodies: Body[] = [h, sunLike([d, 0, 0], [0, 0, 0])];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 2.2 * d, polar: 70 * DEG }), defaultView(bodies, { tidalRadius: true, horizon: true }));
}

// ----- Mergers -----

/** Total mass of every merging pair here, solar masses: GW150914's, near enough. */
export const PAIR_MASS = 60;
/** Orbits before the merger model takes over: one, so the merger comes soon. */
export const PAIR_ORBITS = 1;

/** The two masses for a mass ratio `q` (larger over smaller, at least 1) and the fixed total. */
export function pairMasses(q: number): readonly [number, number] {
  const ratio = Math.max(1, q);
  return [(PAIR_MASS * ratio) / (1 + ratio), PAIR_MASS / (1 + ratio)];
}

/**
 * Two holes `orbits` orbits (one unless a mission asks for more) before plan T24's model takes
 * them over (plan T25's `startOf`, read off a run of the simulation's own laws), centre of mass
 * at rest at the origin, orbiting about +z, the larger hole on the +x side.
 */
export function buildPair(title: string, q: number, chi1: Vec3, chi2: Vec3, orbits: number = PAIR_ORBITS): Scene {
  const [m1, m2] = pairMasses(q);
  const s = startOf(m1, m2, orbits);
  const m = m1 + m2;
  const bodies: Body[] = [
    { kind: 'blackhole', id: 'primary', name: 'Larger hole', mass: m1, pos: tidy(scale(s.pos, m2 / m)), vel: tidy(scale(s.vel, m2 / m)), chi: tidy(chi1), disk: null },
    { kind: 'blackhole', id: 'secondary', name: q > 1 ? 'Smaller hole' : 'Second hole', mass: m2, pos: tidy(scale(s.pos, -m1 / m)), vel: tidy(scale(s.vel, -m1 / m)), chi: tidy(chi2), disk: null },
  ];
  return sceneOf(named(title), bodies, 'primary', viewFrom({ target: 'primary', distance: 5 * s.separation, polar: 60 * DEG }), defaultView(bodies, { horizon: true }));
}

/**
 * Simulation time, in units of the pair's mass, from hand-over to the remnant event, with room to
 * spare. Measured with tests/missions' replay on 2026-12-04: an equal pair's remnant came about
 * 2,050 M after hand-over, an eight-to-one pair's about 5,280 M after.
 */
export const PAIR_PLAYBACK_M = 6000;

/** Simulation time from the start of a pair scene to the end of its ringing, about. */
export function pairTime(q: number, orbits: number = PAIR_ORBITS): number {
  const [m1, m2] = pairMasses(q);
  return startOf(m1, m2, orbits).timeToHandOver + PAIR_PLAYBACK_M * PAIR_MASS;
}

/** One kilometre per second in units of c. */
export const KM_S = 1e3 / C_M_S;

// ----- Rev 4: the scenes of the second set of missions -----

/** A star of the throw tool's table (plan T09's `STAR_TYPES`), as a body with this id and name. */
export function starOfType(type: string, id: string, name: string, pos: Vec3, vel: Vec3): StarBody {
  const t = STAR_TYPES.find((x) => x.id === type);
  if (!t) throw new Error(`no star type ${type}`);
  return { kind: 'star', id, name, mass: inSimUnits(t.mass), pos: tidy(pos), vel: tidy(vel), radius: inSimUnits(t.radius), teff: t.teff.value, polytrope: t.polytrope, type: t.id };
}

/** The two stars of "Two at once": a star like the Sun (n = 3) and a red dwarf (n = 1.5), from the table. */
export const TWO_STARS = [
  { id: 'star', type: 'g-dwarf', name: 'Star like the Sun', argPeri: 0, delay: 1 },
  { id: 'dwarf', type: 'm-dwarf', name: 'Red dwarf', argPeri: 140 * DEG, delay: 1.35 },
] as const;

/** Tidal radius of one of the two stars at the disruption hole, sim lengths. */
export function twoStarTidalRadius(index: 0 | 1): number {
  const s = starOfType(TWO_STARS[index].type, 'x', 'x', [0, 0, 0], [0, 0, 0]);
  return tidalRadius(TDE_HOLE_MASS, s.mass, s.radius);
}

/** Time from the start of "Two at once" to the second star's closest approach, sim times. */
export const twoStarsArrival = (): number => TWO_STARS[1].delay * parabolaTime(START_TIDAL_RADII * tidalRadius(TDE_HOLE_MASS, 1, R_SUN), TDE_HOLE_MASS);

/**
 * Two stars falling at the disruption missions' hole of a million suns from two directions, the
 * Sun-like one first and the red dwarf some hours later, each on a nearly parabolic path whose
 * closest approach is set in gravitational radii.
 */
export function buildTwoStars(title: string, periapsisM: readonly [number, number]): Scene {
  const M = TDE_HOLE_MASS;
  const h = hole('hole', 'Black hole', M);
  const first = parabolaTime(START_TIDAL_RADII * tidalRadius(M, 1, R_SUN), M);
  const stars = TWO_STARS.map((spec, i) => {
    const bare = starOfType(spec.type, spec.id, spec.name, [0, 0, 0], [0, 0, 0]);
    const s = flyby(bare, h, { periapsis: periapsisM[i]! * M, speedAtInfinity: 30 * KM_PER_S, timeToPeriapsis: spec.delay * first, argPeri: spec.argPeri, inclination: i === 0 ? 0 : 25 * DEG });
    return starOfType(spec.type, spec.id, spec.name, s.pos, s.vel);
  });
  const rt = tidalRadius(M, 1, R_SUN);
  const bodies: Body[] = [h, ...stars];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 4 * rt, polar: 25 * DEG }), defaultView(bodies, { orbitPaths: true, tidalRadius: true, horizon: true }));
}

/** The planets "Hold the planets" keeps (Pluto, a dwarf planet, is left out). */
export const HELD_PLANETS = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune'] as const;
/** The intruder of "Hold the planets": as plan T10's intruder scene, ten suns on a path tilted 30 degrees to the planets' plane. */
export const HOLD_INTRUDER = { mass: 10, inclination: 30 * DEG, node: 240 * DEG, argPeri: 60 * DEG } as const;
/** It starts this far from the Sun, or a year out if that is farther at its speed. */
export const HOLD_START_AU = 60;

/** Time from the start to the intruder's closest approach, sim times: the start distance at its speed far away, at least a year. */
export const holdArrival = (speedKmS: number): number => Math.max(YEAR, (HOLD_START_AU * AU) / (Math.max(1, speedKmS) * KM_PER_S));

/** The Sun and the eight planets at the catalog's date, and the intruder on its way in. */
export function buildHold(title: string, closestAu: number, speedKmS: number): Scene {
  const system = atDate(START_JD, HELD_PLANETS);
  const h = flyby(hole('hole', 'Black hole', HOLD_INTRUDER.mass), centreOfMass(system), {
    periapsis: closestAu * AU,
    speedAtInfinity: speedKmS * KM_PER_S,
    timeToPeriapsis: holdArrival(speedKmS),
    inclination: HOLD_INTRUDER.inclination,
    node: HOLD_INTRUDER.node,
    argPeri: HOLD_INTRUDER.argPeri,
  });
  const bodies: Body[] = [...system, { ...h, pos: tidy(h.pos), vel: tidy(h.vel) }];
  return sceneOf(named(title), bodies, 'sun', viewFrom({ target: 'sun', distance: 90 * AU, polar: 40 * DEG }), defaultView(bodies, { orbitPaths: true }));
}

/** The long fall starts at rest this many gravitational radii out, as plan T19's falls do. */
export const LONG_FALL_FROM_M = 10;

/** A ship at rest 10 M from a hole of `mass` suns with no spin, engines off. */
export function buildLongFall(title: string, mass: number): Scene {
  const bodies: Body[] = [hole('hole', 'Black hole', mass), probe('ship', 'Ship', [LONG_FALL_FROM_M * mass, 0, 0], [0, 0, 0], true)];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 30 * mass, polar: 70 * DEG }), defaultView(bodies, { horizon: true }));
}

/**
 * A pair like `buildPair` with any total mass (the bell and the chirp missions): `orbits` orbits
 * before hand-over, spins along the orbit's axis.
 */
export function buildPairOfMass(title: string, total: number, q: number, chi1: number, chi2: number, orbits: number = PAIR_ORBITS): Scene {
  const ratio = Math.max(1, q);
  const m1 = (total * ratio) / (1 + ratio);
  const m2 = total / (1 + ratio);
  const s = startOf(m1, m2, orbits);
  const bodies: Body[] = [
    { kind: 'blackhole', id: 'primary', name: 'Larger hole', mass: m1, pos: tidy(scale(s.pos, m2 / total)), vel: tidy(scale(s.vel, m2 / total)), chi: tidy([0, 0, chi1]), disk: null },
    { kind: 'blackhole', id: 'secondary', name: ratio > 1 ? 'Smaller hole' : 'Second hole', mass: m2, pos: tidy(scale(s.pos, -m1 / total)), vel: tidy(scale(s.vel, -m1 / total)), chi: tidy([0, 0, chi2]), disk: null },
  ];
  return sceneOf(named(title), bodies, 'primary', viewFrom({ target: 'primary', distance: 5 * s.separation, polar: 60 * DEG }), defaultView(bodies, { horizon: true }));
}

/** Simulation time from the start of a pair of this total mass to the end of its ringing, about (`pairTime` for any mass). */
export function pairTimeOfMass(total: number, q: number, orbits: number = PAIR_ORBITS): number {
  const ratio = Math.max(1, q);
  return startOf((total * ratio) / (1 + ratio), total / (1 + ratio), orbits).timeToHandOver + PAIR_PLAYBACK_M * total;
}

/** The wobbling pair: plan T25's precession scene's masses and start (30 and 20 suns, 20 M apart); the smaller hole does not spin. */
export const WOBBLE = { m1: 30, m2: 20, radii: 20 } as const;

/**
 * Two holes on a circle `WOBBLE.radii` total masses apart (plan T07's `spinCircularOmega`, as
 * T25's `buildPrecession`), orbiting about +z; the larger hole spins at `chi`, its axis tilted by
 * `tilt` radians from the orbit's axis towards +x.
 */
export function buildWobble(title: string, chi: number, tilt: number): Scene {
  const { m1, m2, radii } = WOBBLE;
  const m = m1 + m2;
  const r = radii * m;
  const s1: Vec3 = tidy([chi * Math.sin(tilt), 0, chi * Math.cos(tilt)]);
  const omega = spinCircularOmega(m1, m2, s1, [0, 0, 0], [0, 0, 1], r);
  const f1 = m2 / m;
  const f2 = -m1 / m;
  const bodies: Body[] = [
    { kind: 'blackhole', id: 'primary', name: 'Larger hole', mass: m1, pos: tidy([f1 * r, 0, 0]), vel: tidy([0, f1 * r * omega, 0]), chi: s1, disk: null },
    { kind: 'blackhole', id: 'secondary', name: 'Smaller hole', mass: m2, pos: tidy([f2 * r, 0, 0]), vel: tidy([0, f2 * r * omega, 0]), chi: [0, 0, 0], disk: null },
  ];
  return sceneOf(named(title), bodies, 'primary', viewFrom({ target: 'primary', distance: 12 * r, polar: 75 * DEG }), defaultView(bodies, { horizon: true, orbitPaths: true }));
}

/**
 * Time from the start of the wobbling pair to the end of its ringing, about: Peters' time to
 * merge from a circle (Peters 1964, eq 5.10: T = 5 r^4 / (256 m1 m2 M)) plus the merger's playback.
 */
export const wobbleTime = (): number => {
  const { m1, m2, radii } = WOBBLE;
  const m = m1 + m2;
  const r = radii * m;
  return (5 * r ** 4) / (256 * m1 * m2 * m) + PAIR_PLAYBACK_M * m;
};

/** The hole of the Penrose mission: ten suns spinning at 0.99, its spin along +z. */
export const PENROSE_HOLE = { mass: 10, spin: 0.99 } as const;
/** The rock's mass, suns: light enough to follow the hole's geodesics (below `LIGHT_RATIO` of it), heavy enough that the hole's change shows. */
export const PENROSE_ROCK_MASS = 0.005;

/**
 * The coordinate velocity, in the scene's (Kerr-Schild) axes, of a body at `x` moving at `speed`
 * (a fraction of light's) against the local observer of the time slice, in the direction `dir`
 * of the scene's axes (need not be a unit vector). With the slice's lapse alpha, shift beta and
 * spatial metric gamma (the 3 + 1 split, read off plan T02's metric and its inverse): the
 * observer moves at -beta, and the body at alpha speed e - beta, where e is `dir` made a unit
 * vector in gamma (Gourgoulhon 2007, arXiv:gr-qc/0703035, eq 4.47 and 5.9).
 */
export function sliceVelocity(x: Vec3, dir: Vec3, speed: number, massSolar: number, spin: number): Vec3 {
  const params = [{ mass: massSolar, chi: [0, 0, spin] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 }];
  const g = metricAt(x, params);
  const gi = inverseMetricAt(x, params);
  const alpha2 = -1 / gi[0]!;
  const alpha = Math.sqrt(Math.max(0, alpha2));
  const beta: Vec3 = [alpha2 * gi[1]!, alpha2 * gi[2]!, alpha2 * gi[3]!];
  let norm2 = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) norm2 += g[4 * (i + 1) + (j + 1)]! * dir[i]! * dir[j]!;
  const n = norm2 > 0 ? 1 / Math.sqrt(norm2) : 0;
  return [alpha * speed * dir[0] * n - beta[0], alpha * speed * dir[1] * n - beta[1], alpha * speed * dir[2] * n - beta[2]];
}

/** Where the rock starts, in units of the hole's mass: on the equator, between the horizon and the edge of the ergosphere (2 M there). */
export const PENROSE_RANGE_M = (): { readonly min: number; readonly max: number } => {
  const h = kerrHole(PENROSE_HOLE.mass, PENROSE_HOLE.spin);
  return { min: horizonRadius(h) / PENROSE_HOLE.mass, max: ergosphereRadius(h, 0) / PENROSE_HOLE.mass };
};

/**
 * The hole and a rock released on its equator at `radiusM` (Boyer-Lindquist radius in units of
 * the hole's mass; at x = sqrt(r^2 + a^2) in Kerr-Schild axes), moving round the hole at `speed`
 * against the local observer, with the spin (`sense` 1) or against it (-1).
 */
export function buildPenrose(title: string, radiusM: number, speed: number, sense: 1 | -1): Scene {
  const { mass, spin } = PENROSE_HOLE;
  const a = spin * mass;
  const r = radiusM * mass;
  const x: Vec3 = [Math.sqrt(r * r + a * a), 0, 0];
  const vel = sliceVelocity(x, [0, sense, 0], speed, mass, spin);
  const rock: PlanetBody = { kind: 'planet', id: 'fragment', name: 'Fragment', mass: PENROSE_ROCK_MASS, pos: tidy(x), vel: tidy(vel), radius: 1e3 / SIM_LENGTH_M };
  const bodies: Body[] = [hole('hole', 'Spinning black hole', mass, spin), rock];
  return sceneOf(named(title), bodies, 'hole', viewFrom({ target: 'hole', distance: 14 * mass, polar: 35 * DEG }), defaultView(bodies, { horizon: true, ergosphere: true, orbitPaths: true }));
}
