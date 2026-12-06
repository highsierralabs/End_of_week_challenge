// The scripted analyst of plan T03: a stand-in for a careful visitor. It sees only what the game
// shows (images, sight lines, the test value and the 3D spot) and counts for as long as it takes
// those to agree. It never reads a level's secrets; the secrets are used afterwards, to score.
//
// Looks come at doubling intervals (1, 2, 4, 8 ... days) and an answer is accepted only when it
// has not changed between looks, so "it stopped changing when I doubled the time" is what the
// analyst acts on. Par values in src/sites/levels.ts come from the days this takes.
import {
  SIGNAL_SIGMA,
  type Answer, type Body, type DetectorSize, type Engine, type ExposureState, type LevelDef, type Peak, type Placement, type ReconResult, type SiteDef, type Vec3,
} from '../../src/contracts';
import { SPOT_SIGMA, distanceToSightLine, triangulate } from '../../src/analysis';
import { createLocalEngine } from '../../src/engine/local';
import { distance, distanceToShape, shapeCentre } from '../../src/geometry';
import { claimRadiusRange } from '../../src/game/limits';
import { SITES } from '../../src/sites';

/** The engine seed of a level: FNV-1a (32 bit, unsigned) of its id, as the game store computes it. */
export function levelSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** The game's telescope names: a new telescope takes the first letter no telescope now placed has. */
export const GAME_IDS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/**
 * Every way the game can name `count` telescopes of a setup, in the order of the setup. A player
 * who places them in order gets A, B; one who removes the first and places it again elsewhere gets
 * B, A; one who removes down to one telescope may be left with B or C.
 */
export function namings(count: number): string[][] {
  if (count === 1) return [['A'], ['B']];
  if (count === 2) return [['A', 'B'], ['B', 'A']];
  return [GAME_IDS.slice(0, count), GAME_IDS.slice(0, count).reverse()];
}

let currentNaming: string[] | null = null;

/**
 * Runs `body` once for each way the game can name `count` telescopes (see `namings`), with that
 * naming as the default of every `Session.open` inside it, and returns what each run gave.
 */
export async function everyNaming<T>(count: number, body: (ids: string[]) => Promise<T>): Promise<{ ids: string[]; result: T }[]> {
  const out: { ids: string[]; result: T }[] = [];
  for (const ids of namings(count)) {
    currentNaming = ids;
    try {
      out.push({ ids, result: await body(ids) });
    } finally {
      currentNaming = null;
    }
  }
  return out;
}

/** Cumulative days at which the analyst looks. */
export const SCHEDULE = [1, 2, 4, 8, 16, 32, 64, 128, 256];

export type Setup = ReadonlyArray<readonly [padId: string, size: DetectorSize]>;

export interface SessionOptions {
  seed?: number;
  /** override the level's starting barometer setting */
  barometer?: boolean;
  /** hidden bodies to use instead of the level's */
  secrets?: Body[];
  /** the telescopes' names, in the order of the setup. The default is the game's: A, B, C ... (the first free
   *  letter, see LETTERS in src/game/store.ts). Counts depend on the name, so a level has to work under every
   *  naming a player can end up with: see `namings`. */
  ids?: string[];
}

export class Session {
  days = 0;
  state!: ExposureState;
  private recon: ReconResult | null = null;

  private constructor(readonly level: LevelDef, readonly site: SiteDef, readonly engine: Engine, readonly placements: Placement[]) {}

