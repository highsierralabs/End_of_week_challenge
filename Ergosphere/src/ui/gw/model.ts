// What the wave panel shows, worked out from a snapshot, as pure functions (plan T27): the
// observer placed where the camera is, the live numbers of the strongest pair, and the remnant
// card with the published values beside it. No DOM, no Preact: Node tests import this file.
//
// The one thing to know before changing anything: the remnant card passes T24's numbers through
// as they arrive in `extras.merger.last` (plan T25); this file only converts units. A number
// worked out again here would be a second implementation and could disagree with the event log.
import { type Vec3 } from '../../contracts/math';
import { type GwObserver } from '../../contracts/scene';
import { type ScenarioDef } from '../../contracts/scenario';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_VEL, type SimSnapshot } from '../../contracts/sim';
import { C_M_S, L_SUN_W, SIM_LENGTH_M, SIM_MASS_KG, SIM_TIME_S } from '../../contracts/units';
import { type KnownHole, type Measured } from '../../data/types';
import { pnCircularOmega } from '../../physics/nbody/pn';
import { elementsFromState, orbitalPeriod } from '../../physics/orbits/kepler';
import { mergerTime, mergerTimeCircular } from '../../physics/orbits/peters';
import { type GwExtra, isGwExtra, GW_SYSTEM_ID } from '../../sim/systems/gw/wire';
import { type MergerExtra, type MergerSummary, MERGER_ID, isMergerExtra } from '../../sim/systems/merger/wire';

/** Watts in one sim unit of power, c^5 / G: one solar mass of energy per sim time. About 3.63e52 W. */
export const WATTS_PER_SIM_POWER = (SIM_MASS_KG * C_M_S * C_M_S) / SIM_TIME_S;
/** Joules in one solar mass times c squared. */
export const JOULES_PER_SIM_MASS = SIM_MASS_KG * C_M_S * C_M_S;

/**
 * The Milky Way's escape speed at the Sun's distance from its centre, km/s: the median of
 * Smith et al. 2007 (RAVE, MNRAS 379, 755, arXiv:astro-ph/0611671, abstract), 498 to 608 at 90
 * percent confidence. From the centre of the Galaxy, where a merged hole would sit, the escape
 * speed is higher; the card says so.
 */
export const MILKY_WAY_ESCAPE_KMS = 544;
export const MILKY_WAY_ESCAPE_RANGE_KMS: readonly [number, number] = [498, 608];

/** The wave system's and the merger system's payloads of a snapshot, or null. */
export function gwExtraOf(snapshot: SimSnapshot | null): GwExtra | null {
  const x = snapshot?.extras[GW_SYSTEM_ID];
  return isGwExtra(x) ? x : null;
}
export function mergerExtraOf(snapshot: SimSnapshot | null): MergerExtra | null {
  const x = snapshot?.extras[MERGER_ID];
  return isMergerExtra(x) ? x : null;
}

// ---------------------------------------------------------------------------------------------
// The observer.

const TWO_PI = 2 * Math.PI;

/** Inclination (from +z) and azimuth (from +x about +z, 0 to 2 pi) of a direction; face on for a zero vector. */
export function anglesOf(dir: Vec3): { inclination: number; azimuth: number } {
  const r = Math.hypot(dir[0], dir[1], dir[2]);
  if (!(r > 0) || !Number.isFinite(r)) return { inclination: 0, azimuth: 0 };
  const inclination = Math.acos(Math.max(-1, Math.min(1, dir[2] / r)));
  let azimuth = Math.atan2(dir[1], dir[0]);
  if (azimuth < 0) azimuth += TWO_PI;
  if (!(azimuth < TWO_PI)) azimuth = 0;
  return { inclination, azimuth };
}

/** The observer's angles when it sits where the camera is, seen from the source's centre. */
export function observerFromCamera(cameraPos: Vec3, sourceCentre: Vec3): { inclination: number; azimuth: number } {
  return anglesOf([cameraPos[0] - sourceCentre[0], cameraPos[1] - sourceCentre[1], cameraPos[2] - sourceCentre[2]]);
}

