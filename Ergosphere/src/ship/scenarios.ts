// The ship's ready-made scenes (plan T19): a low orbit to feel the tides, the closest stable
// orbit of a spinning giant to watch the clocks part, a swing past Sagittarius A*, and the same
// fall into a giant hole and into a small one. The registry finds this file by its name.
//
// The one thing to know before changing anything: every number in a caption or a blurb below is
// a statement about what the scene does, and tests/ship/scenarios.test.ts recomputes each one
// from the scene with the ship's own physics. Change a parameter and the text must change with
// it. The scenes open in the ship's view (`CameraPose.rig` 'ship'), which needs the worker's
// probe system: each scenario says so in `needs`, and the catalog hides it without one.
import { type Quat, type Vec3, normalize, sub } from '../contracts/math';
import { type ScenarioDef } from '../contracts/scenario';
import { type BlackHoleBody, type Body, type CameraPose, type ProbeBody, type Scene } from '../contracts/scene';
import { quatLooking } from '../camera/quat';
import { KNOWN_HOLES } from '../data/blackholes';
import { inSimUnits } from '../data/types';
import { kerrHole } from '../physics/kerr/field';
import { circularOrbitState, iscoRadius } from '../physics/kerr/radii';
import { defaultView, flyby, sceneOf, warpFor } from '../scenarios/helpers';
import { stagingOf } from '../scenarios/known';
import { PROBE_SYSTEM_ID } from '../sim/systems/probe/types';
import { SHIP_RIG_ID } from './pilot';

/** The id of the ship in every scene here. */
export const SHIP_ID = 'ship';

/** Solar masses of the small hole of the tide scenes: the "10 solar masses" of the plan. */
export const STELLAR_MASS = 10;
/** The low orbit, in gravitational radii of the hole. */
export const LOW_ORBIT_M = 10;
/** The spin given to the giant of the clock scene, and how far outside its innermost stable orbit the ship starts. */
export const CLOCK_SPIN = 0.9;
export const CLOCK_ORBIT_MARGIN = 1.02;
/** The swing past Sagittarius A*: the Newtonian closest approach asked of T10's `flyby`, the speed far away, and the time to the closest point, all in units of the hole's mass where a length or a time. */
export const SWING = { periapsisM: 12, speedAtInfinity: 0.2, timeToPeriapsisM: 1500 } as const;
/** Both falls start at rest this many gravitational radii out. */
export const FALL_FROM_M = 10;

/** A vector with no negative zero in it: a scene must come back from JSON as the same scene. */
const tidy = (v: Vec3): Vec3 => [v[0] + 0, v[1] + 0, v[2] + 0];
const ship = (pos: Vec3, vel: Vec3): ProbeBody => ({ kind: 'probe', id: SHIP_ID, name: 'Ship', mass: 0, pos: tidy(pos), vel: tidy(vel), tau: 0, piloted: true });
const hole = (id: string, name: string, mass: number, spin: number): BlackHoleBody => ({ id, kind: 'blackhole', name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, spin], disk: null });

/** The seat's view from the ship towards a point, with the scene's +z up. */
function seatFacing(from: Vec3, to: Vec3): CameraPose {
  const orientation: Quat = quatLooking(normalize(sub(from, to)));
  return { rig: SHIP_RIG_ID, target: SHIP_ID, offset: [0, 0, 0], distance: 0.01, orientation, fovY: 1.2 };
}

function known(id: string): { readonly id: string; readonly name: string; readonly mass: number; readonly spin: number } {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`${id} is missing from the table of known holes`);
  return { id: h.id, name: h.name, mass: inSimUnits(h.mass), spin: stagingOf(h).spin };
}

function scene(name: string, bodies: readonly Body[], facing: Vec3): Scene {
  const s = bodies.find((b) => b.id === SHIP_ID);
  if (!s) throw new Error('a ship scene needs a ship');
  return sceneOf(name, bodies, SHIP_ID, seatFacing(s.pos, facing), defaultView(bodies, { horizon: true, orbitPaths: true }));
}