  static async open(level: LevelDef, setup: Setup, options: SessionOptions = {}): Promise<Session> {
    const site = SITES[level.siteId];
    const engine = createLocalEngine();
    await engine.configure({
      site,
      secrets: options.secrets ?? level.secrets,
      seed: options.seed ?? levelSeed(level.id),
      weather: level.weather,
      barometer: options.barometer ?? !level.barometer.offByDefault,
    });
    if (setup.length > level.maxDetectors) throw new Error(`${level.id}: ${setup.length} detectors, the level allows ${level.maxDetectors}`);
    const placements: Placement[] = setup.map(([padId, size], i) => {
      const pad = site.pads.find((p) => p.id === padId);
      if (!pad) throw new Error(`no pad ${padId}`);
      if (level.pads.length && !level.pads.includes(padId)) throw new Error(`${level.id}: pad ${padId} is not allowed`);
      if (!level.sizes.includes(size)) throw new Error(`${level.id}: size ${size} is not allowed`);
      return { id: options.ids?.[i] ?? currentNaming?.[i] ?? GAME_IDS[i]!, padId, position: pad.position, azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size };
    });
    const session = new Session(level, site, engine, placements);
    session.state = await engine.setPlacements(placements);
    return session;
  }

  get detectorDays(): number {
    return this.days * this.placements.length;
  }

  /** Count until `day` days in all. */
  async runTo(day: number): Promise<ExposureState> {
    if (day > this.days) {
      this.state = await this.engine.expose(day - this.days);
      this.days = day;
      this.recon = null;
    }
    return this.state;
  }

  async reconstruct(): Promise<ReconResult> {
    this.recon ??= await this.engine.reconstruct();
    return this.recon;
  }

  dispose(): void {
    this.engine.dispose();
  }
}

/** The strongest peak of one sign on each detector that has one at `threshold` sigma or more. */
export function bestPeaks(state: ExposureState, sign: 1 | -1, threshold: number = SIGNAL_SIGMA): Map<string, Peak> {
  const out = new Map<string, Peak>();
  for (const peak of state.peaks) {
    if (peak.sign !== sign || peak.sigma < threshold) continue;
    const old = out.get(peak.detectorId);
    if (!old || peak.sigma > old.sigma) out.set(peak.detectorId, peak);
  }
  return out;
}

export interface Judgement { correct: boolean; precise: boolean; distanceM: number | null }

/** Scores a claimed centre against a locate answer: the rule of src/contracts/level.ts. */
export function judgeLocate(level: LevelDef, centre: Vec3 | null): Judgement {
  const answer = level.answer;
  if (answer.kind !== 'locate') throw new Error('not a locate level');
  const target = level.secrets.find((b) => b.id === answer.targetId)!;
  if (!centre) return { correct: false, precise: false, distanceM: null };
  const toCentre = distance(centre, shapeCentre(target.shape));
  return {
    correct: distanceToShape(centre, target.shape) <= answer.toleranceM,
    precise: toCentre <= answer.preciseM,
    distanceM: toCentre,
  };
}

export interface Outcome {
  /** days of counting when the analyst stopped; null if it never did */
  days: number | null;
  detectorDays: number | null;
  claim: Vec3 | null;
  judgement: Judgement;
  /** one line per look, for the log */
  log: string[];
}

const fmt = (v: Vec3): string => v.map((x) => x.toFixed(1)).join(',');
const none = (level: LevelDef, log: string[]): Outcome => ({ days: null, detectorDays: null, claim: null, judgement: judgeLocate(level, null), log });

/**
 * What a visitor does with the live confidence meter: drag the marker about until the number is as
 * large as it will go. Steps of 2, 1 and 0.5 m along each axis, kept inside the analysis box.
 */
export async function refineByTest(engine: Engine, site: SiteDef, start: Vec3, sign: 1 | -1, radiusM: number): Promise<{ center: Vec3; sigma: number }> {
  const { min, max } = site.analysis;
  const clamp = (c: Vec3): Vec3 => [0, 1, 2].map((k) => Math.min(max[k]!, Math.max(min[k]!, c[k]!))) as Vec3;
  const score = async (c: Vec3): Promise<number> => (await engine.hypothesis({ center: c, radiusM, sign: sign > 0 ? 'void' : 'dense' })).sigma;
  let best = clamp(start);
  let bestValue = await score(best);
  for (const step of [2, 1, 0.5]) {
    for (let guard = 0, improved = true; improved && guard < 60; guard++) {
      improved = false;
      for (const axis of [0, 1, 2] as const) {
        for (const dir of [-1, 1]) {
          const c: Vec3 = [best[0], best[1], best[2]];
          c[axis] += dir * step;
          const clamped = clamp(c);
          const value = await score(clamped);
          if (value > bestValue + 1e-9) {
            best = clamped;
            bestValue = value;
            improved = true;
          }
        }
      }
    }
  }
  return { center: best, sigma: bestValue };
}