/** Unit vector towards the observer. */
export function observerDirection(o: Pick<GwObserver, 'inclination' | 'azimuth'>): Vec3 {
  const s = Math.sin(o.inclination);
  return [s * Math.cos(o.azimuth), s * Math.sin(o.azimuth), Math.cos(o.inclination)];
}

/** Angle between two directions, radians, 0 to pi; 0 when either has no length. */
export function angleBetween(a: Vec3, b: Vec3): number {
  const na = Math.hypot(a[0], a[1], a[2]);
  const nb = Math.hypot(b[0], b[1], b[2]);
  if (!(na > 0) || !(nb > 0)) return 0;
  const c = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (na * nb);
  return Math.acos(Math.max(-1, Math.min(1, c)));
}

// ---------------------------------------------------------------------------------------------
// The pair that radiates.

export interface Pair {
  readonly ids: readonly [string, string];
  readonly names: readonly [string, string];
  /** The heavier first. Sim units. */
  readonly m1: number;
  readonly m2: number;
  /** Both are black holes. */
  readonly holes: boolean;
  /** Position and velocity of body 1 relative to body 2. */
  readonly rel: Vec3;
  readonly relVel: Vec3;
  /** Their centre of mass. */
  readonly centre: Vec3;
}

/**
 * The two heaviest bodies of the snapshot, probes left out. For a scene of two holes that is the pair that
 * merges; for the solar system it is the Sun and Jupiter, which radiate most of its (tiny)
 * waves. Null with fewer than two bodies of mass.
 */
export function strongestPair(snapshot: SimSnapshot | null): Pair | null {
  if (!snapshot || snapshot.n < 2) return null;
  let a = -1;
  let b = -1;
  // Rev 2: a probe's mass is cosmetic and the worker leaves it out of every force (`activeMass`
  // in src/physics/nbody/weights.ts), so it is never one of the pair that radiates.
  const mass = (i: number) => (snapshot.meta[i]?.kind === 'probe' ? 0 : snapshot.state[i * BODY_STRIDE + OFF_MASS] ?? 0);
  for (let i = 0; i < snapshot.n; i++) {
    const m = mass(i);
    if (!(m > 0)) continue;
    if (a < 0 || m > mass(a)) { b = a; a = i; } else if (b < 0 || m > mass(b)) b = i;
  }
  if (a < 0 || b < 0) return null;
  const v = (i: number, off: number): Vec3 => {
    const k = i * BODY_STRIDE + off;
    return [snapshot.state[k] ?? 0, snapshot.state[k + 1] ?? 0, snapshot.state[k + 2] ?? 0];
  };
  const p1 = v(a, OFF_POS);
  const p2 = v(b, OFF_POS);
  const v1 = v(a, OFF_VEL);
  const v2 = v(b, OFF_VEL);
  const m1 = mass(a);
  const m2 = mass(b);
  const M = m1 + m2;
  const ma = snapshot.meta[a];
  const mb = snapshot.meta[b];
  return {
    ids: [ma?.id ?? '', mb?.id ?? ''],
    names: [ma?.name ?? 'body', mb?.name ?? 'body'],
    m1,
    m2,
    holes: ma?.kind === 'blackhole' && mb?.kind === 'blackhole',
    rel: [p1[0] - p2[0], p1[1] - p2[1], p1[2] - p2[2]],
    relVel: [v1[0] - v2[0], v1[1] - v2[1], v1[2] - v2[2]],
    centre: [(m1 * p1[0] + m2 * p2[0]) / M, (m1 * p1[1] + m2 * p2[1]) / M, (m1 * p1[2] + m2 * p2[2]) / M],
  };
}

/** The axis of the pair's orbit: the direction of r x v. */
export function orbitAxis(pair: Pair): Vec3 {
  const [x, y, z] = pair.rel;
  const [u, v, w] = pair.relVel;
  const h: Vec3 = [y * w - z * v, z * u - x * w, x * v - y * u];
  const n = Math.hypot(h[0], h[1], h[2]);
  return n > 0 ? [h[0] / n, h[1] / n, h[2] / n] : [0, 0, 1];
}

