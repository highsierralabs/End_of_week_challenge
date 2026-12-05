// Helpers for the spin tests (plan T07 Rev 6): a pair of spinning holes on a circular orbit in the
// x-y plane, centre of mass at rest at the origin, and small vector functions.
//
// The one thing to know before changing anything: the pair starts on Kidder's circular orbit
// (equation 4.5, `spinCircularOmega`) for its spins, so that a comparison between spin
// orientations is not a comparison between eccentricities.
import { type Vec3 } from '../../../src/contracts/math';
import { type World } from '../../../src/contracts/sim';
import { createIntegrator, spinCircularOmega, spinRates, standardForces } from '../../../src/physics/nbody';
import { makeWorld } from './world';

export type V = [number, number, number];

export const dot = (a: readonly number[], b: readonly number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
export const cross = (a: readonly number[], b: readonly number[]): V => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
export const norm = (a: readonly number[]): number => Math.sqrt(dot(a, a));
export const unit = (a: readonly number[]): V => { const l = norm(a); return [a[0]! / l, a[1]! / l, a[2]! / l]; };
export const sub = (a: readonly number[], b: readonly number[]): V => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
export const add3 = (a: readonly number[], b: readonly number[]): V => [a[0]! + b[0]!, a[1]! + b[1]!, a[2]! + b[2]!];
export const scale =(a: readonly number[], s: number): V => [a[0]! * s, a[1]! * s, a[2]! * s];

/** A spin of length `chi` tilted by `tilt` from +z, towards the azimuth `azimuth`. */
export const tilted = (chi: number, tilt: number, azimuth = 0): Vec3 => [chi * Math.sin(tilt) * Math.cos(azimuth), chi * Math.sin(tilt) * Math.sin(azimuth), chi * Math.cos(tilt)];

/** Two holes at separation `r` on Kidder's circular orbit about +z, body 0 on +x. */
export function spinningPair(m1: number, m2: number, chi1: Vec3, chi2: Vec3, r: number): World {
  const m = m1 + m2;
  const omega = spinCircularOmega(m1, m2, chi1, chi2, [0, 0, 1], r);
  const v = omega * r;
  const f1 = m2 / m;
  const f2 = -m1 / m;
  return makeWorld([
    { kind: 'blackhole', mass: m1, pos: [f1 * r, 0, 0], vel: [0, f1 * v, 0], chi: chi1 },
    { kind: 'blackhole', mass: m2, pos: [f2 * r, 0, 0], vel: [0, f2 * v, 0], chi: chi2 },
  ]);
}

/** Separation vector x = x0 - x1, relative velocity, and Newtonian orbital angular momentum L_N = mu x x v. */
export function relative(world: World): { x: V; v: V; r: number; ln: V } {
  const x: V = [world.pos[0]! - world.pos[3]!, world.pos[1]! - world.pos[4]!, world.pos[2]! - world.pos[5]!];
  const v: V = [world.vel[0]! - world.vel[3]!, world.vel[1]! - world.vel[4]!, world.vel[2]! - world.vel[5]!];
  const m1 = world.mass[0]!;
  const m2 = world.mass[1]!;
  return { x, v, r: norm(x), ln: scale(cross(x, v), (m1 * m2) / (m1 + m2)) };
}

/** Spin angular momentum S = chi m^2 of body `i`. */
export function spinOf(world: World, i: number): V {
  const m2 = world.mass[i]! ** 2;
  return [world.chi[3 * i]! * m2, world.chi[3 * i + 1]! * m2, world.chi[3 * i + 2]! * m2];
}

/** The azimuth of `a` about the axis `axis` (unit), measured from the fixed reference `ref` (unit, perpendicular to `axis`). */
export function azimuthAbout(a: readonly number[], axis: readonly number[], ref: readonly number[]): number {
  const p = sub(a, scale(axis, dot(a, axis)));
  const other = cross(axis, ref);
  return Math.atan2(dot(p, other), dot(p, ref));
}

/** Unwraps a sequence of angles so that it changes by less than pi between samples. */
export function unwrap(angles: readonly number[]): number[] {
  const out: number[] = [];
  let offset = 0;
  for (let k = 0; k < angles.length; k++) {
    if (k > 0) {
      const d = angles[k]! + offset - out[k - 1]!;
      if (d > Math.PI) offset -= 2 * Math.PI;
      else if (d < -Math.PI) offset += 2 * Math.PI;
    }
    out.push(angles[k]! + offset);
  }
  return out;
}

/** Separation of the circular orbit of angular velocity `omega` (Kidder 4.5) of two half-mass holes with spins `chi` along the axis. */
export function radiusFor(omega: number, chi: Vec3): number {
  let lo = 3;
  let hi = 200;
  for (let k = 0; k < 100; k++) {
    const mid = 0.5 * (lo + hi);
    if (spinCircularOmega(0.5, 0.5, chi, chi, [0, 0, 1], mid) > omega) lo = mid;
    else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/**
 * Time and orbits of an equal-mass pair of total mass 1, both spins `chiZ` along the orbit's
 * axis, from the circular orbit of angular velocity `omega` until the separation is 2 M
 * (contact), under the full law 3 with radiation and the spins integrated.
 */
export function timeToContact(omega: number, chiZ: number): { time: number; orbits: number; steps: number } {
  const chi: Vec3 = [0, 0, chiZ];
  const world = spinningPair(0.5, 0.5, chi, chi, radiusFor(omega, chi));
  const integ = createIntegrator(world, standardForces(), { extra: spinRates(world) });
  let t = 0;
  let r = relative(world).r;
  let phase = 0;
  let last = 0;
  for (let k = 0; k < 1e6; k++) {
    // Short slices: inside 2 M the plunge goes on to the singular point within one long one.
    t += 0.01 * Math.pow(r, 1.5);
    integ.step(t);
    const rel = relative(world);
    r = rel.r;
    const a = Math.atan2(rel.x[1], rel.x[0]);
    let d = a - last;
    if (d < -Math.PI) d += 2 * Math.PI;
    if (d > Math.PI) d -= 2 * Math.PI;
    phase += d;
    last = a;
    if (r < 2) break;
  }
  return { time: world.t, orbits: phase / (2 * Math.PI), steps: integ.steps };
}

/** Least-squares slope of y against x. */
export function slope(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (let k = 0; k < n; k++) { sx += x[k]!; sy += y[k]!; sxx += x[k]! * x[k]!; sxy += x[k]! * y[k]!; }
  return (n * sxy - sx * sy) / (n * sxx - sx * sx);
}
