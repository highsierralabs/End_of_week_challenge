// The second set of missions (plan T30 Rev 4): seven goals that use what landed after the first
// twelve were written: two stars at one hole (plan T22's several stars), a hole through the whole
// solar system, the ship's ride inside a horizon (plan T19), the chirp at its own pitch (plan
// T28), the pitch of the ringing (plan T24's quasinormal modes), the wobble of a precessing orbit
// (plan T07's spin precession), and the Penrose process (plan T07's capture rule, which gives
// the hole the body's energy counted from far away).
//
// The one thing to know before changing anything: as in list.ts, every number in a brief, a goal
// or a hint is a promise the tests hold: each mission is won by its recorded solution and not by
// its untouched start (tests/missions). Change a threshold and run those tests, the slow file
// too, before believing the text.
import { SIM_TIME_S } from '../contracts/units';
import { finalSpin, radiatedFraction } from '../physics/merger/remnant';
import { ringdownFrequencyHertz } from '../physics/merger/qnm';
import { AU, DAY, YEAR, warpFor } from '../scenarios/helpers';
import { massText } from '../scenarios/known';
import { GW_SYSTEM_ID } from '../sim/systems/gw/wire';
import { MERGER_ID } from '../sim/systems/merger/wire';
import { PROBE_SYSTEM_ID } from '../sim/systems/probe/types';
import { TDE_SYSTEM_ID } from '../sim/systems/tde/protocol';
import { choice, num } from './engine';
import { encounterOf, fateIs, firstEvent, goal, holeLighter, keptBound, periodHeld, planeTilts, ringHz, shipOf, status, timeInside } from './goals';
import {
  HELD_PLANETS, HOLD_INTRUDER, KM_S, LONG_FALL_FROM_M, PENROSE_HOLE, PENROSE_ROCK_MASS, TDE_HOLE_MASS, buildHold, buildLongFall, buildPairOfMass, buildPenrose, buildTwoStars,
  buildWobble, holdArrival, pairTimeOfMass, twoStarsArrival, wobbleTime,
} from './scenes';
import { type Format, type GoalDef, type Levers, type MissionDef, type SolutionStep } from './types';

/** The ship panel's id (plan T19), as list.ts names it. */
const SHIP_NEEDS = [PROBE_SYSTEM_ID, 'ship'] as const;
const MERGER_NEEDS = [MERGER_ID, GW_SYSTEM_ID] as const;

// ----- Two stars at one hole -----

const twoLever = (id: string, label: string) => ({ kind: 'slider', id, label, min: 5, max: 200, scale: 'log', digits: 3, initial: 120, text: (v: number, format: Format) => `${v.toFixed(0)} M, ${format(v * TDE_HOLE_MASS, 'length', 2)}` }) as const;
/** Neither star may come closer than this, gravitational radii, for the bonus. */
const TWO_FLOOR_M = 12;

/** Bonus of "Two at once": both stars' closest approaches, as the disruption system found them, outside the floor. */
const neitherDeep: GoalDef = goal('neither-deep', `Do it without either star coming within ${TWO_FLOOR_M} M`, () => {
  const seen: Record<string, number> = {};
  return {
    update(f) {
      for (const id of ['star', 'dwarf']) {
        const e = encounterOf(f.snapshot, id);
        if (e) seen[id] = Math.min(seen[id] ?? Infinity, e.periapsis);
      }
      const ids = Object.keys(seen);
      const deepest = ids.length ? Math.min(...ids.map((id) => seen[id]!)) : Infinity;
      const ok = ids.length === 2 && deepest >= TWO_FLOOR_M * TDE_HOLE_MASS;
      return status(ok ? 1 : 0, ok, null, Number.isFinite(deepest) ? `Closest approach of the two so far about ${(deepest / TDE_HOLE_MASS).toFixed(1)} M` : null);
    },
  };
});