/** Chirp mass (m1 m2)^(3/5) / (m1 + m2)^(1/5), the mass the inspiral's chirp measures (Peters and Mathews 1963). */
export function chirpMass(m1: number, m2: number): number {
  const M = m1 + m2;
  if (!(m1 > 0) || !(m2 > 0)) return 0;
  return Math.pow(m1 * m2, 0.6) / Math.pow(M, 0.2);
}

// ---------------------------------------------------------------------------------------------
// The live numbers.

export interface LiveNumbers {
  readonly pair: Pair | null;
  /** Frequency of the strongest wave now, Hz, as emitted; 0 when nothing orbits. */
  readonly waveHz: number;
  /** Orbital period of the pair, seconds: Kepler's for a bound pair, else twice the wave's; null when nothing orbits. */
  readonly orbitalPeriodS: number | null;
  /** Separation in gravitational radii of the pair's total mass, and in sim lengths. */
  readonly separationRg: number | null;
  readonly separation: number | null;
  /** Seconds to the merger, and how it is known: from the merger model playing, or Peters' formula for a bound pair. */
  readonly timeToMergerS: number | null;
  readonly timeToMergerBy: 'model' | 'peters' | null;
  readonly chirpMass: number | null;
  /** Radiated now, watts and solar luminosities. */
  readonly powerW: number;
  readonly powerLsun: number;
  /** 'pair' or 'ringdown' while the merger model plays; null otherwise. */
  readonly stage: 'pair' | 'ringdown' | null;
  /** Source time of the merger's peak, when one is playing or has happened. */
  readonly tPeak: number | null;
}

/**
 * Sim time to the merger of a bound pair of holes, by Peters (1964). A near-circular orbit
 * (e below `CIRCULAR_E`) is timed at its angular rate, |r x v| / r^2, through the Kepler
 * separation of that rate, (M / omega^2)^(1/3): Peters' circular time is then
 * (5/256) M / eta (M omega)^(-8/3), the leading-order chirp the merger model continues (plan
 * T24). An eccentric orbit keeps Peters' eccentric time at its osculating semi-major axis `a`.
 */
export function frequencyMergerTime(pair: Pair, a: number, e: number): number {
  const M = pair.m1 + pair.m2;
  const [x, y, z] = pair.rel;
  const [u, v, w] = pair.relVel;
  const r2 = x * x + y * y + z * z;
  const lx = y * w - z * v;
  const ly = z * u - x * w;
  const lz = x * v - y * u;
  const omega = Math.hypot(lx, ly, lz) / r2;
  // Close in, a circular post-Newtonian orbit turns slower than Kepler's rate for its radius,
  // and its osculating eccentricity reads about 0.2 at 13 M though it does not move in or out:
  // there the test is how little of the motion is radial, and (Rev 4) that the orbit turns at
  // about the rate of a circular orbit of that radius. An eccentric orbit has no radial speed at
  // its turning points too, but there it turns at sqrt(1 - e) or sqrt(1 + e) of the circular
  // rate: taken for circular at apoapsis, a = 32 M, e = 0.5 read 36 times too long.
  const r = Math.sqrt(r2);
  const radial = Math.abs(x * u + y * v + z * w) / r;
  // Blanchet 2014 (Living Rev. Rel. 17, 2), equation 373, as plan T07 implements it.
  const circular = pnCircularOmega(M, M > 0 ? (pair.m1 * pair.m2) / (M * M) : 0, r);
  const strongField = r < STRONG_FIELD_RADII * M && radial < CIRCULAR_RADIAL * omega * r
    && circular > 0 && Math.abs(omega / circular - 1) < CIRCULAR_OMEGA_TOLERANCE;
  if ((e < CIRCULAR_E || strongField) && omega > 0 && Number.isFinite(omega) && M > 0) {
    return mergerTimeCircular(Math.cbrt(M / (omega * omega)), pair.m1, pair.m2);
  }
  return mergerTime(a, e, pair.m1, pair.m2);
}

