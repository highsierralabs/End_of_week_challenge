// What the scene of a tour stop is doing right now, in one short line under the caption (plan
// T29 Rev 3). A caption says what the stop is about; a set piece (a star torn apart, two holes
// merging) takes a while to happen, and the caption must not claim it has happened while the
// panel beside it shows otherwise ("It comes apart" over "Still a star 96 percent").
//
// The one thing to know before changing anything: every number here is read from what the
// panels read (the fluid's pools through T23's `massBudget`, the merger's payload through T27's
// `liveNumbers`), so the line and the panels cannot disagree. Pure apart from `gasSource()`,
// which the tests replace by handing in the pools.
import { holesOf, type SimSnapshot } from '../contracts/sim';
import { AU_M, C_M_S, DAY_S, SIM_LENGTH_M, SIM_TIME_S, YEAR_S } from '../contracts/units';
import { type AppServices } from '../contracts/ui';
import { KNOWN_HOLES } from '../data/blackholes';
import { kerrHole } from '../physics/kerr/field';
import { horizonRadius } from '../physics/kerr/radii';
import { massText, stagingOf } from '../scenarios/known';
import { probeExtraOf } from '../sim/systems/probe/types';
import { gasSource } from '../render/gas/link';
import { type PoolView } from '../sph/index';
import { TDE_SYSTEM_ID, type TdeEncounter } from '../sim/systems/tde/protocol';
import { massBudget, type MassBudget } from '../ui/tde/model';
import { gwExtraOf, liveNumbers, mergerExtraOf } from '../ui/gw/model';

/** A line that reads the live app, or null when there is nothing to say. */
export type LiveLine = (app: AppServices) => string | null;

const pct = (x: number): number => Math.round(100 * x);

function encounters(snapshot: SimSnapshot | null): readonly TdeEncounter[] {
  const x = snapshot?.extras[TDE_SYSTEM_ID] as { encounters?: readonly TdeEncounter[] } | undefined;
  return Array.isArray(x?.encounters) ? x.encounters : [];
}

/** The star's state in words, from its encounter and the fluid's budget of it. */
export function disruptionLine(encounter: TdeEncounter | null, budget: MassBudget | null): string | null {
  if (budget && budget.total > 0) {
    const s = budget.shares;
    if (s.core >= 0.9) return `Now: the tide has begun to pull at it, but about ${pct(s.core)} percent is still a star. Give it a moment.`;
    if (s.core >= 0.5) return `Now: it is coming apart. About ${pct(s.core)} percent is still a star, about ${pct(s.bound)} percent is bound and coming back, about ${pct(s.unbound)} percent is leaving.`;
    return `Now: torn apart. About ${pct(s.bound)} percent is bound and coming back, about ${pct(s.unbound)} percent is leaving for good, about ${pct(s.core)} percent is still a star.`;
  }
  if (!encounter) return null;
  if (encounter.fate === 'swallowed-whole') return encounter.state === 'swallowed' ? 'Now: the star has crossed the horizon whole.' : 'Now: the star is falling in, still whole.';
  if (encounter.state === 'approaching') return 'Now: the star is still whole, on its way in.';
  return null;
}

/** The disruption stops: the newest encounter and its pool, if the fluid has one. */
export const tdeLive: LiveLine = (app) => {
  const snapshot = app.snapshot.peek();
  const list = encounters(snapshot);
  const encounter = list[list.length - 1] ?? null;
  const source = gasSource();
  const pools: PoolView[] = source?.pools() ?? [];
  const pool = (encounter && pools.find((p) => p.bodyId === encounter.bodyId)) ?? pools[pools.length - 1] ?? null;
  const budget = pool ? massBudget(pool, source?.energies(pool.id) ?? null) : null;
  const line = disruptionLine(encounter, budget);
  // Before the star comes near enough for the encounter to be reported, it is simply on its way.
  if (line === null && !encounter && snapshot?.meta.some((m) => m.kind === 'star')) return 'Now: the star is still whole, on its way in.';
  return line;
};

/**
 * Seconds as a visitor reads them at the merger's pace: "about 640 ms", "about 1.2 s"; Rev 4, for
 * the giant pair of the time branch: "about 3.5 hours", "about 1.4 days".
 */
