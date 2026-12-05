// One scene for each known black hole of plan T09's table: the hole at its published mass, a
// spin, a disk where gas is seen falling in, its companion star where the data place one, and a
// camera at the angle we see it from where that is known.
//
// The one thing to know before changing anything: a scene needs numbers the sky has not given.
// Every such number is a named constant in this file, and the text of the scenario says in a
// visitor's words that it was chosen, not measured: the spin where none is measured, the disk
// where no accretion rate is in the data, the direction of the spin axis, the size of every
// disk. A choice that is not owned up to in `spinText`, `diskText`, `companionText` or
// `viewText` is a defect. The mass is never chosen: it is `inSimUnits(hole.mass)` and nothing
// else, which tests/scenarios checks.
import { add, mat3MulVec, mat3Transpose, normalize, scale, type Vec3 } from '../contracts/math';
import { SPIN_MAX, type DiskSpec, type HoleParams } from '../contracts/physics';
import { type ScenarioDef } from '../contracts/scenario';
import { type BlackHoleBody, type Body, type Scene, type StarBody } from '../contracts/scene';
import { KNOWN_HOLES } from '../data/blackholes';
import { inSimUnits, type Companion, type KnownHole } from '../data/types';
import { geodesicAccelInto, holeFrame, horizonRadius } from '../physics/kerr/index';
import { lensmapApparent } from '../physics/kerr/lensmap';
import { toCoordinateAngle } from '../render/bodies/apparent';
import { orbitalPeriod, semiMajorAxisForPeriod } from '../physics/orbits';
import { diskTemperature, peakTemperature } from '../physics/disk/flux';
import { mostBoundReturnTime, tidalRadius } from '../physics/tidal/index';
import { DEBRIS_VIEW_LEAD, debrisViewDistance } from '../render/gas/scenarios';
import { parabolicApproach } from '../sph/orbits';
import { DAY, DEG, YEAR, atRest, defaultView, orbiting, sceneOf, viewFrom, warpFor } from './helpers';
import { SGR_A_SKY, aimThroughField, lookingAlong } from './sky';

/** The spin given to a hole whose spin nobody has measured. A placeholder: half way, so the picture shows what spin does without claiming an extreme. */
export const ILLUSTRATIVE_SPIN = 0.5;
/** The accretion rate, in Eddington units, of a disk drawn where the data give no rate. Chosen for the picture. */
export const ILLUSTRATIVE_MDOT = 0.1;
/** Outer edge of every disk drawn here, in units of the hole's mass. Chosen for the picture: no size is in the data. */
export const DISK_OUTER_M = 40;
/**
 * The temperature, kelvin, that a disk's light as a whole is drawn at (QA rev 2, 2026-12-05): the
 * ring inside which `LIGHT_SHARE` of the disk's light comes out is drawn at this temperature, about
 * the Sun's surface, which the eye calls white; the hotter rings inside it are drawn whiter and the
 * cooler ones outside warmer, every ratio of temperatures kept. A display choice: a big hole's disk
 * is cooler than a small hole's, so it is drawn a little warmer. True colour is unaffected.
 *
 * Why not a fixed temperature for the hottest ring, as before: how far the temperature falls
 * across a disk depends on the spin. Out to 40 M the edge is 0.39 of the peak at spin 0.5 and 0.13
 * at 0.998 (T03's `diskTemperature`), so one peak temperature made a disk of spin 0.5 a pale
 * sepia (8,000 K, edge about 3,100 K) and Cygnus X-1's, at 0.998, a deep brown (9,000 K, edge
 * about 1,200 K). Looked at in the app (`shots/qa2fix/`, not tracked) the hottest rings that read
 * as a white core and a warm disk were about 9,500 to 10,000 K at spin 0.5 and about 14,000 to
 * 16,000 K at 0.998; tying the temperature to where the light comes out gives both.
 */
export const LIGHT_KELVIN = { supermassive: 5600, stellar: 6000 } as const;
/** The share of a disk's light inside the ring that `LIGHT_KELVIN` is the temperature of. */
export const LIGHT_SHARE = 0.75;

const displayKelvinCache = new Map<string, number>();

/**
 * The display temperature of a disk's hottest ring (`DiskSpec.displayKelvin`), kelvin, rounded to
 * 100 K: the one that draws the ring inside which `LIGHT_SHARE` of the light comes out at `kelvin`.
 * The light is summed as T^4 times the ring's area, 2 pi r dr in the hole's coordinates, from T03's
 * thin-disk temperature at the rate the display view is scaled at; the relativistic corrections to
 * the area and the light's bending are left out, because this only chooses a colour.
 */