/** Below this osculating eccentricity an orbit is timed by its frequency (`frequencyMergerTime`). */
export const CIRCULAR_E = 0.2;
/** Within this many gravitational radii of the total mass the orbit is post-Newtonian enough for the radial test. */
export const STRONG_FIELD_RADII = 50;
/** Radial speed below this fraction of the tangential speed counts as circular there. */
export const CIRCULAR_RADIAL = 0.05;
/**
 * ...and only when the angular rate is within this fraction of the circular post-Newtonian rate
 * at that radius (Rev 4). Our choice: at a turning point of an orbit of eccentricity e the rate is
 * sqrt(1 -/+ e) of the circular one, so 0.1 lets through about what `CIRCULAR_E` does, e near 0.2.
 * The spin-orbit terms (Kidder 1995, equation 4.5) move a circular rate at 13 M by about three
 * percent for two equal holes of spin 0.9 along the axis, inside it.
 */
export const CIRCULAR_OMEGA_TOLERANCE = 0.1;

/** The numbers of the panel's read-out from one snapshot. */
export function liveNumbers(snapshot: SimSnapshot | null, gw: GwExtra | null, merger: MergerExtra | null): LiveNumbers {
  const pair = strongestPair(snapshot);
  const t = snapshot?.t ?? 0;
  const omega = gw && Number.isFinite(gw.waveOmega) && gw.waveOmega > 0 ? gw.waveOmega : 0;
  const waveHz = omega / (TWO_PI * SIM_TIME_S);
  const powerSim = gw && Number.isFinite(gw.power) && gw.power > 0 ? gw.power : 0;
  const active = merger?.active[0] ?? null;
  let timeToMergerS: number | null = null;
  let timeToMergerBy: LiveNumbers['timeToMergerBy'] = null;
  // Kepler's period of the pair's osculating orbit, when it is bound and no model plays: the
  // wave system's frequency is rated as if the orbit were circular at today's separation, which
  // for Jupiter near aphelion reads 12.6 years instead of 11.9.
  let keplerPeriod: number | null = null;
  if (!active && pair) {
    const M = pair.m1 + pair.m2;
    const el = elementsFromState(pair.rel, pair.relVel, M);
    if (el.e < 1 && el.p > 0) {
      const a = el.p / (1 - el.e * el.e);
      const P = orbitalPeriod(a, M);
      if (Number.isFinite(P) && P > 0) keplerPeriod = P * SIM_TIME_S;
      if (pair.holes) {
        // Rev 3: Peters' circular formula at the orbit's own frequency, not at its osculating
        // semi-major axis. This close the simulated orbit is post-Newtonian, and the Newtonian
        // ellipse fitted to its position and velocity comes out about a sixth smaller than the
        // orbit, so a^4 ran the clock about twice too fast: GW150914 read 350 ms to go at 248 ms,
        // then 667 ms once the merger model took over, which peaked at 1,078 ms. The frequency
        // is what the model starts its chirp from (Peters' rate at the hand-over frequency), so
        // the two estimates join; it is worked out again from every snapshot.
        const T = frequencyMergerTime(pair, a, el.e);
        if (Number.isFinite(T) && T >= 0) { timeToMergerS = T * SIM_TIME_S; timeToMergerBy = 'peters'; }
      }
    }
  }
  if (active && active.stage === 'pair' && active.tPeak > t) {
    timeToMergerS = (active.tPeak - t) * SIM_TIME_S;
    timeToMergerBy = 'model';
  }
  const sep = pair && !(active && active.stage === 'ringdown') ? Math.hypot(pair.rel[0], pair.rel[1], pair.rel[2]) : null;
  const tPeak = active ? active.tPeak : merger?.last ? merger.last.tPeak : null;
  return {
    pair,
    waveHz,
    orbitalPeriodS: keplerPeriod ?? (omega > 0 ? (2 * TWO_PI * SIM_TIME_S) / omega : null),
    separationRg: pair && sep !== null ? sep / (pair.m1 + pair.m2) : null,
    separation: sep,
    timeToMergerS,
    timeToMergerBy,
    chirpMass: pair && !(active && active.stage === 'ringdown') ? chirpMass(pair.m1, pair.m2) : null,
    powerW: powerSim * WATTS_PER_SIM_POWER,
    powerLsun: (powerSim * WATTS_PER_SIM_POWER) / L_SUN_W,
    stage: active ? active.stage : null,
    tPeak,
  };
}

// ---------------------------------------------------------------------------------------------
// The remnant card.

