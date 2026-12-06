// What would muons alone give the observatory's crystal? (plan T08, Sky page)
//
// A seeded Monte Carlo of the game's own sky through a 14 mm cube of CsI: directions are drawn from
// the sea-level angular distribution of the muons above 1 GeV/c, scaled to the observatory's
// altitude with the altitude law; each track gets a random impact point on a disc around the cube;
// the chord through the cube comes from the game's ray and box geometry; a track counts if the
// chord times the energy loss per cm is above the 2.78 MeV threshold of the observatory's
// overflow channel.
//
// Simplifications, said on the page: mean energy loss at minimum ionization (no Landau
// fluctuation), CsI(Tl) taken as CsI, one orientation of the cube, no muons below 1 GeV/c, no
// secondaries made in the lead, and no non-muon source at all. Pure: no DOM, no clocks, no
// unseeded randomness.
import { MIN_MOMENTUM_GEV, type BoxShape, type Vec3 } from '../contracts';
import { rayIntervals } from '../geometry';
import {
  HORIZON_COS, MIN_DETECTABLE_OPACITY, SCALE_HEIGHT_M, createRng, equivalentAltitudeShiftM, integralIntensity, kineticForRange, kineticOf,
} from '../physics';

/**
 * Particle Data Group, Atomic and Nuclear Properties of Materials (pdg.lbl.gov/AtomicNuclearProperties,
 * 2024 pages, "Density" and "Minimum ionization"): cesium iodide 4.510 g/cm^3, 1.243 MeV cm^2/g,
 * 5.605 MeV/cm; lead 11.35 g/cm^3, 1.122 MeV cm^2/g; standard rock 1.688 MeV cm^2/g.
 */
export const CSI = { densityGcm3: 4.51, minIonizationMeVCm2PerG: 1.243, mevPerCm: 5.605 } as const;
export const LEAD = { densityGcm3: 11.35, minIonizationMeVCm2PerG: 1.122 } as const;
export const STANDARD_ROCK_MIN_IONIZATION = 1.688;

/** The overflow channel counts any deposit above this, MeV (the observatory's notes). */
export const THRESHOLD_MEV = 2.78;
/** The lead castle: 30 mm walls and a 40 mm lid (the observatory's notes, published with the Cascade build). */
export const CASTLE_CM = { wall: 3, lid: 4 } as const;
/**
 * The crystal is a cube of this side, cm: 14 mm, 2.744 cm^3. The observatory's operator confirmed the
 * size: the firmware names its dose-rate table `CsI_14x14x14` (the observatory's firmware record,
 * RHACO-ANL-20260510-002 section 3.7).
 */
export const CRYSTAL_SIDE_CM = 1.4;
/**
 * The earlier 1 cm cube, cm (1 cm^3): what the observatory's earlier notes and the Cascade build
 * assumed. Kept only as a plain row so the history is honest; it is not the crystal.
 */
export const EARLIER_SIDE_CM = 1;
/** The observatory's altitude, m (src/data/weather.json). */
export const OBSERVATORY_ALTITUDE_M = 1539;

/** A lower momentum cut for the one sensitivity run that lets slower muons in, GeV/c (they also cross the lead). */
export const LOW_MOMENTUM_GEV = 0.3;

export type Orientation = 'face' | 'edge' | 'corner';

/** world -> crystal frame, columns are where the world axes x, y (up), z go in the crystal frame */
function frame(orientation: Orientation): readonly [Vec3, Vec3, Vec3] {
  if (orientation === 'face') return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (orientation === 'edge') {
    const s = Math.SQRT1_2;
    return [[1, 0, 0], [0, s, s], [0, -s, s]]; // turned 45 degrees about the crystal's x axis
  }
  // a body diagonal of the cube points straight up
  const n: Vec3 = [1 / Math.sqrt(3), 1 / Math.sqrt(3), 1 / Math.sqrt(3)];
  const p: Vec3 = [Math.SQRT1_2, -Math.SQRT1_2, 0];
  const q: Vec3 = [n[1] * p[2] - n[2] * p[1], n[2] * p[0] - n[0] * p[2], n[0] * p[1] - n[1] * p[0]];
  return [p, n, q];
}

const boxOf = (side: number): BoxShape => ({ kind: 'box', center: [0, 0, 0], size: [side, side, side] });
/** Radius of a sphere that holds a cube of this side: every shadow of it fits in a disc this big, cm. */
const discRadius = (side: number): number => (Math.sqrt(3) * side) / 2;

export interface AngularTable {
  /** cosines of the zenith angle, increasing */
  cos: number[];
  /** muons above 1 GeV/c, m^-2 s^-1 sr^-1, at that cosine */
  intensity: number[];
  /** cumulative share of the solid angle weighted by intensity, 0 to 1 */
  cdf: number[];
  /** the integral of the intensity over the upper half sky, m^-2 s^-1 */
  total: number;
}

