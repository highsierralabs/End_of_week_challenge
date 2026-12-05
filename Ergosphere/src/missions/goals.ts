// The goal library of the missions (plan T30): each function makes a goal, a pure judge of the
// stream of snapshots and events that keeps a little state between frames. Nothing here sends a
// command or reads a clock; the same frames give the same verdict in the app and in Node.
//
// The one thing to know before changing anything: a goal must be fair to a coarse stream. The
// app looks once per drawn frame, which at a high time warp can be a sizeable part of an orbit,
// so a goal never relies on catching an instant (the exact moment of closest approach): it
// counts what cannot be missed (the radial motion turning from in to out between two looks), or
// it reads a quantity the worker computed exactly (an event, an energy, a fate decided in
// advance). A sampled distance is an upper bound on the true closest approach, so a "came
// within" goal may be met a frame late but never falsely.
import { cross, dot, normalize, sub, type Vec3 } from '../contracts/math';
import { type SimEvent, OFF_CHI, OFF_MASS, OFF_POS, OFF_VEL, indexOfBody, numOf, vecOf, type SimSnapshot } from '../contracts/sim';
import { kerrHole } from '../physics/kerr/field';
import { simplePrecessionRate } from '../physics/nbody/spin';
import { ringdownFrequencyHertz } from '../physics/merger/qnm';
import { orbitFacts, type OrbitFacts } from '../physics/probe/orbit';
import { type Fate } from '../physics/tidal/index';
import { probeExtraOf, type ProbeReadout } from '../sim/systems/probe/types';
import { TDE_SYSTEM_ID, type TdeEncounter, type TdeExtra } from '../sim/systems/tde/protocol';
import { type Format, type Frame, type GoalDef, type GoalStatus, type GoalTracker } from './types';

const TURN = 2 * Math.PI;
/** A closest or farthest point counts only if the distance swung by at least this factor since the last one. */
const HYSTERESIS = 1.02;
const clamp01 = (x: number): number => (x > 0 ? (x < 1 ? x : 1) : 0);

export const status = (progress: number, met: boolean, failed: string | null = null, detail: string | null = null): GoalStatus => ({ progress: clamp01(progress), met, failed, detail });

/** A goal from a name, a text and a tracker factory. */
export function goal(id: string, text: string, create: () => GoalTracker): GoalDef {
  return { id, text, create };
}

/** A tracker from a plain function of the frame. */
const tracker = (update: (frame: Frame) => GoalStatus): GoalTracker => ({ update });

/** Position and velocity of body `id` relative to body `around`, or null when either is gone. */
export function relative(s: SimSnapshot, id: string, around: string): { r: Vec3; v: Vec3; m: number } | null {
  const i = indexOfBody(s, id);
  const j = indexOfBody(s, around);
  if (i < 0 || j < 0) return null;
  return { r: sub(vecOf(s, i, OFF_POS), vecOf(s, j, OFF_POS)), v: sub(vecOf(s, i, OFF_VEL), vecOf(s, j, OFF_VEL)), m: numOf(s, i, OFF_MASS) + numOf(s, j, OFF_MASS) };
}

/** Newtonian energy per unit reduced mass of the pair: negative means bound (to the accuracy of the weak field). */
export function pairEnergy(s: SimSnapshot, id: string, around: string): number | null {
  const rel = relative(s, id, around);
  if (!rel) return null;
  const d = Math.hypot(rel.r[0], rel.r[1], rel.r[2]);
  return d > 0 ? 0.5 * dot(rel.v, rel.v) - rel.m / d : null;
}

/** The mass of a body in a snapshot, or 0 when it is gone. */
export function massOf(s: SimSnapshot, id: string): number {
  const i = indexOfBody(s, id);
  return i < 0 ? 0 : numOf(s, i, OFF_MASS);
}

/** Lengths in gravitational radii of a hole, as missions talk about them. */
export const inM = (length: number, holeMass: number): string => `${(length / holeMass).toFixed(length / holeMass < 10 ? 1 : 0)} M`;

/** A rule, not a target: met while `body` is still there; lost when an event or its absence says it was swallowed or destroyed. */
export function survives(body: string, name: string): GoalDef {
  return goal(`survives-${body}`, `Keep the ${name} out of the hole`, () => tracker((f) => {
    for (const e of f.events) {
      if ((e.type === 'capture' || e.type === 'probe-lost' || e.type === 'swallowed-whole') && e.bodyId === body) return status(0, false, `The ${name} fell into the hole.`);
      if (e.type === 'collision' && e.absorbedId === body) return status(0, false, `The ${name} ran into something.`);
    }
    if (indexOfBody(f.snapshot, body) < 0) return status(0, false, `The ${name} is gone.`);
    return status(1, true);
  }));
}

/**
 * The free path of a light body round a hole with its spin along +z (the hole's frame up to a
 * shift and a drift): plan T19's turning points of the Kerr geodesic through the body's present
 * position and velocity. Exact for a test body, so a coarse look loses nothing.
 */
export function geodesicFacts(s: SimSnapshot, body: string, hole: string): OrbitFacts | null {
  const rel = relative(s, body, hole);
  const j = indexOfBody(s, hole);
  if (!rel || j < 0) return null;
  const mass = numOf(s, j, OFF_MASS);
  const facts = orbitFacts(rel.r, rel.v, kerrHole(mass, vecOf(s, j, OFF_CHI)[2]));
  // Rev 2: a state that is not a timelike geodesic (a speed at or past light's against the local
  // observer, which a coarse Newtonian body can reach near a horizon) has no turning points to read.
  return facts.timelike ? facts : null;
}

