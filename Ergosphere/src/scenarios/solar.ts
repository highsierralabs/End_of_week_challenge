// The scenes of the 'solar-system' group (plan T10): the Sun and its planets on a fixed date,
// and four ways to put a black hole among them.
//
// The one thing to know before changing anything: every scene here starts from the same call,
// `atDate(START_JD)`, and changes one thing. The undisturbed scene is the baseline the others
// are compared with, by a visitor and by tests/scenarios, so a body that is not meant to change
// must keep its id, its mass, its position and its velocity relative to the Sun. The masses
// and sizes of the holes added are round numbers chosen for what they show; none is a real
// object, and the texts in scenarios.ts say so.
import { type BlackHoleBody, type Body, type Scene } from '../contracts/scene';
import { type PlanetId } from '../data/types';
import { elementsFromState, stateAbout } from '../physics/orbits';
import { AU, DEG, KM_PER_S, START_JD, YEAR, atDate, atRest, centreOfMass, defaultView, flyby, inHoleCoordinates, orbiting, planetBody, sceneOf, sunBody, viewFrom } from './helpers';

/** A hole with no spin and no disk: in these scenes only its mass matters, and nothing feeds it. */
function bareHole(id: string, name: string, mass: number): BlackHoleBody {
  return { id, kind: 'blackhole', name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
}

/** The view all these scenes start with: the Sun in the middle, seen from 35 degrees above the planets' plane. */
function solarCamera(distanceAu: number): ReturnType<typeof viewFrom> {
  return viewFrom({ target: 'sun', distance: distanceAu * AU, polar: 55 * DEG });
}

function solarScene(name: string, bodies: readonly Body[], distanceAu: number): Scene {
  return sceneOf(name, bodies, 'sun', solarCamera(distanceAu), defaultView(bodies));
}

/** The Sun and the nine planets of plan T09's table on the start date. The baseline. */
export function buildSolarSystem(): Scene {
  return solarScene('The solar system', atDate(START_JD), 100);
}

/**
 * The same, with the Sun replaced by a black hole of exactly its mass, where the Sun was and
 * moving as it moved. The body keeps the id 'sun', so the two scenes can be compared body by
 * body. Nothing else differs, and so nothing else moves differently: that is the lesson.
 *
 * One thing must be rewritten for that to be true. Round a hole the planets move by the
 * geodesic law, which reads positions in the hole's own coordinates; round the Sun they move by
 * the post-Newtonian law, which reads the coordinates the planet table is in. So each planet's
 * place and motion relative to the hole go through `inHoleCoordinates`: the same orbit, written
 * in the other set of numbers, about 1.5 km further out. Without it the two scenes are two
 * slightly different solar systems (Mercury 3.4e-5 of its orbit apart after ten years).
 */
export function buildSunAsHole(): Scene {
  const system = atDate(START_JD);
  const sun = system[0]!;
  const hole: BlackHoleBody = { ...bareHole('sun', 'Black hole of one solar mass', sun.mass), pos: sun.pos, vel: sun.vel };
  const bodies = system.map((b): Body => (b.id === 'sun' ? hole : inHoleCoordinates(b, hole)));
  return solarScene('The Sun becomes a black hole', bodies, 100);
}

/** The intruder: a hole of ten solar masses on an open path through the planets. Plan T10 names the mass, the speed and the limit on the distance. */
export const INTRUDER = {
  mass: 10,
  /** Speed far from the Sun, km/s. */
  speedKmPerS: 30,
  /** Closest approach to the solar system's centre of mass, au: inside Saturn's orbit (about 9.5 au). */
  periapsisAu: 8,
  /** Years from the start of the scene to the closest approach. */
  yearsToPass: 6,
  /** Tilt of its path to the planets' plane, and the two angles that turn the path within and about that plane, degrees. */
  inclinationDeg: 30,
  nodeDeg: 240,
  argPeriDeg: 60,
} as const;

/**
 * The solar system, at rest about its own centre of mass, and the intruder still on its way in.
 * The path is the hyperbola of the intruder and the whole solar system taken as one mass;
 * what the planets do to it, and it to them, is then the simulation's business.
 */
export function buildIntruder(): Scene {
  const system = atDate(START_JD);
  const hole = flyby(bareHole('intruder', 'Intruding black hole', INTRUDER.mass), centreOfMass(system), {
    periapsis: INTRUDER.periapsisAu * AU,
    speedAtInfinity: INTRUDER.speedKmPerS * KM_PER_S,
    timeToPeriapsis: INTRUDER.yearsToPass * YEAR,
    inclination: INTRUDER.inclinationDeg * DEG,
    node: INTRUDER.nodeDeg * DEG,
    argPeri: INTRUDER.argPeriDeg * DEG,
  });
  return solarScene('An intruder in the solar system', [...system, hole], 120);
}

/** The hole that takes Jupiter's place: as heavy as the Sun, so the solar system becomes a double star. */
export const JUPITER_HOLE = { mass: 1 } as const;

/**
 * Jupiter replaced by a hole a thousand times heavier, on Jupiter's orbit: the same ellipse
 * round the Sun, with the speed that ellipse needs now that the pair is twice as heavy (plan
 * T07's `stateAbout`). Left at Jupiter's own speed the hole would be too slow for its orbit and
 * fall to a third of the distance. The other planets start where and as they were, relative to
 * the Sun. The body keeps the id 'jupiter'.
 */
export function buildJupiterAsHole(): Scene {
  const sun = sunBody();
  const ids: readonly PlanetId[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];
  const bodies = ids.map((id): Body => {
    const planet = planetBody(id, START_JD);
    if (id !== 'jupiter') return planet;
    const orbit = elementsFromState(planet.pos, planet.vel, sun.mass + planet.mass);
    const hole = bareHole('jupiter', 'Black hole in Jupiter\'s place', JUPITER_HOLE.mass);
    return { ...hole, ...stateAbout(sun, hole.mass, orbit) };
  });
  return solarScene('A black hole in Jupiter\'s place', atRest<Body>([sun, ...bodies]), 100);
}

/** The hole in the Kuiper belt: a slow, distant perturber. A tenth of a solar mass on a tilted, slightly oval orbit beyond Pluto's. */
export const KUIPER_HOLE = {
  mass: 0.1,
  semiMajorAxisAu: 60,
  eccentricity: 0.2,
  inclinationDeg: 20,
} as const;

/** The planets kept in the Kuiper-belt scene. The four inner ones are left out so that centuries can pass in seconds: they would set the size of every step. */
export const OUTER_PLANETS: readonly PlanetId[] = ['jupiter', 'saturn', 'uranus', 'neptune', 'pluto'];

/** The Sun, the outer planets and a hole on a wide orbit round them all, starting at its farthest point. */
export function buildKuiperHole(): Scene {
  const system = atDate(START_JD, OUTER_PLANETS);
  const hole = orbiting(bareHole('kuiper-hole', 'Black hole in the Kuiper belt', KUIPER_HOLE.mass), centreOfMass(system), {
    a: KUIPER_HOLE.semiMajorAxisAu * AU,
    e: KUIPER_HOLE.eccentricity,
    inclination: KUIPER_HOLE.inclinationDeg * DEG,
    meanAnomaly: Math.PI,
  });
  return solarScene('A black hole in the Kuiper belt', atRest<Body>([...system, hole]), 200);
}