/** A circular orbit at 10 M round a hole of 10 solar masses with no spin, seen from the seat, facing the hole. */
export function buildLowOrbit(): Scene {
  const h = kerrHole(STELLAR_MASS, 0);
  const { pos, vel } = circularOrbitState(LOW_ORBIT_M * STELLAR_MASS, h, 1);
  return scene('Low orbit of a small black hole', [hole('hole', 'Black hole', STELLAR_MASS, 0), ship(pos, vel)], [0, 0, 0]);
}

/** Just outside the innermost stable orbit of a hole of Sagittarius A*'s mass that has been given a spin of 0.9, going round with the spin. */
export function buildClockOrbit(): Scene {
  const sgr = known('sgr-a-star');
  const h = kerrHole(sgr.mass, CLOCK_SPIN);
  const { pos, vel } = circularOrbitState(CLOCK_ORBIT_MARGIN * iscoRadius(h, 1), h, 1);
  return scene('The innermost orbit of a spinning giant', [hole('hole', 'Spinning black hole', sgr.mass, CLOCK_SPIN), ship(pos, vel)], [0, 0, 0]);
}

/** A fast pass of Sagittarius A*, started far out on the way in. */
export function buildSwing(): Scene {
  const sgr = known('sgr-a-star');
  const body = hole(sgr.id, sgr.name, sgr.mass, sgr.spin);
  const s = flyby(ship([0, 0, 0], [0, 0, 0]), body, { periapsis: SWING.periapsisM * sgr.mass, speedAtInfinity: SWING.speedAtInfinity, timeToPeriapsis: SWING.timeToPeriapsisM * sgr.mass });
  return scene('A swing past Sagittarius A*', [body, ship(s.pos, s.vel)], [0, 0, 0]);
}

function buildFall(body: BlackHoleBody, name: string): Scene {
  return scene(name, [body, ship([FALL_FROM_M * body.mass, 0, 0], [0, 0, 0])], [0, 0, 0]);
}

/** At rest 10 M from M87*, engines off. */
export function buildFallIntoGiant(): Scene {
  const m87 = known('m87-star');
  // No spin: the fall is then the textbook one, and M87*'s spin is not measured.
  return buildFall(hole(m87.id, m87.name, m87.mass, 0), 'The fall into M87*');
}

/** The same start, 10 M out and at rest, at a hole of 10 solar masses. */
export function buildFallIntoSmall(): Scene {
  return buildFall(hole('hole', 'Black hole', STELLAR_MASS, 0), 'The fall into a small black hole');
}

/** One sim time for a hole of this mass, in sim times: its mass (G = c = 1). */
const M87_MASS = known('m87-star').mass;
const SGR_MASS = known('sgr-a-star').mass;