export function shortTime(s: number): string {
  if (s < 1) return `about ${Math.max(1, Math.round(s * 1000))} ms`;
  if (s < 120) return `about ${s.toFixed(1)} s`;
  if (s < 2 * 3600) return `about ${Math.round(s / 60)} minutes`;
  if (s < DAY_S) return `about ${(s / 3600).toFixed(1)} hours`;
  return `about ${(s / DAY_S).toFixed(1)} days`;
}

/** The merger stops: still two holes and how long to go, the model playing, or the remnant. */
export const mergerLive: LiveLine = (app) => {
  const snapshot = app.snapshot.peek();
  const merger = mergerExtraOf(snapshot);
  const last = merger?.last ?? null;
  if (last) {
    return `Now: one hole of about ${suns(last.remnant.mass)} Suns, spinning at about ${last.spin.toFixed(2)}, recoiling at about ${Math.round((last.kickSpeed * C_M_S) / 1000).toLocaleString('en-US')} km/s.`;
  }
  const live = liveNumbers(snapshot, gwExtraOf(snapshot), merger);
  if (live.stage === 'pair' && live.timeToMergerS !== null) return `Now: the last orbits, played by the merger model. They meet in ${shortTime(live.timeToMergerS)} of the scene's time.`;
  if (live.timeToMergerS !== null) return `Now: still two holes. They meet in ${shortTime(live.timeToMergerS)} of the scene's time, an estimate.`;
  return null;
};

// ----- Rev 4: the side branches' lines -----

/** A mass in Suns as a visitor reads it: "63" for a small hole, "4.3 million" for a giant (the catalog's own wording). */
export function suns(solarMasses: number): string {
  return solarMasses >= 1000 ? massText(solarMasses) : solarMasses.toFixed(0);
}

/** The heaviest hole of the snapshot: its mass and its spin along its own axis. */
function mainHole(snapshot: SimSnapshot | null): { readonly id: string; readonly mass: number; readonly spin: number } | null {
  const h = snapshot ? holesOf(snapshot)[0] : undefined;
  if (!h) return null;
  const c = h.hole.chi;
  return { id: h.id, mass: h.hole.mass, spin: Math.hypot(c[0], c[1], c[2]) };
}

/** The spin branch: the hole's spin, and where its horizon is for that spin (T02's `horizonRadius`). */
export const spinLive: LiveLine = (app) => {
  const h = mainHole(app.snapshot.peek());
  if (!h || !(h.mass > 0)) return null;
  const rPlus = horizonRadius(kerrHole(h.mass, h.spin)) / h.mass;
  return `Now: a hole of about ${suns(h.mass)} Suns spinning at about ${h.spin.toFixed(3)} of the most it can, its horizon about ${rPlus.toFixed(2)} M from the centre.`;
};

/** The scene's own time so far, followed by a sentence that says what to compare it with. */
export function elapsedLive(tail: string): LiveLine {
  return (app) => {
    const s = app.snapshot.peek();
    if (!s) return null;
    return `Now: about ${app.format(Math.max(0, s.t), 'time', 2)} of the scene's time. ${tail}`;
  };
}

/** A known hole with a companion: how many times it has gone round, from the scene's own period of its orbit (T10's staging). */
export function companionLive(holeId: string): LiveLine {
  const h = KNOWN_HOLES.find((x) => x.id === holeId);
  const period = h ? stagingOf(h).companionPeriod : 0;
  return (app) => {
    const s = app.snapshot.peek();
    if (!s || !(period > 0)) return null;
    const turns = Math.max(0, s.t) / period;
    const years = (period * SIM_TIME_S) / YEAR_S;
    const each = years >= 2 ? `${years.toFixed(1)} years` : `${((period * SIM_TIME_S) / DAY_S).toFixed(1)} days`;
    return `Now: its star has gone round about ${turns < 10 ? turns.toFixed(1) : Math.round(turns)} times, once every ${each} of the scene's time.`;
  };
}

/** The hole of a picture weighed by its shadow: the shadow's size for the mass in the scene, 9.6 to 10.4 M across (note data-shadow). */
export const shadowLive: LiveLine = (app) => {
  const h = mainHole(app.snapshot.peek());
  if (!h || !(h.mass > 0)) return null;
  return `Now: a hole of about ${suns(h.mass)} Suns, so a shadow about ${spanText(9.6 * h.mass, 10.4 * h.mass)} across.`;
};

