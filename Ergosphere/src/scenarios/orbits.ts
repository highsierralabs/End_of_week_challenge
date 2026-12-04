// The two scenes of the 'orbits' group (plan T10): the stars that swing round Sagittarius A*,
// from plan T09's table of their measured orbits, and a white dwarf on a tight, tilted,
// eccentric orbit round a spinning hole, where relativity turns the ellipse into a rosette.
//
// The one thing to know before changing anything: in the scene of the S stars the x-y plane is
// the plane of the sky and +z points away from us, with +x east and +y north. Orbit tables for
// the sky use north, east and "away" in that order, which is a left-handed set, so the result
// of the orbit formulas has its first two components swapped before it becomes a scene
// position. Drop the swap and the picture is the sky in a mirror.
import { type Vec3 } from '../contracts/math';
import { type Body, type Scene, type StarBody } from '../contracts/scene';
import { PARSEC_M, SIM_LENGTH_M } from '../contracts/units';
import { KNOWN_HOLES } from '../data/blackholes';
import { S_STARS, sStarOrbit } from '../data/sstars';
import { STAR_TYPES } from '../data/stars';
import { inSimUnits, type SStar, type StarType } from '../data/types';
import { AU, DEG, START_JD, YEAR, atRest, decimalYear, defaultView, inHoleCoordinates, orbiting, sceneOf, viewFrom } from './helpers';

function starType(id: string): StarType {
  const t = STAR_TYPES.find((x) => x.id === id);
  if (!t) throw new Error(`unknown star type "${id}"`);
  return t;
}

/** A star of one of plan T09's types, at rest at the origin, to be placed. */
function starOfType(type: StarType, id: string, name: string): StarBody {
  return { id, kind: 'star', name, mass: inSimUnits(type.mass), pos: [0, 0, 0], vel: [0, 0, 0], radius: inSimUnits(type.radius), teff: type.teff.value, polytrope: type.polytrope, type: type.id };
}

/**
 * The star type every S star is drawn as. Their own masses, sizes and temperatures are not in
 * the data of this build, so one of plan T09's star types stands in for all of them: a choice
 * made here, not a measurement. It changes nothing that can be seen in the motion: the hole is
 * about a million times heavier than any such star.
 */
export const S_STAR_STAND_IN = 'b-dwarf';

/** Sky components (north, east, away) to scene components (east, north, away): see the head of this file. */
const fromSky = (v: Vec3): Vec3 => [v[1], v[0], v[2]];

/** Sagittarius A* as plan T09 gives it, and its distance in parsecs. */
function sgrA(): { readonly mass: number; readonly distancePc: number; readonly id: string; readonly name: string } {
  const h = KNOWN_HOLES.find((x) => x.id === 'sgr-a-star');
  if (!h) throw new Error('Sagittarius A* is missing from the table of known holes');
  return { mass: inSimUnits(h.mass), distancePc: (inSimUnits(h.distance) * SIM_LENGTH_M) / PARSEC_M, id: h.id, name: h.name };
}

/**
 * One S star where its orbit puts it at a date (a decimal year), relative to a hole at rest at
 * the origin. The mean anomaly is the time since the tabulated closest approach over the
 * period, and the period is Kepler's for the hole's mass (plan T09's `sStarOrbit`).
 *
 * The star moves on the hole's geodesics, so the place the elements give is then rewritten in
 * the hole's own coordinates (`inHoleCoordinates`): about 0.04 au further out, which keeps the
 * orbit the one the table describes and not one that runs a day and a half fast each turn.
 * That rewriting depends only on the direction to the hole, so it does not care that the two
 * sky axes are swapped afterwards.
 */
export function sStarBody(s: SStar, holeMass: number, distancePc: number, year: number): StarBody {
  const orbit = sStarOrbit(s, holeMass, distancePc);
  const turns = ((year - s.tPeri.value) * YEAR) / orbit.period;
  const centre = { mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0] } as const;
  const elliptic = orbiting(starOfType(starType(S_STAR_STAND_IN), s.id, s.name), centre, {
    a: orbit.semiMajorAxis,
    e: s.eccentricity.value,
    inclination: s.inclination.value * DEG,
    node: s.node.value * DEG,
    argPeri: s.argPeri.value * DEG,
    meanAnomaly: 2 * Math.PI * (turns - Math.floor(turns)),
  });
  const onSky = inHoleCoordinates(elliptic, centre);
  return { ...onSky, pos: fromSky(onSky.pos), vel: fromSky(onSky.vel) };
}

