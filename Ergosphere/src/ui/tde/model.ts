// What the disruption panel shows, worked out from the fluid's read-outs (plan T23): the mass
// budget of a pool as bars that add up, the measured and the predicted return rate on log axes,
// and the encounter in words. Pure: no Preact, no DOM; tested in Node.
//
// The one thing to know before changing anything: every number the panel shows about the gas
// comes from the same readback of the fluid (T22's `pools()` and `energies()`), so the parts of
// the budget are taken from one moment and add up. The bound and unbound gas outside the core
// are the live mass outside the core split in the proportion the particles' orbital energies
// give, so a readback whose energies lag its masses by a particle still sums exactly.
// Types only, from their file (Rev 5): `import type` is erased whole; the sph barrel would bring the fluid along.
import type { AccretionHistory, PoolView } from '../../sph/fluid';
import { type TdeEncounter } from '../../sim/systems/tde/protocol';
import { DAY_S, SIM_TIME_S, YEAR_S } from '../../contracts/units';
import { eddingtonAccretionRate } from '../../physics/disk/flux';
import { fallbackRate, mostBoundReturnTime, type FallbackCurve } from '../../physics/tidal/index';

export const BUDGET_PARTS = ['core', 'bound', 'unbound', 'swallowed', 'lost'] as const;
export type BudgetPart = (typeof BUDGET_PARTS)[number];

export const BUDGET_LABELS: Readonly<Record<BudgetPart, string>> = {
  core: 'Still a star',
  bound: 'Bound, coming back',
  unbound: 'Leaving for good',
  swallowed: 'Swallowed',
  lost: 'Lost to numerical error',
};

export interface MassBudget {
  /** Sim masses of each part. */
  readonly parts: Readonly<Record<BudgetPart, number>>;
  /** Sum of the parts. */
  readonly total: number;
  /** The star's mass when it was turned into gas. */
  readonly initial: number;
  /** Each part as a share of `total`, 0 to 1; they add up to 1 (or are all 0). */
  readonly shares: Readonly<Record<BudgetPart, number>>;
}

/**
 * The budget of one pool. `energies` is T22's `energies(poolId)` (gas outside the core), or null
 * before the first readback, when the live gas outside the core is split by the pool's own bound
 * and unbound totals instead.
 */
export function massBudget(pool: PoolView, energies: { energy: ArrayLike<number>; mass: ArrayLike<number> } | null): MassBudget {
  const pos = (x: number): number => (x > 0 && Number.isFinite(x) ? x : 0);
  const core = Math.min(pos(pool.coreMass), pos(pool.mass));
  const outside = pos(pool.mass) - core;
  let boundShare: number;
  if (energies && energies.energy.length > 0) {
    let b = 0;
    let all = 0;
    const n = Math.min(energies.energy.length, energies.mass.length);
    for (let i = 0; i < n; i++) {
      const m = pos(energies.mass[i]!);
      all += m;
      if (energies.energy[i]! < 0) b += m;
    }
    boundShare = all > 0 ? b / all : 0;
  } else {
    const live = pos(pool.bound) + pos(pool.unbound);
    boundShare = live > 0 ? pos(pool.bound) / live : 0;
  }
  const parts: Record<BudgetPart, number> = {
    core: core + pos(pool.condensed),
    bound: outside * boundShare,
    unbound: outside * (1 - boundShare) + pos(pool.escaped),
    swallowed: pos(pool.accreted) + pos(pool.absorbed),
    lost: pos(pool.lost),
  };
  let total = 0;
  for (const k of BUDGET_PARTS) total += parts[k];
  const shares = {} as Record<BudgetPart, number>;
  for (const k of BUDGET_PARTS) shares[k] = total > 0 ? parts[k] / total : 0;
  return { parts, total, initial: pos(pool.initialMass), shares };
}

/** A point of the plot: days since the closest pass, solar masses per year. */
export interface RatePoint {
  readonly days: number;
  readonly rate: number;
}