/**
 * Count passes of `body` through its closest point to the hole `around`: the radial velocity
 * turning from inward to outward between two looks, which no look can miss. With `within`, the
 * goal also needs the path's closest approach (from `geodesicFacts`) inside that radius.
 */
export function closePasses(opts: { readonly id: string; readonly body: string; readonly around: string; readonly count: number; readonly within?: number; readonly text: string }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let lastRadial: number | null = null;
    let passes = 0;
    let deepest = Infinity;
    let holeMass = 1;
    let farthest = 0;
    return tracker((f) => {
      const rel = relative(f.snapshot, opts.body, opts.around);
      if (rel) {
        holeMass = massOf(f.snapshot, opts.around) || holeMass;
        const facts = geodesicFacts(f.snapshot, opts.body, opts.around);
        if (facts && facts.periapsis !== null) deepest = Math.min(deepest, facts.periapsis);
        const d = Math.hypot(rel.r[0], rel.r[1], rel.r[2]);
        farthest = Math.max(farthest, d);
        const radial = dot(rel.r, rel.v);
        // A pass counts only after a real swing in and out: on a near-circular orbit the radial
        // speed is rounding noise and changes sign at random.
        if (lastRadial !== null && lastRadial < 0 && radial >= 0 && farthest > HYSTERESIS * d) {
          passes++;
          farthest = d;
        }
        lastRadial = radial;
      }
      const depth = Number.isFinite(deepest) ? `; closest approach about ${inM(deepest, holeMass)}` : '';
      const detail = `${passes} of ${opts.count} passes${depth}`;
      if (opts.within !== undefined && Number.isFinite(deepest) && deepest >= opts.within && passes >= 1) {
        return status(0, false, `The orbit does not come within ${inM(opts.within, holeMass)}: its closest approach is about ${inM(deepest, holeMass)}.`, detail);
      }
      return status(passes / opts.count, passes >= opts.count, null, detail);
    });
  });
}

/** Met once the free path of `body` round the hole `around` has had its closest approach inside `radius`. */
export function dipsInside(opts: { readonly id: string; readonly body: string; readonly around: string; readonly radius: number; readonly text: string }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let deepest = Infinity;
    let holeMass = 1;
    return tracker((f) => {
      const facts = geodesicFacts(f.snapshot, opts.body, opts.around);
      if (facts && facts.periapsis !== null) {
        holeMass = massOf(f.snapshot, opts.around) || holeMass;
        deepest = Math.min(deepest, facts.periapsis);
      }
      return status(deepest < opts.radius ? 1 : 0, deepest < opts.radius, null, Number.isFinite(deepest) ? `Closest approach about ${inM(deepest, holeMass)}` : null);
    });
  });
}

/**
 * The orbit of `body` round `around` turns (precesses) by `turns` full turns within `maxOrbits`
 * orbits. The turn is read at each farthest point, as the angle swept since the first one less a
 * full turn per orbit. It is read there and not at the closest point because there the body
 * moves slowest: a coarse look moves each reading by at most one look's sweep, which at the
 * farthest point is small.
 */
export function precesses(opts: { readonly body: string; readonly around: string; readonly turns: number; readonly maxOrbits: number; readonly text: string; readonly id?: string }): GoalDef {
  return goal(opts.id ?? `precesses-${opts.body}`, opts.text, () => {
    let e1: Vec3 | null = null;
    let e2: Vec3 | null = null;
    let lastAngle = 0;
    let swept = 0;
    let lastRadial: number | null = null;
    let first: number | null = null;
    let orbits = 0;
    let turned = 0;
    let nearest = Infinity;
    return tracker((f) => {
      const rel = relative(f.snapshot, opts.body, opts.around);
      if (rel) {
        if (!e1 || !e2) {
          // The plane of the orbit, fixed at the first look.
          const n = normalize(cross(rel.r, rel.v));
          e1 = normalize(rel.r);
          e2 = cross(n, e1);
          lastAngle = 0;
        }
        const angle = Math.atan2(dot(rel.r, e2), dot(rel.r, e1));
        let step = angle - lastAngle;
        if (step > Math.PI) step -= TURN;
        if (step < -Math.PI) step += TURN;
        swept += step;
        lastAngle = angle;
        const d = Math.hypot(rel.r[0], rel.r[1], rel.r[2]);
        nearest = Math.min(nearest, d);
        const radial = dot(rel.r, rel.v);
        if (lastRadial !== null && lastRadial > 0 && radial <= 0 && d > HYSTERESIS * nearest) {
          nearest = d;
          if (first === null) first = swept;
          else {
            orbits++;
            turned = swept - first - TURN * orbits;
          }
        }
        lastRadial = radial;
      }
      const deg = Math.round((turned * 180) / Math.PI);
      const detail = `Turned about ${deg} degrees in ${orbits} ${orbits === 1 ? 'orbit' : 'orbits'}`;
      const met = turned >= opts.turns * TURN && orbits <= opts.maxOrbits;
      if (!met && orbits >= opts.maxOrbits) return status(turned / (opts.turns * TURN), false, `After ${opts.maxOrbits} orbits the orbit had turned only about ${deg} degrees.`, detail);
      return status(turned / (opts.turns * TURN), met, null, detail);
    });
  });
}

