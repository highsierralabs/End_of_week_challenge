// The scenes of other planetary systems (plan T10 Rev 5, backlog C5): TRAPPIST-1, the hot
// Jupiter WASP-12 b and the circumbinary planet of Kepler-16, each as its paper's fit leaves it,
// and two of them with a black hole passing through.
//
// The one thing to know before changing anything: the papers give osculating Jacobi elements
// (TRAPPIST-1, Kepler-16), so each body is placed on its orbit about the centre of mass of
// everything placed before it, with the period the paper gives (the semi-major axis then follows
// from Kepler's third law with the masses in the scene, so the scene's periods are the paper's).
// The passing holes are chosen, not real: their masses and paths are the constants below, and the
// texts in scenarios.ts must say what the tests in tests/scenarios found them to do.
import { basisFromAxis, cross, dot, sub, type Vec3 } from '../contracts/math';
import { type BlackHoleBody, type Body, type PlanetBody, type Scene, type StarBody } from '../contracts/scene';
import { planetarySystem } from '../data/exoplanets';
import { inSimUnits, type PlanetarySystem, type SystemPlanet, type SystemStar } from '../data/types';
import { meanFromTrue } from '../physics/orbits';
import { AU, DAY, DEG, KM_PER_S, atRest, centreOfMass, defaultView, flyby, orbiting, sceneOf, viewFrom } from './helpers';

/** A star of a planetary system as a body of the scene, at rest at the origin. */
function starBody(s: SystemStar): StarBody {
  return { id: s.id, kind: 'star', name: s.name, mass: inSimUnits(s.mass), pos: [0, 0, 0], vel: [0, 0, 0], radius: inSimUnits(s.radius), teff: s.teff.value, polytrope: s.polytrope };
}

/** A planet of a planetary system as a body of the scene, at rest at the origin. */
function planetOf(p: SystemPlanet): PlanetBody {
  return { id: p.id, kind: 'planet', name: p.name, mass: inSimUnits(p.mass), pos: [0, 0, 0], vel: [0, 0, 0], radius: inSimUnits(p.radius), color: p.color };
}