/** Two sim lengths as a visitor reads them, in one unit: "620 to 670 au", "28 to 31 km". */
function spanText(a: number, b: number): string {
  const ma = a * SIM_LENGTH_M;
  const mb = b * SIM_LENGTH_M;
  const two = (x: number): string => Number(x.toPrecision(2)).toLocaleString('en-US');
  if (mb >= 0.1 * AU_M) return `${two(ma / AU_M)} to ${two(mb / AU_M)} au`;
  return `${two(ma / 1000)} to ${two(mb / 1000)} km`;
}

/** A hole left by a merger: its mass and spin as the scene has them. */
export const remnantLive: LiveLine = (app) => {
  const h = mainHole(app.snapshot.peek());
  if (!h || !(h.mass > 0)) return null;
  return `Now: one hole of about ${suns(h.mass)} Suns, spinning at about ${h.spin.toFixed(2)} of the most it can.`;
};

/** The ship's two clocks (T19's read-out): the rate, and what each clock has counted since they were set together. */
export const shipClockLive: LiveLine = (app) => {
  const s = app.snapshot.peek();
  const ship = s ? probeExtraOf(s.extras)?.ship ?? null : null;
  if (!ship) return null;
  return `Now: your clock runs at about ${Math.round(100 * ship.rate)} percent of the far clock's rate. Far away about ${app.format(ship.far, 'time', 3)} has passed, on board about ${app.format(Math.max(0, ship.tau), 'time', 3)}.`;
};

/** The ship's fall: how far out it is, and inside the horizon how much of its own time is left; after the ride, how long it lasted. */
export const shipFallLive: LiveLine = (app) => {
  const s = app.snapshot.peek();
  const extra = s ? probeExtraOf(s.extras) : null;
  const ship = extra?.ship ?? null;
  if (ship && ship.holeMass > 0) {
    if (ship.inside) return `Now: inside the horizon. About ${app.format(ship.remaining ?? 0, 'time', 2)} of your own time is left.`;
    const to = ship.toHorizon !== null ? `; about ${app.format(ship.toHorizon, 'time', 2)} of your own time to the horizon` : '';
    return `Now: falling, about ${(ship.radius / ship.holeMass).toFixed(1)} M from the centre${to}.`;
  }
  if (extra?.lost) return `Now: the ride has ended, after about ${app.format(extra.lost.tau, 'time', 2)} on your own clock.`;
  return null;
};

/** The hole eating a star: how much it has swallowed (T23's budget), and the disk the eating gives it (T22 Rev 2, `gas-feeds-disk`). */
export const feedLive: LiveLine = (app) => {
  const snapshot = app.snapshot.peek();
  const list = encounters(snapshot);
  const encounter = list[list.length - 1] ?? null;
  const source = gasSource();
  const pools: PoolView[] = source?.pools() ?? [];
  const pool = (encounter && pools.find((p) => p.bodyId === encounter.bodyId)) ?? pools[pools.length - 1] ?? null;
  const budget = pool ? massBudget(pool, source?.energies(pool.id) ?? null) : null;
  const h = snapshot ? holesOf(snapshot)[0] : undefined;
  const disk = h?.disk ?? null;
  // A rate above 100 times Eddington is held at 100, the most a scene holds (note gas-feeds-disk).
  const fed = disk && disk.mdot >= 100 ? ' Its disk is fed at 100 times its Eddington rate or more, the most a scene can hold.' : disk ? ` Its disk is fed at about ${disk.mdot >= 10 ? disk.mdot.toFixed(0) : disk.mdot.toPrecision(2)} times its Eddington rate.` : ' It has no disk yet.';
  if (!budget || !(budget.total > 0)) return tdeLive(app);
  const eaten = budget.shares.swallowed >= 0.005 ? `about ${pct(budget.shares.swallowed)} percent of the star swallowed` : 'nothing swallowed yet';
  return `Now: ${eaten}, about ${pct(budget.shares.bound)} percent bound and coming back.${fed}`;
};