const twoAtOnce: MissionDef = {
  id: 'two-at-once',
  title: 'Two at once',
  group: 'disruption',
  order: 95,
  needs: [TDE_SYSTEM_ID],
  brief: 'Two stars are falling towards a black hole of a million suns from two directions: a star like the Sun, and some hours later a red dwarf, a sixth of its mass and a fifth of its size. Choose each one\'s closest approach so that the hole tears both apart completely.',
  levers: [twoLever('sun', 'Closest approach of the star like the Sun'), twoLever('dwarf', 'Closest approach of the red dwarf')],
  build: (l) => buildTwoStars('Two at once', [num(l, 'sun', 120), num(l, 'dwarf', 120)]),
  warp: () => warpFor(1.6 * twoStarsArrival(), 40),
  allow: [],
  goals: [
    fateIs({ id: 'sun-torn', text: 'Tear the star like the Sun apart completely', body: 'star', wanted: ['disrupted'] }),
    fateIs({ id: 'dwarf-torn', text: 'Tear the red dwarf apart completely', body: 'dwarf', wanted: ['disrupted'] }),
  ],
  bonus: [neitherDeep],
  timeLimit: () => 1.6 * twoStarsArrival(),
  hints: [
    'Switch on the tidal radius overlay: each star has its own ring, and the red dwarf\'s is much smaller.',
    'A small star has a small tidal radius, but a red dwarf is stirred all the way through and its middle is not packed tight, so it comes apart more easily once inside.',
    'The tidal radius is about 48 M for the star like the Sun and 17 M for the red dwarf. Try about 20 M and 16 M.',
  ],
  why: 'The tidal radius grows with the star\'s size and only as the cube root of its mass, so the red dwarf, a fifth of the Sun\'s size, has to come about three times closer before the hole\'s tides beat its gravity. How far inside that radius it must go depends on how the star is built: the Sun-like star has a dense core that holds on until it is about twice as deep, while a red dwarf, mixed by convection from centre to surface, is pulled apart as soon as it is a little inside. A hole that tears up stars meets them one at a time, each by its own rule.',
  note: 'tidal-star-model',
  solution: { levers: { sun: 20, dwarf: 16 }, steps: () => [], within: 1.6 * twoStarsArrival(), look: twoStarsArrival() / 600 },
};

// ----- A hole through the solar system -----