/** A hole with no spin and no disk: in these scenes only its mass matters, and nothing feeds it. */
function bareHole(id: string, name: string, mass: number): BlackHoleBody {
  return { id, kind: 'blackhole', name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
}

/**
 * TRAPPIST-1 at the start of Agol et al.'s fit (late August 2015), seen from its centre of mass.
 * The orbits share the scene's x-y plane, as the fit's plane-parallel model has them, and the
 * Earth lies along +y: a planet is in front of the star (in transit) when it crosses +y.
 *
 * Each planet's phase comes from its transit time t0 near the epoch: at mid-transit the planet's
 * argument of latitude is 90 degrees (it is between the star and us), so its true anomaly there
 * is 90 degrees less the argument of periastron w = atan2(e sin w, e cos w); the mean anomaly at
 * the epoch is that one's plus the mean motion times (epoch - t0). Measuring w from the node on
 * the sky (+x here) is the usual convention for transiting planets; it was not checked in the
 * paper, and with eccentricities below 0.01 it moves a planet by less than a degree.
 */
export function trappistBodies(): Body[] {
  const sys = planetarySystem('trappist-1');
  const bodies: Body[] = [starBody(sys.stars[0]!)];
  for (const p of sys.planets) {
    const period = inSimUnits(p.period);
    const ec = p.eCosW?.value ?? 0;
    const es = p.eSinW?.value ?? 0;
    const e = Math.hypot(ec, es);
    const w = Math.atan2(es, ec);
    const t0 = p.transitTime?.value ?? sys.epochBjd;
    const meanAtTransit = meanFromTrue(Math.PI / 2 - w, e);
    const meanAnomaly = meanAtTransit + ((2 * Math.PI) / period) * (sys.epochBjd - t0) * DAY;
    bodies.push(orbiting(planetOf(p), centreOfMass(bodies), { period, e, argPeri: w, meanAnomaly }));
  }
  return atRest(bodies);
}

/** The scene's camera for a system: looking at a star from `distanceAu`, 35 degrees above the orbits' plane, from the Earth's side (+y). */
function systemCamera(target: string, distanceAu: number): ReturnType<typeof viewFrom> {
  return viewFrom({ target, distance: distanceAu * AU, polar: 55 * DEG, azimuth: Math.PI / 2 });
}

function systemScene(name: string, bodies: readonly Body[], target: string, distanceAu: number): Scene {
  return sceneOf(name, bodies, target, systemCamera(target, distanceAu), defaultView(bodies));
}

/** TRAPPIST-1 and its seven planets, undisturbed. */
export function buildTrappist(): Scene {
  return systemScene('TRAPPIST-1', trappistBodies(), 'trappist-1', 0.16);
}

/**
 * The hole that passes TRAPPIST-1: an ordinary stellar black hole of ten solar masses (about 110
 * times the star's mass), on an open path that passes the system's centre of mass at 0.3 au, in
 * the planets' plane and going round the way they do. Chosen so that the pass takes about as long
 * as the outer planets' years: the inner planets ride it out and the outer ones are at risk.
 */
export const TRAPPIST_HOLE = {
  mass: 10,
  /** Closest approach to the system's centre of mass, au. */
  periapsisAu: 0.3,
  /** Speed far away, km/s: a typical speed between neighbouring stars. */
  speedKmPerS: 30,
  /** Days from the start to the closest approach. */
  daysToPass: 12,
  /** Tilt of its path to the planets' plane, degrees, and where in that plane it passes. */
  inclinationDeg: 0,
  argPeriDeg: 300,
} as const;

/** TRAPPIST-1 with `TRAPPIST_HOLE` on its way in. */
export function buildTrappistHole(): Scene {
  const system = trappistBodies();
  const hole = flyby(bareHole('trappist-1-hole', 'Passing black hole', TRAPPIST_HOLE.mass), centreOfMass(system), {
    periapsis: TRAPPIST_HOLE.periapsisAu * AU,
    speedAtInfinity: TRAPPIST_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: TRAPPIST_HOLE.daysToPass * DAY,
    inclination: TRAPPIST_HOLE.inclinationDeg * DEG,
    argPeri: TRAPPIST_HOLE.argPeriDeg * DEG,
  });
  return systemScene('TRAPPIST-1 with a black hole passing through', [...system, hole], 'trappist-1', 1.6);
}

/**
 * WASP-12 and its planet at the transit time T0 of Collins et al. (September 2012): the planet
 * between the star and us (+y), on the circle the fit assumes, with the period it measures.
 */
export function wasp12Bodies(): Body[] {
  const sys = planetarySystem('wasp-12');
  const star = starBody(sys.stars[0]!);
  const p = sys.planets[0]!;
  const planet = orbiting(planetOf(p), star, { period: inSimUnits(p.period), e: 0, argPeri: Math.PI / 2, meanAnomaly: 0 });
  return atRest<Body>([star, planet]);
}

export function buildWasp12(): Scene {
  return systemScene('WASP-12 b, a hot Jupiter', wasp12Bodies(), 'wasp-12', 0.11);
}

/**
 * Kepler-16 at the epoch of Doyle et al.'s fit (January 2010). The elements are on the sky with
 * the stars' node at zero; mean anomaly = mean longitude - node - argument of periapse. The stars'
 * orbit is B about A; the planet's is about the centre of mass of the two (Jacobi). After placing,
 * the whole system is turned so that the stars' orbit lies in the scene's x-y plane, going round
 * anticlockwise seen from +z; the planet's orbit keeps its tilt of about 0.3 degrees to it.
 */
export function kepler16Bodies(): Body[] {
  const sys: PlanetarySystem = planetarySystem('kepler-16');
  const o = sys.starOrbit!;
  const a = starBody(sys.stars[0]!);
  const meanOf = (lambda: number, node: number, argp: number): number => (lambda - node - argp) * DEG;
  const b = orbiting(starBody(sys.stars[1]!), a, {
    period: inSimUnits(o.period),
    e: o.eccentricity.value,
    inclination: o.inclination.value * DEG,
    node: o.node.value * DEG,
    argPeri: o.argPeri.value * DEG,
    meanAnomaly: meanOf(o.meanLongitude.value, o.node.value, o.argPeri.value),
  });
  const p = sys.planets[0]!;
  const planet = orbiting(planetOf(p), centreOfMass([a, b]), {
    period: inSimUnits(p.period),
    e: p.eccentricity!.value,
    inclination: p.inclination!.value * DEG,
    node: p.node!.value * DEG,
    argPeri: p.argPeri!.value * DEG,
    meanAnomaly: meanOf(p.meanLongitude!.value, p.node!.value, p.argPeri!.value),
  });
  const placed = atRest<Body>([a, b, planet]);
  // Turn the system so the stars' orbital angular momentum is +z.
  const axis = cross(sub(placed[1]!.pos, placed[0]!.pos), sub(placed[1]!.vel, placed[0]!.vel));
  const [ex, ey, ez] = basisFromAxis(axis);
  const turn = (v: Vec3): Vec3 => [dot(v, ex), dot(v, ey), dot(v, ez)];
  return placed.map((x) => ({ ...x, pos: turn(x.pos), vel: turn(x.vel) }));
}

export function buildKepler16(): Scene {
  return systemScene('Kepler-16, a planet with two suns', kepler16Bodies(), 'kepler-16a', 2.2);
}

/**
 * The hole that passes Kepler-16: five solar masses (about five and a half times the two stars
 * together), passing their centre of mass at 1.5 au, a little over twice the planet's distance, in
 * the orbits' plane. Chosen so the planet is pulled harder by the hole than by its suns near the
 * closest approach while the two stars, five times closer together, hold on to each other.
 */
export const KEPLER16_HOLE = {
  mass: 5,
  periapsisAu: 1.5,
  speedKmPerS: 20,
  daysToPass: 150,
  inclinationDeg: 0,
  argPeriDeg: 0,
} as const;

/** Kepler-16 with `KEPLER16_HOLE` on its way in. */
export function buildKepler16Hole(): Scene {
  const system = kepler16Bodies();
  const hole = flyby(bareHole('kepler-16-hole', 'Passing black hole', KEPLER16_HOLE.mass), centreOfMass(system), {
    periapsis: KEPLER16_HOLE.periapsisAu * AU,
    speedAtInfinity: KEPLER16_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: KEPLER16_HOLE.daysToPass * DAY,
    inclination: KEPLER16_HOLE.inclinationDeg * DEG,
    argPeri: KEPLER16_HOLE.argPeriDeg * DEG,
  });
  return systemScene('Kepler-16 with a black hole passing through', [...system, hole], 'kepler-16a', 6);
}