export function displayKelvinFor(kelvin: number, spin: number, outerM: number = DISK_OUTER_M): number {
  const key = `${kelvin}|${spin}|${outerM}`;
  const known = displayKelvinCache.get(key);
  if (known !== undefined) return known;
  const hole = { mass: 1, chi: [0, 0, Math.min(Math.max(spin, -SPIN_MAX), SPIN_MAX)] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
  const spec: DiskSpec = { mdot: ILLUSTRATIVE_MDOT, outer: outerM, displayKelvin: null };
  const peak = peakTemperature(spec, hole);
  const steps = 2000;
  const dr = outerM / steps;
  const light = new Float64Array(steps);
  let total = 0;
  for (let i = 0; i < steps; i++) {
    const r = (i + 0.5) * dr;
    const t = diskTemperature(r, spec, hole) / peak;
    total += t * t * t * t * r;
    light[i] = total;
  }
  let ratio = 1;
  for (let i = 0; i < steps; i++) {
    if (light[i]! >= LIGHT_SHARE * total) {
      ratio = diskTemperature((i + 0.5) * dr, spec, hole) / peak;
      break;
    }
  }
  const shown = peak > 0 && ratio > 0 && Number.isFinite(ratio) ? Math.round(kelvin / ratio / 100) * 100 : kelvin;
  displayKelvinCache.set(key, shown);
  return shown;
}
/** Where the view starts when no viewing angle is published, degrees from the spin axis. Chosen to show both the shadow and the disk's brighter side. */
export const DEFAULT_VIEW_DEG = 70;
/**
 * How far a companion star's limb starts from the hole's centre as the camera sees it, degrees
 * (QA rev 2). The picture is 46 degrees tall, so a limb 8 degrees off shows on a phone held upright
 * too, just clear of a disk seen at 60 degrees from its axis from 120 M.
 */
export const COMPANION_GAP_DEG = 8;
/** The least angle between the hole and a companion star too small to show as a disc, degrees: clear of the strongest lensing round a hole seen from 40 M. */
export const COMPANION_MIN_DEG = 15;
/**
 * Polish rev (2026-12-05): how far outside the hole's ring of strongest bending (the Einstein ring
 * of a source far behind it: about 18 degrees from a hole seen from 40 M) a small companion star's
 * image is put, degrees. A star's first image cannot lie inside that ring: the three Gaia stars,
 * aimed 15 degrees off the hole along straight lines, showed about 29 degrees off, above the top
 * of the picture, and no QA pass could find them. A display choice.
 */
export const COMPANION_RING_GAP_DEG = 4;

/**
 * Degrees from the hole at which a camera `viewM` masses from a hole without spin sees the first
 * image of a point `farM` masses beyond the camera, `sourceDeg` degrees off the hole along straight
 * lines: T02's exact map (`lensmapApparent`), turned to the camera's coordinate angle as the bodies
 * layer draws it (T16's `toCoordinateAngle`). At 0 it is the Einstein ring.
 */
export function imageDegFromHole(sourceDeg: number, viewM: number, farM: number): number {
  const cam: Vec3 = [viewM, 0, 0];
  const s = sourceDeg * DEG;
  const image = [...lensmapApparent([viewM - farM * Math.cos(s), farM * Math.sin(s), 0], cam, 1)];
  toCoordinateAngle(image, cam, 1);
  return Math.atan2(Math.hypot(image[1]!, image[2]!), viewM - image[0]!) / DEG;
}

/** The straight-line angle off the hole whose first image shows `seenDeg` degrees from it (the inverse of `imageDegFromHole`, which grows from the ring outwards), by bisection. */
export function sourceDegFor(seenDeg: number, viewM: number, farM: number): number {
  let lo = 0;
  let hi = seenDeg;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (imageDegFromHole(mid, viewM, farM) < seenDeg) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}
/**
 * Rev 7 (visitor QA 3). A star that nearly fills its Roche lobe is huge seen from beside the hole
 * (Cygnus X-1's 22 solar radii at 53: about 25 degrees in radius, wider than the default 46 degree
 * picture is tall), so with the hole in the middle only its edge showed. Then the picture is
 * widened and the hole is set below its middle, the star above (both seen from the same side):
 * the star's limb `COMPANION_EDGE_TOP_DEG` below the picture's top edge and the hole's disk
 * `COMPANION_EDGE_BOTTOM_DEG` above its bottom edge, where the time bar is. Degrees; display choices.
 */
export const COMPANION_EDGE_TOP_DEG = 7;
export const COMPANION_EDGE_BOTTOM_DEG = 12;
/**
 * Half the height the hole's disk takes in that picture, degrees. The star lies in the disk's plane,
 * so the hole is seen from as far above that plane as the star is above the hole in the picture
 * (Cygnus X-1: about 33 degrees): 40 M seen from 120 M at that slant is about 10 degrees high each
 * way. Measured on the screenshots of Rev 7.
 */
export const COMPANION_HOLE_HALF_DEG = 10;
/** The widest picture a companion scene opens with, degrees top to bottom: the most the camera allows (M33 X-7's giant needs it). */
export const COMPANION_FOV_MAX_DEG = 100;
/** The field of view of every other scene, radians (`viewFrom`'s default). */
const DEFAULT_FOV = 0.8;
/** One turn of a companion star's orbit takes about this many seconds at the scene's warp (Rev 7; a minute before, which carried the star out of the picture within ten seconds). A second hole keeps a minute. */
export const COMPANION_TURN_S = 300;

/**
 * Holes drawn with a disk although the data give no accretion rate: the ones known by the light
 * of infalling gas. The disk is then an illustration, and the text says so.
 */
const ILLUSTRATIVE_DISK: ReadonlySet<string> = new Set(['m87-star', 'cygnus-x-1', 'v404-cygni', 'grs-1915-105', 'a0620-00', 'lmc-x-3', 'm33-x-7', 'ngc-4258', 'm31-star', 'oj-287']);

/** Holes the data call dormant: no infalling gas is seen. Others without a disk simply have none on record. */
const DORMANT: ReadonlySet<string> = new Set(['gaia-bh1', 'gaia-bh2', 'gaia-bh3']);

/**
 * Holes fed so slowly that a thin disk, the only kind this build draws, would be far too faint to
 * see (QA rev, 2026-12-05). Sagittarius A* gives out about a billionth of its Eddington luminosity
 * and takes in between about 2e-9 and 2e-7 solar masses a year near the hole (Marrone et al. 2007,
 * ApJ 654, L57; Event Horizon Telescope Collaboration 2022, paper V; both quoted from memory, not
 * re-read for this build). Its Eddington rate is about 0.1 solar masses a year (L_Edd / 0.1 c^2 for
 * 4.3 million solar masses), so it is fed at about a millionth of the 0.1 Eddington the drawn disks
 * get. Its gas is a hot, thick, faint flow, and the ring in its picture is that flow's radio light;
 * a thin disk's light is in proportion to its feeding, so one fed that slowly would be a millionth
 * as bright, below black at any exposure that shows the stars. So no disk is drawn.
 */
const FAINT_FLOW: ReadonlySet<string> = new Set(['sgr-a-star']);

/**
 * Holes seen from the Earth's direction: the camera stands between us and the hole, so the stars
 * behind it are those around it on our sky. Sagittarius A* is the one whose place on the sky is in
 * this file (`SGR_A_SKY`), and the one whose background, the star clouds of Sagittarius, is the
 * richest there is.
 */
const FROM_EARTH: Readonly<Record<string, Vec3>> = { 'sgr-a-star': SGR_A_SKY.sim };

/**
 * Where the star of a tidal disruption event starts, in its tidal radii from the hole: the value
 * of T23's `START_TIDAL_RADII`, just outside the 3 tidal radii at which the disruption system
 * (`WATCH_RADII` in src/sim/systems/tde/system.ts) starts to watch a star, so the encounter is seen from its start.
 */
export const TDE_START_TIDAL_RADII = 3.3;
/**
 * Rev (2026-12-05, with T23 Rev 8): the camera of a disruption scene stands back as T23's scenes
 * do, at twice the semi-major axis of debris returning after this many most-bound return times
 * (T23's `debrisViewDistance`), and looks past the hole along the stream (`debrisDirection`,
 * `DEBRIS_VIEW_LEAD`). The scenes run three return times in about two minutes (`warpOf`), so
 * 1.5 is the debris of the first minute. Until this revision the camera stood 80 tidal radii out,
 * T23's old choice, from which T23 measured the stream leaving the picture within three days.
 */
export const TDE_VIEW_RETURNS = 1.5;

/** The star's geodesic is followed out to this many closest approaches to find where the debris goes. */
const OUTGOING_PERIAPSES = 200;

/**
 * Where the debris of the star leaves the hole: the direction from the hole of the star's own
 * geodesic, followed through its closest approach and out to OUTGOING_PERIAPSES times it, with
 * T02's geodesic acceleration (the classical fourth-order Runge-Kutta scheme with steps of a
 * fiftieth of sqrt(r^3 / M), as T22's `geodesicPeriapsis` integrates the same orbit). Both known
 * events pass within about ten gravitational radii, where the orbit turns far more than Newton's
 * 180 degrees, so T23's Newtonian `debrisDirection` pointed the view away from the stream
 * (measured: AT2018hyz's gas all off the right of the picture). Null for an orbit that plunges or
 * does not get back out: the view then looks straight at the hole.
 */
export function outgoingDirection(hole: HoleParams, star: Pick<StarBody, 'pos' | 'vel'>, periapsis: number): Vec3 | null {
  if (!(periapsis > 0) || !(hole.mass > 0)) return null;
  const frame = holeFrame(hole);
  const M = frame.hole.mass;
  const a = frame.hole.a;
  const x = mat3MulVec(frame.rot, [star.pos[0] - hole.pos[0], star.pos[1] - hole.pos[1], star.pos[2] - hole.pos[2]]);
  const v = mat3MulVec(frame.rot, [star.vel[0] - hole.vel[0], star.vel[1] - hole.vel[1], star.vel[2] - hole.vel[2]]);
  const y = new Float64Array([x[0], x[1], x[2], v[0], v[1], v[2]]);
  const k = [new Float64Array(6), new Float64Array(6), new Float64Array(6), new Float64Array(6)];
  const tmp = new Float64Array(6);
  const acc = new Float64Array(3);
  const rate = (s: Float64Array, out: Float64Array): void => {
    geodesicAccelInto(acc, 0, s[0]!, s[1]!, s[2]!, s[3]!, s[4]!, s[5]!, M, a);
    out.set([s[3]!, s[4]!, s[5]!, acc[0]!, acc[1]!, acc[2]!]);
  };
  const horizon = horizonRadius(frame.hole);
  const far = OUTGOING_PERIAPSES * periapsis;
  let turned = false;
  for (let step = 0; step < 50_000; step++) {
    const r = Math.hypot(y[0]!, y[1]!, y[2]!);
    if (!(r > 1.001 * horizon)) return null;
    const outward = y[0]! * y[3]! + y[1]! * y[4]! + y[2]! * y[5]! > 0;
    if (outward) turned = true;
    if (turned && r >= far) {
      const back = mat3MulVec(mat3Transpose(frame.rot), [y[0]! / r, y[1]! / r, y[2]! / r]);
      return [back[0] + 0, back[1] + 0, back[2] + 0];
    }
    const h = 0.02 * Math.sqrt((r * r * r) / M);
    const stage = (from: Float64Array, scaleBy: number, into: Float64Array): void => {
      for (let i = 0; i < 6; i++) tmp[i] = y[i]! + scaleBy * h * from[i]!;
      rate(tmp, into);
    };
    rate(y, k[0]!);
    stage(k[0]!, 0.5, k[1]!);
    stage(k[1]!, 0.5, k[2]!);
    stage(k[2]!, 1, k[3]!);
    for (let i = 0; i < 6; i++) y[i] = y[i]! + (h / 6) * (k[0]![i]! + 2 * k[1]![i]! + 2 * k[2]![i]! + k[3]![i]!);
    if (!Number.isFinite(y[0]! + y[1]! + y[2]!)) return null;
  }
  return null;
}
/** The camera's angle from the orbit's axis in a disruption scene, degrees: looking down on the orbit, as T23's beta = 1 scene does (0.3 radians). */
export const TDE_VIEW_DEG = 0.3 / DEG;

/**
 * Viewing angles chosen here because none is published. Sagittarius A*: plan T09's note on its
 * spin records that the Event Horizon Telescope image disfavours a view from more than 50
 * degrees off the axis, so the view starts inside that.
 */
const CHOSEN_VIEW_DEG: Readonly<Record<string, number>> = { 'sgr-a-star': 30 };

export type DiskChoice = 'published' | 'illustrative' | 'none';
export type SpinChoice = 'published' | 'capped' | 'illustrative';

/** Everything that was decided to turn a table row into a scene, for the texts and the tests. */
export interface Staging {
  readonly spin: number;
  readonly spinChoice: SpinChoice;
  readonly disk: DiskSpec | null;
  readonly diskChoice: DiskChoice;
  /** The companion (a star, or a second hole for OJ 287) on its orbit, or null when there is none or the data do not fix it. */
  readonly companion: StarBody | BlackHoleBody | null;
  /** Period of the companion's orbit in the scene, sim times; 0 without one. */
  readonly companionPeriod: number;
  /** For a tidal disruption event, the star on its way in on the fitted orbit; else null. */
  readonly disrupted: StarBody | null;
  /** The tidal radius of that star, sim lengths; 0 without one. */
  readonly tidalRadius: number;
  /** The closest approach of that star's orbit as found on the hole's geodesics (a Kerr-Schild radius), sim lengths; 0 without one. */
  readonly periapsis: number;
  /** Degrees from the spin axis the view starts at. */
  readonly viewDeg: number;
  /** True when `viewDeg` is the published angle we see the hole from. */
  readonly viewPublished: boolean;
  /** The published angle we see the hole from, degrees from its axis, or null; it differs from `viewDeg` where the view was tilted to show a companion star. */
  readonly seenDeg: number | null;
  /** Degrees between the hole and its companion star's centre as the view starts; 0 without a star shown. */
  readonly starSeparation: number;
  /** Polish rev (2026-12-05): degrees between the hole and the star's centre along straight lines from the camera; less than `starSeparation` (where its image shows) for a small star seen close to a hole without a disk; 0 without a star. */
  readonly starSourceDeg: number;
  /** Rev 7: degrees between the middle of the picture and the star's centre (the hole is `starSeparation` less this the other way); 0 without a star. */
  readonly starFromMiddle: number;
  /** The camera's field of view top to bottom, radians: 0.8, wider where a big companion star must fit (Rev 7). */
  readonly fovY: number;
  /** Rev 7: degrees from the spin axis of the line from the camera to the hole; iewDeg unless the camera looks past the hole at a big companion star. */
  readonly holeSeenDeg: number;
  /** Distance of the camera from the hole, sim lengths. */
  readonly cameraDistance: number;
  /** Where the camera looks, relative to the hole, scene axes, sim lengths: past the hole along the debris in a disruption scene, else zero. */
  readonly cameraOffset: Vec3;
  /** The camera's direction from the hole, as `viewFrom` takes it: polar angle from the scene's +z and azimuth, radians. */
  readonly cameraPolar: number;
  readonly cameraAzimuth: number;
  /** Unit vector of the spin axis in the scene: +z, except for a hole seen from the Earth's direction. */
  readonly axis: Vec3;
  /** The star field the camera looks through, when it was aimed at one; else null. */
  readonly field: string | null;
}

/** The azimuth every view had before the QA rev: from the -y side, +x to the right. Companion orbits are placed relative to it. */
const HOME_AZIMUTH = -Math.PI / 2;

/**
 * A spin axis `angle` radians from the direction back towards the camera (`-sight`), leaning
 * towards the scene's +z: the hole is then seen `angle` off its axis, from the side its north is on.
 */
function axisSeenAt(sight: Vec3, angle: number): Vec3 {
  const back = scale(sight, -1);
  // The part of +z at right angles to the line of sight; +x if the sight is along z.
  let lean = sub3([0, 0, 1], scale(back, back[2]));
  if (Math.hypot(lean[0], lean[1], lean[2]) < 1e-9) lean = [1, 0, 0];
  return normalize(add(scale(back, Math.cos(angle)), scale(normalize(lean), Math.sin(angle))));
}

const sub3 = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

function hole(id: string): KnownHole {
  const h = KNOWN_HOLES.find((x) => x.id === id);
  if (!h) throw new Error(`unknown black hole "${id}"`);
  return h;
}

/** A companion's worth of data: enough to draw it and to place its orbit. A star needs a size and a temperature; a second hole only its mass. */
function placeable(c: Companion | undefined): c is Companion & Required<Pick<Companion, 'mass'>> {
  if (!c || !c.mass || !(c.semiMajorAxis || c.period)) return false;
  return c.kind === 'blackhole' || (!!c.radius && !!c.teff);
}

/** The period of a companion's orbit at the source, sim times: a period seen from the Earth is shortened by one plus the redshift. */
function sourcePeriod(h: KnownHole, c: Companion): number {
  const p = inSimUnits(c.period!);
  return c.periodIsObserved && h.redshift ? p / (1 + h.redshift.value) : p;
}

/** The decisions for one hole. Pure; `buildKnownHole` and the texts both read it, so they cannot disagree. */
export function stagingOf(h: KnownHole): Staging {
  const mass = inSimUnits(h.mass);
  const published = h.spin ? h.spin.value : null;
  const spinChoice: SpinChoice = published === null ? 'illustrative' : published > SPIN_MAX ? 'capped' : 'published';
  const spin = published === null ? ILLUSTRATIVE_SPIN : Math.min(Math.max(published, 0), SPIN_MAX);

  const diskChoice: DiskChoice = h.accretion && !FAINT_FLOW.has(h.id) ? 'published' : ILLUSTRATIVE_DISK.has(h.id) ? 'illustrative' : 'none';
  const displayKelvin = displayKelvinFor(h.kind === 'supermassive' ? LIGHT_KELVIN.supermassive : LIGHT_KELVIN.stellar, spin);
  const disk: DiskSpec | null = diskChoice === 'none' ? null : { mdot: h.accretion ? h.accretion.value : ILLUSTRATIVE_MDOT, outer: DISK_OUTER_M, displayKelvin };

  // Where the view stands. Seen from the Earth's direction for a hole in `FROM_EARTH`, with the
  // spin axis turned to be the chosen angle off the line of sight; through a rich star field for
  // a hole with no disk (the azimuth is free: the data give only the angle from the axis); from
  // the -y side otherwise.
  const chosen = CHOSEN_VIEW_DEG[h.id];
  const disrupting = !!h.disruption;
  const seenDeg = !disrupting && h.inclination ? h.inclination.value : null;
  let viewDeg = disrupting ? TDE_VIEW_DEG : seenDeg ?? chosen ?? DEFAULT_VIEW_DEG;
  const sight = FROM_EARTH[h.id];

  // The companion's orbit comes first, because a star's place in the picture can move the view
  // (QA rev 2). Its semi-major axis is where the source measures it; else from the period by
  // Kepler's third law.
  const c = h.companion;
  const partnerMass = placeable(c) ? inSimUnits(c.mass) : 0;
  const a = placeable(c) ? (c.semiMajorAxis ? inSimUnits(c.semiMajorAxis) : semiMajorAxisForPeriod(sourcePeriod(h, c), mass + partnerMass)) : 0;
  const e = c?.eccentricity?.value ?? 0;
  // A companion star starts on the far side of the hole, `starSeparation` degrees from it as the
  // camera sees it: its limb `COMPANION_GAP_DEG` clear of the hole, and a small star no nearer than
  // `COMPANION_MIN_DEG`, where the hole's lensing would break it into arcs. A star in the plane of the
  // equator can come no nearer to the line of sight than 90 degrees less the view's angle from the
  // axis, so where the published angle keeps the star out of the picture the view is tilted towards
  // the equator until it shows (Cygnus X-1, seen from 27.5 degrees, would have its star 63 degrees
  // off). Its place round the orbit is free: the data give no phase.
  let starSeparation = 0;
  let starFromMiddle = 0;
  let holeFromMiddle = 0;
  let fovY = DEFAULT_FOV;
  let starTurn = 0;
  let starSourceDeg = 0;
  const framesStar = placeable(c) && c.kind !== 'blackhole' && !sight && !disrupting;
  if (framesStar) {
    const angular = Math.asin(Math.min(1, inSimUnits(c.radius!) / (a * (1 + e)))) / DEG;
    starSeparation = Math.max(angular + COMPANION_GAP_DEG, COMPANION_MIN_DEG);
    starFromMiddle = starSeparation;
    starSourceDeg = starSeparation;
    const half = DEFAULT_FOV / 2 / DEG;
    // Polish rev (2026-12-05): a small star, whose place is set by the least separation and not by
    // its size, is put where its first image shows clear of the hole's Einstein ring, with the
    // hole kept in the middle and the picture widened to hold it. Its straight-line direction,
    // which the orbit is placed from, is nearer the hole: the bending moves it out.
    const viewM = disk ? 3 * DISK_OUTER_M : 40;
    const farM = (a * (1 + e)) / mass;
    const ringSeen = imageDegFromHole(0, viewM, farM) + COMPANION_RING_GAP_DEG;
    if (angular + COMPANION_GAP_DEG <= COMPANION_MIN_DEG && ringSeen > starSeparation) {
      starSeparation = ringSeen;
      starFromMiddle = ringSeen;
      starSourceDeg = sourceDegFor(ringSeen, viewM, farM);
      fovY = Math.min(2 * Math.max(half, ringSeen + angular + COMPANION_EDGE_TOP_DEG), COMPANION_FOV_MAX_DEG) * DEG;
    } else if (starSeparation + angular + COMPANION_EDGE_TOP_DEG > half) {
      // Rev 7: too big to show whole beside a hole in the middle. The star's top limb and the
      // hole's disk are set the same way from the two edges: star centre s above the middle, hole
      // h below it, s + h = starSeparation, s + angular + top = h + disk + bottom.
      starFromMiddle = Math.max(0, (starSeparation - angular + COMPANION_HOLE_HALF_DEG + COMPANION_EDGE_BOTTOM_DEG - COMPANION_EDGE_TOP_DEG) / 2);
      holeFromMiddle = starSeparation - starFromMiddle;
      const need = Math.max(starFromMiddle + angular + COMPANION_EDGE_TOP_DEG, holeFromMiddle + COMPANION_HOLE_HALF_DEG + COMPANION_EDGE_BOTTOM_DEG);
      fovY = Math.min(2 * Math.max(half, need), COMPANION_FOV_MAX_DEG) * DEG;
    }
    // The star's straight-line direction from the middle of the picture (its image is
    // `starFromMiddle` off; the two differ only for a small star, by the bending above).
    const aimDeg = starFromMiddle - (starSeparation - starSourceDeg);
    // A star in the equator is at least |90 - view| from the middle of the picture. Polish rev
    // (2026-12-05): a small star moved out by the bending is put above the hole, the view from the
    // north side of the equator, because from the south it showed at the bottom of the picture,
    // behind the time bar of a phone held sideways (Gaia BH1 and BH3, published 126.6 and 110.6).
    if (starSeparation - starSourceDeg > 0) viewDeg = 90 - aimDeg;
    else if (Math.abs(90 - viewDeg) > aimDeg) viewDeg = viewDeg < 90 ? 90 - aimDeg : 90 + aimDeg;
    // The angle between the line of sight and a direction in the equator at azimuth turn from the
    // camera's own: cos(separation) = -sin(polar) cos(turn).
    starTurn = Math.acos(Math.max(-1, Math.min(1, -Math.cos(aimDeg * DEG) / Math.sin(viewDeg * DEG))));
  }

  let axis: Vec3 = [0, 0, 1];
  let cameraPolar = viewDeg * DEG;
  let cameraAzimuth = HOME_AZIMUTH;
  let field: string | null = null;
  if (sight && !disrupting) {
    axis = axisSeenAt(sight, viewDeg * DEG);
    const look = lookingAlong(sight);
    cameraPolar = look.polar;
    cameraAzimuth = look.azimuth;
    field = SGR_A_SKY.name;
  } else if (diskChoice === 'none' && !disrupting) {
    const aim = aimThroughField(cameraPolar);
    cameraAzimuth = aim.azimuth;
    field = aim.field.name;
  }

  let companion: StarBody | BlackHoleBody | null = null;
  let companionPeriod = 0;
  if (placeable(c)) {
    const mu = mass + partnerMass;
    companionPeriod = orbitalPeriod(a, mu);
    const base = { id: `${h.id}-companion`, name: c.name.charAt(0).toUpperCase() + c.name.slice(1), mass: partnerMass, pos: [0, 0, 0], vel: [0, 0, 0] } as const;
    const partner: StarBody | BlackHoleBody =
      c.kind === 'blackhole'
        ? // A second hole: its spin is not in the data and it is given none; no disk of its own.
          { ...base, kind: 'blackhole', chi: [0, 0, 0], disk: null }
        : {
            ...base,
            kind: 'star',
            radius: inSimUnits(c.radius!),
            teff: c.teff!.value,
            // The gas model used if the star is ever torn apart: a choice of this build, as for the star types of plan T09.
            polytrope: 3,
          };
    // In the plane of the hole's equator (an assumption the text states), starting at its
    // farthest point (a mean anomaly of pi, where the true anomaly is pi too), on the far side of
    // the hole from where the view starts. Turned with the view, so the companion keeps its place
    // relative to the camera: a star where it shows (above), a second hole 10 degrees past the
    // point straight behind, as before.
    const towards = framesStar ? cameraAzimuth - starTurn : cameraAzimuth + Math.PI + 10 * DEG;
    companion = orbiting(partner, { mass, pos: [0, 0, 0], vel: [0, 0, 0] }, { a, e, argPeri: towards - Math.PI, meanAnomaly: Math.PI });
  }

  // A tidal disruption event: the star on the fitted orbit, falling from far away (energy at
  // infinity zero, as the fits assume) to pass at its tidal radius over beta. Found on the hole's
  // own geodesics by T22's `parabolicApproach`, as plan T23's disruption scenes are, in the plane
  // of the hole's equator and going round with its spin: the orbit's tilt is not in the data.
  let disrupted: StarBody | null = null;
  let rt = 0;
  let periapsis = 0;
  const d = h.disruption;
  if (d) {
    const starMass = inSimUnits(d.starMass);
    const starRadius = inSimUnits(d.starRadius);
    rt = tidalRadius(mass, starMass, starRadius);
    const r0 = Math.max(TDE_START_TIDAL_RADII * rt, 12 * mass);
    const state = parabolicApproach({ mass, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] }, r0, rt / d.beta.value);
    if (!state) throw new Error(`no orbit for the star of "${h.id}"`);
    periapsis = state.periapsis;
    disrupted = {
      id: `${h.id}-star`,
      kind: 'star',
      name: `The star of ${h.name}`,
      mass: starMass,
      pos: state.pos,
      vel: state.vel,
      radius: starRadius,
      teff: d.starTeff.value,
      polytrope: d.polytrope,
    };
  }

  const cameraDistance = disrupted ? debrisViewDistance(mass, disrupted, TDE_VIEW_RETURNS) : (disk ? 3 * DISK_OUTER_M : 40) * mass;
  // Looking past the hole along the stream by T23's share of the picture's half height (the
  // scenes' field of view is viewFrom's default, 0.8 radians), so the hole sits near one edge.
  const along = disrupted ? outgoingDirection({ mass, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] }, disrupted, periapsis) : null;
  const lead = along ? DEBRIS_VIEW_LEAD * cameraDistance * Math.tan(0.4) : 0;
  // `+ 0` turns a negative zero (the orbit's plane has none of z) into zero: a share link writes
  // -0 as 0, and the scene must come back from one unchanged.
  let cameraOffset: Vec3 = along ? [along[0] * lead + 0, along[1] * lead + 0, along[2] * lead + 0] : [0, 0, 0];
  if (framesStar && companion && holeFromMiddle > 0) {
    // Rev 7: the camera looks `holeFromMiddle` degrees above the hole, towards where the star shows
    // (the star is so far away that moving the camera by this much does not move it in the picture).
    const sp = Math.sin(cameraPolar);
    const back: Vec3 = [sp * Math.cos(cameraAzimuth), sp * Math.sin(cameraAzimuth), Math.cos(cameraPolar)];
    const n = normalize(companion.pos);
    const along3 = n[0] * back[0] + n[1] * back[1] + n[2] * back[2];
    const w = normalize([n[0] - along3 * back[0], n[1] - along3 * back[1], n[2] - along3 * back[2]]);
    const lift = cameraDistance * Math.tan(holeFromMiddle * DEG);
    cameraOffset = [w[0] * lift + 0, w[1] * lift + 0, w[2] * lift + 0];
  }
  const holeSeenDeg = holeFromMiddle > 0 ? (viewDeg < 90 ? viewDeg - holeFromMiddle : viewDeg + holeFromMiddle) : viewDeg;
  return { spin, spinChoice, disk, diskChoice, companion, companionPeriod, disrupted, tidalRadius: rt, periapsis, viewDeg, viewPublished: seenDeg !== null && viewDeg === seenDeg, seenDeg, starSeparation, starSourceDeg, starFromMiddle, fovY, holeSeenDeg, cameraDistance, cameraOffset, cameraPolar, cameraAzimuth, axis, field };
}

