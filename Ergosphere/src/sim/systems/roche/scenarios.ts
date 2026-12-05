// The Roche scene (plan T34, backlog B11): a black hole of ten solar masses passes Jupiter close
// enough to tear it apart, and the planet becomes a stream of debris that wraps round the hole.
// The registry finds this file by its name.
//
// The one thing to know before changing anything: the numbers in the caption and the blurb are
// computed from the scene by tests/sim/systems/roche/scenarios.test.ts, which also runs the scene
// through the core and checks that Jupiter is torn at about the time the blurb says. The hole is
// not a real object: ten solar masses is a typical stellar black hole, chosen for what it shows.
import { cross, norm, scale, sub, type Vec3 } from '../../../contracts/math';
import { type ScenarioDef } from '../../../contracts/scenario';
import { type BlackHoleBody, type Body, type Scene } from '../../../contracts/scene';
import { tidalRadius } from '../../../physics/tidal/tidal';
import { AU, DAY, DEG, KM_PER_S, START_JD, atDate, defaultView, flyby, sceneOf, viewFrom } from '../../../scenarios/helpers';

/** The hole that tears Jupiter: its mass, its speed far from Jupiter, its closest approach as a share of Jupiter's tidal radius, and when. */
export const JUPITER_TEARING_HOLE = {
  mass: 10,
  speedKmPerS: 30,
  periapsisOfTidal: 0.7,
  daysToPass: 2,
  inclinationDeg: 30,
  nodeDeg: 40,
  argPeriDeg: 60,
} as const;

export const TEARING_HOLE_ID = 'jupiter-tearing-hole';

/**
 * Polish rev (2026-12-05, visitor QA): the opening view. It stood 1.5 AU from the hole looking at
 * it, so the debris showed as a small arc in one corner of the picture for the first days. It now
 * stands `distanceAu` away and looks `leadAu` ahead of the hole along the way Jupiter's matter
 * leaves it (`debrisHeading`), so the stream crosses the middle of the picture. Display choices.
 */
export const JUPITER_VIEW = { distanceAu: 1, leadAu: 0.25 } as const;

/**
 * The direction in which Jupiter leaves the hole after the pass, scene axes: the outgoing
 * asymptote of its two-body orbit about the hole, -(1/e) e^ + sqrt(1 - 1/e^2) (h^ x e^), with e
 * the eccentricity vector and h^ the orbit's normal. The unbound half of the debris goes this way.
 */
export function debrisHeading(hole: { pos: Vec3; vel: Vec3; mass: number }, planet: { pos: Vec3; vel: Vec3; mass: number }): Vec3 {
  const r = sub(planet.pos, hole.pos);
  const v = sub(planet.vel, hole.vel);
  const h = cross(r, v);
  const ev = sub(scale(cross(v, h), 1 / (hole.mass + planet.mass)), scale(r, 1 / norm(r)));
  const e = norm(ev);
  const eh = scale(ev, 1 / e);
  const side = cross(scale(h, 1 / norm(h)), eh);
  const k = Math.sqrt(Math.max(0, 1 - 1 / (e * e)));
  return [-eh[0] / e + k * side[0], -eh[1] / e + k * side[1], -eh[2] / e + k * side[2]];
}

/** Jupiter's tidal radius at the hole, sim lengths: its radius times the cube root of the mass ratio. */
export function jupiterTidalRadius(jupiter: { mass: number; radius: number }): number {
  return tidalRadius(JUPITER_TEARING_HOLE.mass, jupiter.mass, jupiter.radius);
}

export function buildJupiterTorn(): Scene {
  const system = atDate(START_JD);
  const jupiter = system.find((b) => b.id === 'jupiter')!;
  const radius = (jupiter as { radius: number }).radius;
  const bare: BlackHoleBody = { id: TEARING_HOLE_ID, kind: 'blackhole', name: 'Black hole', mass: JUPITER_TEARING_HOLE.mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
  const hole = flyby(bare, jupiter, {
    periapsis: JUPITER_TEARING_HOLE.periapsisOfTidal * jupiterTidalRadius({ mass: jupiter.mass, radius }),
    speedAtInfinity: JUPITER_TEARING_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: JUPITER_TEARING_HOLE.daysToPass * DAY,
    inclination: JUPITER_TEARING_HOLE.inclinationDeg * DEG,
    node: JUPITER_TEARING_HOLE.nodeDeg * DEG,
    argPeri: JUPITER_TEARING_HOLE.argPeriDeg * DEG,
  });
  const bodies: Body[] = [...system, hole];
  // Looked at from about the pole of the encounter's plane (inclination and node above), a little
  // tilted, and wide enough for the stream a few days on: the debris orbit the hole in that plane.
  // Polish rev (2026-12-05): nearer, and looking ahead of the hole along the stream.
  const view = viewFrom({ target: TEARING_HOLE_ID, distance: JUPITER_VIEW.distanceAu * AU, polar: (JUPITER_TEARING_HOLE.inclinationDeg + 10) * DEG, azimuth: (JUPITER_TEARING_HOLE.nodeDeg - 90) * DEG });
  const ahead = scale(debrisHeading(hole, jupiter), JUPITER_VIEW.leadAu * AU);
  // `+ 0` turns a negative zero into zero, so that a share link gives the scene back unchanged.
  const camera = { ...view, offset: [ahead[0] + 0, ahead[1] + 0, ahead[2] + 0] as Vec3 };
  return sceneOf('A black hole tears Jupiter apart', bodies, TEARING_HOLE_ID, camera, defaultView(bodies, { orbitPaths: false }));
}

export const scenarios: ScenarioDef[] = [
  {
    id: 'roche-jupiter',
    title: 'A black hole tears Jupiter apart',
    caption: 'A black hole of ten solar masses passes inside Jupiter\'s Roche limit and pulls the planet into a ring of debris.',
    blurb: 'The solar system as it is today, and a black hole of ten solar masses, about 60 km across, coming at Jupiter at 30 km/s. Its closest approach is about 1.1 million km from Jupiter\'s centre, two days after the start, about 12 seconds at this speed. Long before that it crosses Jupiter\'s Roche limit, about 3.8 million km out, where no fluid planet can keep its shape. At about 1.5 million km the hole\'s pull on Jupiter\'s near side beats the planet\'s own gravity by enough that the planet comes apart: Jupiter vanishes and its gas goes on as a cloud of debris. Watch the cloud stretch into a stream, half of it bound to the hole and falling back round it within a few days, the rest flung away. The debris are test particles: they feel the hole, the Sun and the planets, but not each other, and they neither heat nor glow. The hole is not a real object.',
    group: 'disruption',
    order: 170,
    needs: ['roche'],
    warp: 14400,
    build: buildJupiterTorn,
  },
];