const HOLD_GONE_AU = 200;
const holdLimit = (l: Levers): number => {
  const v = num(l, 'speed', 30);
  return holdArrival(v) + (1.3 * HOLD_GONE_AU * AU) / (v * KM_S) + 2 * YEAR;
};
const PLANET_NAMES: Readonly<Record<string, string>> = { sun: 'Sun', mercury: 'Mercury', venus: 'Venus', earth: 'Earth', mars: 'Mars', jupiter: 'Jupiter', saturn: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', hole: 'Black hole' };

const holdPlanets: MissionDef = {
  id: 'hold-the-planets',
  title: 'Hold the planets',
  group: 'planets',
  order: 35,
  needs: [],
  brief: `A black hole of ${HOLD_INTRUDER.mass} solar masses will pass through the solar system, within 10 au of the Sun, on a path tilted to the planets' plane. Choose how close it comes and how fast, so that when it has gone all eight planets still go round the Sun. As set, it comes the way of the catalog's intruder, and four planets are lost.`,
  levers: [
    { kind: 'slider', id: 'closest', label: 'Closest approach to the Sun', min: 2, max: 10, scale: 'linear', digits: 3, initial: 8, text: (v) => `${v.toFixed(1)} au` },
    { kind: 'slider', id: 'speed', label: 'Speed far away', min: 20, max: 3000, scale: 'log', digits: 3, initial: 30, text: (v) => `${v.toFixed(0)} km/s` },
  ],
  build: (l) => buildHold('Hold the planets', num(l, 'closest', 8), num(l, 'speed', 30)),
  warp: (l) => warpFor(holdLimit(l), 40),
  allow: [],
  goals: [keptBound({ id: 'held', text: `Keep all eight planets bound to the Sun until the hole is ${HOLD_GONE_AU} au away`, bodies: HELD_PLANETS, around: 'sun', intruder: 'hole', distance: HOLD_GONE_AU * AU, names: PLANET_NAMES })],
  bonus: [periodHeld({ id: 'earth-year', text: 'Leave the Earth\'s year changed by less than 1 percent', body: 'earth', around: 'sun', within: 0.01, name: 'The Earth' })],
  timeLimit: holdLimit,
  hints: [
    'Passing farther out helps only a little: the lever goes no farther than 10 au.',
    'What a passing mass does to a planet grows with the time it has to pull. Give it less time.',
    'Make it fast: a hole kicked out of a merger can move at a few thousand km/s. Try 3,000 km/s.',
  ],
  why: 'A passing mass changes a planet\'s speed by about twice its pull times the time it spends nearby, and that time is the distance divided by its speed. Ten times faster, ten times less disturbance. A slow intruder lingers, pulls the planets and the Sun differently for years, and sets the outer planets loose; a fast one is through the system in weeks and leaves only a small change. Planets are taken from stars in slow encounters, in crowded clusters, not by fast passers-by.',
  note: 'motion-three-laws',
  solution: { levers: { closest: 8, speed: 3000 }, steps: () => [], within: holdLimit({ speed: 3000 }), look: holdLimit({ speed: 3000 }) / 2400 },
};

// ----- The ride inside a horizon -----

/** The bonus: own time inside, in units of the hole's mass. A free fall from rest at 10 M gives about 1.39 M here (measured; 1.42 M to the centre by Misner, Thorne and Wheeler's cycloid). */
const LONG_FALL_BONUS_M = 1.8;
const longFallTime = (l: Levers): number => 150 * num(l, 'mass', 4.297e6);

const longFall: MissionDef = {
  id: 'long-fall',
  title: 'The long fall',
  group: 'ship',
  order: 65,
  needs: SHIP_NEEDS,
  brief: `Your ship is at rest ${LONG_FALL_FROM_M} M from a black hole with no spin, engines off, and will fall in. Inside the horizon nothing can stop the ride, which ends at the centre. Choose the hole so that you live through at least one day of your own time inside it.`,
  levers: [{ kind: 'slider', id: 'mass', label: 'Mass of the hole', min: 1e6, max: 6.6e10, scale: 'log', digits: 3, initial: 4.297e6, text: (v, format) => format(v, 'mass', 2) }],
  build: (l) => buildLongFall('The long fall', num(l, 'mass', 4.297e6)),
  warp: (l) => warpFor(45 * num(l, 'mass', 4.297e6), 40),
  allow: ['ship'],
  goals: [timeInside({ id: 'a-day', text: 'Spend at least one day of your own time inside the horizon', need: () => DAY })],
  bonus: [timeInside({ id: 'longer', text: `Make it last more than ${LONG_FALL_BONUS_M} M of your own time inside (a free fall from ${LONG_FALL_FROM_M} M gives about 1.4 M)`, need: (m) => LONG_FALL_BONUS_M * m })],
  timeLimit: longFallTime,
  hints: [
    'Every length and time near a hole grows in step with its mass.',
    'A hole of Sagittarius A*\'s mass gives you half a minute inside. You need some ten thousand times more: a hole of over ten billion suns.',
    'For the bonus, arrive slowly: press the ship panel\'s "Stop here" as you pass about 2.2 M, just outside the horizon, and let go. Lower the time warp to catch it.',
  ],
  why: 'Inside the horizon the centre is not a place ahead of you but a moment in your future, and the time left is set by the hole\'s mass: at most pi times its mass in time units, about 15 microseconds for each solar mass. A body falling freely from rest at the horizon gets all of it; one that arrives fast gets less, and firing the engines inside only shortens it further (Lewis and Kwan 2007). So the way to live longest is a giant hole, entered as slowly as possible.',
  note: 'ship-falling-in',
  solution: {
    levers: { mass: 2e10 },
    steps: () => {
      let sent = false;
      const stop: SolutionStep = {
        what: 'stop just outside the horizon',
        when: (f) => {
          const ship = shipOf(f);
          return !sent && ship !== null && !ship.inside && ship.radius < 2.25 * ship.holeMass;
        },
        command: () => { sent = true; return { type: 'report', system: PROBE_SYSTEM_ID, payload: { type: 'burn', burn: 'stop' } }; },
      };
      return [stop];
    },
    within: longFallTime({ mass: 2e10 }),
    look: 0.2 * 2e10,
  },
};

// ----- Waves you can hear -----

/** The edges of human hearing, hertz, and concert A with a semitone either side (equal temperament: a factor 2^(1/12)). */
const HEAR_LOW = 20;
const HEAR_HIGH = 20000;
const CONCERT_A = 440;
const SEMITONE = Math.pow(2, 1 / 12);
/** At or below this many seconds at its own speed, a merger is played at its own speed (warp 1), so it sounds at its true pitch. */
const TRUE_SPEED_S = 40;
const hearTime = (l: Levers): number => pairTimeOfMass(num(l, 'total', 1e5), 1);

const pitchGoal = (id: string, text: string, test: (hz: number) => boolean, why: (hz: number) => string): GoalDef => firstEvent({
  id, text, type: 'remnant',
  judge: (e) => {
    const hz = ringHz(e.info);
    return { ok: test(hz), detail: `The new hole rings at about ${hzText(hz)}`, why: why(hz) };
  },
});
/** A frequency as a visitor reads it: "about 0.2 Hz", "about 1,800 Hz". */
export const hzText = (hz: number): string => (hz >= 10 ? `${Math.round(hz).toLocaleString('en-US')} Hz` : `${hz.toPrecision(2)} Hz`);

/** Where a pitch falls for a listener, in a few words after "rings at about ...: ". */
function hearingOf(hz: number): string {
  if (hz < 1) return 'a wave far too slow to hear, which space detectors are being built for';
  if (hz < HEAR_LOW) return 'still too low to hear';
  if (hz <= HEAR_HIGH) return 'within hearing';
  return 'too high to hear';
}

/**
 * The brief of "Hear it" for the mass the visitor has set (QA rev 2, 2026-12-05: it said "a
 * hundred thousand suns" whatever the slider said). The pitch is the fits' prediction for an equal
 * pair without spin (`predictedRingHz`), which is what the simulation's remnant rings at.
 */
function hearBrief(l: Levers): string {
  const total = num(l, 'total', 1e5);
  const hz = predictedRingHz(total, 1, 0, 0);
  return `Two equal black holes are one orbit from merging. As set they weigh about ${massText(total)} suns together, and the hole they make rings at about ${hzText(hz)}: ${hearingOf(hz)}. Choose their mass so that the merger rings at a pitch a human ear can hear. Turn the sound on: a merger that sounds within hearing is played at its own speed, so you hear it at its true pitch.`;
}

const hearIt: MissionDef = {
  id: 'hear-it',
  title: 'Hear it',
  group: 'merger',
  order: 125,
  needs: [...MERGER_NEEDS, 'audio'],
  brief: hearBrief({}),
  briefFor: (l) => hearBrief(l),
  levers: [{ kind: 'slider', id: 'total', label: 'Mass of the pair', min: 10, max: 1e7, scale: 'log', digits: 3, initial: 1e5, text: (v, format) => format(v, 'mass', 2) }],
  build: (l) => buildPairOfMass('Hear it', num(l, 'total', 1e5), 1, 0, 0),
  warp: (l) => (hearTime(l) * SIM_TIME_S <= TRUE_SPEED_S ? 1 : warpFor(hearTime(l), 25)),
  allow: [],
  goals: [pitchGoal('audible', `Make the new hole ring between ${HEAR_LOW} and ${HEAR_HIGH.toLocaleString('en-US')} Hz`, (hz) => hz >= HEAR_LOW && hz <= HEAR_HIGH, (hz) => `It rings at about ${hzText(hz)}, ${hz < HEAR_LOW ? 'too low' : 'too high'} to hear.`)],
  bonus: [pitchGoal('concert-a', 'Ring within a semitone of concert A, 440 Hz', (hz) => hz >= CONCERT_A / SEMITONE && hz <= CONCERT_A * SEMITONE, (hz) => `It rings at about ${hzText(hz)}.`)],
  timeLimit: (l) => 1.5 * hearTime(l),
  hints: [
    'A heavier hole is bigger, and a bigger bell rings lower.',
    'The pitch goes down in step with the mass: halve the mass and the pitch doubles.',
    'Sixty suns, the size of the first pair ever heard, ring at about 300 Hz. For concert A try about 41.',
  ],
  why: 'Every length and time near a hole is set by its mass, so the frequency of its ringing is a fixed number divided by the mass: about 18 kHz for a hole of one sun with this spin, a few hundred hertz for the tens of suns that ground-based detectors hear, and fractions of a hertz for the giants in the centres of galaxies. Played at their own speed, the waves of stellar-mass mergers are sound: the detectors\' famous chirps are the waveform itself, sped up not at all.',
  note: 'sound-what-you-hear',
  solution: { levers: { total: 41 }, steps: () => [], within: 1.5 * hearTime({ total: 41 }), look: hearTime({ total: 41 }) / 1500 },
};

// ----- The pitch of the ringing -----

const BELL_TOTAL = 60;
const BELL_HZ = 360;
const BELL_TOLERANCE = 0.02;

/** The ringing frequency the fits predict for a pair of `total` suns, mass ratio `q`, spins along the orbit (plan T24's `finalSpin` and `radiatedFraction`). For recorded solutions only: the goals read the remnant the simulation made. */
export function predictedRingHz(total: number, q: number, s1: number, s2: number): number {
  const m1 = (total * q) / (1 + q);
  const m2 = total / (1 + q);
  const chi = finalSpin(m1, m2, [0, 0, s1], [0, 0, s2], [0, 0, 1]);
  return ringdownFrequencyHertz(total * (1 - radiatedFraction(m1, m2, [0, 0, s1], [0, 0, s2], [0, 0, 1])), chi);
}

/** Equal spins along the orbit that make an equal pair of `total` suns ring at `hz`, by bisection on the fits; clamped to the sliders' range. */
export function spinForPitch(total: number, hz: number): number {
  let lo = -0.95;
  let hi = 0.95;
  for (let k = 0; k < 60; k++) {
    const mid = 0.5 * (lo + hi);
    if (predictedRingHz(total, 1, mid, mid) < hz) lo = mid;
    else hi = mid;
  }
  return Math.round(50 * (lo + hi)) / 100;
}

const spinLever = (id: string, label: string) => ({ kind: 'slider', id, label, min: -0.95, max: 0.95, scale: 'linear', digits: 3, initial: 0, text: (v: number) => (v === 0 ? 'no spin' : `${Math.abs(v).toFixed(2)}, ${v > 0 ? 'with' : 'against'} the orbit`) }) as const;
export const BELL_LEVERS = [
  { kind: 'slider', id: 'ratio', label: 'Mass ratio', min: 1, max: 4, scale: 'linear', digits: 3, initial: 1, text: (v: number) => `${v.toFixed(1)} to 1` } as const,
  spinLever('spin1', 'Spin of the larger hole'),
  spinLever('spin2', 'Spin of the smaller hole'),
];
export const bellPair = (title: string) => (l: Levers) => buildPairOfMass(title, BELL_TOTAL, num(l, 'ratio', 1), num(l, 'spin1', 0), num(l, 'spin2', 0));
export const bellTime = (l: Levers): number => pairTimeOfMass(BELL_TOTAL, num(l, 'ratio', 1));

/** A goal: the remnant rings within `tolerance` (a fraction) of `hz`. */
export const ringsAt = (id: string, text: string, hz: number, tolerance: number): GoalDef => pitchGoal(id, text, (f) => Math.abs(f / hz - 1) <= tolerance, (f) => `It rings at about ${hzText(f)}, ${f < hz ? 'below' : 'above'} ${hzText(hz)}.`);

/** The brief of "Ring the bell", with the pitch the levers as set give (QA rev 2: it said 300 Hz whatever they said). */
function bellBrief(l: Levers): string {
  const hz = predictedRingHz(BELL_TOTAL, num(l, 'ratio', 1), num(l, 'spin1', 0), num(l, 'spin2', 0));
  return `Two black holes of ${BELL_TOTAL} solar masses in all are one orbit from merging. The hole they make rings like a struck bell, at a pitch set by its mass and its spin. Set the pair up so that it rings at ${BELL_HZ} Hz, within ${Math.round(BELL_TOLERANCE * 100)} percent. As set, it rings at about ${hzText(hz)}.`;
}

const ringBell: MissionDef = {
  id: 'ring-the-bell',
  title: 'Ring the bell',
  group: 'merger',
  order: 130,
  needs: MERGER_NEEDS,
  brief: bellBrief({}),
  briefFor: (l) => bellBrief(l),
  levers: BELL_LEVERS,
  build: bellPair('Ring the bell'),
  warp: (l) => warpFor(bellTime(l), 25),
  allow: [],
  goals: [ringsAt('pitch', `Make the new hole ring at ${BELL_HZ} Hz, within ${Math.round(BELL_TOLERANCE * 100)} percent`, BELL_HZ, BELL_TOLERANCE)],
  bonus: [ringsAt('pitch-close', 'Within half a percent', BELL_HZ, 0.005)],
  timeLimit: (l) => 1.5 * bellTime(l),
  hints: [
    'The mass hardly changes here, so the pitch is up to the spin of the new hole.',
    'A faster-spinning hole rings higher. Spins along the orbit make the new hole spin faster; spins against it, slower.',
    `Keep the masses equal and give both holes a spin of about ${spinForPitch(BELL_TOTAL, BELL_HZ).toFixed(2)} with the orbit.`,
  ],
  why: 'A black hole that has just formed settles down by ringing: its shape wobbles and sends out waves at a few set frequencies, its quasinormal modes, which depend on nothing but its mass and its spin. A spinning hole is smaller for its mass, and its ringing is dragged round with it, so it rings higher. Turned round, this is how detectors weigh a remnant and measure its spin: from the pitch and the fading of its ring.',
  note: 'merger-ringdown',
  solution: (() => {
    const s = spinForPitch(BELL_TOTAL, BELL_HZ);
    return { levers: { ratio: 1, spin1: s, spin2: s }, steps: () => [], within: 1.5 * bellTime({ ratio: 1 }), look: 2 * 60 };
  })(),
};

// ----- A wobbling orbit -----

const WOBBLE_DEG = 25;
const WOBBLE_BONUS_DEG = 35;
/** The two levers of the wobble, shared with the daily challenge. */
export const WOBBLE_LEVERS = [
  { kind: 'slider', id: 'spin', label: 'Spin of the larger hole', min: 0, max: 0.95, scale: 'linear', digits: 3, initial: 0.5, text: (v: number) => v.toFixed(2) } as const,
  { kind: 'slider', id: 'tilt', label: 'Tilt of its axis from the orbit\'s axis', min: 0, max: 180, scale: 'linear', digits: 3, initial: 0, text: (v: number) => `${v.toFixed(0)} degrees` } as const,
];
export const wobblePair = (title: string) => (l: Levers) => buildWobble(title, num(l, 'spin', 0.5), (num(l, 'tilt', 0) * Math.PI) / 180);

const makeItWobble: MissionDef = {
  id: 'make-it-wobble',
  title: 'Make it wobble',
  group: 'merger',
  order: 135,
  needs: MERGER_NEEDS,
  brief: `A hole of 30 solar masses and one of 20 are on a circle a few seconds from merging; only the larger one spins. Set its spin so that the plane of their orbit tips by more than ${WOBBLE_DEG} degrees before they merge. As set, its axis is along the orbit's, and the plane stays where it is.`,
  levers: WOBBLE_LEVERS,
  build: wobblePair('Make it wobble'),
  warp: () => warpFor(wobbleTime(), 40),
  allow: [],
  goals: [planeTilts({ id: 'tipped', text: `Tip the orbit's plane by more than ${WOBBLE_DEG} degrees by the time the holes merge (judged then)`, a: 'primary', b: 'secondary', degrees: WOBBLE_DEG })],
  bonus: [planeTilts({ id: 'tipped-more', text: `More than ${WOBBLE_BONUS_DEG} degrees`, a: 'primary', b: 'secondary', degrees: WOBBLE_BONUS_DEG })],
  timeLimit: () => 1.5 * wobbleTime(),
  hints: [
    'A spin along the orbit\'s axis only drags the orbit round within its own plane. Tilt it.',
    'The orbit and the spin swing round their sum. The bigger the spin\'s sideways part compared with the orbit\'s own angular momentum, the wider the swing.',
    'Spin it hard, 0.9 or more, and tilt it 90 degrees or a little more.',
  ],
  why: 'A spinning hole drags space round with it, and an orbit whose axis is not lined up with the spin is pulled sideways: the two angular momenta swing round their sum, the total angular momentum, which stays fixed. The plane of the orbit wobbles like a tipped top. As the holes spiral in, the orbit carries less angular momentum and the spin counts for more, so the wobble widens. Detectors see it as a slow beat in the waves\' strength, and it is how they tell that a pair\'s spins were tilted.',
  note: 'motion-spins',
  solution: { levers: { spin: 0.95, tilt: 120 }, steps: () => [], within: 1.5 * wobbleTime(), look: wobbleTime() / 2000 },
};

// ----- The Penrose process -----

const PENROSE_BONUS = 0.2;
const penroseTime = (): number => 200 * PENROSE_HOLE.mass;

const penrose: MissionDef = {
  id: 'penrose',
  title: 'Penrose',
  group: 'orbits',
  order: 25,
  needs: [],
  brief: `A black hole of ${PENROSE_HOLE.mass} solar masses spins at ${PENROSE_HOLE.spin} of the most a hole can. Close to it, inside the ergosphere, space is dragged round so fast that nothing can stand still. A small dense fragment, about five times Jupiter's mass, is set moving round the hole there. Choose where and how fast, so that when the hole swallows it the hole ends up lighter than before.`,
  levers: [
    { kind: 'slider', id: 'radius', label: 'Distance from the centre', min: 1.15, max: 3, scale: 'linear', digits: 3, initial: 1.8, text: (v) => `${v.toFixed(2)} M${v < 2 ? ', inside the ergosphere' : ''}` },
    { kind: 'slider', id: 'speed', label: 'Speed against a local observer', min: 0, max: 0.95, scale: 'linear', digits: 3, initial: 0.3, text: (v) => `${v.toFixed(2)} of light's` },
    { kind: 'choice', id: 'sense', label: 'Moving', options: [{ value: 'with', label: 'With the spin' }, { value: 'against', label: 'Against the spin' }], initial: 'with' },
  ],
  build: (l) => buildPenrose('Penrose', num(l, 'radius', 1.8), num(l, 'speed', 0.3), choice(l, 'sense', ['with', 'against'] as const, 'with') === 'with' ? 1 : -1),
  warp: () => warpFor(penroseTime(), 30),
  allow: [],
  goals: [holeLighter({ id: 'lighter', text: 'Make the hole lighter by feeding it', body: 'fragment', hole: 'hole', bodyMass: PENROSE_ROCK_MASS, fraction: 0 })],
  bonus: [holeLighter({ id: 'much-lighter', text: `Take more than ${Math.round(PENROSE_BONUS * 100)} percent of the fragment's mass from the hole`, body: 'fragment', hole: 'hole', bodyMass: PENROSE_ROCK_MASS, fraction: PENROSE_BONUS })],
  timeLimit: penroseTime,
  hints: [
    'What a hole gains from a body is the body\'s energy counted from far away. The goal shows it before the fragment falls in.',
    'Only inside the ergosphere, within 2 M on the equator, can that energy be negative, and only for a body moving against the spin.',
    'Go deep and fast: about 1.2 M, at 0.9 of light\'s speed, against the spin.',
  ],
  why: 'Inside the ergosphere the dragging of space is so strong that a body moving fast against it has negative energy as counted from far away: it would take energy to bring it out to rest. When the hole swallows it, the hole\'s mass goes down. In Penrose\'s process a body splits there, one piece on such a path falls in, and the other escapes with more energy than the whole had: the extra comes out of the hole\'s spin, which slows. Here only the falling piece is simulated; the fragment\'s make-up is not modelled, only its mass and its path.',
  note: 'kerr-horizon-ergosphere',
  solution: { levers: { radius: 1.2, speed: 0.9, sense: 'against' }, steps: () => [], within: penroseTime(), look: 0.05 * PENROSE_HOLE.mass },
};

/** The missions of Rev 4. */
export const MORE_MISSIONS: readonly MissionDef[] = [penrose, holdPlanets, longFall, twoAtOnce, hearIt, ringBell, makeItWobble];

/** For the daily challenge (daily.ts): shared pieces. */
export { CONCERT_A, status as scoreStatus };