export interface LocateRules {
  /** at least this many telescopes' strongest peak (of the sign sought) must point at the spot */
  views: number;
  /** ... passing this close to it, m */
  agreeM: number;
  /** the spot must not have moved more than this since the last look, m */
  stableM: number;
  /** after the spot is found, drag the marker to the best test value with a ball of this radius, m */
  refineRadiusM?: number;
  /** lowest day at which the analyst may stop */
  minDays?: number;
}

export const DEFAULT_RULES: LocateRules = { views: 2, agreeM: 4, stableM: 3 };

/**
 * Two or more telescopes. Counts until the 3D picture offers a spot of the sign the level asks
 * for (SPOT_SIGMA), enough telescopes' strongest peaks point at it, and it has stopped moving;
 * then claims the spot (after dragging the marker to its best test value, if the rules say so).
 */
export async function locateWithViews(level: LevelDef, setup: Setup, rules: LocateRules = DEFAULT_RULES, options: SessionOptions = {}): Promise<Outcome> {
  const answer = level.answer as Extract<Answer, { kind: 'locate' }>;
  const sign: 1 | -1 = answer.sign === 'void' ? 1 : -1;
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  let previous: Vec3 | null = null;
  try {
    for (const d of SCHEDULE) {
      if (d < (rules.minDays ?? 1)) continue;
      const state = await s.runTo(d);
      const peaks = bestPeaks(state, sign);
      if (peaks.size < rules.views) {
        log.push(`day ${d}: peaks on ${peaks.size} of ${s.placements.length} detectors`);
        continue;
      }
      const recon = await s.reconstruct();
      const spot = sign > 0 ? recon.voidPeak : recon.densePeak;
      if (!spot) {
        log.push(`day ${d}: no spot`);
        continue;
      }
      const off = [...peaks.values()].map((p) => distanceToSightLine(spot.center, p));
      const crossing = triangulate([...peaks.values()]);
      const moved = previous ? distance(previous, spot.center) : Infinity;
      log.push(`day ${d}: spot ${fmt(spot.center)} lines ${off.map((x) => x.toFixed(1)).join('/')} m off, crossing ${crossing ? fmt(crossing.point) : 'none'}, moved ${moved.toFixed(1)}`);
      const agreeing = off.filter((x) => x <= rules.agreeM).length;
      if (agreeing >= rules.views && moved <= rules.stableM) {
        let claim = spot.center;
        if (rules.refineRadiusM) {
          const refined = await refineByTest(s.engine, s.site, spot.center, sign, rules.refineRadiusM);
          log.push(`  marker dragged to ${fmt(refined.center)} (test value ${refined.sigma.toFixed(1)})`);
          claim = refined.center;
        }
        return { days: d, detectorDays: d * s.placements.length, claim, judgement: judgeLocate(level, claim), log };
      }
      previous = spot.center;
    }
    return none(level, log);
  } finally {
    s.dispose();
  }
}

/**
 * Telescopes that cannot cross their lines (one, or all looking at one thing from the same side)
 * plus a height the level gives (levels 1 and 8). Counts until the strongest peak of the sign
 * sought, on any telescope, is at least SPOT_SIGMA and has stopped moving across the picture, then
 * claims the place where its line of sight is at `height`.
 */