/**
 * The first event of `type` (optionally about one body) decides: `judge` says whether it meets
 * the goal and what its numbers were. Before it, progress is 0.
 */
export function firstEvent<T extends SimEvent['type']>(opts: {
  readonly id: string;
  readonly text: string;
  readonly type: T;
  readonly about?: (event: Extract<SimEvent, { type: T }>) => boolean;
  readonly judge: (event: Extract<SimEvent, { type: T }>, format: Format) => { readonly ok: boolean; readonly detail: string; readonly why?: string };
}): GoalDef {
  return goal(opts.id, opts.text, () => {
    let verdict: GoalStatus | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      for (const e of f.events) {
        if (e.type !== opts.type) continue;
        const event = e as Extract<SimEvent, { type: T }>;
        if (opts.about && !opts.about(event)) continue;
        const j = opts.judge(event, f.format);
        verdict = j.ok ? status(1, true, null, j.detail) : status(0, false, j.why ?? j.detail, j.detail);
        return verdict;
      }
      return status(0, false);
    });
  });
}

/** The tidal-disruption system's encounter of `body`, once it has been decided. */
export function encounterOf(s: SimSnapshot, body: string): TdeEncounter | null {
  const x = s.extras[TDE_SYSTEM_ID] as TdeExtra | undefined;
  if (!x || !Array.isArray(x.encounters)) return null;
  return x.encounters.find((e) => e.bodyId === body) ?? null;
}

/** The encounter of `body` with the heavy body `heavyId`, or null. */
function encounterWith(s: SimSnapshot, body: string, heavyId: string): TdeEncounter | null {
  const x = s.extras[TDE_SYSTEM_ID] as TdeExtra | undefined;
  if (!x || !Array.isArray(x.encounters)) return null;
  return x.encounters.find((e) => e.bodyId === body && e.heavyId === heavyId) ?? null;
}

/** Why a star swallowed whole fails a goal (Rev 7): by its cause, and for a goal that wanted it swallowed, a plunge below the Hills mass. */
const SWALLOWED_WHY = {
  hills: 'The star was swallowed whole before its tides could tear it: the hole is above its Hills mass.',
  plunge: 'The star fell straight in and was swallowed whole before its tides could spread it into a stream.',
  unknown: 'The star was swallowed whole before its tides could tear it: the hole is above its Hills mass, or the star fell straight in.',
  'below-hills': 'The star fell straight in and vanished, but this hole is below its Hills mass: its tides were already pulling the star apart on the way in. Try a heavier hole.',
} as const;

const FATE_WORDS: Readonly<Record<Fate, string>> = {
  untouched: 'passed by untouched',
  partial: 'lost its outer layers and kept a core',
  disrupted: 'was torn apart completely',
  'swallowed-whole': 'was swallowed whole',
};

/**
 * The fate of `body`'s pass by a hole, as the disruption system judges it from the orbit when
 * the star comes within three tidal radii (plan T21's thresholds on the penetration factor):
 * met when it is one of `wanted`, once the pass has happened.
 */
export function fateIs(opts: { readonly id: string; readonly text: string; readonly body: string; readonly wanted: readonly Fate[] }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let verdict: GoalStatus | null = null;
    /** The hole that swallowed the star whole, once its event has been seen (Rev 7): it stays the verdict's cause. */
    let swallowedBy: string | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      for (const e of f.events) if (e.type === 'swallowed-whole' && e.bodyId === opts.body && swallowedBy === null) swallowedBy = e.holeId;
      const enc = (swallowedBy !== null ? encounterWith(f.snapshot, opts.body, swallowedBy) : null) ?? encounterOf(f.snapshot, opts.body);
      if (swallowedBy === null && enc?.state === 'swallowed') swallowedBy = enc.heavyId;
      if (swallowedBy !== null) {
        // Rev 7 (final review finding 2): a star swallowed whole is judged by that, whatever comes
        // after (the core's capture, an encounter whose fate is T21's `disrupted`). The worker
        // swallows a star whole in two cases (T22 Rev 9): a hole above the star's Hills mass (fate
        // `swallowed-whole`), or an orbit that falls straight in (fate `disrupted`, no closest
        // approach). Before, a plunge at the swallow mission's million suns was reported as "torn
        // apart completely" once the capture had taken the star.
        // A goal that wants the star swallowed whole is met only above the Hills mass, and then, as
        // before, once the visitor has seen the star go (below); a plunge into a lighter hole fails
        // it, because the tides were already tearing the star on the way in (the mission's lesson).
        const cause = enc === null || enc.heavyId !== swallowedBy ? 'unknown' : enc.fate === 'swallowed-whole' ? 'hills' : 'plunge';
        const wantsWhole = opts.wanted.includes('swallowed-whole');
        if (!wantsWhole || cause === 'plunge') {
          const detail = cause === 'hills' ? 'Swallowed whole, the hole above the star\'s Hills mass' : cause === 'plunge' ? 'Swallowed whole, falling straight in' : 'Swallowed whole';
          verdict = status(0, false, SWALLOWED_WHY[wantsWhole ? 'below-hills' : cause], detail);
          return verdict;
        }
      }
      if (!enc) return status(0, false);
      const beta = Number.isFinite(enc.beta) ? `penetration factor about ${enc.beta.toFixed(2)}` : 'on a plunging orbit';
      // The fate is decided on the way in; the verdict waits until the visitor has seen it
      // happen: the star (or its gas's centre) past its closest point, or gone into the hole.
      const rel = relative(f.snapshot, opts.body, enc.heavyId);
      const happened = rel === null || dot(rel.r, rel.v) >= 0;
      if (!happened) return status(0.5, false, null, `On its way in (${beta})`);
      const detail = `The star ${FATE_WORDS[enc.fate]} (${beta})`;
      verdict = opts.wanted.includes(enc.fate) ? status(1, true, null, detail) : status(0, false, `The star ${FATE_WORDS[enc.fate]}.`, detail);
      return verdict;
    });
  });
}

