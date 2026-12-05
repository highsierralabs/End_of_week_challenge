// What the scene of a tour stop is doing right now, in one short line under the caption (plan
// T29 Rev 3). A caption says what the stop is about; a set piece (a star torn apart, two holes
// merging) takes a while to happen, and the caption must not claim it has happened while the
// panel beside it shows otherwise ("It comes apart" over "Still a star 96 percent").
//
// The one thing to know before changing anything: every number here is read from what the
// panels read (the fluid's pools through T23's `massBudget`, the merger's payload through T27's
// `liveNumbers`), so the line and the panels cannot disagree. Pure apart from `gasSource()`,
// which the tests replace by handing in the pools.
import { type SimSnapshot } from '../contracts/sim';
import { C_M_S } from '../contracts/units';
import { type AppServices } from '../contracts/ui';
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

/** Seconds as a visitor reads them at the merger's pace: "about 640 ms", "about 1.2 s". */
function shortTime(s: number): string {
  if (s < 1) return `about ${Math.max(1, Math.round(s * 1000))} ms`;
  return `about ${s.toFixed(1)} s`;
}

/** The merger stops: still two holes and how long to go, the model playing, or the remnant. */
export const mergerLive: LiveLine = (app) => {
  const snapshot = app.snapshot.peek();
  const merger = mergerExtraOf(snapshot);
  const last = merger?.last ?? null;
  if (last) {
    return `Now: one hole of about ${last.remnant.mass.toFixed(0)} Suns, spinning at about ${last.spin.toFixed(2)}, recoiling at about ${Math.round((last.kickSpeed * C_M_S) / 1000).toLocaleString('en-US')} km/s.`;
  }
  const live = liveNumbers(snapshot, gwExtraOf(snapshot), merger);
  if (live.stage === 'pair' && live.timeToMergerS !== null) return `Now: the last orbits, played by the merger model. They meet in ${shortTime(live.timeToMergerS)} of the scene's time.`;
  if (live.timeToMergerS !== null) return `Now: still two holes. They meet in ${shortTime(live.timeToMergerS)} of the scene's time, an estimate.`;
  return null;
};