export async function locateAtHeight(level: LevelDef, setup: Setup, height: number, options: SessionOptions & { stableUv?: number } = {}): Promise<Outcome> {
  const answer = level.answer as Extract<Answer, { kind: 'locate' }>;
  const sign: 1 | -1 = answer.sign === 'void' ? 1 : -1;
  const stableUv = options.stableUv ?? 0.1;
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  let previous: Peak | null = null;
  try {
    for (const d of SCHEDULE) {
      const state = await s.runTo(d);
      const strongest = [...bestPeaks(state, sign, SPOT_SIGMA).values()].sort((a, b) => b.sigma - a.sigma)[0];
      if (!strongest) {
        log.push(`day ${d}: no peak`);
        continue;
      }
      const t = (height - strongest.origin[1]) / strongest.direction[1];
      const claim: Vec3 = [strongest.origin[0] + t * strongest.direction[0], height, strongest.origin[2] + t * strongest.direction[2]];
      const same = previous && previous.detectorId === strongest.detectorId;
      const moved = same ? Math.hypot(previous!.u - strongest.u, previous!.v - strongest.v) : Infinity;
      log.push(`day ${d}: ${strongest.detectorId} peak ${strongest.sigma.toFixed(1)} sigma at u,v ${strongest.u.toFixed(2)},${strongest.v.toFixed(2)}, claim ${fmt(claim)}`);
      if (moved <= stableUv) return { days: d, detectorDays: d * s.placements.length, claim, judgement: judgeLocate(level, claim), log };
      previous = strongest;
    }
    return none(level, log);
  } finally {
    s.dispose();
  }
}

/** The part of the sky a one-telescope peak is in, as the four options of a direction question. */
export function compass(u: number, v: number, centreRadius = 0.15): 'zenith' | 'north' | 'south' | 'west' | 'east' {
  if (Math.hypot(u, v) < centreRadius) return 'zenith';
  // the top of the picture is north and its right side is west
  if (Math.abs(v) >= Math.abs(u)) return v > 0 ? 'north' : 'south';
  return u > 0 ? 'west' : 'east';
}

export interface ChooseOutcome { days: number | null; detectorDays: number | null; choice: string | null; correct: boolean; log: string[] }

/** One telescope, a direction question (level 2). */
export async function chooseDirection(level: LevelDef, setup: Setup, options: SessionOptions & { stableUv?: number } = {}): Promise<ChooseOutcome> {
  const answer = level.answer as Extract<Answer, { kind: 'choose' }>;
  const stableUv = options.stableUv ?? 0.1;
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  let previous: Peak | null = null;
  try {
    for (const d of SCHEDULE) {
      const state = await s.runTo(d);
      const peak = bestPeaks(state, 1, SPOT_SIGMA).get(s.placements[0]!.id);
      if (!peak) {
        log.push(`day ${d}: no peak`);
        continue;
      }
      const moved = previous ? Math.hypot(previous.u - peak.u, previous.v - peak.v) : Infinity;
      log.push(`day ${d}: peak ${peak.sigma.toFixed(1)} sigma at u,v ${peak.u.toFixed(2)},${peak.v.toFixed(2)} (${compass(peak.u, peak.v)})`);
      if (moved <= stableUv) {
        const choice = compass(peak.u, peak.v);
        return { days: d, detectorDays: d, choice, correct: choice === answer.correct, log };
      }
      previous = peak;
    }
    return { days: null, detectorDays: null, choice: null, correct: false, log };
  } finally {
    s.dispose();
  }
}

/**
 * The pipe question (level 7). The analyst reads the strongest spot of each sign in the 3D picture
 * and which lies higher, and answers when the same answer has come at `looks` looks in a row. A
 * weak plug shows later than an open pipe, so an answer of "open" is not trusted at once.
 */