/** The piloted probe's read-out in a frame, or null. */
export function shipOf(f: Frame): ProbeReadout | null {
  return probeExtraOf(f.snapshot.extras)?.ship ?? null;
}

/** Speed far away from energy per unit rest mass (E = Lorentz factor at infinity), units of c. */
export const speedAtInfinity = (energy: number): number => (energy > 1 ? Math.sqrt(1 - 1 / (energy * energy)) : 0);

/**
 * The ship leaves: its path is unbound, its engine is off and it is farther out than `radius`
 * (in units of the hole's mass) and moving away, with a speed far away of at least `speed`.
 * The energy is conserved along a free path, so the speed far away is known long before the
 * ship gets there.
 */
export function shipLeaves(opts: { readonly id: string; readonly text: string; readonly radiusM: number; readonly speed?: number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let start: number | null = null;
    let verdict: GoalStatus | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      const ship = shipOf(f);
      if (!ship || !ship.orbit) return status(0, false);
      if (start === null) start = speedAtInfinity(ship.orbit.energy);
      const vInf = ship.orbit.kind === 'unbound' ? speedAtInfinity(ship.orbit.energy) : 0;
      const far = ship.holeMass > 0 ? ship.radius / ship.holeMass : 0;
      const free = ship.engine === 'off' && ship.orbit.kind === 'unbound';
      const rel = ship.holeId !== null ? relative(f.snapshot, ship.id, ship.holeId) : null;
      const outward = rel !== null && dot(rel.r, rel.v) > 0;
      const detail = `Speed far away about ${f.format(vInf, 'speed')}${start !== null ? ` (arrived at ${f.format(start, 'speed')})` : ''}`;
      if (free && outward && far > opts.radiusM) {
        const ok = opts.speed === undefined || vInf >= opts.speed;
        verdict = ok ? status(1, true, null, detail) : status(0, false, `The ship left at about ${f.format(vInf, 'speed')}, short of ${f.format(opts.speed ?? 0, 'speed')}.`, detail);
        return verdict;
      }
      const progress = opts.speed !== undefined ? Math.min(far / opts.radiusM, vInf / opts.speed) : far / opts.radiusM;
      return status(progress, false, null, detail);
    });
  });
}

/** A rule: the ship's delta-v (all burns summed as rapidity, units of c) stays within `budget`. */
export function deltaVWithin(budget: number, id = 'delta-v'): GoalDef {
  return goal(id, `Use at most ${budget.toFixed(3)} c of delta-v`, () => tracker((f) => {
    const ship = shipOf(f);
    const used = ship ? ship.deltaV : 0;
    const detail = `Delta-v used about ${used.toFixed(3)} c of ${budget.toFixed(3)} c`;
    return used > budget ? status(1, false, `The engines used about ${used.toFixed(3)} c of delta-v, more than the ${budget.toFixed(3)} c allowed.`, detail) : status(1, true, null, detail);
  }));
}

/** Met once the ship has been seen inside `radiusM` gravitational radii (Boyer-Lindquist radius) of its hole. */
export function shipWithin(opts: { readonly id: string; readonly text: string; readonly radiusM: number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let closest = Infinity;
    let start: number | null = null;
    return tracker((f) => {
      const ship = shipOf(f);
      if (ship && ship.holeMass > 0) {
        const r = ship.radius / ship.holeMass;
        if (start === null) start = r;
        closest = Math.min(closest, r);
      }
      const progress = start === null ? 0 : start <= opts.radiusM ? 1 : (start - closest) / (start - opts.radiusM);
      return status(progress, closest < opts.radiusM, null, Number.isFinite(closest) ? `Closest so far about ${closest.toFixed(2)} M` : null);
    });
  });
}

/**
 * The ship's clock runs at most `rate` times the far clock, without a break, for `duration`
 * of far-away time. A look where it runs faster starts the count again.
 */
export function clockHeld(opts: { readonly id: string; readonly text: string; readonly rate: number; readonly duration: number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let since: number | null = null;
    let best = 0;
    return tracker((f) => {
      const ship = shipOf(f);
      const t = f.snapshot.t;
      if (!ship || ship.inside) return status(best / opts.duration, false);
      if (ship.rate <= opts.rate) {
        if (since === null) since = t;
        best = Math.max(best, t - since);
      } else since = null;
      const detail = `Clock rate about ${ship.rate.toFixed(3)} of the far clock's`;
      return status(best / opts.duration, best >= opts.duration, null, detail);
    });
  });
}

