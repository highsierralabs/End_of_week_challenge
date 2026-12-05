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
    return tracker((f) => {
      if (verdict) return verdict;
      for (const e of f.events) {
        if (e.type === 'swallowed-whole' && e.bodyId === opts.body && !opts.wanted.includes('swallowed-whole')) {
          verdict = status(0, false, 'The star was swallowed whole: the hole is too heavy for its tides to win.', 'Swallowed whole');
          return verdict;
        }
      }
      const enc = encounterOf(f.snapshot, opts.body);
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