export async function choosePipe(level: LevelDef, setup: Setup, options: SessionOptions & { looks?: number } = {}): Promise<ChooseOutcome> {
  const answer = level.answer as Extract<Answer, { kind: 'choose' }>;
  const looks = options.looks ?? 3;
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  let run: string[] = [];
  try {
    for (const d of SCHEDULE) {
      await s.runTo(d);
      const recon = await s.reconstruct();
      const open = recon.voidPeak;
      const plug = recon.densePeak;
      let choice: string | null = null;
      if (open && plug) {
        choice = Math.abs(open.center[1] - plug.center[1]) < 4 ? null : open.center[1] > plug.center[1] ? 'open-over-plug' : 'plug-over-open';
      } else if (open) choice = 'open';
      else if (plug) choice = 'plugged';
      log.push(`day ${d}: open ${open ? fmt(open.center) : '-'} plug ${plug ? fmt(plug.center) : '-'} -> ${choice}`);
      run = choice && run[run.length - 1] === choice ? [...run, choice] : choice ? [choice] : [];
      if (run.length >= looks) return { days: d, detectorDays: d * s.placements.length, choice, correct: choice === answer.correct, log };
    }
    return { days: null, detectorDays: null, choice: null, correct: false, log };
  } finally {
    s.dispose();
  }
}

export interface NothingReport {
  /** per detector: counted over expected minus 1, and that in sigma of counting */
  overall: { id: string; excess: number; z: number }[];
  /** the largest smoothed |sigma| in any radiograph */
  maxSigma: number;
  /** peaks of 4 sigma or more, all detectors */
  peaks: number;
  /** a 3D spot of either sign */
  spot: boolean;
  /** two detectors' peaks of the same sign whose lines cross inside the analysis box within 3 m */
  crossing: boolean;
}

/** What a survey with nothing found looks like after `days` days. */
export async function surveyReport(level: LevelDef, setup: Setup, days: number, options: SessionOptions = {}): Promise<NothingReport> {
  const s = await Session.open(level, setup, options);
  try {
    const state = await s.runTo(days);
    const recon = await s.reconstruct();
    const overall = state.images.map((img) => {
      let n = 0;
      let e = 0;
      for (let i = 0; i < img.counts.length; i++) {
        n += img.counts[i]!;
        e += img.expected[i]!;
      }
      return { id: img.detectorId, excess: n / e - 1, z: (n - e) / Math.sqrt(e) };
    });
    let maxSigma = 0;
    for (const img of state.images) for (const v of img.sigma) maxSigma = Math.max(maxSigma, Math.abs(v));
    let crossing = false;
    for (const sign of [1, -1] as const) {
      const peaks = state.peaks.filter((p) => p.sign === sign);
      for (const a of peaks) {
        for (const b of peaks) {
          if (a.detectorId >= b.detectorId) continue;
          const c = triangulate([a, b]);
          if (c && c.rmsM <= 3 && [0, 1, 2].every((k) => c.point[k]! >= s.site.analysis.min[k]! && c.point[k]! <= s.site.analysis.max[k]!)) crossing = true;
        }
      }
    }
    return { overall, maxSigma, peaks: state.peaks.length, spot: !!(recon.voidPeak || recon.densePeak), crossing };
  } finally {
    s.dispose();
  }
}

export interface Marker { center: Vec3; radiusM: number }
export interface Climb extends Marker { sigma: number; evaluations: number }

/** A small seeded generator for the random starts (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A visitor moving the marker by the sliders to make the live confidence number as large as it
 * will go: east, north, height and size, one slider at a time, in coarse and then fine steps,
 * within the ranges the game offers (the analysis box; the size range of `claimRadiusRange`).
 */