export interface RatePlot {
  /** The measured return rate, one point per non-empty bin. */
  readonly measured: readonly RatePoint[];
  /** The t^(-5/3) law of Rees (1988) and Phinney (1989), as T21 gives it, sampled for a line. */
  readonly law: readonly RatePoint[];
  /** Return time of the most bound debris, days. */
  readonly firstReturnDays: number;
  /** The hole's Eddington accretion rate, solar masses per year. */
  readonly eddington: number;
  /** Time since the closest pass, days; null when it is not known. */
  readonly nowDays: number | null;
  /** The plot's ranges. */
  readonly days: readonly [number, number];
  readonly rates: readonly [number, number];
}

/** Sim mass per sim time in solar masses per year. */
export const PER_YEAR = YEAR_S / SIM_TIME_S;
/** Sim time in days. */
export const SIM_TO_DAYS = SIM_TIME_S / DAY_S;

/**
 * The plot of a pool's return rate. `curve` is T22's `fallback(poolId)` (bins of return time,
 * measured from the closest pass); the law needs the star's mass and radius and the hole's mass
 * and spin. `sinceClosest` is sim time since the closest pass, or null.
 */
export function ratePlot(curve: FallbackCurve | null, holeMass: number, holeSpin: number, starMass: number, starRadius: number, sinceClosest: number | null): RatePlot {
  const tMin = mostBoundReturnTime(holeMass, starMass, starRadius);
  const measured: RatePoint[] = [];
  if (curve) {
    for (let k = 0; k < curve.t.length; k++) {
      const r = curve.rate[k]!;
      const t = curve.t[k]!;
      if (r > 0 && t > 0 && Number.isFinite(r) && Number.isFinite(t)) measured.push({ days: t * SIM_TO_DAYS, rate: r * PER_YEAR });
    }
  }
  const law: RatePoint[] = [];
  const lo = 0.3 * tMin;
  const hi = 100 * tMin;
  if (tMin > 0 && Number.isFinite(tMin)) {
    // The law is zero before the first return; it starts at its peak.
    for (let i = 0; i <= 64; i++) {
      const t = tMin * Math.pow(hi / tMin, i / 64);
      const r = fallbackRate(t, holeMass, starMass, starRadius);
      if (r > 0) law.push({ days: t * SIM_TO_DAYS, rate: r * PER_YEAR });
    }
  }
  const eddington = eddingtonAccretionRate(holeMass, holeSpin) * PER_YEAR;
  const all = [...measured, ...law];
  let rMax = 0;
  let rMin = Infinity;
  for (const p of all) {
    rMax = Math.max(rMax, p.rate);
    rMin = Math.min(rMin, p.rate);
  }
  if (!(rMax > 0)) {
    rMax = 1;
    rMin = 1e-3;
  }
  rMax = Math.max(rMax, eddington) * 2;
  rMin = Math.max(Math.min(rMin, eddington) / 2, rMax * 1e-6);
  let dMin = lo * SIM_TO_DAYS;
  let dMax = hi * SIM_TO_DAYS;
  for (const p of measured) {
    dMin = Math.min(dMin, p.days);
    dMax = Math.max(dMax, p.days);
  }
  if (!(dMin > 0) || !Number.isFinite(dMax)) {
    dMin = 1;
    dMax = 1000;
  }
  return {
    measured,
    law,
    firstReturnDays: tMin * SIM_TO_DAYS,
    eddington,
    nowDays: sinceClosest !== null && sinceClosest > 0 ? sinceClosest * SIM_TO_DAYS : null,
    days: [dMin, dMax],
    rates: [rMin, rMax],
  };
}

/**
 * Sim time since the gas passed closest to its hole, or null when not known or not yet past it.
 * The fluid's own measurement about the pool's hole wins (PoolView.closestAt, Rev 2, review
 * finding 7); the layer's history (link.ts) stands in before the fluid has one.
 */
export function sinceClosestPass(pool: Pick<PoolView, 'closestAt' | 't'> | null, history: { readonly closest: number; readonly closestAt: number; readonly lastSeen: number } | null, now: number): number | null {
  if (pool && Number.isFinite(pool.closestAt) && pool.closestAt < pool.t) return now - pool.closestAt;
  if (history && Number.isFinite(history.closest) && history.closestAt < history.lastSeen) return now - history.closestAt;
  return null;
}

/** The light curve: the rate at which the hole swallows the gas, in Eddington units, against days since the closest pass. */
export interface LightCurve extends RatePlot {
  /** Rest mass swallowed so far, sim units. */
  readonly totalSim: number;
  /** The highest measured rate, Eddington units. */
  readonly peak: number;
}