/**
 * Once the thief `to` is on its way out from `from` and farther than `distance`: `body` must be
 * bound to `to`, and `from` must not be (the thief left alone). Bound means a negative two-body
 * energy, which at these distances is the weak field's own test. Rev 2: the verdict waits for
 * the way out (the separation growing), so a thief that starts beyond `distance` on its way in
 * is judged after its closest approach, not at once.
 */
export function captured(opts: { readonly id: string; readonly text: string; readonly body: string; readonly to: string; readonly from: string; readonly distance: number; readonly names: Readonly<Record<string, string>> }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let verdict: GoalStatus | null = null;
    /** The least separation seen so far: the closest approach, once the thief is leaving. */
    let closest: number | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      const s = f.snapshot;
      for (const e of f.events) {
        if ((e.type === 'capture' && e.bodyId === opts.body) || (e.type === 'collision' && e.absorbedId === opts.body)) {
          verdict = status(0, false, `${opts.names[opts.body]} was destroyed.`, null);
          return verdict;
        }
      }
      const sep = relative(s, opts.to, opts.from);
      if (!sep) return status(0, false);
      const d = Math.hypot(sep.r[0], sep.r[1], sep.r[2]);
      closest = closest === null ? d : Math.min(closest, d);
      const leaving = dot(sep.r, sep.v) > 0;
      const bodyToThief = pairEnergy(s, opts.body, opts.to);
      const fromToThief = pairEnergy(s, opts.from, opts.to);
      if (bodyToThief === null) return status(0, false);
      const held = bodyToThief < 0;
      const detail = `${opts.names[opts.body]} is ${held ? 'bound to' : 'free of'} the ${opts.names[opts.to]?.toLowerCase()}`;
      // Until the thief is leaving and far away nothing is settled: half the bar for holding on so
      // far, the rest for how far it has gone out from its closest approach.
      if (!leaving || d < opts.distance) {
        const out = leaving ? clamp01((d - closest) / Math.max(1e-30, opts.distance - closest)) : 0;
        return status((held ? 0.5 : 0) + 0.5 * out, false, null, detail);
      }
      const alone = fromToThief === null || fromToThief > 0;
      verdict = held && alone
        ? status(1, true, null, detail)
        : status(0, false, held ? `The ${opts.names[opts.to]?.toLowerCase()} took the ${opts.names[opts.from]} too.` : `${opts.names[opts.body]} stayed behind.`, detail);
      return verdict;
    });
  });
}

// ----- Rev 4: goals of the second set of missions -----

/** Orbital period of `body` about `around` from their two-body energy (Kepler's third law), or null when unbound or gone. */
export function periodOf(s: SimSnapshot, body: string, around: string): number | null {
  const rel = relative(s, body, around);
  const e = pairEnergy(s, body, around);
  if (!rel || e === null || !(e < 0)) return null;
  const a = -rel.m / (2 * e);
  return TURN * Math.sqrt((a * a * a) / rel.m);
}

/**
 * Once the intruder is on its way out from `around` and farther than `distance`: every one of
 * `bodies` still bound to `around` (a negative two-body energy, the weak field's own test once
 * the intruder's pull has faded). A body destroyed on the way loses at once.
 */
export function keptBound(opts: { readonly id: string; readonly text: string; readonly bodies: readonly string[]; readonly around: string; readonly intruder: string; readonly distance: number; readonly names: Readonly<Record<string, string>> }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let verdict: GoalStatus | null = null;
    let closest: number | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      for (const e of f.events) {
        const gone = e.type === 'capture' ? e.bodyId : e.type === 'collision' ? e.absorbedId : null;
        if (gone !== null && opts.bodies.includes(gone)) {
          verdict = status(0, false, `${opts.names[gone] ?? gone} was destroyed.`, null);
          return verdict;
        }
      }
      const s = f.snapshot;
      const lost = opts.bodies.filter((id) => {
        const e = pairEnergy(s, id, opts.around);
        return e === null || !(e < 0);
      });
      const detail = lost.length === 0 ? `All ${opts.bodies.length} still go round the ${opts.names[opts.around] ?? opts.around}` : `Not bound now: ${lost.map((id) => opts.names[id] ?? id).join(', ')}`;
      const sep = relative(s, opts.intruder, opts.around);
      if (!sep) return status(0, false, null, detail);
      const d = Math.hypot(sep.r[0], sep.r[1], sep.r[2]);
      closest = closest === null ? d : Math.min(closest, d);
      const leaving = dot(sep.r, sep.v) > 0;
      if (!leaving || d < opts.distance) {
        const out = leaving ? clamp01((d - closest) / Math.max(1e-30, opts.distance - closest)) : 0;
        return status(0.5 * out + 0.5 * (1 - lost.length / opts.bodies.length), false, null, detail);
      }
      verdict = lost.length === 0
        ? status(1, true, null, detail)
        : status(0, false, `${lost.length === 1 ? 'One planet was' : `${lost.length} planets were`} set loose: ${lost.map((id) => opts.names[id] ?? id).join(', ')}.`, detail);
      return verdict;
    });
  });
}

