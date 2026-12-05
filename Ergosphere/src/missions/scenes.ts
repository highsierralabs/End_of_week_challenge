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
import { kerrHole } from '../physics/kerr/field';
import { circularOrbitState } from '../physics/kerr/radii';
import { tidalRadius } from '../physics/tidal/index';
import { AU, DEG, KM_PER_S, YEAR, defaultView, flyby, sceneOf, viewFrom } from '../scenarios/helpers';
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
 * Two holes one orbit before plan T24's model takes them over (plan T25's `startOf`, read off a
 * run of the simulation's own laws), centre of mass at rest at the origin, orbiting about +z.
 */
export function buildPair(title: string, q: number, chi1: Vec3, chi2: Vec3): Scene {
  const [m1, m2] = pairMasses(q);
  const s = startOf(m1, m2, PAIR_ORBITS);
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
export function pairTime(q: number): number {
  const [m1, m2] = pairMasses(q);
  return startOf(m1, m2, PAIR_ORBITS).timeToHandOver + PAIR_PLAYBACK_M * PAIR_MASS;
}

/**
 * The direction in the orbit's plane that the line between the holes will point along when the
 * model takes over, as plan T25's superkick scene finds it: the pair starts along +x and turns
 * about +z through the counted orbits. Spins along this line give the largest kick (plan T24's
 * recoil fit measures its phase from it).
 */
export function handOverLine(q: number): Vec3 {
  const [m1, m2] = pairMasses(q);
  const s = startOf(m1, m2, PAIR_ORBITS);
  const angle = 2 * Math.PI * (s.orbits - Math.floor(s.orbits));
  return [Math.cos(angle), Math.sin(angle), 0];
}

/** One kilometre per second in units of c. */
export const KM_S = 1e3 / C_M_S;