/** Bins of the light curve, spread evenly in log time. */
export const LIGHT_CURVE_BINS = 24;

/** The cumulative mass of a history at time t, by straight lines between its points. */
function massAt(t: readonly number[], m: readonly number[], at: number): number {
  if (at <= t[0]!) return m[0]!;
  const n = t.length;
  if (at >= t[n - 1]!) return m[n - 1]!;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (t[mid]! <= at) lo = mid;
    else hi = mid;
  }
  const f = (at - t[lo]!) / (t[hi]! - t[lo]! || 1);
  return m[lo]! + f * (m[hi]! - m[lo]!);
}

/**
 * The light curve of a pool from T22's accretion history (`Fluid.accretion`): the swallowed mass
 * differenced over bins even in log time since the closest pass (`closestAt`, sim time), divided by
 * the hole's Eddington accretion rate (T03's `eddingtonAccretionRate`, rest mass per sim time). The
 * line is t^(-5/3) through the highest bin, the slope of the fallback law (Rees 1988; Phinney 1989):
 * a disk fed as fast as gas returns shines like that. Empty bins are left out (a log axis has no 0).
 * Null before anything has been swallowed. No first-return mark: the parabolic estimate is wrong for
 * a star that was already bound (the tight-orbit scene), and the fallback plot above carries it.
 */
export function lightCurve(history: AccretionHistory | null, holeMass: number, holeSpin: number, closestAt: number, now: number): LightCurve | null {
  if (!history || history.t.length < 2 || !(holeMass > 0)) return null;
  const { t, mass } = history;
  const total = mass[mass.length - 1]!;
  if (!(total > 0)) return null;
  const edd = eddingtonAccretionRate(holeMass, holeSpin);
  if (!(edd > 0)) return null;
  // From the first time anything had been swallowed (the readback before it) to the last reading.
  let first = 0;
  while (first < mass.length - 1 && !(mass[first + 1]! > 0)) first++;
  // Time is counted from the closest pass, unless gas was swallowed before the centre of the gas
  // got there (a deep pass: the head of the stream plunges first); then from the reading before
  // the first swallowing, and the first bin starts half a reading later.
  const origin = Number.isFinite(closestAt) && closestAt < t[first]! ? closestAt : t[first]!;
  const hi = t[t.length - 1]! - origin;
  const lo = Math.max(t[first]! - origin, 0.5 * (t[first + 1]! - origin), 1e-4 * hi);
  if (!(hi > lo)) return null;
  const measured: RatePoint[] = [];
  let peak: RatePoint | null = null;
  for (let k = 0; k < LIGHT_CURVE_BINS; k++) {
    const a = lo * Math.pow(hi / lo, k / LIGHT_CURVE_BINS);
    const b = lo * Math.pow(hi / lo, (k + 1) / LIGHT_CURVE_BINS);
    const dm = massAt(t, mass, origin + b) - massAt(t, mass, origin + a);
    if (!(dm > 0) || !(b > a)) continue;
    const point = { days: Math.sqrt(a * b) * SIM_TO_DAYS, rate: dm / (b - a) / edd };
    measured.push(point);
    if (!peak || point.rate > peak.rate) peak = point;
  }
  if (!peak) return null;
  const law: RatePoint[] = [];
  const lastDays = hi * SIM_TO_DAYS * 3;
  for (let i = 0; i <= 32; i++) {
    const days = peak.days * Math.pow(lastDays / peak.days, i / 32);
    law.push({ days, rate: peak.rate * Math.pow(days / peak.days, -5 / 3) });
  }
  let rMax = 1;
  let rMin = 1;
  for (const p of measured) {
    rMax = Math.max(rMax, p.rate);
    rMin = Math.min(rMin, p.rate);
  }
  rMax *= 2;
  rMin = Math.max(rMin / 2, rMax * 1e-6);
  const dMin = Math.min(lo * SIM_TO_DAYS, measured[0]!.days) / 1.5;
  const dMax = Math.max(lastDays, dMin * 10);
  return {
    measured,
    law,
    firstReturnDays: NaN,
    eddington: 1,
    nowDays: now > origin ? (now - origin) * SIM_TO_DAYS : null,
    days: [dMin, dMax],
    rates: [rMin, rMax],
    totalSim: total,
    peak: peak.rate,
  };
}