/** Met while the orbital period of `body` about `around` stands within `within` (a fraction) of what it was at the first look. Meant as a bonus: read at the win. */
export function periodHeld(opts: { readonly id: string; readonly text: string; readonly body: string; readonly around: string; readonly within: number; readonly name: string }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let first: number | null = null;
    return tracker((f) => {
      const p = periodOf(f.snapshot, opts.body, opts.around);
      if (p === null) return status(0, false, null, `${opts.name} is not bound now`);
      if (first === null) first = p;
      const change = p / first - 1;
      const ok = Math.abs(change) <= opts.within;
      return status(ok ? 1 : 0, ok, null, `${opts.name}'s year is about ${(100 * Math.abs(change)).toFixed(1)} percent ${change >= 0 ? 'longer' : 'shorter'} than it was`);
    });
  });
}

/**
 * The piloted ship's own time inside the horizon, from the moment it crossed (plan T19's
 * `tauAtHorizon`, or the first look inside if the worker did not see the crossing, which can only
 * shorten the count) to the end of the ride: met when it reaches `need(holeMass)` sim times.
 */
export function timeInside(opts: { readonly id: string; readonly text: string; readonly need: (holeMass: number) => number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let entered: number | null = null;
    let holeMass = 0;
    let verdict: GoalStatus | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      const extra = probeExtraOf(f.snapshot.extras);
      const ship = extra?.ship ?? null;
      if (ship && ship.holeMass > 0) holeMass = ship.holeMass;
      const need = opts.need(holeMass > 0 ? holeMass : 1);
      const lost = extra?.lost ?? null;
      if (lost) {
        if (holeMass === 0 && lost.holeId !== null) holeMass = massOf(f.snapshot, lost.holeId);
        const needed = opts.need(holeMass > 0 ? holeMass : 1);
        const crossed = lost.tauAtHorizon ?? entered;
        if (crossed === null) {
          verdict = status(0, false, 'The ride ended without crossing the horizon.', null);
          return verdict;
        }
        const inside = Math.max(0, lost.tau - crossed);
        const detail = `About ${f.format(inside, 'time', 3)} of your own time inside${holeMass > 0 ? ` (${(inside / holeMass).toFixed(2)} M)` : ''}`;
        verdict = inside >= needed ? status(1, true, null, detail) : status(inside / needed, false, `The ride ended after about ${f.format(inside, 'time', 3)} of your own time inside, short of ${f.format(needed, 'time', 3)}.`, detail);
        return verdict;
      }
      if (!ship) return status(0, false);
      if (!ship.inside) return status(0, false, null, `Outside the horizon, about ${(ship.radius / Math.max(1e-300, ship.holeMass)).toFixed(2)} M from the centre`);
      if (entered === null) entered = ship.tau;
      const inside = ship.tau - entered;
      const left = ship.remaining !== null ? `; about ${f.format(ship.remaining, 'time', 2)} left` : '';
      return status(inside / need, false, null, `About ${f.format(inside, 'time', 3)} of your own time inside${left}`);
    });
  });
}

/** The angle, degrees, between two directions. */
const angleDeg = (a: Vec3, b: Vec3): number => {
  const c = dot(normalize(a), normalize(b));
  return (Math.acos(c > 1 ? 1 : c < -1 ? -1 : c) * 180) / Math.PI;
};

/** One look at a precessing pair: the orbit's axis, the total angular momentum's axis, and how fast the one turns about the other. */
interface ConeLook {
  readonly t: number;
  /** Unit orbital axis (Newtonian L = mu r x v). */
  readonly l: Vec3;
  /** Unit total angular momentum J = L + S_a + S_b; null when J vanishes or lies along L (no cone to speak of). */
  readonly j: Vec3 | null;
  /** Rate at which L turns about J, radians per sim time (plan T07's `simplePrecessionRate`, Kidder 1995 eq 2.14). */
  readonly rate: number;
}

/** Polar angle and azimuth of unit `u` about unit axis `j`, with `x` a fixed unit vector across `j`. */
const onCone = (u: Vec3, j: Vec3, x: Vec3, y: Vec3): { theta: number; phi: number } => {
  const c = dot(u, j);
  return { theta: Math.acos(c > 1 ? 1 : c < -1 ? -1 : c), phi: Math.atan2(dot(u, y), dot(u, x)) };
};

/**
 * The largest angle, degrees, between `l0` and the orbital axis as it travels the precession cone
 * about `j` from polar angle `th1`, azimuth `ph1` to `th2`, `ph1 + dphi` (both linear in between).
 * Sampled every 2 degrees of azimuth at most, which puts the answer within about 0.01 degree.
 */
function arcMost(l0: Vec3, j: Vec3, x: Vec3, y: Vec3, th1: number, ph1: number, th2: number, dphi: number): number {
  const p0 = onCone(l0, j, x, y);
  const n = Math.min(720, Math.max(1, Math.ceil(Math.abs(dphi) / (Math.PI / 90))));
  const c0 = Math.cos(p0.theta);
  const s0 = Math.sin(p0.theta);
  let lowest = 1;
  for (let k = 0; k <= n; k++) {
    const s = k / n;
    const th = th1 + s * (th2 - th1);
    const c = Math.cos(th) * c0 + Math.sin(th) * s0 * Math.cos(ph1 + s * dphi - p0.phi);
    if (c < lowest) lowest = c;
  }
  return (Math.acos(lowest > 1 ? 1 : lowest < -1 ? -1 : lowest) * 180) / Math.PI;
}

