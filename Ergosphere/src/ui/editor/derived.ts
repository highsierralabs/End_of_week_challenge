// The numbers the editor reads out beside a body's controls (plan T15): a hole's special radii,
// its light-crossing time, its Hawking temperature and the size of its shadow from where the
// camera is; a disk's light and hottest ring; a star's tidal radius about a hole. No page here.
//
// The one thing to know before changing anything: the radii and the disk values are plan T02's
// and plan T03's functions, called and nothing more, so a read-out can never disagree with the
// picture. Two formulas live here, and each is marked. The Hawking temperature is this plan's
// (the backlog gives it to T15). The tidal radius is one line that plan T21 also has, in
// src/physics/tidal: it is repeated here, not imported, because T21 is a build-out plan and a
// first-version plan may not depend on one (AGENTS.md, plan files). The editor's test compares
// the two whenever T21's file is in the tree, so they cannot drift apart unseen. The
// approximations are in notes.ts.
import { dot, norm, sub, type Vec3 } from '../../contracts/math';
import { type DiskSpec, type HoleParams } from '../../contracts/physics';
import { C_M_S, H_PLANCK_J_S, K_BOLTZMANN_J_K, L_SUN_W, SIM_LENGTH_M } from '../../contracts/units';
import { SIM_POWER_W, diskLuminosity, eddingtonLuminosity, peakTemperature } from '../../physics/disk/flux';
import { kerrHole } from '../../physics/kerr/field';
import { ergosphereRadius, horizonRadius, iscoRadius, photonOrbitRadius, shadowCurve } from '../../physics/kerr/radii';

/** A hole's spin as the single number the radii need: the size of the vector, at most 1. */
export function spinSize(chi: Vec3): number {
  const s = norm(chi);
  return Number.isFinite(s) ? Math.min(s, 1) : 0;
}

export interface HoleReadouts {
  /** Gravitational radius G M / c^2: in sim units, the mass itself. */
  readonly rg: number;
  readonly horizon: number;
  /** The ergosphere's outer edge in the equatorial plane, where it reaches furthest. */
  readonly ergosphere: number;
  /** The circular photon orbit for light going round with the spin, and against it. */
  readonly photonPrograde: number;
  readonly photonRetrograde: number;
  /** The innermost stable circular orbit, with the spin and against it. */
  readonly iscoPrograde: number;
  readonly iscoRetrograde: number;
  /** Time light takes to cross the horizon's width, twice its radius, in sim time. */
  readonly lightCrossing: number;
  /** Kelvin. */
  readonly hawkingKelvin: number;
}

/** Everything the inspector reads out for a hole of this mass and spin, from plan T02's functions. Lengths are Boyer-Lindquist radii in sim units. */
export function holeReadouts(mass: number, chi: Vec3): HoleReadouts {
  const hole = kerrHole(mass, spinSize(chi));
  const horizon = horizonRadius(hole);
  return {
    rg: hole.mass,
    horizon,
    ergosphere: ergosphereRadius(hole, 0),
    photonPrograde: photonOrbitRadius(hole, 1),
    photonRetrograde: photonOrbitRadius(hole, -1),
    iscoPrograde: iscoRadius(hole, 1),
    iscoRetrograde: iscoRadius(hole, -1),
    lightCrossing: 2 * horizon,
    hawkingKelvin: hawkingTemperatureKelvin(mass, spinSize(chi)),
  };
}

/** The reduced Planck constant in joule seconds. */
const HBAR_J_S = H_PLANCK_J_S / (2 * Math.PI);

/**
 * The temperature at which a hole would glow by Hawking's effect, in kelvin: T = hbar kappa /
 * (2 pi k c), with kappa the horizon's surface gravity (Hawking 1975, Commun. Math. Phys. 43,
 * 199). Without spin kappa = c^4 / (4 G M) and T = hbar c^3 / (8 pi G M k): 6.17e-8 K for one
 * solar mass (the formula and that value were checked against Wolfram|Alpha's "black hole
 * temperature" on 2026-12-04). With spin, kappa = sqrt(M^2 - a^2) / (2 M r+) in units G = c = 1
 * (Bardeen, Carter and Hawking 1973, Commun. Math. Phys. 31, 161); UNVERIFIED: that form is
 * written from memory of the paper, not re-read. It gives the spinless value at a = 0 and zero
 * at a = M, as it must.
 *
 * `mass` in solar masses (the sim mass unit), `chi` the dimensionless spin from 0 to 1.
 */
export function hawkingTemperatureKelvin(mass: number, chi = 0): number {
  if (!(mass > 0) || !Number.isFinite(mass)) return 0;
  const spin = Number.isFinite(chi) ? Math.min(Math.abs(chi), 1) : 0;
  const root = Math.sqrt(Math.max(0, 1 - spin * spin));
  // Surface gravity in units of 1 / (sim length): sqrt(M^2 - a^2) / (2 M r+), r+ = M (1 + root).
  const kappa = root / (2 * mass * (1 + root));
  return (HBAR_J_S * C_M_S * kappa) / (2 * Math.PI * K_BOLTZMANN_J_K * SIM_LENGTH_M);
}