/** The scene of a known black hole. Throws for an id that is not in plan T09's table. */
export function buildKnownHole(id: string): Scene {
  const h = hole(id);
  const s = stagingOf(h);
  const mass = inSimUnits(h.mass);
  // The spin axis is the scene's +z (its true direction in space is not in the data), except for
  // a hole seen from the Earth's direction, whose axis is turned to the chosen angle off our line of sight.
  const chi: Vec3 = s.axis[0] === 0 && s.axis[1] === 0 ? [0, 0, s.spin] : scale(s.axis, s.spin);
  const body: BlackHoleBody = { id: h.id, kind: 'blackhole', name: h.name, mass, pos: [0, 0, 0], vel: [0, 0, 0], chi, disk: s.disk };
  // The disrupted star is far lighter than the hole and starts on the hole's geodesic: the hole stays at rest.
  const bodies: Body[] = s.companion ? atRest<Body>([body, s.companion]) : s.disrupted ? [body, s.disrupted] : [body];
  const camera = { ...viewFrom({ target: h.id, distance: s.cameraDistance, polar: s.cameraPolar, azimuth: s.cameraAzimuth, fovY: s.fovY }), offset: s.cameraOffset };
  // As plan T23's disruption scenes: no orbit paths or trails, which the stream would hide behind.
  const view = s.disrupted ? defaultView(bodies, { orbitPaths: false, trails: false }) : defaultView(bodies);
  return sceneOf(h.name, bodies, h.id, camera, view);
}

