// The daily challenge (plan T30 Rev 4, backlog C8): one of a few mission templates, with
// parameters drawn from the visitor's local date by a seeded generator, its best score kept in the
// browser, and a line to share with the date and the score. Nothing is sent anywhere.
//
// The one thing to know before changing anything: everything here is a pure function of the date
// key ('2026-12-05'). The same day gives the same challenge on every machine and in every test:
// the seed is the key's FNV-1a hash and the generator is the contracts' `createRng`; no
// Math.random and no clock. Only the controller reads today's date, once, and passes the key in.
// Each template's recorded solution must win for every parameter it can draw (tests/missions).
import { createRng, type Rng } from '../contracts/math';
import { type StorageLike } from '../state/persist';
import { GW_SYSTEM_ID } from '../sim/systems/gw/wire';
import { MERGER_ID } from '../sim/systems/merger/wire';
import { warpFor } from '../scenarios/helpers';
import { firstEvent, ringHz, tiltWatch, planeTilts } from './goals';
import { KICK_LEVERS, KICK_ORBITS, kickKms, kickPair } from './list';
import { BELL_LEVERS, bellPair, bellTime, hzText, ringsAt, spinForPitch, WOBBLE_LEVERS, wobblePair } from './more';
import { pairTime, wobbleTime } from './scenes';
import { type MissionDef, type ScoreDef } from './types';

/** The daily challenge's mission id: one id for every day, so it never mixes with the missions' marks. */
export const DAILY_ID = 'daily';