/** The intensity of the muons above a momentum (1 GeV/c, the game's threshold) against cos(zenith) at an altitude, with its cumulative distribution. */
export function angularTable(altitudeM: number, n = 120, minMomentum: number = MIN_MOMENTUM_GEV): AngularTable {
  const cos: number[] = [];
  const intensity: number[] = [];
  for (let i = 0; i < n; i++) {
    const c = HORIZON_COS + ((1 - HORIZON_COS) * i) / (n - 1);
    cos.push(c);
    intensity.push(integralIntensity(minMomentum, c, altitudeM, 120));
  }
  const cdf = [0];
  let area = 0;
  for (let i = 1; i < n; i++) {
    area += 0.5 * (intensity[i]! + intensity[i - 1]!) * (cos[i]! - cos[i - 1]!);
    cdf.push(area);
  }
  const total = area;
  return { cos, intensity, cdf: cdf.map((x) => x / total), total: 2 * Math.PI * total };
}

/** The cosine at a cumulative share u of the table, by linear interpolation. */
function cosAt(table: AngularTable, u: number): number {
  const { cdf, cos } = table;
  let lo = 0;
  let hi = cdf.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! <= u) lo = mid;
    else hi = mid;
  }
  const span = cdf[hi]! - cdf[lo]!;
  const f = span > 0 ? (u - cdf[lo]!) / span : 0;
  return cos[lo]! + f * (cos[hi]! - cos[lo]!);
}

/**
 * The game's model of the barometric effect on the muons it counts (above 1 GeV/c, from the whole
 * upper sky), percent change of the rate per +1 hPa of station pressure at an altitude. A pressure
 * change is read as a change of altitude, dh = -dP x H / P with the scale height H of the physics
 * module (8400 m, an assumption of the game, not a measurement), and the Hebbeker and Timmermans
 * altitude law L = 4900 m + 750 m x p/GeV (hep-ph/0102042, stated for p above 10 GeV/c and h below
 * 1000 m, so an extrapolation for most of these muons) sets how the rate follows. The small change
 * of the angles with altitude is included; the share of tracks that clear the crystal's threshold
 * is not.
 */
export function skyBarometricCoefficient(altitudeM: number = OBSERVATORY_ALTITUDE_M): number {
  const here = angularTable(altitudeM, 60).total;
  const lower = angularTable(altitudeM + equivalentAltitudeShiftM(1, altitudeM), 60).total;
  return (lower / here - 1) * 100;
}

/** The scale height used above, m (re-exported so the pages can state it). */
export const MODEL_SCALE_HEIGHT_M = SCALE_HEIGHT_M;

export interface CrystalOptions {
  seed: number;
  samples: number;
  altitudeM: number;
  mevPerCm: number;
  thresholdMeV: number;
  orientation: Orientation;
  /** side of the cube, cm (default: the confirmed 14 mm) */
  sideCm?: number;
  /** a table made earlier for the same altitude, to save the work */
  table?: AngularTable;
}

export interface CrystalResult {
  /** counts per second */
  ratePerS: number;
  /** the Monte Carlo error alone, counts per second */
  errorPerS: number;
  /** of the tracks aimed at the disc, the share that cross the cube at all */
  hitFraction: number;
  /** the share whose chord is long enough to clear the threshold */
  passFraction: number;
  /** the chord a track needs, cm */
  chordMinCm: number;
  /** muons above 1 GeV/c through the whole upper sky, m^-2 s^-1 */
  omniIntensity: number;
  samples: number;
  /** the side of the cube that was used, cm */
  sideCm: number;
}