/** A unit vector across `j`, and the third of a right-handed set (x, y, j). */
const across = (j: Vec3): { x: Vec3; y: Vec3 } => {
  const seed: Vec3 = Math.abs(j[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
  const x = normalize(cross(seed, j));
  return { x, y: cross(j, x) };
};

/**
 * How far the orbital plane of the pair `a`, `b` has tipped from where it started, degrees: the
 * angle between the pair's orbital angular momentum now and at the first look, the largest reached
 * so far. It stops at the merger's start: from there the holes' places are the merger model's
 * illustration, not an orbit.
 *
 * Rev 5 (2026-12-05): the answer depends as little as it can on how often the app looks.
 * - The axis is the pair's whole orbital angular momentum L = J - S (see `lookAt`), which turns
 *   smoothly, not the Newtonian r x v, which nods by most of a degree twice an orbit.
 * - Between two looks the axis travels an arc of the precession cone about J (Kidder 1995, eqs
 *   2.13 and 2.14: L turns about J at plan T07's `simplePrecessionRate`). The arc runs from the
 *   first look's azimuth to the second's, the turn taken as the whole number of extra turns
 *   closest to what that rate predicts for the time between them, at the smaller of the two looks'
 *   polar angles; the tilt is the largest angle anywhere along it. The cone opens as the orbit
 *   shrinks, so holding the smaller polar angle can only under-count: a coarse stream reads a
 *   little less than a fine one, never more (measured in tests/missions/wobble.test.ts).
 * - Nothing is extrapolated past the last look before the merger: tried, it over-counted by up to
 *   about 0.17 degree. So a stream that looks seldom can still lose the last fraction of a degree
 *   reached in the final frame before the merger; only a running maximum kept by the worker at
 *   every step would close that (reported to the orchestrator, plan T30 Rev 5).
 */
export function tiltWatch(a: string, b: string): { update(f: Frame): number; readonly done: boolean; readonly most: number } {
  let first: Vec3 | null = null;
  let prev: ConeLook | null = null;
  let most = 0;
  let done = false;
  const lookAt = (s: SimSnapshot): ConeLook | null => {
    const i = indexOfBody(s, a);
    const k = indexOfBody(s, b);
    if (i < 0 || k < 0) return null;
    const mi = numOf(s, i, OFF_MASS);
    const mk = numOf(s, k, OFF_MASS);
    const m = mi + mk;
    const r = sub(vecOf(s, i, OFF_POS), vecOf(s, k, OFF_POS));
    const v = sub(vecOf(s, i, OFF_VEL), vecOf(s, k, OFF_VEL));
    const h = cross(r, v);
    const hm = Math.hypot(h[0], h[1], h[2]);
    const d = Math.hypot(r[0], r[1], r[2]);
    if (!(hm > 0) || !(m > 0) || !(d > 0)) return null;
    const mu = (mi * mk) / m;
    // Spin angular momenta S = chi m^2 (G = c = 1).
    const ci = vecOf(s, i, OFF_CHI);
    const ck = vecOf(s, k, OFF_CHI);
    const si = Math.hypot(ci[0], ci[1], ci[2]) * mi * mi;
    const sk = Math.hypot(ck[0], ck[1], ck[2]) * mk * mk;
    const spin: Vec3 = [ci[0] * mi * mi + ck[0] * mk * mk, ci[1] * mi * mi + ck[1] * mk * mk, ci[2] * mi * mi + ck[2] * mk * mk];
    // The orbit's axis is the pair's whole orbital angular momentum, L = J - S (Kidder 1995, eq
    // 2.8), with J the worker's total (its diagnostics add the post-Newtonian and spin-orbit
    // parts, Kidder's 2.9b to 2.9d) less the centre of mass's own. The Newtonian r x v alone
    // nods by most of a degree twice an orbit (on the wobbling pair at 12 M, observed 2026-12-05),
    // and a coarse look would catch that nodding or not by chance; L = J - S turns smoothly. It is
    // used only when the pair is all there is and it agrees with r x v to within 10 degrees;
    // otherwise (a third body, a snapshot without diagnostics) r x v stands.
    let lv: Vec3 = [mu * h[0], mu * h[1], mu * h[2]];
    let jv: Vec3 = [lv[0] + spin[0], lv[1] + spin[1], lv[2] + spin[2]];
    let massive = 0;
    for (let q = 0; q < s.n; q++) if (numOf(s, q, OFF_MASS) > 0) massive++;
    const total = s.diag.angMom;
    if (massive === 2 && Number.isFinite(total[0] + total[1] + total[2])) {
      const pi = vecOf(s, i, OFF_POS);
      const pk = vecOf(s, k, OFF_POS);
      const vi = vecOf(s, i, OFF_VEL);
      const vk = vecOf(s, k, OFF_VEL);
      const rc: Vec3 = [(mi * pi[0] + mk * pk[0]) / m, (mi * pi[1] + mk * pk[1]) / m, (mi * pi[2] + mk * pk[2]) / m];
      const vc: Vec3 = [(mi * vi[0] + mk * vk[0]) / m, (mi * vi[1] + mk * vk[1]) / m, (mi * vi[2] + mk * vk[2]) / m];
      const lc = cross(rc, vc);
      const jp: Vec3 = [total[0] - m * lc[0], total[1] - m * lc[1], total[2] - m * lc[2]];
      const lp: Vec3 = [jp[0] - spin[0], jp[1] - spin[1], jp[2] - spin[2]];
      const lpm = Math.hypot(lp[0], lp[1], lp[2]);
      if (lpm > 0.5 * mu * hm && lpm < 2 * mu * hm && dot(lp, h) > Math.cos((10 * Math.PI) / 180) * lpm * hm) {
        lv = lp;
        jv = jp;
      }
    }
    const lm = Math.hypot(lv[0], lv[1], lv[2]);
    const jm = Math.hypot(jv[0], jv[1], jv[2]);
    const l: Vec3 = [lv[0] / lm, lv[1] / lm, lv[2] / lm];
    const j: Vec3 | null = jm > 0 ? [jv[0] / jm, jv[1] / jm, jv[2] / jm] : null;
    // A cone only when J stands clear of L (more than about a hundredth of a degree).
    const cone = j !== null && Math.abs(dot(l, j)) < 1 - 1e-8 && si + sk > 0;
    return { t: s.t, l, j: cone ? j : null, rate: cone ? simplePrecessionRate(m, si >= sk ? mi : mk, jm, d) : 0 };
  };
  return {
    get done() { return done; },
    get most() { return most; },
    update(f) {
      if (done) return most;
      for (const e of f.events) if (e.type === 'merger-start' || e.type === 'remnant' || e.type === 'collision') done = true;
      if (done) return most;
      const now = lookAt(f.snapshot);
      if (!now) return most;
      if (!first) first = now.l;
      most = Math.max(most, angleDeg(now.l, first));
      if (prev && now.j && now.t > prev.t) {
        const { x, y } = across(now.j);
        const p1 = onCone(prev.l, now.j, x, y);
        const p2 = onCone(now.l, now.j, x, y);
        const measured = Math.atan2(Math.sin(p2.phi - p1.phi), Math.cos(p2.phi - p1.phi));
        const expected = 0.5 * (prev.rate + now.rate) * (now.t - prev.t);
        const dphi = measured + TURN * Math.round((expected - measured) / TURN);
        most = Math.max(most, arcMost(first, now.j, x, y, Math.min(p1.theta, p2.theta), p1.phi, Math.min(p1.theta, p2.theta), dphi));
      }
      prev = now;
      return most;
    },
  };
}

/**
 * The orbital plane of the pair has tipped by more than `degrees` by the time the merger starts.
 * Judged at the merger, not at the moment the angle is passed, so that a goal and a bonus with a
 * larger angle are read from the same whole inspiral (a bonus counts only if it stands at the win).
 */
export function planeTilts(opts: { readonly id: string; readonly text: string; readonly a: string; readonly b: string; readonly degrees: number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    const watch = tiltWatch(opts.a, opts.b);
    return tracker((f) => {
      const most = watch.update(f);
      const detail = `The orbit's plane has tipped by up to about ${Math.round(most)} degrees`;
      if (!watch.done) return status(Math.min(0.99, most / opts.degrees), false, null, detail);
      return most > opts.degrees ? status(1, true, null, detail) : status(most / opts.degrees, false, `The holes merged with the orbit's plane tipped by only about ${Math.round(most)} degrees.`, detail);
    });
  });
}

/** The fundamental ringing frequency of a remnant in hertz (plan T24's `ringdownFrequencyHertz`, the (2,2,0) mode, no redshift). */
export function ringHz(info: { readonly mass: number; readonly chi: Vec3 }): number {
  return ringdownFrequencyHertz(info.mass, Math.hypot(info.chi[0], info.chi[1], info.chi[2]));
}

/**
 * The hole `hole` swallows `body` and its mass goes down by more than `fraction` of the body's
 * mass: what the hole gains is the body's energy counted from far away (plan T07's capture rule,
 * `swallow`), negative for a body on a negative-energy path inside the ergosphere. Before the
 * capture the detail shows that energy, read from the body's geodesic (exact, and conserved).
 */
export function holeLighter(opts: { readonly id: string; readonly text: string; readonly body: string; readonly hole: string; readonly bodyMass: number; readonly fraction: number }): GoalDef {
  return goal(opts.id, opts.text, () => {
    let verdict: GoalStatus | null = null;
    return tracker((f) => {
      if (verdict) return verdict;
      for (const e of f.events) {
        if (e.type === 'capture' && e.bodyId === opts.body) {
          const share = e.mass / opts.bodyMass;
          const detail = share < 0 ? `The hole got lighter by about ${Math.round(-100 * share)} percent of the fragment's mass` : `The hole gained about ${Math.round(100 * share)} percent of the fragment's mass`;
          verdict = share < -opts.fraction ? status(1, true, null, detail) : status(0, false, share < 0 ? `The hole got lighter by only about ${Math.round(-100 * share)} percent of the fragment's mass.` : `The hole got heavier: the fragment brought it about ${Math.round(100 * share)} percent of its mass.`, detail);
          return verdict;
        }
        if ((e.type === 'escape' && e.bodyId === opts.body) || (e.type === 'collision' && e.absorbedId === opts.body)) {
          verdict = status(0, false, 'The fragment got away instead of falling in.', null);
          return verdict;
        }
      }
      const facts = geodesicFacts(f.snapshot, opts.body, opts.hole);
      if (!facts) return status(0, false);
      return status(facts.energy < 0 ? 0.5 : 0, false, null, `The fragment's energy, counted from far away, is about ${facts.energy.toFixed(2)} of its mass`);
    });
  });
}
