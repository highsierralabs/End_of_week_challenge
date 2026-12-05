// Shared set-up for the probe tests: random states of a body outside a hole, and the state of a
// body falling straight in from rest far away.
//
// The one thing to know before changing anything: a "random state" must be a possible motion
// (slower than light where it is), or the functions under test rightly return their guard
// values and the comparison means nothing. The velocity is therefore a fraction of the speed
// the metric allows there, found from T02's `properTimeRate`.
import { type Rng, type Vec3 } from '../../../src/contracts/math';
import { horizonRadius, kerrHole, ksRadius, properTimeRate, type KerrHole } from '../../../src/physics/kerr/index';

export interface State {
  readonly x: Vec3;
  readonly v: Vec3;
  readonly hole: KerrHole;
}

/** A hole of mass 0.5 to 20 with spin 0 to 0.998 and a timelike state between 1.2 horizon radii and 40 M from it. */
export function randomState(rng: Rng, spin?: number): State {
  const hole = kerrHole(0.5 + 19.5 * rng.next(), spin ?? 0.998 * rng.next());
  for (;;) {
    const d = hole.mass * (1.5 + 38.5 * rng.next());
    const ct = 2 * rng.next() - 1;
    const st = Math.sqrt(1 - ct * ct);
    const ph = 2 * Math.PI * rng.next();
    const x: Vec3 = [d * st * Math.cos(ph), d * st * Math.sin(ph), d * ct];
    if (ksRadius(x, hole.a) < 1.2 * horizonRadius(hole)) continue;
    const dir: Vec3 = [rng.next() - 0.5, rng.next() - 0.5, rng.next() - 0.5];
    const n = Math.hypot(dir[0], dir[1], dir[2]) || 1;
    // Halve the speed until the motion is slower than light there (inside the ergosphere not every direction is open).
    let speed = 0.9 * rng.next();
    for (let k = 0; k < 60; k++) {
      const v: Vec3 = [(dir[0] / n) * speed, (dir[1] / n) * speed, (dir[2] / n) * speed];
      if (properTimeRate(x, v, hole) > 0.05) return { x, v, hole };
      speed *= 0.5;
    }
  }
}

/**
 * The Kerr-Schild coordinate velocity of a body falling straight into a hole without spin from
 * rest far away, at radius `r` on the +x axis. With w = sqrt(2M/r): dr/dtau = -w (energy 1 in
 * (dr/dtau)^2 = E^2 - (1 - 2M/r)), dt_S/dtau = 1 / (1 - w^2), and Kerr-Schild time is
 * t = t_S + 2M ln|r/2M - 1|, so dt/dtau = (1 - w^3) / (1 - w^2) = (1 + w + w^2) / (1 + w) and
 * dr/dt = -w (1 + w) / (1 + w + w^2), finite and smooth through the horizon.
 */
export function radialInfall(r: number, mass: number): { x: Vec3; v: Vec3 } {
  const w = Math.sqrt((2 * mass) / r);
  return { x: [r, 0, 0], v: [(-w * (1 + w)) / (1 + w + w * w), 0, 0] };
}