/** One Monte Carlo run: the rate of tracks through the crystal with a long enough chord. */
export function crystalRate(options: CrystalOptions): CrystalResult {
  const { seed, samples, altitudeM, mevPerCm, thresholdMeV, orientation } = options;
  const side = options.sideCm ?? CRYSTAL_SIDE_CM;
  const box = boxOf(side);
  const radius = discRadius(side);
  const table = options.table ?? angularTable(altitudeM);
  const rng = createRng(seed);
  const m = frame(orientation);
  const chordMin = thresholdMeV / mevPerCm;
  let hits = 0;
  let passes = 0;
  for (let i = 0; i < samples; i++) {
    const c = cosAt(table, rng());
    const phi = 2 * Math.PI * rng();
    const s = Math.sqrt(1 - c * c);
    // the muon moves downward
    const dx = s * Math.cos(phi);
    const dy = -c;
    const dz = s * Math.sin(phi);
    // two directions across the track, for the impact point
    const helper: Vec3 = Math.abs(dy) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let e1x = dy * helper[2] - dz * helper[1];
    let e1y = dz * helper[0] - dx * helper[2];
    let e1z = dx * helper[1] - dy * helper[0];
    const e1n = Math.hypot(e1x, e1y, e1z);
    e1x /= e1n;
    e1y /= e1n;
    e1z /= e1n;
    const e2x = dy * e1z - dz * e1y;
    const e2y = dz * e1x - dx * e1z;
    const e2z = dx * e1y - dy * e1x;
    const r = radius * Math.sqrt(rng());
    const a = 2 * Math.PI * rng();
    const u = r * Math.cos(a);
    const v = r * Math.sin(a);
    // start two radii upstream of the centre of the cube
    const ox = u * e1x + v * e2x - 2 * radius * dx;
    const oy = u * e1y + v * e2y - 2 * radius * dy;
    const oz = u * e1z + v * e2z - 2 * radius * dz;
    // into the crystal's own frame
    const origin: Vec3 = [
      m[0][0] * ox + m[1][0] * oy + m[2][0] * oz,
      m[0][1] * ox + m[1][1] * oy + m[2][1] * oz,
      m[0][2] * ox + m[1][2] * oy + m[2][2] * oz,
    ];
    const dir: Vec3 = [
      m[0][0] * dx + m[1][0] * dy + m[2][0] * dz,
      m[0][1] * dx + m[1][1] * dy + m[2][1] * dz,
      m[0][2] * dx + m[1][2] * dy + m[2][2] * dz,
    ];
    const chord = rayIntervals(origin, dir, box).reduce((sum, [t0, t1]) => sum + (t1 - t0), 0);
    if (chord > 0) hits++;
    if (chord >= chordMin) passes++;
  }
  const discM2 = (Math.PI * radius ** 2) * 1e-4;
  const scale = table.total * discM2;
  const p = passes / samples;
  return {
    ratePerS: scale * p,
    errorPerS: passes > 0 ? scale * p * Math.sqrt((1 - p) / passes) : 0,
    hitFraction: hits / samples,
    passFraction: p,
    chordMinCm: chordMin,
    omniIntensity: table.total,
    samples,
    sideCm: side,
  };
}

/**
 * The area of the cube's shadow looking straight down or straight up, cm^2, by sampling a disc in
 * the horizontal plane (a test of the orientations). Other directions are refused: the disc here is
 * horizontal, not across the direction as in `crystalRate`, so they would be measured wrongly.
 */
export function shadowAreaCm2(orientation: Orientation, direction: Vec3, samples = 40000, seed = 1, sideCm: number = CRYSTAL_SIDE_CM): number {
  if (Math.abs(Math.abs(direction[1]) - 1) > 1e-9) throw new Error('shadowAreaCm2 takes a vertical direction');
  const radius = discRadius(sideCm);
  const rng = createRng(seed);
  const m = frame(orientation);
  const d: Vec3 = direction;
  const dir: Vec3 = [
    m[0][0] * d[0] + m[1][0] * d[1] + m[2][0] * d[2],
    m[0][1] * d[0] + m[1][1] * d[1] + m[2][1] * d[2],
    m[0][2] * d[0] + m[1][2] * d[1] + m[2][2] * d[2],
  ];
  let hits = 0;
  for (let i = 0; i < samples; i++) {
    const r = radius * Math.sqrt(rng());
    const a = 2 * Math.PI * rng();
    const w: Vec3 = [r * Math.cos(a), -2 * radius * d[1], r * Math.sin(a)];
    const origin: Vec3 = [
      m[0][0] * w[0] + m[1][0] * w[1] + m[2][0] * w[2],
      m[0][1] * w[0] + m[1][1] * w[1] + m[2][1] * w[2],
      m[0][2] * w[0] + m[1][2] * w[1] + m[2][2] * w[2],
    ];
    if (rayIntervals(origin, dir, boxOf(sideCm)).length) hits++;
  }
  return (hits / samples) * Math.PI * radius ** 2;
}

/* ------------------------------------------------------------------------------------------ */
/* The lead castle                                                                              */
/* ------------------------------------------------------------------------------------------ */

export interface LeadCheck {
  wallGcm2: number;
  lidGcm2: number;
  /** the range of a muon at the 1 GeV/c threshold in the game's table, g/cm^2 */
  thresholdRangeGcm2: number;
  wallShareOfRange: number;
  lidShareOfRange: number;
  /** kinetic energy of a 1 GeV/c muon, MeV */
  kineticMeV: number;
  /** minimum-ionization loss in the wall and the lid, MeV */
  wallLossMeV: number;
  lidLossMeV: number;
  /** the kinetic energy left after the wall, taking the lead for standard rock in the range table, MeV */
  leftAfterWallMeV: number;
  /**
   * An upper bound for a slanting path: a body diagonal through a cubic castle with walls as thick
   * as the lid (4 cm x sqrt 3), g/cm^2; its minimum-ionization loss, MeV. The castle's real shape is
   * not known here (the notes call it graded-Z, lead walls and lid), so this is a bound and not a measurement.
   */
  longestPathGcm2: number;
  longestLossMeV: number;
}