/**
 * The distance from a hole inside which its tide pulls a star apart: R (M / m)^(1/3), with R and
 * m the star's radius and mass and M the hole's mass (Hills 1975, Nature 254, 295; Rees 1988,
 * Nature 333, 523). An order-of-magnitude rule: the true distance depends on how the star's
 * mass is spread inside it. Sim units in and out.
 */
export function tidalRadius(holeMass: number, starMass: number, starRadius: number): number {
  if (!(holeMass > 0) || !(starMass > 0) || !(starRadius > 0)) return 0;
  return starRadius * Math.cbrt(holeMass / starMass);
}

export interface TidalReadout {
  /** Sim length. */
  readonly radius: number;
  /** The same in units of the hole's gravitational radius. */
  readonly inRg: number;
  /**
   * True when the tidal radius is inside the horizon: the star crosses the horizon before the
   * tide can pull it apart, and vanishes whole.
   */
  readonly swallowedWhole: boolean;
}

/** The tidal radius of a star about a hole, and whether the star would be swallowed whole. */
export function tidalReadout(hole: { readonly mass: number; readonly chi: Vec3 }, star: { readonly mass: number; readonly radius: number }): TidalReadout {
  const radius = tidalRadius(hole.mass, star.mass, star.radius);
  const horizon = horizonRadius(kerrHole(hole.mass, spinSize(hole.chi)));
  return { radius, inRg: hole.mass > 0 ? radius / hole.mass : 0, swallowedWhole: radius > 0 && radius <= horizon };
}

/** Closer to a hole than this many gravitational radii, the far-away rule for the shadow's size says nothing useful. */
export const SHADOW_MIN_DISTANCE_RG = 10;

/**
 * About how wide a hole's shadow looks from `cameraPos`, in radians: the mean of the shadow's
 * width and height as plan T02's `shadowCurve` gives them for a far observer at this angle to
 * the spin axis, divided by the distance. It is the far-away rule, so it is null within
 * `SHADOW_MIN_DISTANCE_RG` of the hole, where the picture depends on how the camera moves too.
 */
export function shadowAngle(hole: HoleParams, cameraPos: Vec3): number | null {
  const to = sub(cameraPos, hole.pos);
  const distance = norm(to);
  if (!(hole.mass > 0) || !Number.isFinite(distance) || distance < SHADOW_MIN_DISTANCE_RG * hole.mass) return null;
  const spin = spinSize(hole.chi);
  const cosI = spin > 0 ? Math.min(1, Math.max(-1, dot(to, hole.chi) / (distance * norm(hole.chi)))) : 1;
  const curve = shadowCurve(kerrHole(hole.mass, spin), Math.acos(cosI), 65);
  let lo = Infinity;
  let hi = -Infinity;
  let top = 0;
  for (const [alpha, beta] of curve) {
    lo = Math.min(lo, alpha);
    hi = Math.max(hi, alpha);
    top = Math.max(top, beta);
  }
  if (!(hi > lo)) return null;
  const size = 0.5 * ((hi - lo) + 2 * top);
  return 2 * Math.atan(size / (2 * distance));
}

export interface DiskReadouts {
  /** The light the disk gives off, in watts and in units of the Sun's. */
  readonly luminosityWatts: number;
  readonly luminositySolar: number;
  /** That light as a fraction of the hole's Eddington luminosity. */
  readonly eddingtonFraction: number;
  /** Temperature of the hottest ring, kelvin. */
  readonly peakKelvin: number;
  /** The disk's inner edge, the innermost stable orbit going with the spin, in sim length. */
  readonly inner: number;
}

/** What the inspector reads out for a disk, from plan T03's functions. */
export function diskReadouts(spec: DiskSpec, hole: HoleParams): DiskReadouts {
  const power = diskLuminosity(spec, hole);
  const edd = eddingtonLuminosity(hole.mass);
  const watts = power * SIM_POWER_W;
  return {
    luminosityWatts: watts,
    luminositySolar: watts / L_SUN_W,
    eddingtonFraction: edd > 0 ? power / edd : 0,
    peakKelvin: peakTemperature(spec, hole),
    inner: iscoRadius(kerrHole(hole.mass, spinSize(hole.chi)), 1),
  };
}

/** The disk a hole gets when the visitor switches one on: a tenth of the Eddington rate, out to 30 gravitational radii, shown at the Sun's colour. */
export const DEFAULT_DISK: DiskSpec = { mdot: 0.1, outer: 30, displayKelvin: 6500 };

const ARCSEC = Math.PI / (180 * 3600);

/** An angle on the sky in the unit that suits its size: degrees down to micro-arcseconds. */
export function angleParts(radians: number): { readonly value: number; readonly unit: string } {
  const a = Math.abs(radians);
  if (!Number.isFinite(a)) return { value: Number.NaN, unit: 'degrees' };
  if (a >= Math.PI / 180) return { value: radians / (Math.PI / 180), unit: 'degrees' };
  if (a >= 60 * ARCSEC) return { value: radians / (60 * ARCSEC), unit: 'arcminutes' };
  if (a >= ARCSEC) return { value: radians / ARCSEC, unit: 'arcseconds' };
  if (a >= 1e-3 * ARCSEC) return { value: radians / (1e-3 * ARCSEC), unit: 'milliarcseconds' };
  return { value: radians / (1e-6 * ARCSEC), unit: 'microarcseconds' };
}