/** Where a value falls on a log axis from `lo` to `hi`, 0 to 1 (outside the range: beyond). */
export function logPlace(value: number, lo: number, hi: number): number {
  if (!(value > 0) || !(lo > 0) || !(hi > lo)) return NaN;
  return Math.log(value / lo) / Math.log(hi / lo);
}

/** What has been measured of a star turned into gas, for `fateText`. */
export interface FateMeasure {
  /** Share of the gas still held together as a star, 0 to 1 (the mass budget's core share). */
  readonly whole: number;
  /** True once the gas has passed closest to its hole. */
  readonly passed: boolean;
}

/** A share as "about 96%". */
const percent = (x: number): string => `about ${Math.round(Math.min(1, Math.max(0, x)) * 100)}%`;

/** Above this share still a star, the star is said to be whole; below the lower one, torn apart. */
export const WHOLE_ABOVE = 0.9;
export const TORN_BELOW = 0.1;

/**
 * The encounter in a visitor's words. Before the closest pass it says what the depth predicts
 * ("It will come apart"); once the gas is measured it says what the fractions show, with the
 * percentages, not the verdict: a star that is still 96 percent whole is "still a star" whatever
 * the depth predicted (orchestrator's finding, 2026-12-05: "Torn apart completely" was shown as
 * soon as the star was turned into gas).
 */
export function fateText(e: Pick<TdeEncounter, 'fate' | 'beta' | 'state'> & { readonly comparable?: boolean }, measure: FateMeasure | null = null): string {
  // Rev 8: a star at least a tenth of the hole's mass (T21 TIDAL_MASS_RATIO_MIN) is not torn apart as a tidal disruption.
  if (e.comparable) return 'Not a tidal disruption: the star weighs more than a tenth of the hole, so the two move as comparable bodies. If they meet, the hole sinks into the star.';
  if (e.fate === 'swallowed-whole') return 'Swallowed whole: the tidal radius is inside the horizon, so the star crosses it before the tide can pull it apart.';
  const m = measure && Number.isFinite(measure.whole) ? measure : null;
  const before = e.state === 'approaching' || (m !== null && !m.passed);
  // Rev 8: an orbit that falls into the hole (no closest approach outside it) leaves no stream.
  const plunge = e.fate === 'disrupted' && !Number.isFinite(e.beta);
  if (before) {
    const now = m ? ` For now ${percent(m.whole)} of it is still a star.` : '';
    if (plunge) return `It falls straight in: the tide stretches it on the way, but the hole swallows it before a stream can form.${now}`;
    if (e.fate === 'disrupted') return `It will come apart: it comes in deep enough to be torn apart completely.${now}`;
    if (e.fate === 'partial') return `It will lose its outer layers: it comes in deep enough to be partly torn, but not all of itself.${now}`;
    return `Passing too far out to lose any gas.${now}`;
  }
  if (m) {
    if (m.whole >= WHOLE_ABOVE) return `Still a star: ${percent(m.whole)} of its mass holds together${e.fate === 'untouched' ? '.' : ', so far.'}`;
    if (m.whole > TORN_BELOW) return `Partly torn: ${percent(1 - m.whole)} of the star has been pulled away and ${percent(m.whole)} is still a star.`;
    return `Torn apart: ${percent(1 - m.whole)} of the star is now loose gas.`;
  }
  // No measurement yet: the verdict of the depth, said as one.
  if (plunge) return 'Falling straight in: stretched by the tide and swallowed before a stream can form.';
  switch (e.fate) {
    case 'disrupted':
      return 'Deep enough to be torn apart completely; the gas has not been measured yet.';
    case 'partial':
      return 'Deep enough to lose its outer layers while a core may survive; the gas has not been measured yet.';
    default:
      return 'Passing too far out to lose any gas.';
  }
}

/** A penetration factor as text: "about 1.0", or "straight in" for a plunge. */
export function betaText(beta: number): string {
  if (!Number.isFinite(beta)) return 'straight in';
  return `about ${beta >= 10 ? beta.toFixed(0) : beta.toFixed(1)}`;
}