export function leadCheck(): LeadCheck {
  const wall = CASTLE_CM.wall * LEAD.densityGcm3;
  const lid = CASTLE_CM.lid * LEAD.densityGcm3;
  const kinetic = kineticOf(MIN_MOMENTUM_GEV) * 1000;
  return {
    wallGcm2: wall,
    lidGcm2: lid,
    thresholdRangeGcm2: MIN_DETECTABLE_OPACITY,
    wallShareOfRange: wall / MIN_DETECTABLE_OPACITY,
    lidShareOfRange: lid / MIN_DETECTABLE_OPACITY,
    kineticMeV: kinetic,
    wallLossMeV: wall * LEAD.minIonizationMeVCm2PerG,
    lidLossMeV: lid * LEAD.minIonizationMeVCm2PerG,
    leftAfterWallMeV: kineticForRange(MIN_DETECTABLE_OPACITY - wall) * 1000,
    longestPathGcm2: CASTLE_CM.lid * Math.sqrt(3) * LEAD.densityGcm3,
    longestLossMeV: CASTLE_CM.lid * Math.sqrt(3) * LEAD.densityGcm3 * LEAD.minIonizationMeVCm2PerG,
  };
}

/* ------------------------------------------------------------------------------------------ */
/* The whole estimate                                                                           */
/* ------------------------------------------------------------------------------------------ */

export interface CrystalVariant {
  id: string;
  label: string;
  result: CrystalResult;
  /** relative to the baseline */
  change: number;
  /** 'physics': a choice or assumption of the model; 'history': the earlier 1 cm assumption, not the crystal */
  group: 'physics' | 'history';
}

export interface CrystalReport {
  baseline: CrystalResult;
  variants: CrystalVariant[];
  lead: LeadCheck;
  seed: number;
  samples: number;
  /** the lowest and highest rate among the baseline and the 'physics' variants (the confirmed 14 mm crystal) */
  low: number;
  high: number;
}

/** The baseline (face up, 5.605 MeV/cm, the observatory's altitude) and what moves it. Same random numbers in every run. */
export function crystalReport(seed = 2026, samples = 120_000): CrystalReport {
  const base: Omit<CrystalOptions, 'orientation' | 'mevPerCm' | 'altitudeM'> = { seed, samples, thresholdMeV: THRESHOLD_MEV };
  const tables = new Map<string, AngularTable>();
  const run = (altitudeM: number, mevPerCm: number, orientation: Orientation, minMomentum: number = MIN_MOMENTUM_GEV, sideCm: number = CRYSTAL_SIDE_CM): CrystalResult => {
    const key = `${altitudeM}|${minMomentum}`;
    let table = tables.get(key);
    if (!table) {
      table = angularTable(altitudeM, 120, minMomentum);
      tables.set(key, table);
    }
    return crystalRate({ ...base, altitudeM, mevPerCm, orientation, sideCm, table });
  };
  const baseline = run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm, 'face');
  const make = (id: string, label: string, result: CrystalResult, group: 'physics' | 'history' = 'physics'): CrystalVariant => ({
    id, label, result, change: result.ratePerS / baseline.ratePerS - 1, group,
  });
  const variants = [
    make('edge', 'cube turned an edge up', run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm, 'edge')),
    make('corner', 'cube turned a corner up', run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm, 'corner')),
    make('dedx-low', 'energy loss 20 % lower (4.48 MeV/cm)', run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm * 0.8, 'face')),
    make('dedx-high', 'energy loss 20 % higher (6.73 MeV/cm)', run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm * 1.2, 'face')),
    make('sea', 'no altitude factor (sea level)', run(0, CSI.mevPerCm, 'face')),
    make('low', `muons down to ${LOW_MOMENTUM_GEV} GeV/c (the fit extrapolated below 1 GeV/c)`, run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm, 'face', LOW_MOMENTUM_GEV)),
    make('cube1', `the earlier ${EARLIER_SIDE_CM} cm cube, ${sigText(EARLIER_SIDE_CM ** 3)} cm\u00b3: what the observatory's earlier notes and the Cascade build assumed`, run(OBSERVATORY_ALTITUDE_M, CSI.mevPerCm, 'face', MIN_MOMENTUM_GEV, EARLIER_SIDE_CM), 'history'),
  ];
  const rates = [baseline.ratePerS, ...variants.filter((v) => v.group === 'physics').map((v) => v.result.ratePerS)];
  return { baseline, variants, lead: leadCheck(), seed, samples, low: Math.min(...rates), high: Math.max(...rates) };
}

const sigText = (x: number): string => x.toFixed(2);