/** Sagittarius A* and the eight stars of plan T09's table as they stand on the start date, seen from our side. */
export function buildSStars(): Scene {
  const hole = sgrA();
  const year = decimalYear(START_JD);
  const bodies = atRest<Body>([
    // No spin in this scene. The hole's spin is not measured, and since the stars move on its
    // geodesics a made-up spin would be felt: the 0.5 of the hole's own scene, set along our
    // line of sight, changes the turning of S2's orbit by about half a percent (measured in
    // tests/scenarios). With none, the turning is the part that was measured on the sky.
    // No disk is drawn either: it would be far smaller than a pixel.
    { id: hole.id, kind: 'blackhole', name: hole.name, mass: hole.mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null },
    ...S_STARS.map((s) => sStarBody(s, hole.mass, hole.distancePc, year)),
  ]);
  // From our side of the sky (-z), looking away from us: north is up and east is to the left, as on a star chart.
  const camera = viewFrom({ target: hole.id, distance: 10_000 * AU, polar: Math.PI });
  return sceneOf('The S stars around Sagittarius A*', bodies, hole.id, camera, defaultView(bodies));
}

/** The close orbit's hole: a round million solar masses, spinning fast. Not a real object. */
export const CLOSE_ORBIT = {
  holeMass: 1e6,
  spin: 0.9,
  /** Closest and farthest points the orbit is designed for, in gravitational radii, were the hole not spinning. */
  periapsisM: 10,
  apoapsisM: 40,
  /** Tilt of the orbit to the hole's equator, degrees. */
  tiltDeg: 30,
} as const;

/**
 * The speed, as a fraction of light speed, at the closest point of the orbit round a hole
 * without spin that turns at `rp` and `ra` (in units of the hole's mass).
 *
 * A body's radial motion round such a hole obeys (dr/dtau)^2 = E^2 - (1 - 2/r)(1 + L^2/r^2),
 * with E its energy and L its angular momentum per unit mass (the textbook effective
 * potential; written from memory of Misner, Thorne and Wheeler 1973, section 25.5, which was
 * not re-read for this build). Both turning points make the right side zero: two equations,
 * linear in E^2 and L^2, solved below. The speed a far-away clock sees at a turning point is
 * then r dphi/dt = L (1 - 2/r) / (E r). tests/scenarios checks the result against the geodesic
 * law of plan T07: the orbit it gives does turn at `rp` and `ra`.
 */
export function periapsisSpeed(rp: number, ra: number): number {
  const fp = 1 - 2 / rp;
  const fa = 1 - 2 / ra;
  const l2 = (fa - fp) / (fp / (rp * rp) - fa / (ra * ra));
  const e2 = fp * (1 + l2 / (rp * rp));
  // A bound orbit has less energy than a body at rest far away (E < 1), and it must be able to
  // move between its turning points: the right side above is positive half way.
  const mid = 0.5 * (rp + ra);
  const between = e2 - (1 - 2 / mid) * (1 + l2 / (mid * mid));
  if (!(rp > 2) || !(ra > rp) || !(l2 > 0) || !(e2 > 0) || !(e2 < 1) || !(between > 0)) throw new Error('periapsisSpeed: no bound orbit turns at these radii');
  return (Math.sqrt(l2) * fp) / (Math.sqrt(e2) * rp);
}

/**
 * A white dwarf at the closest point of a tilted, eccentric orbit round a fast-spinning hole of
 * a million solar masses. It starts on the hole's equator moving at right angles to the line
 * to the hole, so that point is a turning point of the orbit whatever the spin does afterwards.
 */
export function buildCloseOrbit(): Scene {
  const { holeMass, spin, periapsisM, apoapsisM, tiltDeg } = CLOSE_ORBIT;
  const a = spin * holeMass;
  const rp = periapsisM * holeMass;
  // On the equator the circle of Kerr-Schild radius r lies at the distance sqrt(r^2 + a^2) from the axis (src/physics/orbits/hole.ts).
  const x = Math.hypot(rp, a);
  const v = periapsisSpeed(periapsisM, apoapsisM);
  const tilt = tiltDeg * DEG;
  const dwarf: StarBody = { ...starOfType(starType('white-dwarf'), 'dwarf', 'White dwarf'), pos: [x, 0, 0], vel: [0, v * Math.cos(tilt), v * Math.sin(tilt)] };
  const bodies: Body[] = [
    { id: 'hole', kind: 'blackhole', name: 'Spinning black hole', mass: holeMass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, spin], disk: null },
    dwarf,
  ];
  const camera = viewFrom({ target: 'hole', distance: 150 * holeMass, polar: 60 * DEG });
  // The drawn orbit paths are Kepler ellipses, which are no forecast this close to a hole: off. The trail shows the true path.
  return sceneOf('A precessing orbit close in', bodies, 'hole', camera, defaultView(bodies, { orbitPaths: false, spinAxis: true, isco: true }));
}