export async function climbMeter(engine: Engine, site: SiteDef, start: Marker, sign: 1 | -1, options: { lockHeight?: boolean } = {}): Promise<Climb> {
  const { min, max } = site.analysis;
  const range = claimRadiusRange(site);
  const clamp = (m: Marker): Marker => ({
    center: [0, 1, 2].map((k) => Math.min(max[k]!, Math.max(min[k]!, m.center[k]!))) as Vec3,
    radiusM: Math.min(range.max, Math.max(range.min, m.radiusM)),
  });
  let evaluations = 0;
  const score = async (m: Marker): Promise<number> => {
    evaluations++;
    return (await engine.hypothesis({ center: m.center, radiusM: m.radiusM, sign: sign > 0 ? 'void' : 'dense' })).sigma;
  };
  let best = clamp(start);
  let bestValue = await score(best);
  for (const step of [8, 4, 2, 1, 0.5]) {
    for (let guard = 0; guard < 400; guard++) {
      let next: Marker | null = null;
      let nextValue = bestValue + 1e-9;
      for (const move of [0, 1, 2, 3] as const) {
        if (move === 1 && options.lockHeight) continue;
        for (const dir of [-1, 1]) {
          const c: Marker = { center: [best.center[0], best.center[1], best.center[2]], radiusM: best.radiusM };
          if (move === 3) c.radiusM += dir * Math.max(0.25, step / 2);
          else c.center[move] += dir * step;
          const m = clamp(c);
          const v = await score(m);
          if (v > nextValue) {
            next = m;
            nextValue = v;
          }
        }
      }
      if (!next) break;
      best = next;
      bestValue = nextValue;
    }
  }
  return { ...best, sigma: bestValue, evaluations };
}

/** Where a claim at `center` stands against a locate level's target: from its surface and its middle, m. */
export function distancesToTarget(level: LevelDef, centre: Vec3): { surface: number; middle: number } {
  const answer = level.answer as Extract<Answer, { kind: 'locate' }>;
  const target = level.secrets.find((b) => b.id === answer.targetId)!;
  return { surface: distanceToShape(centre, target.shape), middle: distance(centre, shapeCentre(target.shape)) };
}

export interface Axis { point: Vec3; dir: Vec3; from: number; to: number }

/** The axis of a known pitched passage, from the site drawings (its body in `known`). */
export function passageAxis(site: SiteDef, bodyId: string): Axis {
  const body = site.known.find((b) => b.id === bodyId);
  if (!body || body.shape.kind !== 'box') throw new Error(`no box ${bodyId}`);
  const pitch = body.shape.pitch ?? 0;
  const half = body.shape.size[2] / 2;
  return { point: body.shape.center, dir: [0, Math.sin(pitch), Math.cos(pitch)], from: -half, to: half };
}

/** The point of a passage axis nearest to a sight line (one telescope plus a known passage fixes depth). */
export function onAxis(peak: Pick<Peak, 'origin' | 'direction'>, axis: Axis): Vec3 {
  const d = peak.direction;
  const e = axis.dir;
  const w = [0, 1, 2].map((k) => peak.origin[k]! - axis.point[k]!);
  const b = d[0] * e[0] + d[1] * e[1] + d[2] * e[2];
  const dw = d[0] * w[0]! + d[1] * w[1]! + d[2] * w[2]!;
  const ew = e[0] * w[0]! + e[1] * w[1]! + e[2] * w[2]!;
  // minimise |w + t d - s e|: s = (e.w - b d.w) / (1 - b^2)
  const s = 1 - b * b < 1e-9 ? 0 : (ew - b * dw) / (1 - b * b);
  const c = Math.min(axis.to, Math.max(axis.from, s));
  return [axis.point[0] + c * e[0], axis.point[1] + c * e[1], axis.point[2] + c * e[2]];
}

/**
 * One telescope and a passage on the drawings. Counts until the strongest peak of the sign sought
 * is at least SPOT_SIGMA and has stopped moving, then claims the place on the passage nearest its
 * line of sight.
 */
