// The swarm scenes (plan T33): a hole through the asteroid belt, a hole raking the Kuiper belt,
// a small hole skimming Saturn's rings, and the stars round Omega Centauri's hole. The registry
// finds this file by its name. Each scene carries its swarm's marker body (specs.ts), which is
// how the swarm layer knows to lay the particles out.
//
// The one thing to know before changing anything: the scene contract has no place for a swarm
// yet, so the marker ids below must stay equal to the specs' (tests/swarm/scenarios.test.ts).
// Every number in a caption or blurb is checked there against the scene itself. The holes are
// round numbers chosen for what they show; none is a real object except Omega Centauri's, whose
// mass is from Haberle et al. (2024).
import { type ScenarioDef } from '../contracts/scenario';
import { type BlackHoleBody, type Body, type Scene } from '../contracts/scene';
import { AU, DAY, DEG, KM_PER_S, START_JD, YEAR, atDate, centreOfMass, defaultView, flyby, sceneOf, viewFrom } from '../scenarios/helpers';
import { OUTER_PLANETS } from '../scenarios/solar';
import { eclipticFromEquatorial } from './sample';
import { KM_SIM, MPC_SIM, OMEGA_CEN_HOLE_MASS, RING_C } from './specs';

function bareHole(id: string, name: string, mass: number): BlackHoleBody {
  return { id, kind: 'blackhole', name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
}

/** The hole through the asteroid belt: a solar mass at 100 km/s, crossing the planets' plane 2.7 au from the Sun, a year after the start. */
export const BELT_HOLE = { mass: 1, speedKmPerS: 100, periapsisAu: 2.7, yearsToPass: 1, inclinationDeg: 60, nodeDeg: 200 } as const;

export function buildBeltHole(): Scene {
  const system = atDate(START_JD);
  const hole = flyby(bareHole('belt-hole', 'Black hole crossing the belt', BELT_HOLE.mass), centreOfMass(system), {
    periapsis: BELT_HOLE.periapsisAu * AU,
    speedAtInfinity: BELT_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: BELT_HOLE.yearsToPass * YEAR,
    inclination: BELT_HOLE.inclinationDeg * DEG,
    node: BELT_HOLE.nodeDeg * DEG,
    // The closest point on the node: the path pierces the planets' plane there, in the belt.
    argPeri: 0,
  });
  const bodies: Body[] = [...system, hole];
  return sceneOf('A hole through the asteroid belt', bodies, 'sun', viewFrom({ target: 'sun', distance: 9 * AU, polar: 50 * DEG }), defaultView(bodies));
}

/** The hole that rakes the Kuiper belt: a solar mass at 20 km/s, crossing the planets' plane 44 au out, 60 years after the start. */
export const RAKE_HOLE = { mass: 1, speedKmPerS: 20, periapsisAu: 44, yearsToPass: 60, inclinationDeg: 25, nodeDeg: 120 } as const;

export function buildKuiperRake(): Scene {
  const system = atDate(START_JD, OUTER_PLANETS);
  const hole = flyby(bareHole('kuiper-rake-hole', 'Black hole raking the Kuiper belt', RAKE_HOLE.mass), centreOfMass(system), {
    periapsis: RAKE_HOLE.periapsisAu * AU,
    speedAtInfinity: RAKE_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: RAKE_HOLE.yearsToPass * YEAR,
    inclination: RAKE_HOLE.inclinationDeg * DEG,
    node: RAKE_HOLE.nodeDeg * DEG,
    argPeri: 0,
  });
  const bodies: Body[] = [...system, hole];
  return sceneOf('A hole rakes the Kuiper belt', bodies, 'sun', viewFrom({ target: 'sun', distance: 120 * AU, polar: 50 * DEG }), defaultView(bodies));
}

/** The hole that skims Saturn: half Saturn's mass, 350,000 km from Saturn's centre at its closest, 4 days after the start. */
export const RING_HOLE = { mass: 1.4e-4, speedKmPerS: 6, periapsisKm: 3.5e5, daysToPass: 4, inclinationDeg: 50, nodeDeg: 30, argPeriDeg: 40 } as const;

export function buildRingHole(): Scene {
  const system = atDate(START_JD);
  const saturn = system.find((b) => b.id === 'saturn')!;
  const hole = flyby(bareHole('ring-hole', 'Black hole skimming the rings', RING_HOLE.mass), saturn, {
    periapsis: RING_HOLE.periapsisKm * KM_SIM,
    speedAtInfinity: RING_HOLE.speedKmPerS * KM_PER_S,
    timeToPeriapsis: RING_HOLE.daysToPass * DAY,
    inclination: RING_HOLE.inclinationDeg * DEG,
    node: RING_HOLE.nodeDeg * DEG,
    argPeri: RING_HOLE.argPeriDeg * DEG,
  });
  const bodies: Body[] = [...system, hole];
  // Looked at from 40 degrees off Saturn's pole, so the rings are seen open.
  const pole = eclipticFromEquatorial(RING_C.poleRaDeg, RING_C.poleDecDeg);
  const camera = viewFrom({ target: 'saturn', distance: 9e5 * KM_SIM, polar: Math.acos(pole[2]) + 40 * DEG, azimuth: Math.atan2(pole[1], pole[0]) });
  return sceneOf('A hole skims Saturn\'s rings', bodies, 'saturn', camera, defaultView(bodies, { orbitPaths: false }));
}

export function buildOmegaCen(): Scene {
  const hole = bareHole('omega-cen-hole', 'Omega Centauri\'s black hole', OMEGA_CEN_HOLE_MASS);
  return sceneOf('Stars round Omega Centauri\'s hole', [hole], 'omega-cen-hole', viewFrom({ target: 'omega-cen-hole', distance: 110 * MPC_SIM, polar: 60 * DEG }), defaultView([hole]));
}

const TEST_PARTICLES = 'The swarm is test particles: each feels the Sun, the planets and the hole, but not the others, and pulls on nothing.';

export const scenarios: ScenarioDef[] = [
  {
    id: 'swarm-asteroid-belt',
    title: 'A hole through the asteroid belt',
    caption: 'A black hole of one solar mass punches through the asteroid belt at 100 km/s.',
    blurb: `The Sun, the planets and thousands of asteroids laid out as the real belt is: between about 2 and 3.3 au, with the gaps Jupiter clears. A black hole as heavy as the Sun comes in steeply at 100 km/s and crosses the planets' plane about 2.7 au from the Sun, a year after the start, about 16 seconds at this speed. Watch the belt near its path flung out of the plane, a stream of asteroids pulled after it, and the Sun itself yanked off its place. ${TEST_PARTICLES} The belt's numbers are drawn from published statistics; no catalogue of real asteroids is used. The hole is not a real object.`,
    group: 'solar-system',
    order: 125,
    needs: [],
    warp: 2e6,
    build: buildBeltHole,
  },
  {
    id: 'swarm-kuiper-belt',
    title: 'A hole rakes the Kuiper belt',
    caption: 'A black hole of one solar mass ploughs through the icy bodies beyond Neptune.',
    blurb: `The Sun, the outer planets and thousands of icy bodies of the Kuiper belt: a thick, hot belt, a thin, cold one near 44 au and the plutinos, which go round twice for every three orbits of Neptune and so never meet it. A black hole as heavy as the Sun crosses the belt about 44 au from the Sun at 20 km/s, 60 years after the start, about 10 seconds at this speed. Watch it carve a lane, drag a wake of bodies with it, stir the rest, and pull the Sun and its planets after it. ${TEST_PARTICLES} The four inner planets are left out so that centuries can pass in seconds. The belt is drawn from published survey models; the hole is not a real object.`,
    group: 'solar-system',
    order: 145,
    needs: [],
    warp: 2e8,
    build: buildKuiperRake,
  },
  {
    id: 'swarm-saturn-rings',
    title: 'A hole skims Saturn\'s rings',
    caption: 'A black hole of half Saturn\'s mass passes 350,000 km from the planet and tears at its rings.',
    blurb: `Saturn and its C, B and A rings, thousands of particles on circular orbits in Saturn's equator, where the rings really are. A black hole of about half Saturn's mass, about 50 Earths and less than a metre across, passes 350,000 km from Saturn's centre, about two and a half times the radius of the outer ring's edge, four days after the start, about 17 seconds at this speed. Watch the outer rings stretch into spirals and spill, and Saturn itself pulled aside. ${TEST_PARTICLES} The real rings are billions of icy pieces that also collide and pull on each other; Saturn's moons and the bulge of its equator are left out. The hole is not a real object.`,
    group: 'solar-system',
    order: 135,
    needs: [],
    warp: 2e4,
    build: buildRingHole,
  },
  {
    id: 'swarm-omega-cen',
    title: 'Stars round Omega Centauri\'s hole',
    caption: 'Thousands of stars swarm round the black hole of about 40,000 solar masses in Omega Centauri.',
    blurb: `Omega Centauri is the largest star cluster of the Milky Way, and in 2024 stars near its centre were found moving too fast to stay unless a black hole of at least about 8,200 solar masses holds them; the models that fit best have about 40,000. Here such a hole sits among thousands of stars within 50 milliparsecs, about a sixth of a light year, laid out as theory expects stars round a hole: crowded towards it, each on its own ellipse. The innermost go round in a few decades, a second or two at this speed. ${TEST_PARTICLES.replace('the Sun, the planets and the hole', 'the hole')} The cluster's own pull, small this close in, is left out. Throw a second hole in with the throw tool and see what is left. The stars are not real ones.`,
    group: 'orbits',
    order: 220,
    needs: [],
    warp: 1e9,
    build: buildOmegaCen,
  },
];