/** A date as the key of its challenge: 'YYYY-MM-DD' in the visitor's local time. */
export function localDateKey(d: Date): string {
  const p = (n: number): string => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** '2026-12-05' as '5 December 2026'; the key itself if it is not a date. */
export function dateText(key: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return key;
  const month = MONTHS[Number(m[2]) - 1];
  return month ? `${Number(m[3])} ${month} ${m[1]}` : key;
}

/** FNV-1a, 32 bits, over the key's UTF-16 code units: a stable seed from a string. */
export function seedOf(key: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/** An integer from `lo` to `hi` inclusive, stepped by `step`, from one draw. */
const pick = (rng: Rng, lo: number, hi: number, step = 1): number => {
  const count = Math.floor((hi - lo) / step) + 1;
  return lo + step * Math.min(count - 1, Math.floor(rng.next() * count));
};
const MERGER_NEEDS = [MERGER_ID, GW_SYSTEM_ID] as const;
const SCORE_OF_100 = (x: number): string => `${Math.round(x)} of 100`;

export interface DailyTemplate {
  readonly id: string;
  /** The template's parameter, drawn from the day's generator. */
  draw(rng: Rng): number;
  /** The smallest and largest value `draw` can give (tests replay both). */
  readonly range: readonly [number, number];
  mission(param: number): MissionDef;
}

// ----- Ring at a pitch -----

/** The pitch window drawn from, hertz: above the untouched pair's 300 Hz by more than twice the tolerance (so doing nothing never wins), up to what equal spins of 0.95 along the orbit reach. Lower pitches need spins against the orbit, where the fits that place the recorded solution and the simulated remnant differ by more than the 2 percent allowed (245 Hz was missed at 240). */
const BELL_RANGE = [315, 410] as const;
const BELL_DAILY_TOLERANCE = 0.02;

const bell: DailyTemplate = {
  id: 'bell',
  range: BELL_RANGE,
  draw: (rng) => pick(rng, BELL_RANGE[0], BELL_RANGE[1]),
  mission(hz) {
    const s = spinForPitch(60, hz);
    const score: ScoreDef = {
      label: 'Accuracy',
      text: SCORE_OF_100,
      create: () => {
        let value: number | null = null;
        return {
          update(f) {
            for (const e of f.events) if (e.type === 'remnant' && value === null) value = Math.max(0, 100 * (1 - Math.abs(ringHz(e.info) / hz - 1) / BELL_DAILY_TOLERANCE));
            return value;
          },
        };
      },
    };
    return {
      id: DAILY_ID,
      title: `Ring the bell at ${hzText(hz)}`,
      group: 'merger',
      order: 0,
      needs: MERGER_NEEDS,
      brief: `Two black holes of 60 solar masses in all are one orbit from merging. Make the hole they become ring at ${hzText(hz)}, within ${Math.round(BELL_DAILY_TOLERANCE * 100)} percent. You score up to 100 for how close you get.`,
      levers: BELL_LEVERS,
      build: bellPair(`Daily: ring at ${hzText(hz)}`),
      warp: (l) => warpFor(bellTime(l), 25),
      allow: [],
      goals: [ringsAt('pitch', `Make the new hole ring at ${hzText(hz)}, within ${Math.round(BELL_DAILY_TOLERANCE * 100)} percent`, hz, BELL_DAILY_TOLERANCE)],
      bonus: [ringsAt('pitch-close', 'Within half a percent', hz, 0.005)],
      timeLimit: (l) => 1.5 * bellTime(l),
      hints: [
        'With the mass fixed, the pitch follows the new hole\'s spin: faster spinning, higher.',
        'Spins along the orbit raise it; spins against it lower it. Unequal masses lower it too.',
        `Equal masses, both spinning at about ${s.toFixed(2)} ${s >= 0 ? 'with' : 'against'} the orbit.`,
      ],
      why: 'A new black hole settles by ringing at frequencies set only by its mass and spin. A faster-spinning hole is smaller for its mass and rings higher, which is how detectors measure a remnant\'s spin from its ring.',
      note: 'merger-ringdown',
      solution: { levers: { ratio: 1, spin1: s, spin2: s }, steps: () => [], within: 1.5 * bellTime({ ratio: 1 }), look: 2 * 60 },
      score,
    };
  },
};

// ----- Kick at a speed -----

const KICK_RANGE = [1500, 3000] as const;

const kick: DailyTemplate = {
  id: 'kick',
  range: KICK_RANGE,
  draw: (rng) => pick(rng, KICK_RANGE[0], KICK_RANGE[1], 100),
  mission(kms) {
    const text = kms.toLocaleString('en-US');
    const score: ScoreDef = {
      label: 'Kick',
      text: (x) => `${Math.round(x).toLocaleString('en-US')} km/s`,
      create: () => {
        let value: number | null = null;
        return {
          update(f) {
            for (const e of f.events) if (e.type === 'remnant' && value === null) value = kickKms(e.info);
            return value;
          },
        };
      },
    };
    const within = 1.5 * pairTime(1, KICK_ORBITS);
    return {
      id: DAILY_ID,
      title: `Kick it out faster than ${text} km/s`,
      group: 'merger',
      order: 0,
      needs: MERGER_NEEDS,
      brief: `Two equal holes of 30 solar masses each, a few orbits from merging. Set their spins so that the hole they become recoils at more than ${text} km/s. Your score is the kick: the faster, the better.`,
      levers: KICK_LEVERS,
      build: kickPair(`Daily: kick faster than ${text} km/s`),
      warp: () => warpFor(pairTime(1, KICK_ORBITS), 25),
      allow: [],
      goals: [firstEvent({ id: 'kick', text: `Kick the remnant out faster than ${text} km/s`, type: 'remnant', judge: (e) => {
        const v = kickKms(e.info);
        return { ok: v > kms, detail: `The remnant was kicked at about ${Math.round(v).toLocaleString('en-US')} km/s`, why: `The remnant was kicked at only about ${Math.round(v).toLocaleString('en-US')} km/s.` };
      } })],
      bonus: [],
      timeLimit: () => within,
      hints: [
        'Spins along the orbit\'s axis kick little; spins lying in the orbit\'s plane can kick hard.',
        'Point the two spins opposite ways in the plane, and spin both hard.',
        'Spin 0.9, in the plane, opposite ways; most angles work, but not those around 130 degrees.',
      ],
      why: 'Spins lying in the orbit\'s plane and pointing opposite ways make the last orbits throw their waves out more strongly on one side of the plane; the waves carry momentum, and the new hole recoils the other way, up to a few thousand km/s.',
      note: 'merger-kick',
      solution: { levers: { size: 0.9, direction: 'plane-opposite', angle: 0 }, steps: () => [], within, look: 2 * 60 },
      score,
    };
  },
};

// ----- Tip the orbit by an angle -----

const WOBBLE_RANGE = [15, 35] as const;

const wobble: DailyTemplate = {
  id: 'wobble',
  range: WOBBLE_RANGE,
  draw: (rng) => pick(rng, WOBBLE_RANGE[0], WOBBLE_RANGE[1]),
  mission(deg) {
    const score: ScoreDef = {
      label: 'Tilt',
      text: (x) => `${Math.round(x)} degrees`,
      create: () => {
        const watch = tiltWatch('primary', 'secondary');
        return { update: (f) => watch.update(f) };
      },
    };
    return {
      id: DAILY_ID,
      title: `Tip the orbit by ${deg} degrees`,
      group: 'merger',
      order: 0,
      needs: MERGER_NEEDS,
      brief: `A hole of 30 solar masses and one of 20 are on a circle a few seconds from merging; only the larger one spins. Set its spin so that their orbit's plane tips by more than ${deg} degrees before they merge. Your score is the largest tilt reached.`,
      levers: WOBBLE_LEVERS,
      build: wobblePair(`Daily: tip the orbit by ${deg} degrees`),
      warp: () => warpFor(wobbleTime(), 40),
      allow: [],
      goals: [planeTilts({ id: 'tipped', text: `Tip the orbit's plane by more than ${deg} degrees by the time the holes merge (judged then)`, a: 'primary', b: 'secondary', degrees: deg })],
      bonus: [],
      timeLimit: () => 1.5 * wobbleTime(),
      hints: [
        'A spin along the orbit\'s axis tips nothing. Tilt it.',
        'The bigger the spin\'s sideways part, the wider the wobble.',
        'Spin 0.95, tilted about 120 degrees from the orbit\'s axis, gives about 40 degrees.',
      ],
      why: 'A tilted spin drags the orbit sideways, and the orbit and the spin swing round their fixed sum like a tipped top. The wobble widens as the orbit shrinks and the spin counts for more.',
      note: 'motion-spins',
      solution: { levers: { spin: 0.95, tilt: 120 }, steps: () => [], within: 1.5 * wobbleTime(), look: wobbleTime() / 2000 },
      score,
    };
  },
};

export const DAILY_TEMPLATES: readonly DailyTemplate[] = [bell, kick, wobble];

export interface Daily {
  /** The date key, 'YYYY-MM-DD'. */
  readonly key: string;
  readonly template: string;
  readonly param: number;
  readonly mission: MissionDef;
}

/** The challenge of a day: the first draw picks the template, the second its parameter. */
export function dailyFor(key: string): Daily {
  const rng = createRng(seedOf(key));
  const t = DAILY_TEMPLATES[Math.min(DAILY_TEMPLATES.length - 1, Math.floor(rng.next() * DAILY_TEMPLATES.length))]!;
  const param = t.draw(rng);
  return { key, template: t.id, param, mission: t.mission(param) };
}

/** The line a visitor can copy to share a result: the date, the challenge and the score, plain text. */
export function shareLine(daily: Daily, score: number): string {
  const s = daily.mission.score;
  return `Ergosphere daily challenge, ${dateText(daily.key)}: ${daily.mission.title}. ${s ? s.label : 'Score'}: ${s ? s.text(score) : String(score)}.`;
}

// ----- Best scores, kept in the browser -----

/** Its own key, apart from the missions' marks. */
export const DAILY_KEY = 'ergosphere.missions.daily.v1';
/** Days kept: the newest this many. */
const KEEP_DAYS = 60;

export type DailyBests = Readonly<Record<string, number>>;

/** The best scores in `storage` by date key, keeping only well-formed entries; never throws. */
export function readBests(storage: StorageLike | null): DailyBests {
  if (!storage) return {};
  let raw: unknown;
  try {
    const text = storage.getItem(DAILY_KEY);
    if (text === null) return {};
    raw = JSON.parse(text);
  } catch {
    return {};
  }
  const best = typeof raw === 'object' && raw !== null ? (raw as { best?: unknown }).best : null;
  if (typeof best !== 'object' || best === null || Array.isArray(best)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(best as Record<string, unknown>)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(k) && typeof v === 'number' && Number.isFinite(v)) out[k] = v;
  }
  return out;
}

/** The bests with this day's score recorded if it beats the day's best; the oldest days beyond `KEEP_DAYS` dropped. */
export function withScore(bests: DailyBests, key: string, score: number): DailyBests {
  if (!Number.isFinite(score)) return bests;
  const before = bests[key];
  const next: Record<string, number> = { ...bests, [key]: before === undefined ? score : Math.max(before, score) };
  const keys = Object.keys(next).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_DAYS))) delete next[k];
  return next;
}

/** Write the bests; false when storage refused or is not there. */
export function writeBests(storage: StorageLike | null, bests: DailyBests): boolean {
  if (!storage) return false;
  try {
    storage.setItem(DAILY_KEY, JSON.stringify({ v: 1, best: bests }));
    return true;
  } catch {
    return false;
  }
}