export async function locateOnPassage(level: LevelDef, setup: Setup, passage: string, options: SessionOptions & { stableUv?: number } = {}): Promise<Outcome> {
  const answer = level.answer as Extract<Answer, { kind: 'locate' }>;
  const sign: 1 | -1 = answer.sign === 'void' ? 1 : -1;
  const stableUv = options.stableUv ?? 0.1;
  const s = await Session.open(level, setup, options);
  const axis = passageAxis(s.site, passage);
  const log: string[] = [];
  let previous: Peak | null = null;
  try {
    for (const d of SCHEDULE) {
      const state = await s.runTo(d);
      const strongest = [...bestPeaks(state, sign, SPOT_SIGMA).values()].sort((a, b) => b.sigma - a.sigma)[0];
      if (!strongest) {
        log.push(`day ${d}: no peak`);
        continue;
      }
      const claim = onAxis(strongest, axis);
      const same = previous && previous.detectorId === strongest.detectorId;
      const moved = same ? Math.hypot(previous!.u - strongest.u, previous!.v - strongest.v) : Infinity;
      log.push(`day ${d}: ${strongest.detectorId} peak ${strongest.sigma.toFixed(1)} sigma at u,v ${strongest.u.toFixed(2)},${strongest.v.toFixed(2)}, claim ${fmt(claim)}`);
      if (moved <= stableUv) return { days: d, detectorDays: d * s.placements.length, claim, judgement: judgeLocate(level, claim), log };
      previous = strongest;
    }
    return none(level, log);
  } finally {
    s.dispose();
  }
}

/**
 * Separate patches of one sign in one radiograph, as an eye reads them: blobs at or above `floor`
 * sigma that are cut off from a stronger blob by a dip of at least `dip` of their own height.
 * (Peaks are found from the highest bin down; when two meet, the lower one is a patch of its own
 * only if the meeting level lies well below its top.) Speckle never rises far above the floor
 * and so never stands clear of its surroundings by that much.
 */
export function countPatches(sigma: ArrayLike<number>, bins: number, sign: 1 | -1 = 1, dip = 0.3, floor: number = SPOT_SIGMA): number {
  const n = bins * bins;
  const order: number[] = [];
  for (let i = 0; i < n; i++) if (sign * sigma[i]! >= floor) order.push(i);
  order.sort((a, b) => sign * sigma[b]! - sign * sigma[a]!);
  const parent = new Int32Array(n).fill(-1);
  const peak = new Float64Array(n);
  const find = (i: number): number => {
    let r = i;
    while (parent[r]! !== r) r = parent[r]!;
    return r;
  };
  let patches = 0;
  for (const i of order) {
    const value = sign * sigma[i]!;
    const ix = i % bins;
    const iy = (i - ix) / bins;
    const roots = new Set<number>();
    for (let y = Math.max(0, iy - 1); y <= Math.min(bins - 1, iy + 1); y++) {
      for (let x = Math.max(0, ix - 1); x <= Math.min(bins - 1, ix + 1); x++) {
        const j = y * bins + x;
        if (parent[j]! >= 0) roots.add(find(j));
      }
    }
    if (roots.size === 0) {
      parent[i] = i;
      peak[i] = value;
      continue;
    }
    const sorted = [...roots].sort((a, b) => peak[b]! - peak[a]!);
    const top = sorted[0]!;
    parent[i] = top;
    for (const r of sorted.slice(1)) {
      // r meets a stronger blob at this level: it counts as a patch of its own if it stood clear
      if (peak[r]! - value >= dip * peak[r]!) patches++;
      parent[r] = top;
    }
  }
  // the blobs that never met a stronger one
  for (const i of order) if (parent[i] === i) patches++;
  return patches;
}

/**
 * How many rooms (level 10). At each look the analyst counts the separate patches of excess in
 * every telescope's picture and takes the largest count: a patch can hide two rooms in a row, so
 * a count is a minimum. It answers when the same count has come at `looks` looks in a row.
 */
