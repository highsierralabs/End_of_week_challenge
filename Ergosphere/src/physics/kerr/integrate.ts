// An adaptive Runge-Kutta integrator for the Float64 reference: the Dormand-Prince 5(4) pair
// with step-size control and cubic Hermite output inside a step. It drives `traceRay` and the
// tests; nothing at run time uses it (the worker has its own integrator, plan T07).
//
// The one thing to know before changing anything: the coefficients below were typed from the
// standard Dormand-Prince tableau (Dormand and Prince 1980, J. Comput. Appl. Math. 6, 19,
// table 2), and that paper could not be opened while this was written. They are therefore
// guarded by tests/physics/kerr/integrate.test.ts, which checks the row sums and the quadrature
// conditions of both members of the pair and measures fifth-order convergence on problems with
// known answers; a wrong digit fails those. Do not edit a coefficient without running that file.

/** The derivative of the state. Autonomous: the parameter does not appear. */
export type OdeRhs = (y: Float64Array, out: Float64Array) => void;

export interface OdeOptions {
  /** Relative tolerance per step. Default 1e-10. */
  readonly rtol?: number;
  /** Absolute tolerance per step, one number or one per component. Default 1e-12. */
  readonly atol?: number | Float64Array;
  /** Largest step, in the parameter. Default: none. */
  readonly hMax?: number;
}

/** Nodes, stage weights, the fifth-order weights (the last stage row again, kept for the tests) and the error weights (fifth minus fourth order). */
export const DORMAND_PRINCE = {
  c: [0, 1 / 5, 3 / 10, 4 / 5, 8 / 9, 1, 1],
  a: [
    [],
    [1 / 5],
    [3 / 40, 9 / 40],
    [44 / 45, -56 / 15, 32 / 9],
    [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729],
    [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656],
    [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84],
  ],
  b: [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84, 0],
  e: [71 / 57600, 0, -71 / 16695, 71 / 1920, -17253 / 339200, 22 / 525, -1 / 40],
} as const;

export interface OdeStepper {
  /** The state now. */
  readonly y: Float64Array;
  /** Its derivative now. */
  readonly dy: Float64Array;
  /** The state and derivative at the start of the last accepted step, for `interpolate`. */
  readonly yPrev: Float64Array;
  readonly dyPrev: Float64Array;
  /** The parameter now. */
  s: number;
  /** The step the next call will try. Its sign is the direction of integration. */
  h: number;
  /** The step the last call took. */
  hLast: number;
  /** The scaled error estimate of the last accepted step (1 is the tolerance). */
  errLast: number;
  /** Start again from `y0` with first trial step `h0`. */
  reset(y0: ArrayLike<number>, h0: number, s0?: number): void;
  /** Take one accepted adaptive step. False when the step size underflowed and nothing moved. */
  step(): boolean;
  /** Take exactly one step of size `h`, no error control (convergence tests). */
  stepFixed(h: number): void;
  /** The state a fraction `theta` (0 to 1) of the way through the last accepted step: cubic Hermite, fourth-order error. */
  interpolate(theta: number, out: Float64Array): void;
}

/** A stepper for a system of `n` equations. It allocates here and never again. */
export function createStepper(n: number, rhs: OdeRhs, opts: OdeOptions = {}): OdeStepper {
  const rtol = opts.rtol ?? 1e-10;
  const atolOpt = opts.atol ?? 1e-12;
  const atol = new Float64Array(n);
  for (let i = 0; i < n; i++) atol[i] = typeof atolOpt === 'number' ? atolOpt : (atolOpt[i] ?? 1e-12);
  const hMax = opts.hMax ?? Infinity;
  const A = DORMAND_PRINCE.a;
  const E = DORMAND_PRINCE.e;

  const y = new Float64Array(n);
  const dy = new Float64Array(n);
  const yPrev = new Float64Array(n);
  const dyPrev = new Float64Array(n);
  const k: Float64Array[] = [];
  for (let i = 0; i < 7; i++) k.push(new Float64Array(n));
  const tmp = new Float64Array(n);
  const yNew = new Float64Array(n);

  /** Stages for a step of size h from (y, dy); fills yNew and k[6] = f(yNew). Returns the scaled error. */
  function attempt(h: number): number {
    k[0]!.set(dy);
    for (let st = 1; st < 7; st++) {
      const row = A[st]!;
      for (let i = 0; i < n; i++) {
        let acc = 0;
        for (let j = 0; j < st; j++) acc += row[j]! * k[j]![i]!;
        tmp[i] = y[i]! + h * acc;
      }
      // The seventh stage is evaluated at the new state itself ("first same as last").
      if (st === 6) yNew.set(tmp);
      rhs(tmp, k[st]!);
    }
    let err = 0;
    for (let i = 0; i < n; i++) {
      let e = 0;
      for (let j = 0; j < 7; j++) e += E[j]! * k[j]![i]!;
      const scale = atol[i]! + rtol * Math.max(Math.abs(y[i]!), Math.abs(yNew[i]!));
      const v = Math.abs(h * e) / scale;
      // A NaN anywhere counts as a failed step, so the step is halved instead of accepted.
      if (!(v <= err)) err = v === v ? v : Infinity;
    }
    return err;
  }

  function accept(h: number): void {
    yPrev.set(y);
    dyPrev.set(dy);
    y.set(yNew);
    dy.set(k[6]!);
    stepper.s += h;
    stepper.hLast = h;
  }

  const stepper: OdeStepper = {
    y,
    dy,
    yPrev,
    dyPrev,
    s: 0,
    h: 0,
    hLast: 0,
    errLast: 0,
    reset(y0, h0, s0 = 0) {
      for (let i = 0; i < n; i++) y[i] = y0[i]!;
      rhs(y, dy);
      yPrev.set(y);
      dyPrev.set(dy);
      stepper.s = s0;
      stepper.h = h0;
      stepper.hLast = 0;
      stepper.errLast = 0;
    },
    step() {
      let h = stepper.h;
      if (Math.abs(h) > hMax) h = Math.sign(h) * hMax;
      for (let tries = 0; tries < 60; tries++) {
        const err = attempt(h);
        if (err <= 1) {
          accept(h);
          stepper.errLast = err;
          // The usual controller for a fifth-order pair, with the growth limited.
          const grow = err > 0 ? Math.min(5, Math.max(0.2, 0.9 * Math.pow(err, -0.2))) : 5;
          stepper.h = h * grow;
          return true;
        }
        h *= Number.isFinite(err) ? Math.max(0.1, 0.9 * Math.pow(err, -0.2)) : 0.1;
        if (!(Math.abs(h) > 1e-14 * Math.max(1, Math.abs(stepper.s)))) break;
      }
      stepper.h = h;
      return false;
    },
    stepFixed(h) {
      attempt(h);
      accept(h);
    },
    interpolate(theta, out) {
      const h = stepper.hLast;
      const t2 = theta * theta;
      const t3 = t2 * theta;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + theta;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      for (let i = 0; i < n; i++) out[i] = h00 * yPrev[i]! + h10 * h * dyPrev[i]! + h01 * y[i]! + h11 * h * dy[i]!;
    },
  };
  return stepper;
}
