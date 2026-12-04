// Limits, the parameters of a black hole and its disk, and the rule that picks a law of motion
// for each pair of bodies (architecture.md section 5.5). FROZEN: a change here is a contract
// change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: `lawWeights` is called by the worker's forces,
// by the fluid's shader set-up and by the throw tool's path predictor. If two of them used
// different thresholds, a thrown star would follow one path in the preview and another when
// released. All lengths and masses here are in sim units (units.ts), where a mass is also its
// own gravitational radius.
import { smoothstep, type Vec3 } from './math';
import { type BodyKind } from './scene';

/** Largest dimensionless spin a hole may have (Thorne 1974: the limit for a hole fed by a disk). */
export const SPIN_MAX = 0.998;
/** Black holes the lens shader's uniform arrays hold. */
export const MAX_HOLES = 4;
/** Nearby bodies the lens shader intersects as spheres. */
export const MAX_SPHERES = 8;
/** Bodies with mass that the worker integrates. */
export const MAX_MASSIVE_BODIES = 64;
/** Probes (bodies that pull on nothing). */
export const MAX_PROBES = 256;

/** A body lighter than this fraction of a hole moves on that hole's geodesics when close. */
export const LIGHT_RATIO = 1e-3;
/** Inside this many gravitational radii of the hole the geodesic law has full weight. */
export const GEODESIC_RANGE_M = 1000;
/** Beyond this many it has none. Between the two the laws blend. */
export const GEODESIC_BLEND_M = 2000;
/**
 * Post-Newtonian pair terms switch on as the pair's compactness (total mass over separation)
 * rises from the first value to the second. Mercury round the Sun is at 2.5e-8, Saturn at 1e-9.
 */
export const PN_COMPACTNESS_OFF = 1e-10;
export const PN_COMPACTNESS_ON = 1e-9;

/** What the metric needs to know about one hole. Position and velocity in the scene's frame. */
export interface HoleParams {
  readonly mass: number;
  /** Dimensionless spin vector, magnitude at most SPIN_MAX; its direction is the spin axis. */
  readonly chi: Vec3;
  readonly pos: Vec3;
  /** In units of c. */
  readonly vel: Vec3;
}

/** A thin disk in the hole's equatorial plane, from the innermost stable orbit outward. */
export interface DiskSpec {
  /** Accretion rate in Eddington units (1 = the rate whose luminosity is the Eddington limit). */
  readonly mdot: number;
  /** Outer radius in units of the hole's mass. */
  readonly outer: number;
  /** The temperature the disk's hottest ring is shown at, in kelvin; null shows true colour. */
  readonly displayKelvin: number | null;
}

/** What two holes became (architecture.md section 5.6). */
export interface RemnantInfo {
  readonly mass: number;
  readonly chi: Vec3;
  /** Recoil velocity relative to the pair's centre of mass, in units of c. */
  readonly kick: Vec3;
  /** Mass-energy carried off by gravitational waves, in sim mass units. */
  readonly radiated: number;
  /** True when the inputs were outside the range the fits were calibrated on. */
  readonly outsideCalibration: boolean;
  /** False when the holes were simply combined because no merger model was running. */
  readonly modelled: boolean;
}

/** The share of each law in the acceleration of body I caused by body J. */
export interface LawWeights {
  /** Newtonian gravity of J. */
  readonly newton: number;
  /** The exact Kerr geodesic acceleration in J's metric (J is a hole and I is light). */
  readonly geodesic: number;
  /** The post-Newtonian pair terms, added to the Newtonian share. */
  readonly pn: number;
}

/**
 * Which law moves body I under body J at this separation. `newton + geodesic` is always 1;
 * `pn` is extra and is zero wherever either body of the pair is on the other's geodesics, so
 * that nothing relativistic is counted twice. Call it once per ordered pair.
 */
export function lawWeights(massI: number, kindI: BodyKind, massJ: number, kindJ: BodyKind, distance: number): LawWeights {
  const lightAbout = (m: number, holeMass: number, holeKind: BodyKind): number => {
    // CCR-6 (from T07, 2026-12-04): a light body follows the hole's geodesics at every distance.
    // A spatial blend between the geodesic and Newtonian laws drained orbits that cross it (S14
    // lost 0.32 percent of its semi-major axis per pass; with no band, 3e-15).
    // GEODESIC_RANGE_M and GEODESIC_BLEND_M stay as display and helper thresholds only.
    return holeKind === 'blackhole' && holeMass > 0 && m < LIGHT_RATIO * holeMass ? 1 : 0;
  };
  const geodesic = lightAbout(massI, massJ, kindJ);
  const reverse = lightAbout(massJ, massI, kindI);
  const compactness = distance > 0 ? (massI + massJ) / distance : Infinity;
  const pnOn = compactness > 0 ? smoothstep(Math.log10(PN_COMPACTNESS_OFF), Math.log10(PN_COMPACTNESS_ON), Math.log10(compactness)) : 0;
  return { newton: 1 - geodesic, geodesic, pn: pnOn * (1 - Math.max(geodesic, reverse)) };
}