export async function chooseCount(level: LevelDef, setup: Setup, options: SessionOptions & { looks?: number } = {}): Promise<ChooseOutcome & { counts: number[] }> {
  const answer = level.answer as Extract<Answer, { kind: 'choose' }>;
  const looks = options.looks ?? 3;
  const names = ['none', 'one', 'two', 'three'];
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  const counts: number[] = [];
  try {
    for (const d of SCHEDULE) {
      const state = await s.runTo(d);
      const per = state.images.map((img) => countPatches(img.sigma, img.bins));
      const count = Math.min(3, Math.max(0, ...per));
      // a telescope that shows nothing yet has not been heard from: the count stands only when all have shown a patch
      const heard = per.every((c) => c > 0);
      counts.push(heard ? count : 0);
      log.push(`day ${d}: patches per telescope ${per.join('/')} -> ${heard ? names[count] : 'not yet'}`);
      const recent = counts.slice(-looks);
      if (recent.length === looks && heard && count > 0 && recent.every((c) => c === count)) {
        const choice = names[count]!;
        return { days: d, detectorDays: d * s.placements.length, choice, correct: choice === answer.correct, log, counts };
      }
    }
    return { days: null, detectorDays: null, choice: null, correct: false, log, counts };
  } finally {
    s.dispose();
  }
}

/** The looks of the room count: a visitor clicks "1 day" a few times and then waits a little longer. */
const ROOM_LOOKS = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 24, 32];

export interface RoomCount extends ChooseOutcome { counts: number[]; crossings: Vec3[] }

/** The distinct places where a line of sight from one telescope crosses one from another (within `rmsM`, inside the analysis box). */
export function crossingPoints(state: ExposureState, site: SiteDef, rmsM = 2, apartM = 4): Vec3[] {
  const points: Vec3[] = [];
  const peaks = state.peaks.filter((p) => p.sign === 1);
  for (const a of peaks) {
    for (const b of peaks) {
      if (a.detectorId >= b.detectorId) continue;
      const c = triangulate([a, b]);
      if (!c || c.rmsM > rmsM) continue;
      if (![0, 1, 2].every((k) => c.point[k]! >= site.analysis.min[k]! && c.point[k]! <= site.analysis.max[k]!)) continue;
      if (!points.some((q) => distance(q, c.point) < apartM)) points.push(c.point);
    }
  }
  return points;
}

/**
 * How many rooms (level 10), the way the level teaches it. With two telescopes the count is the
 * number of places where a sight line (drawn to each marked patch) from one crosses a sight line
 * from the other: a room is in both pictures, at matching places; a chance patch is in one. With
 * one telescope it is the number of marked patches, which is a minimum. Every telescope must have
 * marked a patch, and the same count must have come at `looks` looks in a row.
 */
export async function chooseRooms(level: LevelDef, setup: Setup, options: SessionOptions & { looks?: number } = {}): Promise<RoomCount> {
  const answer = level.answer as Extract<Answer, { kind: 'choose' }>;
  const looks = options.looks ?? 3;
  const names = ['none', 'one', 'two', 'three'];
  const s = await Session.open(level, setup, options);
  const log: string[] = [];
  const counts: number[] = [];
  try {
    for (const d of ROOM_LOOKS) {
      const state = await s.runTo(d);
      const marked = s.placements.map((p) => state.peaks.filter((k) => k.detectorId === p.id && k.sign === 1).length);
      const crossings = crossingPoints(state, s.site);
      const heard = marked.every((m) => m > 0);
      const count = Math.min(3, s.placements.length > 1 ? crossings.length : Math.max(...marked));
      counts.push(heard ? count : 0);
      log.push(`day ${d}: patches marked ${marked.join('/')}, crossings ${crossings.length} -> ${heard ? names[count] : 'not yet'}`);
      const recent = counts.slice(-looks);
      if (recent.length === looks && heard && count > 0 && recent.every((c) => c === count)) {
        const choice = names[count]!;
        return { days: d, detectorDays: d * s.placements.length, choice, correct: choice === answer.correct, log, counts, crossings };
      }
    }
    return { days: null, detectorDays: null, choice: null, correct: false, log, counts, crossings: [] };
  } finally {
    s.dispose();
  }
}