export interface PublishedRemnant {
  /** The catalogued event ("GW150914"). */
  readonly name: string;
  readonly mass: Measured;
  readonly spin: Measured;
  readonly radiated: Measured | null;
  readonly peakLuminosity: Measured | null;
  readonly peakStrain: Measured | null;
  readonly distance: Measured;
}

export interface RemnantCard {
  readonly massesIn: readonly [number, number];
  readonly massOut: number;
  readonly radiated: number;
  readonly radiatedJ: number;
  readonly spin: number;
  readonly kickKmS: number;
  /** Faster than the Milky Way's escape speed at the Sun's distance. */
  readonly beyondEscape: boolean;
  readonly ringdownHz: number;
  readonly ringdownTauS: number;
  readonly peakLuminosityW: number;
  readonly outsideCalibration: boolean;
  readonly energyMatched: boolean;
  readonly rateMatched: boolean;
  /** Lighter over heavier, 0 to 1. */
  readonly massRatio: number;
  readonly published: PublishedRemnant | null;
  /**
   * Rev 6: the share of the radiated energy the modes other than (2,2) carried (T25 Rev 5's
   * `higherShare`, 0 to 1), or null when the summary has none or it is zero.
   */
  readonly higherShare: number | null;
  /** Rev 6: those modes, "(3,3)" and so on, from the summary's `rings` after the (2,2); empty when not given. */
  readonly higherModes: readonly string[];
}

/** The published values of a catalogued merger, or null for a hole that is not one. */
export function publishedRemnant(hole: KnownHole | null | undefined): PublishedRemnant | null {
  const m = hole?.merger;
  if (!hole || !m) return null;
  return {
    name: hole.name,
    mass: m.remnant.mass,
    spin: m.remnant.spin,
    radiated: m.radiatedEnergy ?? null,
    peakLuminosity: m.peakLuminosity ?? null,
    peakStrain: m.peakStrain ?? null,
    distance: hole.distance,
  };
}

/** The card of a finished merger: T24's numbers as T25 reports them, in the units a visitor reads. */
export function remnantCard(summary: MergerSummary, known: KnownHole | null | undefined): RemnantCard {
  const [a, b] = summary.masses;
  const kickKmS = (summary.kickSpeed * C_M_S) / 1e3;
  return {
    massesIn: [a, b],
    massOut: summary.remnant.mass,
    radiated: summary.remnant.radiated,
    radiatedJ: summary.remnant.radiated * JOULES_PER_SIM_MASS,
    spin: summary.spin,
    kickKmS,
    beyondEscape: kickKmS > MILKY_WAY_ESCAPE_KMS,
    ringdownHz: summary.ringdownOmega / (TWO_PI * SIM_TIME_S),
    ringdownTauS: summary.ringdownTau * SIM_TIME_S,
    peakLuminosityW: summary.peakLuminosity * WATTS_PER_SIM_POWER,
    outsideCalibration: summary.remnant.outsideCalibration,
    energyMatched: summary.energyMatched,
    rateMatched: summary.rateMatched,
    massRatio: a > 0 && b > 0 ? Math.min(a, b) / Math.max(a, b) : 0,
    published: publishedRemnant(known),
    higherShare: typeof summary.higherShare === 'number' && summary.higherShare > 0 && summary.higherShare <= 1 ? summary.higherShare : null,
    higherModes: (summary.rings ?? []).filter((r) => !(r.l === 2 && r.m === 2)).map((r) => `(${r.l},${r.m})`),
  };
}

/** The known hole a scenario shows, if any. */
export function knownHoleOf(scenarioId: string | null, scenarios: readonly ScenarioDef[], holes: readonly KnownHole[]): KnownHole | null {
  if (!scenarioId) return null;
  const def = scenarios.find((s) => s.id === scenarioId);
  if (!def?.knownHole) return null;
  return holes.find((h) => h.id === def.knownHole) ?? null;
}

/** Seconds a wave takes to reach an observer at this distance (sim lengths). */
export function lightDelaySeconds(distance: number): number {
  return distance > 0 && Number.isFinite(distance) ? (distance * SIM_LENGTH_M) / C_M_S : 0;
}
