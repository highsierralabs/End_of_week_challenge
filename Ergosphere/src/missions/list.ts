// The missions (plan T30): the first twelve goals across the sandbox's physics (Rev 4 adds seven more in more.ts), each with a situation, the
// levers the visitor may set, the goals the simulation is judged by, three hints, a paragraph on
// why the winning move works and the physics note behind it, and a recorded way to win that
// tests/missions replays on the headless core.
//
// The one thing to know before changing anything: every number in a brief, a goal or a hint is
// a promise about what the simulation does, and the tests hold the promises: each mission is
// won by its recorded solution and not won by its starting levers. Change a threshold here and
// run `npx vitest run tests/missions` (and the slow file) before believing the text.
import { scale, type Vec3 } from '../contracts/math';
import { SIM_TIME_S } from '../contracts/units';
import { AU, YEAR, warpFor } from '../scenarios/helpers';
import { SHIP_ID, SWING } from '../ship/scenarios';
import { GW_SYSTEM_ID } from '../sim/systems/gw/wire';
import { MERGER_ID } from '../sim/systems/merger/wire';
import { PROBE_SYSTEM_ID } from '../sim/systems/probe/types';
import { TDE_SYSTEM_ID } from '../sim/systems/tde/protocol';
import { choice, num } from './engine';
import {
  captured, clockHeld, closePasses, deltaVWithin, dipsInside, fateIs, firstEvent, goal, massOf, pairEnergy, precesses, shipLeaves, shipOf, shipWithin, status, survives,
} from './goals';
import {
  CLOCK_HOLE, KM_S, ORBIT_HOLE_MASS, TDE_HOLE_MASS, buildClockStart, buildLaunch, buildPair, buildStarFall, buildStarPass, buildSwingMission, buildThief,
  circularPeriod, fallTime, pairTime, starPassTime,
} from './scenes';
import { MORE_MISSIONS } from './more';
import { MISSION_GROUPS, type Format, type GoalDef, type Levers, type MissionDef, type SolutionStep } from './types';

/** The panel of the ship (plan T19): the ship missions are flown with its controls. */
export const SHIP_PANEL_ID = 'ship';

const percent = (x: number): string => `${Math.round(x * 100)} percent of circular speed`;
const SGR_MASS = 4.297e6;

// ----- Orbits -----

const ROSETTE_START_M = 150;
const NEEDLE_START_M = 30;

const rosette: MissionDef = {
  id: 'rosette',
  title: 'Rosette',
  group: 'orbits',
  order: 10,
  needs: [],
  brief: 'A probe is about to be launched sideways, 150 gravitational radii from a black hole of a million suns. Far from a hole an orbit is an ellipse that closes on itself. Close in, it does not: each time round, the ellipse turns a little, and the path draws a rosette. Choose the launch speed so that the orbit turns a full circle within 20 orbits. As set, the probe would go round on a wide, gentle ellipse that turns far too slowly.',
  // Rev 3 (visitor QA): starts at 85 percent, an ellipse that visibly needs a change, not at
  // circular speed, where no ellipse turns at all. Its closest approach is then about 84 M, where
  // the orbit turns about 6 pi M / p, 10 degrees an orbit: some 36 orbits to a full turn.
  levers: [{ kind: 'slider', id: 'speed', label: 'Launch speed', min: 0.3, max: 1, scale: 'linear', digits: 3, initial: 0.85, text: (v) => percent(v) }],
  build: (l) => buildLaunch('Rosette', ROSETTE_START_M, num(l, 'speed', 1)),
  warp: () => warpFor(20 * circularPeriod(100, ORBIT_HOLE_MASS), 60),
  allow: [],
  goals: [
    precesses({ body: 'probe', around: 'hole', turns: 1, maxOrbits: 20, text: 'Make the orbit turn a full circle within 20 orbits' }),
    survives('probe', 'probe'),
  ],
  bonus: [precesses({ id: 'precesses-fast', body: 'probe', around: 'hole', turns: 1, maxOrbits: 8, text: 'Do it within 8 orbits' })],
  timeLimit: () => 30 * circularPeriod(ROSETTE_START_M, ORBIT_HOLE_MASS),
  hints: [
    'A circular orbit has no ellipse to turn. Launch slower than circular speed.',
    'The turn per orbit is about 6 pi M divided by the orbit\'s size (its semi-latus rectum), so it is strongest deep in.',
    'Try about half of circular speed. Too slow, and the probe falls in.',
  ],
  why: 'In Newton\'s gravity an ellipse closes exactly. In Einstein\'s, the pull close to a mass is a little stronger than Newton\'s, so the body swings a little further round before it climbs out, and the ellipse turns. Mercury\'s orbit turns 43 arcseconds a century this way; close to a black hole the turn is degrees per orbit. The deeper the closest approach, the faster the rosette turns.',
  note: 'motion-perihelion',
  solution: { levers: { speed: 0.5 }, steps: () => [], within: 30 * circularPeriod(ROSETTE_START_M, ORBIT_HOLE_MASS), look: circularPeriod(100, ORBIT_HOLE_MASS) / 200 },
};