export const scenarios: ScenarioDef[] = [
  {
    id: 'ship-low-orbit',
    title: 'Low orbit: feel the tides',
    caption: 'Your ship circles a black hole of 10 solar masses, 150 km from its centre.',
    blurb: 'You are in a circular orbit at 10 M from a black hole of 10 solar masses with no spin: 150 km from its centre, once round every 10 thousandths of a second. Time starts slowed down a thousand times. Look at the tide gauge: between your head and your feet the pull differs by about 200,000 g, ten times what steel survives, so this is a ride for a probe and not for a person. Your clock runs at 84 percent of the far clock\'s rate. Try a prograde burn, then "Circularize"; or push retrograde and watch the closest approach drop towards the horizon.',
    group: 'ship',
    order: 300,
    needs: [PROBE_SYSTEM_ID],
    // One orbit, 1,987 sim times, in about ten seconds.
    warp: warpFor(2 * Math.PI * Math.sqrt((LOW_ORBIT_M * STELLAR_MASS) ** 3 / STELLAR_MASS), 10),
    build: buildLowOrbit,
  },
  {
    id: 'ship-clock-orbit',
    title: 'The innermost orbit: two clocks',
    caption: 'Skim a spinning giant just outside its innermost stable orbit, and watch your clock fall behind.',
    blurb: 'A black hole with the mass of Sagittarius A*, 4.3 million Suns, given a spin of 0.9 for this scene (the real one\'s spin is not measured). Your ship circles just outside its innermost stable orbit, at 2.37 M, going round with the spin once every 10 minutes. Watch the two clocks: yours runs at 38 percent of the far clock\'s rate, partly because you are deep in the hole\'s gravity and partly because you are moving so fast. The tides here are gentle, a ten-thousandth of a g between head and feet: a giant hole is kind to its visitors. A small retrograde burn is enough to fall in.',
    group: 'ship',
    order: 310,
    needs: [PROBE_SYSTEM_ID],
    // One orbit, 604 seconds, in about twelve.
    warp: warpFor(28.6 * SGR_MASS, 12),
    knownHole: 'sgr-a-star',
    build: buildClockOrbit,
  },
  {
    id: 'ship-swing',
    title: 'A swing past Sagittarius A*',
    caption: 'Come in at a fifth of the speed of light, pass at 11 M, and leave another way.',
    blurb: 'Your ship is 350 M from Sagittarius A* and falling towards it at a fifth of the speed of light, aimed to miss. With the engines off it passes at about 11 M from the centre some nine hours from now and leaves in a new direction as fast as it came: the hole is at rest here, so it turns you without speeding you up. Watch the ratio of the clocks dip at the closest point and recover. A retrograde burn near the closest point can leave you captured; a prograde one sends you off faster. The display shows the closest approach of your present path, so you can see what a burn will do before the hole does it.',
    group: 'ship',
    order: 320,
    needs: [PROBE_SYSTEM_ID],
    // The closest point after about half a minute.
    warp: warpFor(SWING.timeToPeriapsisM * SGR_MASS, 30),
    knownHole: 'sgr-a-star',
    build: buildSwing,
  },
  {
    id: 'ship-fall-giant',
    title: 'The fall into M87*',
    caption: 'Let go 10 M from a hole of 6.5 billion Suns. The horizon is twelve days away.',
    blurb: 'Your ship is at rest 10 M from M87*, engines off, and starts to fall. On your own clock the horizon is 12.5 days away; nothing marks it when you cross. The tide gauge stays near zero the whole way: at the horizon the pull between your head and your feet differs by a twenty-billionth of a g. Inside, the far clock greys out, because no signal from you can reach it any more, and a countdown shows what is left of your own time: about 12.6 hours. Compare the fall into a small hole, which starts the same way and is over in under two thousandths of a second.',
    group: 'ship',
    order: 330,
    needs: [PROBE_SYSTEM_ID],
    // The fall to the horizon takes 39 M of far time; in about forty seconds.
    warp: warpFor(39 * M87_MASS, 40),
    knownHole: 'm87-star',
    build: buildFallIntoGiant,
  },
  {
    id: 'ship-fall-small',
    title: 'The fall into a small black hole',
    caption: 'Let go 10 M from a hole of 10 solar masses. The tides are fatal before you start.',
    blurb: 'Your ship is at rest 10 M from a black hole of 10 solar masses, 150 km from its centre, engines off. Before it has moved, the pull between your head and your feet already differs by about 170,000 g; at the horizon, 1.7 thousandths of a second later on your clock, by 21 million g. Time starts slowed down twenty thousand times so that you can watch it happen. The geometry is the same as at M87*, shrunk 650 million times; what differs is how sharply space is curved over the length of a body.',
    group: 'ship',
    order: 340,
    needs: [PROBE_SYSTEM_ID],
    warp: warpFor(39 * STELLAR_MASS, 30),
    build: buildFallIntoSmall,
  },
];
