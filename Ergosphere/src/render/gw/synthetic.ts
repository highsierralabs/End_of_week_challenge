// A wave history made by formula (plan T26): two point masses on an exact Newtonian circle in
// the xy plane, their Qdd taken from plan T24's `quadrupole2Into`. The tests, the dev page and
// the GPU self-test use it, so all three compare against the same source.
//
// The one thing to know before changing anything: this is not a simulation. The circle never
// shrinks, so every check against it has an exact answer: the wave turns at twice the orbital
// rate with a constant amplitude.
import { type GwHistory } from '../../contracts/gw';
import { type Vec3 } from '../../contracts/math';
import { quadrupole2Into } from '../../physics/merger/quadrupole';

export interface CircularBinary {
  /** Masses, sim units. */
  readonly m1: number;
  readonly m2: number;
  /** Separation, sim lengths. */
  readonly a: number;
  /** Sample spacing and count of the history. */
  readonly dt: number;
  readonly count: number;
  /** Time of the first sample. */
  readonly t0?: number;
  /** Where the barycentre is (the history's origin). */
  readonly origin?: Vec3;
}

/** Kepler's orbital angular frequency of the pair. */
export function orbitalOmega(b: CircularBinary): number {
  return Math.sqrt((b.m1 + b.m2) / (b.a * b.a * b.a));
}

/** The pair's state at time t: positions, velocities and accelerations about the barycentre (at the origin of the arrays). */
export function binaryState(b: CircularBinary, t: number, pos: number[], vel: number[], acc: number[]): void {
  const w = orbitalOmega(b);
  const m = b.m1 + b.m2;
  const r1 = (b.m2 / m) * b.a;
  const r2 = (b.m1 / m) * b.a;
  const c = Math.cos(w * (t - (b.t0 ?? 0)));
  const s = Math.sin(w * (t - (b.t0 ?? 0)));
  const set = (i: number, r: number, sign: number): void => {
    pos[3 * i] = sign * r * c;
    pos[3 * i + 1] = sign * r * s;
    pos[3 * i + 2] = 0;
    vel[3 * i] = -sign * r * w * s;
    vel[3 * i + 1] = sign * r * w * c;
    vel[3 * i + 2] = 0;
    acc[3 * i] = -sign * r * w * w * c;
    acc[3 * i + 1] = -sign * r * w * w * s;
    acc[3 * i + 2] = 0;
  };
  set(0, r1, 1);
  set(1, r2, -1);
}

/** The history of the pair: `count` samples of Qdd about the barycentre, `dt` apart from `t0`. */
export function circularBinaryHistory(b: CircularBinary): GwHistory {
  const q2 = new Float32Array(b.count * 6);
  const pos: number[] = [0, 0, 0, 0, 0, 0];
  const vel: number[] = [0, 0, 0, 0, 0, 0];
  const acc: number[] = [0, 0, 0, 0, 0, 0];
  const out: number[] = [0, 0, 0, 0, 0, 0];
  const t0 = b.t0 ?? 0;
  for (let k = 0; k < b.count; k++) {
    binaryState(b, t0 + k * b.dt, pos, vel, acc);
    quadrupole2Into(out, 2, [b.m1, b.m2], pos, vel, acc);
    q2.set(out, k * 6);
  }
  return { dt: b.dt, t0, count: b.count, q2, origin: b.origin ?? [0, 0, 0] };
}
