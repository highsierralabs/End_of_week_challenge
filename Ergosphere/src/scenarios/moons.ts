// The solar system with its larger moons (plan T10 Rev 5, backlog C4 and C5): the Moon, the four
// moons Galileo found round Jupiter, and Titan, Rhea, Iapetus and Dione round Saturn, where JPL's
// Horizons system puts them on the start date; and the same with a black hole as heavy as
// Jupiter passing through Jupiter's moons.
//
// The one thing to know before changing anything: the planet rows of the undisturbed scene place
// each planet's whole system, so a planet with moons is split into the planet and its moons about
// that same point with the same total mass (plan T09's `splitSystem`). Every other body is exactly
// as in the undisturbed scene, and the system's centres of mass move as they did there. The moon
// data hold for `START_JD` only, which the build checks.
import { add, type Vec3 } from '../contracts/math';
import { type BlackHoleBody, type Body, type PlanetBody, type Scene } from '../contracts/scene';
import { MOON_EPOCH_JD, moon, splitSystem, PLANETS_WITH_MOONS } from '../data/moons';
import { inSimUnits, type PlanetId } from '../data/types';
import { AU, DAY, DEG, KM_PER_S, START_JD, atDate, centreOfMass, defaultView, flyby, sceneOf, viewFrom } from './helpers';

if (MOON_EPOCH_JD !== START_JD) throw new Error('the moons\' states are for another date than the scenes\' start');

/**
 * The bodies of the undisturbed solar system on the start date, with the Earth, Jupiter and
 * Saturn each replaced by the planet alone and its moons. The order is the undisturbed scene's,
 * each planet followed by its moons.
 */
export function solarSystemWithMoons(): Body[] {
  const out: Body[] = [];
  for (const body of atDate(START_JD)) {
    if (!PLANETS_WITH_MOONS.includes(body.id as PlanetId) || body.kind !== 'planet') {
      out.push(body);
      continue;
    }
    for (const part of splitSystem(body.id as PlanetId)) {
      const pos: Vec3 = add(body.pos, [part.pos[0], part.pos[1], part.pos[2]]);
      const vel: Vec3 = add(body.vel, [part.vel[0], part.vel[1], part.vel[2]]);
      if (part.id === body.id) {
        out.push({ ...body, mass: part.mass, pos, vel });
        continue;
      }
      const m = moon(part.id);
      const satellite: PlanetBody = { id: m.id, kind: 'planet', name: m.name, mass: part.mass, pos, vel, radius: inSimUnits(m.meanRadius), color: m.color };
      out.push(satellite);
    }
  }
  return out;
}

/** The ids of Jupiter's moons in these scenes. */
export const GALILEAN: readonly string[] = ['io', 'europa', 'ganymede', 'callisto'];

/** The view these scenes start with: Jupiter and its moons from 35 degrees above the planets' plane. */
function jupiterCamera(distanceAu: number): ReturnType<typeof viewFrom> {
  return viewFrom({ target: 'jupiter', distance: distanceAu * AU, polar: 55 * DEG });
}

/** The solar system with its larger moons, looking at Jupiter's. */
export function buildSolarSystemMoons(): Scene {
  const bodies = solarSystemWithMoons();
  return sceneOf('The solar system with its larger moons', bodies, 'jupiter', jupiterCamera(0.045), defaultView(bodies));
}

/**
 * The hole that passes through Jupiter's moons: as heavy as Jupiter (a thousandth of the Sun's
 * mass, a round number near Jupiter's 0.000955), slow as such encounters go, passing the Jupiter
 * system's centre of mass between Europa's and Ganymede's orbits, tilted a little to them. Two
 * equal masses swing round each other, and each moon must choose: chosen to show that, not a real object.
 */
export const JUPITER_MOON_HOLE = {
  mass: 1e-3,
  /** Closest approach to the Jupiter system's centre of mass, au (Europa is at about 0.0045, Ganymede at 0.0072). */
  periapsisAu: 0.006,
  speedKmPerS: 6,
  daysToPass: 10,
  inclinationDeg: 10,
  nodeDeg: 30,
  argPeriDeg: 0,
} as const;

/** The solar system with its moons, and `JUPITER_MOON_HOLE` on its way into Jupiter's. */
export function buildJupiterMoonsHole(): Scene {
  const bodies = solarSystemWithMoons();
  const jupiterSystem = centreOfMass(bodies.filter((b) => b.id === 'jupiter' || GALILEAN.includes(b.id)));
  const hole: BlackHoleBody = flyby({ id: 'jupiter-moons-hole', kind: 'blackhole', name: 'Passing black hole', mass: JUPITER_MOON_HOLE.mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null }, jupiterSystem, {
    periapsis: JUPITER_MOON_HOLE.periapsisAu * AU,
    speedAtInfinity: JUPITER_MOON_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: JUPITER_MOON_HOLE.daysToPass * DAY,
    inclination: JUPITER_MOON_HOLE.inclinationDeg * DEG,
    node: JUPITER_MOON_HOLE.nodeDeg * DEG,
    argPeri: JUPITER_MOON_HOLE.argPeriDeg * DEG,
  });
  const all = [...bodies, hole];
  return sceneOf('Jupiter\'s moons with a black hole passing through', all, 'jupiter', jupiterCamera(0.08), defaultView(all));
}
