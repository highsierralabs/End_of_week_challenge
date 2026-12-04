// Critically damped springs, stepped by their exact solution, for numbers and for rotations.
//
// The one thing to know before changing anything: a spring here holds the *error* between what
// is shown and the goal, never the shown value itself. An error of exactly zero then shows the
// goal exactly, bit for bit, which is what lets `goTo` land on a pose without a rounding step,
// and the closed form means a long frame can never overshoot or blow up the way an Euler step
// would.
import { type Quat, type Vec3, quatMul, quatNormalize } from '../contracts/math';
import { quatConj, quatExp, quatLog } from './quat';

/** An error and its rate of change. */
export interface Spring {
  x: number;
  v: number;
}

export const spring = (): Spring => ({ x: 0, v: 0 });

/**
 * Let the error decay for `dt` seconds: x(t) = (x0 + (v0 + w x0) t) exp(-w t), the solution of
 * x'' + 2 w x' + w^2 x = 0. `omega` is w, in 1/s; the error is within a percent of zero after
 * about 6.6 / w seconds.
 */
export function relax(s: Spring, omega: number, dt: number): void {
  const b = s.v + omega * s.x;
  const e = Math.exp(-omega * dt);
  const x = (s.x + b * dt) * e;
  s.v = (b - omega * (s.x + b * dt)) * e;
  s.x = x;
}

/** The shown rotation's error against its goal as a rotation vector, with its angular velocity. */
export interface RotSpring {
  /** Angular velocity of the error, scene axes, radians per second. */
  w: [number, number, number];
}

export const rotSpring = (): RotSpring => ({ w: [0, 0, 0] });

/**
 * Move `shown` towards `goal` as a critically damped spring on the rotation vector between
 * them. Returns the new shown rotation; `goal` itself, the same object, once the two agree.
 */
export function relaxRotation(s: RotSpring, shown: Quat, goal: Quat, omega: number, dt: number): Quat {
  const err: Vec3 = quatLog(quatMul(shown, quatConj(goal)));
  const e = Math.exp(-omega * dt);
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const b = s.w[i]! + omega * err[i]!;
    out[i] = (err[i]! + b * dt) * e;
    s.w[i] = (b - omega * (err[i]! + b * dt)) * e;
  }
  if (Math.hypot(out[0], out[1], out[2]) < 1e-7 && Math.hypot(s.w[0], s.w[1], s.w[2]) < 1e-6) {
    s.w[0] = s.w[1] = s.w[2] = 0;
    return goal;
  }
  return quatNormalize(quatMul(quatExp(out), goal));
}