const threadNeedle: MissionDef = {
  id: 'thread-the-needle',
  title: 'Thread the needle',
  group: 'orbits',
  order: 20,
  needs: [],
  brief: 'Launch the probe sideways from 30 gravitational radii so that every orbit dives inside 10 M of the hole, and it comes back out 20 times. Too slow and it plunges: close to a hole there is a point of no return that is not the horizon.',
  levers: [{ kind: 'slider', id: 'speed', label: 'Launch speed', min: 0.4, max: 1, scale: 'linear', digits: 3, initial: 1, text: (v) => percent(v) }],
  build: (l) => buildLaunch('Thread the needle', NEEDLE_START_M, num(l, 'speed', 1)),
  warp: () => warpFor(20 * circularPeriod(18, ORBIT_HOLE_MASS), 40),
  allow: [],
  goals: [
    closePasses({ id: 'passes', body: 'probe', around: 'hole', count: 20, within: 10 * ORBIT_HOLE_MASS, text: 'Pass inside 10 M twenty times' }),
    survives('probe', 'probe'),
  ],
  bonus: [dipsInside({ id: 'inside-isco', body: 'probe', around: 'hole', radius: 6 * ORBIT_HOLE_MASS, text: 'Dip inside 6 M, the innermost stable circular orbit, and still survive' })],
  timeLimit: () => 30 * circularPeriod(NEEDLE_START_M, ORBIT_HOLE_MASS),
  hints: [
    'Slower launches come closer. The closest approach is shown under the goal once the probe is moving.',
    'The window is narrow: between about 68 and 76 percent of circular speed.',
    'Near the edge the probe whirls round the hole several times before it climbs out. That is the orbit telling you it is about to be captured.',
  ],
  why: 'Round a black hole an orbit can only come back out if it has enough angular momentum: below a certain amount there is no turning point at all, and the body spirals in from well outside the horizon. For a circular orbit that edge is 6 M, the innermost stable circular orbit; an eccentric orbit can dip inside it and still return, as long as it swings in from far enough out.',
  note: 'kerr-isco',
  solution: { levers: { speed: 0.68 }, steps: () => [], within: 30 * circularPeriod(NEEDLE_START_M, ORBIT_HOLE_MASS), look: circularPeriod(18, ORBIT_HOLE_MASS) / 200 },
};

// ----- A planet stolen -----

const THIEF_GONE_AU = 150;
/** Years until the thief is far enough away to read the result, about: its arrival, then the way out at its speed far away. */
const thiefYears = (l: Levers): number => 30 + (THIEF_GONE_AU * AU) / (num(l, 'speed', 30) * KM_S) / YEAR;