/** A number to the given count of significant digits, without trailing zeros. */
function sig(x: number, digits: number): string {
  return String(Number(x.toPrecision(digits)));
}

/** Thousands separated by commas: "8,200". */
function grouped(text: string): string {
  return text.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** A mass in solar masses as a visitor reads it: "4.3 million", "66 billion", "21.2", "8,200". */
export function massText(solarMasses: number): string {
  if (solarMasses >= 1e9) return `${sig(solarMasses / 1e9, 2)} billion`;
  if (solarMasses >= 1e6) return `${sig(solarMasses / 1e6, 2)} million`;
  return grouped(sig(solarMasses, 3));
}

/** A stretch of sim time as a visitor reads it: "5.6 days", "3.5 years". */
export function durationText(simTime: number): string {
  const days = simTime / DAY;
  if (days < 2 * 365.25) return `${sig(days, days < 10 ? 2 : 3)} days`;
  return `${sig(simTime / YEAR, 3)} years`;
}

function spinText(h: KnownHole, s: Staging): string {
  if (s.spinChoice === 'illustrative') return `Its spin is not measured. The spin of ${ILLUSTRATIVE_SPIN} in this scene is a placeholder chosen for the picture, not a result.`;
  if (s.spinChoice === 'capped') return `The spin in this scene is ${SPIN_MAX}, the most the simulation allows; the published value is a lower limit of ${h.spin!.value}. About that value: ${h.spinNote}`;
  return `The spin in this scene is ${h.spin!.value}, the published value. About that value: ${h.spinNote}`;
}

function diskText(h: KnownHole, s: Staging): string {
  if (FAINT_FLOW.has(h.id)) {
    return 'No disk is drawn. The gas falling into this hole is a hot, thick, faint flow, fed at about a millionth of the rate the disks drawn here get; this build draws only thin disks, and one fed that slowly would be far too faint to show. The ring in the Event Horizon Telescope\'s picture is that faint flow\'s radio light, bent round the shadow.';
  }
  if (s.diskChoice === 'published') return `The disk shines at about ${h.accretion!.value} of the Eddington limit, the published estimate; its size is chosen for the picture.`;
  if (s.diskChoice === 'illustrative') return `The disk is an illustration: a thin disk at ${ILLUSTRATIVE_MDOT} of the Eddington limit, chosen for the picture and not measured.`;
  if (s.disrupted) return 'No disk is drawn at the start: whatever disk forms is made of the star.';
  if (h.kind === 'merger') return 'No disk is drawn: nothing is known of any gas around it.';
  if (DORMANT.has(h.id)) return 'No disk is drawn: no gas is seen falling into this hole.';
  return 'No disk is drawn: the sources read for this build record no disk of gas around this hole.';
}

function companionText(h: KnownHole, s: Staging): string {
  const c = h.companion;
  if (s.companion && c?.kind === 'blackhole') {
    const frame = c.periodIsObserved ? ' at the source (the period seen from the Earth is longer, stretched by the expansion of the universe)' : '';
    return `The smaller black hole goes round on the model's orbit, about ${durationText(s.companionPeriod)} a turn${frame}, laid in the plane of the larger hole's equator, which is an assumption. Its spin is not in the data and it is given none.`;
  }
  if (s.companion) {
    const circular = c?.eccentricity ? '' : ' The orbit is taken as a circle: no eccentricity was read.';
    return `Its companion star goes round on the published orbit, about ${durationText(s.companionPeriod)} a turn, laid in the plane of the hole's equator, which is an assumption.${circular} It starts at its farthest from the hole, about ${sig(s.starSeparation, 2)} degrees from it in the picture: where on its orbit it is today is not in the data.`;
  }
  if (c) return 'Its companion star is not shown: the values read for this build do not fix its orbit and its size.';
  return '';
}

function disruptionText(h: KnownHole, s: Staging): string {
  const d = h.disruption;
  if (!d || !s.disrupted) return '';
  return [
    `The star, of ${sig(d.starMass.value, 2)} solar masses as the fit gives, falls in from far away and passes the hole at its tidal radius divided by ${d.beta.value}, the fitted penetration factor, in the plane of the hole's equator (an assumption).`,
    `Its size, ${sig(d.starRadius.value, 3)} solar radii, is that of an ordinary star of about that mass, an assumption: the fit does not print the size it used.`,
    'The disruption needs the fluid; without it the star stays a point.',
  ].join(' ');
}

function viewText(s: Staging): string {
  if (s.field === SGR_A_SKY.name) {
    return `The view looks at it from the Earth's direction, so the stars behind it are the ones round it on our sky, the star clouds of Sagittarius (in truth those stars are far nearer to us than the hole). Its spin axis is set ${sig(s.viewDeg, 3)} degrees from that line of sight, a choice inside the 50 degrees the Event Horizon Telescope's picture allows.`;
  }
  const through = s.field ? ` The camera looks through the stars of ${s.field} on our sky, so that the hole's bending of their light shows: the direction round the axis is not in the data.` : '';
  if (s.disrupted) return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis and far out, looking down on the orbit so the stream stays in view: a choice. It looks a little past the hole, the way the stream goes.`;
  // Rev 7: a picture widened to hold a big companion star says so.
  // Polish rev (2026-12-05): a small star moved out by the hole's bending says so instead.
  const bent = s.starSeparation - s.starSourceDeg > 0.5;
  const wide =
    s.fovY > DEFAULT_FOV + 1e-9
      ? bent
        ? ` The picture is wider than in other scenes, about ${Math.round(s.fovY / DEG)} degrees top to bottom: the hole bends the star's light, so the star shows about ${Math.round(s.starSeparation)} degrees from it, although along a straight line it is about ${Math.round(s.starSourceDeg)} degrees off.`
        : ` The picture is wider than in other scenes, about ${Math.round(s.fovY / DEG)} degrees top to bottom, so that the whole star fits above the hole: seen from beside the hole it is about ${Math.round(2 * (s.starSeparation - COMPANION_GAP_DEG))} degrees across.`
      : '';
  if (s.seenDeg !== null && !s.viewPublished) {
    return `The view starts ${sig(s.holeSeenDeg, 3)} degrees from the spin axis, a choice made so that the companion star shows beside the hole; from the Earth we see the orbit from about ${sig(s.seenDeg, 3)} degrees, the published angle, and from there the star would be far out of the picture.${wide}${through}`;
  }
  if (s.viewPublished) return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, the published angle at which we see its orbit or its jet, taking the spin to be lined up with that.${through}`;
  return `The view starts ${sig(s.viewDeg, 3)} degrees from the spin axis, a choice: the angle we see it from is not in the data.${through}`;
}

function captionOf(h: KnownHole, s: Staging): string {
  const about = h.mass.status === 'lower-limit' ? 'At least about' : 'About';
  const withWhat = s.companion ? (s.companion.kind === 'blackhole' ? ', with the second black hole of the model' : ', with its companion star') : s.disrupted ? ', with the star it tore apart' : '';
  const mass = `${about} ${massText(inSimUnits(h.mass))} solar masses${withWhat}.`;
  if (s.spinChoice === 'illustrative') return `${mass} Spin not measured: an illustrative ${ILLUSTRATIVE_SPIN} is used.`;
  if (s.spinChoice === 'capped') return `${mass} Spin at the simulation's limit, ${SPIN_MAX}.`;
  return `${mass} Spin about ${h.spin!.value}.`;
}

function blurbOf(h: KnownHole, s: Staging): string {
  const inspiral = h.id === 'gw150914' ? ' The last orbits before the merger are a scene of their own, among the merging pairs.' : '';
  const lead = h.kind === 'merger' ? `${h.blurb} This scene shows the hole that was left, with its estimated mass and spin.${inspiral}` : h.blurb;
  const least = h.mass.status === 'lower-limit' ? `The scene uses the least mass the measurement allows, ${massText(inSimUnits(h.mass))} solar masses.` : '';
  return [lead, least, spinText(h, s), diskText(h, s), companionText(h, s), disruptionText(h, s), viewText(s)].filter((x) => x !== '').join(' ');
}

/**
 * The time warp a scene of this hole starts at. With a companion: one turn of its orbit in
 * about five minutes for a star (COMPANION_TURN_S), a minute for a second hole. A disruption: three times the return of the most bound gas in about two
 * minutes, as plan T23's scenes. Otherwise: a body on a circular orbit ten gravitational radii
 * out would go round in about ten seconds, so whatever a visitor throws in can be followed by eye.
 */
function warpOf(h: KnownHole, s: Staging): number {
  if (s.companion) return warpFor(s.companionPeriod, s.companion.kind === 'star' ? COMPANION_TURN_S : 60);
  const mass = inSimUnits(h.mass);
  if (s.disrupted) return warpFor(3 * mostBoundReturnTime(mass, s.disrupted.mass, s.disrupted.radius), 120);
  return warpFor(orbitalPeriod(10 * mass, mass), 10);
}

/** The scenarios of the 'known' group: one per hole of the table, in the table's order. */
export function knownHoleScenarios(): ScenarioDef[] {
  return KNOWN_HOLES.map((h, index) => {
    const s = stagingOf(h);
    return {
      id: `known-${h.id}`,
      title: h.kind === 'merger' ? `The remnant of ${h.name}` : h.name,
      caption: captionOf(h, s),
      blurb: blurbOf(h, s),
      group: 'known',
      order: 10 + index,
      // A disruption scene needs the fluid's system; the catalog opens the plain hole without it.
      needs: s.disrupted ? ['tde'] : [],
      warp: warpOf(h, s),
      knownHole: h.id,
      build: () => buildKnownHole(h.id),
    };
  });
}