const NAMES: Readonly<Record<string, string>> = { neptune: 'Neptune', hole: 'Black hole', sun: 'Sun', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus' };

/** Bonus of the thief: when the hole has gone, Jupiter and Saturn are still bound to the Sun. */
const keepsOthers: GoalDef = goal('others-stay', 'Leave Jupiter and Saturn with the Sun', () => ({
  update(f) {
    const lost = ['jupiter', 'saturn'].filter((id) => {
      const e = pairEnergy(f.snapshot, id, 'sun');
      return e === null || e >= 0;
    });
    return status(1 - lost.length / 2, lost.length === 0, null, lost.length ? `Lost: ${lost.map((id) => NAMES[id]).join(', ')}` : 'Both still go round the Sun');
  },
}));

const stealNeptune: MissionDef = {
  id: 'steal-neptune',
  title: 'Steal Neptune',
  group: 'planets',
  order: 30,
  needs: [],
  brief: 'A black hole of 10 solar masses is coming through the outer solar system, aimed to pass where Neptune will be in 15 years. Choose how close to the Sun it passes and how fast it comes so that it leaves with Neptune in orbit round it, and without the Sun.',
  levers: [
    { kind: 'slider', id: 'closest', label: 'Closest approach to the Sun', min: 5, max: 80, scale: 'log', digits: 3, initial: 8, text: (v) => `${v.toFixed(v < 10 ? 1 : 0)} au` },
    { kind: 'slider', id: 'speed', label: 'Speed far away', min: 2, max: 60, scale: 'log', digits: 3, initial: 30, text: (v) => `${v.toFixed(v < 10 ? 1 : 0)} km/s` },
  ],
  build: (l) => buildThief('Steal Neptune', num(l, 'closest', 8), num(l, 'speed', 30)),
  warp: () => warpFor(60 * YEAR, 30),
  allow: [],
  goals: [captured({ id: 'stolen', text: `Leave with Neptune: bound to the hole once it is ${THIEF_GONE_AU} au from the Sun`, body: 'neptune', to: 'hole', from: 'sun', distance: THIEF_GONE_AU * AU, names: NAMES })],
  bonus: [keepsOthers],
  timeLimit: (l) => 1.5 * thiefYears(l) * YEAR,
  hints: [
    'A fast hole is gone before it can take hold of anything. Slow it down.',
    'To be taken, Neptune has to end up moving slowly next to the hole: pass close to Neptune\'s orbit, not close to the Sun.',
    'Try a closest approach of about 30 au, Neptune\'s distance, at under 10 km/s.',
  ],
  why: 'A planet changes hands when it meets the intruder slowly and close by: in the hole\'s eyes it then arrives with little speed to spare, and the Sun\'s pull, tugging on both, takes away the rest. Ten times heavier than the Sun, the hole wins the tug of war near itself. Come in fast, and Neptune is only nudged; come in close to the Sun, and the inner planets are thrown about instead.',
  note: 'motion-three-laws',
  solution: { levers: { closest: 30, speed: 6 }, steps: () => [], within: 400 * YEAR, look: 0.2 * YEAR },
};

// ----- The ship -----

const SHIP_NEEDS = [PROBE_SYSTEM_ID, SHIP_PANEL_ID] as const;
const swingWarp = (): number => warpFor(SWING.timeToPeriapsisM * SGR_MASS, 30);
/** Speed far away the ship arrives with, c. */
const ARRIVAL = SWING.speedAtInfinity;
const SLING_GAIN = 0.035;
const SLING_BUDGET = 0.025;

/** A step that sends `command` once `when` holds. */
const once = (what: string, when: SolutionStep['when'], command: SolutionStep['command']): SolutionStep => ({ what, when, command });

const slingshot: MissionDef = {
  id: 'oberth',
  title: 'The Oberth slingshot',
  group: 'ship',
  order: 40,
  needs: SHIP_NEEDS,
  brief: `Your ship is falling towards Sagittarius A* at a fifth of the speed of light, aimed to miss it by about 11 M. Leave at least ${SLING_GAIN} c faster than you came, with no more than ${SLING_BUDGET} c of delta-v. Fly with the ship panel: its prograde lock and throttle, or its burns.`,
  levers: [],
  build: () => buildSwingMission('The Oberth slingshot'),
  warp: swingWarp,
  allow: ['ship'],
  goals: [
    shipLeaves({ id: 'faster', text: `Leave at least ${SLING_GAIN} c faster than you arrived`, radiusM: 300, speed: ARRIVAL + SLING_GAIN }),
    deltaVWithin(SLING_BUDGET),
    survives(SHIP_ID, 'ship'),
  ],
  bonus: [deltaVWithin(0.02, 'delta-v-small')],
  timeLimit: () => 8000 * SGR_MASS,
  hints: [
    'A burn far from the hole adds no more speed than it costs. Wait.',
    'Burn prograde at the closest point, where you are fastest. Lower the time warp to catch it.',
    'Lock prograde at a throttle of about 0.5 as the ship passes inside 14 M, and switch off when the delta-v used reaches about 0.02 c.',
  ],
  why: 'The energy a burn adds is the push times the distance it acts over, and at the closest point the ship covers the most distance per second. So the same delta-v spent deep in the well adds more energy than the same spent far out: the Oberth effect. Climbing out, that extra energy is kept, and the ship leaves faster by more than the delta-v it spent. The hole lends the speed; the fuel only has to be spent in the right place.',
  note: 'ship-path',
  solution: {
    levers: {},
    steps: () => {
      let on = false;
      const steps: SolutionStep[] = [];
      // Thrust prograde at half the local pull of gravity while deep and while the budget lasts.
      const want = (f: Parameters<SolutionStep['when']>[0]): boolean => {
        const ship = shipOf(f);
        return ship !== null && ship.radius < 14 * ship.holeMass && ship.deltaV < 0.019;
      };
      steps.push({ what: 'engine on prograde', when: (f) => !on && want(f), command: (f) => { on = true; return { type: 'thrust', id: SHIP_ID, accel: [0.5 * shipOf(f)!.localGravity, 0, 0] }; } });
      steps.push({ what: 'engine off', when: (f) => on && !want(f), command: () => { on = false; return { type: 'thrust', id: SHIP_ID, accel: [0, 0, 0] }; } });
      return steps;
    },
    within: 8000 * SGR_MASS,
    look: SGR_MASS,
  },
};

const CLOCK_RATE = 0.5;
const CLOCK_HOLD_M = 100;
const slowClock: MissionDef = {
  id: 'slow-clock',
  title: 'Slow clock',
  group: 'ship',
  order: 50,
  needs: SHIP_NEEDS,
  brief: `Your ship circles a black hole as heavy as Sagittarius A*, spinning at 0.9, from 20 M out. Find an orbit where your clock runs at most half as fast as a clock far away, and stay on it for about ${Math.round((CLOCK_HOLD_M * CLOCK_HOLE.mass * SIM_TIME_S) / 60)} minutes of far-away time without falling in.`,
  levers: [],
  build: () => buildClockStart('Slow clock'),
  warp: () => warpFor(400 * CLOCK_HOLE.mass, 30),
  allow: ['ship'],
  goals: [
    clockHeld({ id: 'held', text: `Keep your clock at or below ${CLOCK_RATE} of the far clock's rate for ${CLOCK_HOLD_M} M of far time`, rate: CLOCK_RATE, duration: CLOCK_HOLD_M * CLOCK_HOLE.mass }),
    survives(SHIP_ID, 'ship'),
  ],
  bonus: [clockHeld({ id: 'held-deeper', text: 'Hold it at or below 0.42', rate: 0.42, duration: CLOCK_HOLD_M * CLOCK_HOLE.mass })],
  timeLimit: () => 4000 * CLOCK_HOLE.mass,
  hints: [
    'Your clock slows the deeper you go and the faster you move. The deepest stable circle is the one to aim for.',
    'Use the ship panel\'s burn to a closest approach, then Circularize when you get there.',
    'Going round with the spin, circles are stable down to about 2.3 M here. Try a closest approach of about 2.7 M.',
  ],
  why: 'Two things slow a clock close to a hole: the depth of the gravity well, and the speed of an orbit there. On a spinning hole, going round with the spin, stable circles reach in to about 2.3 M, where both effects are large: the clock runs at under 40 percent of the far clock\'s rate. Every hour there is two and a half hours far away.',
  note: 'ship-clocks',
  solution: {
    levers: {},
    steps: () => {
      let burned = false;
      let circled = false;
      let last = Infinity;
      return [
        once('burn to a closest approach of 2.7 M', () => !burned, () => { burned = true; return { type: 'report', system: PROBE_SYSTEM_ID, payload: { type: 'burn', burn: 'periapsis', periapsis: 2.7 * CLOCK_HOLE.mass } }; }),
        once('circularize at the closest point', (f) => {
          const ship = shipOf(f);
          if (!ship || !burned || circled) return false;
          const climbing = ship.radius > last;
          last = ship.radius;
          return climbing && ship.radius < 4 * ship.holeMass;
        }, () => { circled = true; return { type: 'report', system: PROBE_SYSTEM_ID, payload: { type: 'burn', burn: 'circularize' } }; }),
      ];
    },
    within: 4000 * CLOCK_HOLE.mass,
    look: 0.5 * CLOCK_HOLE.mass,
  },
};

const SHAVE_M = 3.5;
const closestShave: MissionDef = {
  id: 'closest-shave',
  title: 'Closest shave',
  group: 'ship',
  order: 60,
  needs: SHIP_NEEDS,
  brief: `The same pass of Sagittarius A* at a fifth of the speed of light. Dive within ${SHAVE_M} M of its centre and still get away, with no more than 0.12 c of delta-v.`,
  levers: [],
  build: () => buildSwingMission('Closest shave'),
  warp: swingWarp,
  allow: ['ship'],
  goals: [
    shipWithin({ id: 'within', text: `Come within ${SHAVE_M} M of the centre`, radiusM: SHAVE_M }),
    shipLeaves({ id: 'away', text: 'Get away again: out past 300 M, engines off', radiusM: 300 }),
    deltaVWithin(0.12),
    survives(SHIP_ID, 'ship'),
  ],
  bonus: [shipWithin({ id: 'within-3', text: 'Come within 3 M', radiusM: 3 })],
  timeLimit: () => 10000 * SGR_MASS,
  hints: [
    'Change course early, while a small burn still moves the closest point a long way.',
    'The ship panel can burn to a chosen closest approach in one go. The display shows the closest approach of your present path.',
    'Ask for a closest approach of about 3.2 M. Below about 2.9 M no burn along your path gives it a closest point at all: it would plunge.',
  ],
  why: 'Far out, aiming closer costs almost nothing: a small sideways push moves the closest point a long way. Close in, the rules change. A path needs more and more angular momentum to turn round, and below a critical amount it has no closest point at all: it spirals in without ever having touched the horizon. A fast ship can dip deeper than a slow one before that happens.',
  note: 'kerr-photon-orbit',
  solution: {
    levers: {},
    steps: () => {
      let sent = false;
      return [once('burn to a closest approach of 3.2 M', () => !sent, () => { sent = true; return { type: 'report', system: PROBE_SYSTEM_ID, payload: { type: 'burn', burn: 'periapsis', periapsis: 3.2 * SGR_MASS } }; })];
    },
    within: 10000 * SGR_MASS,
    look: 2 * SGR_MASS,
  },
};

// ----- Tidal disruption -----

const TDE_NEEDS = [TDE_SYSTEM_ID] as const;
const passLever = { kind: 'slider', id: 'periapsis', label: 'Closest approach', min: 5, max: 200, scale: 'log', digits: 3, initial: 120, text: (v: number, format: Format) => `${v.toFixed(0)} M, ${format(v * TDE_HOLE_MASS, 'length', 2)}` } as const;

const disrupt: MissionDef = {
  id: 'disrupt',
  title: 'Tear a star apart',
  group: 'disruption',
  order: 70,
  needs: TDE_NEEDS,
  brief: 'A star like the Sun is falling towards a black hole of a million suns. Choose its closest approach so that the hole\'s tides pull it apart completely.',
  levers: [passLever],
  build: (l) => buildStarPass('Tear a star apart', num(l, 'periapsis', 120)),
  warp: () => warpFor(starPassTime(), 30),
  allow: [],
  goals: [fateIs({ id: 'disrupted', text: 'Tear the star apart completely', body: 'star', wanted: ['disrupted'] })],
  bonus: [],
  timeLimit: () => 1.5 * starPassTime(),
  hints: [
    'Switch on the tidal radius overlay: inside that ring the hole\'s tides beat the star\'s own gravity.',
    'Just crossing the tidal radius only strips the outside. Go deeper.',
    'The tidal radius here is about 47 M. A full disruption of a star like the Sun needs a closest approach about half of that or less.',
  ],
  why: 'The hole pulls harder on the near side of the star than on the far side. Inside the tidal radius, about the star\'s radius times the cube root of the mass ratio, that difference beats the star\'s own gravity. How deep inside matters: a star like the Sun is centrally dense, and its core holds on unless the closest approach is about half the tidal radius or less.',
  note: 'tidal-radius',
  solution: { levers: { periapsis: 20 }, steps: () => [], within: 1.5 * starPassTime(), look: starPassTime() / 600 },
};

const partial: MissionDef = {
  id: 'partial',
  title: 'Just a taste',
  group: 'disruption',
  order: 80,
  needs: TDE_NEEDS,
  brief: 'The same star and the same hole. This time let the hole take only the star\'s outer layers, and let a core survive and fly on.',
  levers: [passLever],
  build: (l) => buildStarPass('Just a taste', num(l, 'periapsis', 120)),
  warp: () => warpFor(starPassTime(), 30),
  allow: [],
  goals: [fateIs({ id: 'partial', text: 'Strip the star but leave a core', body: 'star', wanted: ['partial'] })],
  bonus: [],
  timeLimit: () => 1.5 * starPassTime(),
  hints: [
    'Too far and nothing happens; too close and nothing is left.',
    'Aim near the tidal radius, not inside it.',
    'Between about 26 and 78 M the star loses some of itself and keeps the rest.',
  ],
  why: 'Near the tidal radius the tides strip the loosely held outer layers, while the dense core is held together by its own gravity and survives, a smaller star on a new orbit. Partial disruptions like this may be the commonest kind: a star that comes back can be stripped again on every pass.',
  note: 'tidal-debris',
  solution: { levers: { periapsis: 50 }, steps: () => [], within: 1.5 * starPassTime(), look: starPassTime() / 600 },
};

/** The bonus of the fall: a hole lighter than this many suns. */
const LIGHT_HOLE = 2e8;
const swallow: MissionDef = {
  id: 'swallowed-whole',
  title: 'Swallowed whole',
  group: 'disruption',
  order: 90,
  needs: TDE_NEEDS,
  brief: 'A star like the Sun is let go above a black hole and falls straight in. Choose the hole\'s mass so that the star vanishes whole, with no flare: not torn apart on the way.',
  levers: [{ kind: 'slider', id: 'mass', label: 'Mass of the hole', min: 1e5, max: 1e9, scale: 'log', digits: 3, initial: 1e6, text: (v, format) => format(v, 'mass', 2) }],
  build: (l) => buildStarFall('Swallowed whole', num(l, 'mass', 1e6)),
  warp: (l) => warpFor(fallTime(num(l, 'mass', 1e6)), 20),
  allow: [],
  goals: [fateIs({ id: 'whole', text: 'Let the star be swallowed whole', body: 'star', wanted: ['swallowed-whole'] })],
  bonus: [goal('light', `Use a hole lighter than ${LIGHT_HOLE / 1e6} million suns`, () => ({
    update: (f) => {
      const m = massOf(f.snapshot, 'hole');
      return status(m > 0 && m < LIGHT_HOLE ? 1 : 0, m > 0 && m < LIGHT_HOLE, null, m > 0 ? `The hole is about ${f.format(m, 'mass', 2)}` : null);
    },
  }))],
  timeLimit: (l) => 2 * fallTime(num(l, 'mass', 1e6)),
  hints: [
    'A small hole has strong tides at its horizon; a big one has gentle ones.',
    'The tidal radius grows with the cube root of the hole\'s mass, the horizon with the mass itself. Find where the horizon overtakes it.',
    'For a star like the Sun that happens at about a hundred million suns.',
  ],
  why: 'The tidal radius grows only as the cube root of the hole\'s mass, but the horizon grows in step with the mass. Above the Hills mass, about a hundred million suns for a star like the Sun and a hole with no spin, the horizon is bigger than the tidal radius: the star crosses it before the tides can pull it apart, and the hole swallows it whole with no flare. That is why stars are seen torn apart only around holes lighter than about that.',
  note: 'tidal-swallowed-whole',
  solution: { levers: { mass: 1.6e8 }, steps: () => [], within: 2 * fallTime(1.6e8), look: fallTime(1.6e8) / 400 },
};

// ----- Mergers -----

const MERGER_NEEDS = [MERGER_ID, GW_SYSTEM_ID] as const;
const spinLever = (id: string, label: string) => ({ kind: 'slider', id, label, min: -0.95, max: 0.95, scale: 'linear', digits: 3, initial: 0, text: (v: number) => (v === 0 ? 'no spin' : `${Math.abs(v).toFixed(2)}, ${v > 0 ? 'with' : 'against'} the orbit`) }) as const;
const ratioLever = { kind: 'slider', id: 'ratio', label: 'Mass ratio', min: 1, max: 8, scale: 'linear', digits: 3, initial: 1, text: (v: number) => `${v.toFixed(1)} to 1` } as const;
const pairFrom = (title: string) => (l: Levers) => buildPair(title, num(l, 'ratio', 1), [0, 0, num(l, 'spin1', 0)], [0, 0, num(l, 'spin2', 0)]);

/** A goal on the spin of the first remnant. */
const remnantSpin = (id: string, text: string, test: (spin: number) => boolean): GoalDef => firstEvent({
  id, text, type: 'remnant',
  judge: (e) => {
    const spin = Math.hypot(e.info.chi[0], e.info.chi[1], e.info.chi[2]);
    return { ok: test(spin), detail: `The remnant spins at about ${spin.toFixed(2)}`, why: `The remnant spins at about ${spin.toFixed(2)}.` };
  },
});

const spinUp: MissionDef = {
  id: 'spin-up',
  title: 'Spin it up',
  group: 'merger',
  order: 100,
  needs: MERGER_NEEDS,
  brief: 'Two black holes of 60 solar masses in all are one orbit from merging. Choose how the mass is shared and how each spins so that the hole they become spins at more than 0.8 of the most a hole can.',
  levers: [ratioLever, spinLever('spin1', 'Spin of the larger hole'), spinLever('spin2', 'Spin of the smaller hole')],
  build: pairFrom('Spin it up'),
  warp: (l) => warpFor(pairTime(num(l, 'ratio', 1)), 25),
  allow: [],
  goals: [remnantSpin('spin-high', 'Make the remnant spin faster than 0.8', (s) => s > 0.8)],
  bonus: [remnantSpin('spin-higher', 'Faster than 0.9', (s) => s > 0.9)],
  timeLimit: (l) => 1.5 * pairTime(num(l, 'ratio', 1)),
  hints: [
    'Two equal holes with no spin make a remnant spinning at about 0.69: the orbit\'s angular momentum becomes its spin.',
    'Spins that point the same way as the orbit add to it.',
    'Keep the masses equal and give both holes a spin of about 0.6 with the orbit.',
  ],
  why: 'The remnant\'s spin is mostly the orbit\'s angular momentum in its last moments, and an equal pair has the most of it for its mass. Spins aligned with the orbit add their own, and they also let the pair orbit closer before it plunges, carrying in more still. Real holes found by detectors mostly spin slowly before they merge, so most remnants spin at about 0.7.',
  note: 'merger-remnant',
  solution: { levers: { ratio: 1, spin1: 0.6, spin2: 0.6 }, steps: () => [], within: 1.5 * pairTime(1), look: 2 * 60 },
};

const stopSpin: MissionDef = {
  id: 'stop-spin',
  title: 'Stop the spin',
  group: 'merger',
  order: 110,
  needs: MERGER_NEEDS,
  brief: 'The same pair of 60 solar masses. This time make the hole they become spin at less than 0.3.',
  levers: [ratioLever, spinLever('spin1', 'Spin of the larger hole'), spinLever('spin2', 'Spin of the smaller hole')],
  build: pairFrom('Stop the spin'),
  warp: (l) => warpFor(pairTime(num(l, 'ratio', 1)), 25),
  allow: [],
  goals: [remnantSpin('spin-low', 'Make the remnant spin slower than 0.3', (s) => s < 0.3)],
  bonus: [remnantSpin('spin-lower', 'Slower than 0.1', (s) => s < 0.1)],
  timeLimit: (l) => 1.5 * pairTime(num(l, 'ratio', 1)),
  hints: [
    'Spinning both holes against the orbit helps, but not enough by itself.',
    'A lopsided pair brings in less orbital angular momentum for its mass.',
    'Try four to one, with the larger hole spinning hard against the orbit.',
  ],
  why: 'A small hole falling into a big one brings little angular momentum compared with the big one\'s mass, so the remnant keeps roughly the big hole\'s own spin. Spin the big one against the orbit, and the orbit\'s contribution and the spin cancel: the remnant barely turns.',
  note: 'merger-remnant',
  solution: { levers: { ratio: 4, spin1: -0.9, spin2: 0 }, steps: () => [], within: 1.5 * pairTime(4), look: 2 * 60 },
};

const KICK_TARGET = 2000;
/**
 * Orbits before hand-over for this mission (Rev 3): four, as plan T25's superkick scene. With the
 * spins turning (plan T07 Rev 6) one orbit was too few: the kick then jumped by up to 2,967 km/s
 * between neighbouring 10-degree steps of the angle (3,205 at 130, 238 at 140), and only 7 of 19
 * steps won. From four orbits it changes smoothly with the angle, with one dip, so a visitor can
 * find it by trying.
 */
export const KICK_ORBITS = 4;
const kickSpins = (l: Levers): [Vec3, Vec3] => {
  const size = num(l, 'size', 0.5);
  const how = choice(l, 'direction', ['aligned', 'plane-same', 'plane-opposite'] as const, 'aligned');
  if (how === 'aligned') return [[0, 0, size], [0, 0, size]];
  // Rev 3: the angle is from the line joining the holes at the start, which the visitor sees (the
  // pair starts along +x and turns about +z), turned about the orbit's axis with the orbit. It was
  // from the line predicted for the hand-over; since plan T07 Rev 6 the spins turn on the way in
  // and move the orbit's phase, so that prediction no longer held (the recorded 0 gave 1,051 km/s).
  const a = (num(l, 'angle', 0) * Math.PI) / 180;
  const dir: Vec3 = [Math.cos(a), Math.sin(a), 0];
  return [scale(dir, size), scale(dir, how === 'plane-same' ? size : -size)];
};

/** The levers and the scene of "Kick it out", shared with the daily challenge (Rev 4). */
export const KICK_LEVERS: MissionDef['levers'] = [
  { kind: 'slider', id: 'size', label: 'Spin of each hole', min: 0, max: 0.95, scale: 'linear', digits: 3, initial: 0.5, text: (v) => v.toFixed(2) },
  { kind: 'choice', id: 'direction', label: 'The spins point', options: [{ value: 'aligned', label: 'Along the orbit\'s axis' }, { value: 'plane-same', label: 'In the orbit\'s plane, the same way' }, { value: 'plane-opposite', label: 'In the orbit\'s plane, opposite ways' }], initial: 'aligned' },
  { kind: 'slider', id: 'angle', label: 'Angle from the line between the holes', min: 0, max: 180, scale: 'linear', digits: 3, initial: 90, text: (v) => `${v.toFixed(0)} degrees` },
];
export const kickPair = (title: string) => (l: Levers) => {
  const [a, b] = kickSpins(l);
  return buildPair(title, 1, a, b, KICK_ORBITS);
};
/** The kick of a remnant event, km/s. */
export const kickKms = (info: { readonly kick: Vec3 }): number => Math.hypot(info.kick[0], info.kick[1], info.kick[2]) / KM_S;

const kickOut: MissionDef = {
  id: 'kick-out',
  title: 'Kick it out',
  group: 'merger',
  order: 120,
  needs: MERGER_NEEDS,
  brief: `Two equal holes of 30 solar masses each, a few orbits from merging. The waves of a merger can carry momentum away to one side, and the remnant recoils. Set the spins so that it is kicked out at more than ${KICK_TARGET.toLocaleString('en-US')} km/s, fast enough to leave most galaxies.`,
  levers: KICK_LEVERS,
  build: kickPair('Kick it out'),
  warp: () => warpFor(pairTime(1, KICK_ORBITS), 25),
  allow: [],
  goals: [firstEvent({
    id: 'kick', text: `Kick the remnant out faster than ${KICK_TARGET.toLocaleString('en-US')} km/s`, type: 'remnant',
    judge: (e) => {
      const kms = Math.hypot(e.info.kick[0], e.info.kick[1], e.info.kick[2]) / KM_S;
      return { ok: kms > KICK_TARGET, detail: `The remnant was kicked at about ${Math.round(kms).toLocaleString('en-US')} km/s`, why: `The remnant was kicked at only about ${Math.round(kms).toLocaleString('en-US')} km/s.` };
    },
  })],
  bonus: [firstEvent({
    id: 'kick-3000', text: 'Faster than 3,000 km/s', type: 'remnant',
    judge: (e) => {
      const kms = Math.hypot(e.info.kick[0], e.info.kick[1], e.info.kick[2]) / KM_S;
      return { ok: kms > 3000, detail: `About ${Math.round(kms).toLocaleString('en-US')} km/s` };
    },
  })],
  timeLimit: () => 1.5 * pairTime(1, KICK_ORBITS),
  hints: [
    'Equal holes with spins along the orbit\'s axis are symmetric: nothing is kicked.',
    'Spins lying in the orbit\'s plane and pointing opposite ways make the waves stronger above the plane than below it.',
    'The spins turn as the holes orbit, so the angle that counts is the one they reach at the merger. Spin both hard, about 0.9: then most starting angles work, though not those around 130 degrees.',
  ],
  why: 'Spins lying in the plane and pointing opposite ways drag space round in opposite senses on the two sides of the pair, and in the last orbits this throws the waves out more strongly on one side of the plane. The waves carry momentum, so the remnant recoils the other way, straight out of the plane: the superkick, up to a few thousand km/s. How strong depends on the angle between the spins and the line joining the holes at the moment they merge: largest along it, nothing across it. The spins turn on the way in, and their pull on each other also shifts where in the orbit the holes are when they merge, so most starting angles end up close to the best one and only a narrow range ends across the line.',
  note: 'merger-kick',
  solution: { levers: { size: 0.9, direction: 'plane-opposite', angle: 0 }, steps: () => [], within: 1.5 * pairTime(1, KICK_ORBITS), look: 2 * 60 },
};

/** Every mission of the build, in the order the list shows them (Rev 4: the second set by group and order among the first). */
export const MISSIONS: readonly MissionDef[] = [rosette, threadNeedle, stealNeptune, slingshot, slowClock, closestShave, disrupt, partial, swallow, spinUp, stopSpin, kickOut, ...MORE_MISSIONS]
  .sort((a, b) => MISSION_GROUPS.indexOf(a.group) - MISSION_GROUPS.indexOf(b.group) || a.order - b.order);

/** What the visitor reads as each group's heading. */
export const GROUP_TITLES: Readonly<Record<MissionDef['group'], string>> = {
  orbits: 'Orbits',
  planets: 'Planets and a passing hole',
  ship: 'Flying the ship',
  disruption: 'Tearing stars apart',
  merger: 'Merging holes',
};
