// IAS15: the 15th-order adaptive Gauss-Radau integrator of Rein and Spiegel (2015, MNRAS 446,
// 1424; after Everhart 1985), written from the paper. It advances a `World` (contracts/sim.ts)
// in coordinate time under any list of forces, velocity-dependent ones included, and chooses its
// own step. Equation numbers in the comments are the paper's.
//
// The one thing to know before changing anything: `step` allocates nothing. Every array is made
// once in `createIntegrator`, sized by the world's capacity, and the loops below index them
// directly. While a step is being tried, `world.pos` and `world.vel` hold the predicted state at
// a substep, because that is where the forces read it; they hold a true state again when `step`
// returns. The reference implementation of this method (REBOUND) is under the GPL and was not
// read: where the paper leaves a choice open, the choice made here is marked "our choice".
import { type World } from '../../contracts/sim';
import * as radau from './radau';

// Plain local constants for the tables: some module loaders route every use of an imported
// binding through an accessor, which is slow inside the loops below; a local constant is not.
const { BIN, C, D, H, ORDER, R, SUBSTEPS, VC, XC } = radau;

/** Anything that pulls on the bodies. `SimSystem.accel` of the contracts has the same shape. */
export interface Force {
  /** Add this force's accelerations into `out` (3 numbers per body). Must not allocate. */
  accel(world: World, out: Float64Array): void;
}

/**
 * Extra first-order state carried along with the same substeps: dy/dt = rate. The proper time
 * of a probe is the first user (plan T19). `state` is advanced in place.
 */
export interface RateSet {
  readonly state: Float64Array;
  /** How many entries of `state` are live now. */
  size(world: World): number;
  /** Write dy/dt for every live entry into `out`. Must not allocate. */
  rate(world: World, out: Float64Array): void;
}

export interface IntegratorOptions {
  /**
   * The accuracy parameter epsilon_b of equation 11: the last term of the force polynomial may
   * be this fraction of the acceleration. The paper's default, 1e-9, is ours too.
   */
  readonly epsilon?: number;
  /** The first step to try. Left out, one is estimated from the accelerations. */
  readonly initialDt?: number;
  /** No step is longer than this. */
  readonly maxDt?: number;
  /**
   * How the size of the last term is compared with the acceleration (equations 8 and 9):
   * 'global' divides the largest term of any body by the largest acceleration of any body, the
   * paper's default; 'local' takes the largest ratio body by body.
   */
  readonly measure?: 'global' | 'local';
  /**
   * A clock in milliseconds, for the time budget of `step`. Physics modules may not read a clock
   * themselves, so the worker hands one in; without it the budget is ignored.
   */
  readonly now?: () => number;
  readonly extra?: RateSet;
  /** Called after every accepted step with its size; return true to make `step` return early. */
  readonly onStep?: (dt: number) => boolean | void;
}

export interface Integrator {
  /**
   * Advance the world until `world.t` equals `untilT` exactly, or until `budgetMs` of wall time
   * is spent (needs `now`), or until `onStep` asks to stop. Returns the number of steps taken.
   * Time only runs forwards: a target at or before `world.t` does nothing.
   */
  step(untilT: number, budgetMs?: number): number;
  /** Size of the last accepted step, 0 before the first. */
  readonly lastDt: number;
  /** The step the integrator would try next. */
  readonly nextDt: number;
  /** Simulation time at the start of the last accepted step. */
  readonly lastT: number;
  /** Counters since creation: accepted steps, rejected attempts, force evaluations. */
  readonly steps: number;
  readonly rejected: number;
  readonly evaluations: number;
  /** Predictor-corrector passes of the last accepted step, and true if it was kept although the loop had not settled (only the shortest possible step is). */
  readonly lastIterations: number;
  readonly lastUnconverged: boolean;
  /** The last change the loop made to b_6, as a fraction of the acceleration (equation 8). */
  readonly lastResidual: number;
  /** What the last accepted step was judged by: the larger of the last term's size (equation 9) and that residual. */
  readonly lastMeasure: number;
  /**
   * True while the step is being held where it is because the positions no longer have the
   * digits to tell whether a shorter step would be better (bodies close together and far from
   * the origin). The run goes on; its accuracy there is that of the positions.
   */
  readonly noiseLimited: boolean;
  /** True when the forces returned something that is not a number and the step could not be made. */
  readonly stalled: boolean;
  /**
   * The state at time `t` inside the last accepted step (clamped to it), from the step's own
   * polynomial: positions into `pos`, velocities into `vel`, 3 per body. Valid until the next
   * call of `step`.
   */
  denseState(t: number, pos: Float64Array, vel: Float64Array): void;
  /** Forget everything carried from earlier steps. Call after changing the world by hand. */
  reset(): void;
}

/** The predictor-corrector loop stops when the last coefficient changes by less than this (after equation 8). */
const CONVERGED = 1e-16;
/** "To prevent infinite loops, we set an upper limit of 12 iterations" (section 2.2). */
const MAX_ITERATIONS = 12;
/**
 * Our choice. The paper rejects a step whenever the step it should have been is smaller than the
 * step it was. Here a step is kept if it was no more than 1/0.7 of what it should have been: the
 * last term is then at most 12 times epsilon, still under the 1e-7 that section 3.6 derives as
 * the need, and steps are not thrown away over noise in the estimate.
 */
const ACCEPT = 0.7;
/** Our choice: a step is at most this many times the one before it. */
const GROW = 4;
/**
 * Our choice (Rev 2), for the case section 3.6 of the paper describes: bodies far from the
 * origin and close to each other, whose separation has few digits left, so that b_6 is rounding
 * noise and "does not get smaller as we further decrease the timestep". The paper's remedy is to
 * leave out of the measure any body that moves less than 1e-8 of its distance from the origin
 * in a step. For a close pair that engages a thousand times too late, and it is tied to where
 * the origin is (measured: 64 stars, a pair 7e4 apart at 5e8 from the origin; the first version
 * let the step fall to nothing, and the paper's rule as written pinned it ten times too short
 * and hid the noise from the test below). It is not used. Here the noise is recognised by what
 * it does, wherever it happens: if a step was rejected, tried
 * again shorter, and the measure fell by less than the square root of what a smooth force gives
 * (the 3.5th power of the ratio of the steps in place of the 7th), and the measure is below
 * NOISE_CEILING, then shortening is not helping. The step is kept, and in the steps that follow
 * only the part of the measure above NOISE_MARGIN times the level seen counts against the
 * accuracy asked for, an allowance that fades by NOISE_FADE per step, while the step may grow
 * by no more than NOISE_GROW at a time. A measure of 1e-3 still means an error per step far
 * below rounding (equation 23 of the paper: 3.3e-13 times the measure to the power 16/7, which
 * is 5e-20), and it is small enough for the seventh-power law to hold for a smooth force.
 */
const NOISE_CEILING = 1e-3;
const NOISE_MARGIN = 4;
const NOISE_FADE = 0.9;
const NOISE_GROW = 1.25;
/**
 * A step that is only a little too long is kept (ACCEPT), so noise only a little above the
 * accuracy asked for would never cause the rejection that reveals it, and would shorten the
 * step a little every time, for ever. So once the steps have asked, between them, for a
 * shortening by this factor, and at every step that asks for a shorter one while noise is being
 * allowed for, the step is rejected on purpose and tried again at half its size: a smooth force
 * then shows a measure 128 times smaller, noise shows the same.
 */
const NOISE_PROBE = 4;

const PHASE_COLD = 0;
const PHASE_CONVERGED = 1;
const PHASE_REJECTED = 2;

export function createIntegrator(world: World, forces: readonly Force[], opts: IntegratorOptions = {}): Integrator {
  const epsilon = opts.epsilon ?? 1e-9;
  const maxDt = opts.maxDt ?? Infinity;
  const local = opts.measure === 'local';
  const now = opts.now;
  const onStep = opts.onStep;
  const extra = opts.extra;

  const cap3 = 3 * world.capacity;
  // State at the start of the step being tried (and, afterwards, of the last accepted step).
  const x0 = new Float64Array(cap3);
  const v0 = new Float64Array(cap3);
  const a0 = new Float64Array(cap3);
  // State at its end, as written to the world: comparing it with the world detects outside edits.
  const x1 = new Float64Array(cap3);
  const v1 = new Float64Array(cap3);
  // Acceleration at the current substep.
  const at = new Float64Array(cap3);
  // What compensated summation has not yet been able to add (section 3.2).
  const csx = new Float64Array(cap3);
  const csv = new Float64Array(cap3);
  const cx1 = new Float64Array(cap3);
  const cv1 = new Float64Array(cap3);
  // Force polynomial coefficients, seven per component: b and g of equations 3 and 4, and e, the
  // plain extrapolation of the previous step's b, kept to form the correction of section 2.1.
  const b = new Float64Array(ORDER * cap3);
  const g = new Float64Array(ORDER * cap3);
  const e = new Float64Array(ORDER * cap3);

  const capY = extra ? extra.state.length : 0;
  const y0 = new Float64Array(capY);
  const y1 = new Float64Array(capY);
  const f0 = new Float64Array(capY);
  const ft = new Float64Array(capY);
  const csy = new Float64Array(capY);
  const cy1 = new Float64Array(capY);
  const yb = new Float64Array(ORDER * capY);
  const yg = new Float64Array(ORDER * capY);
  const ye = new Float64Array(ORDER * capY);

  let n3 = 0;
  let ny = 0;
  let count = -1;
  let phase = PHASE_COLD;
  let startValid = false;
  let dtPrev = 0;
  let dtRequired = 0;
  // The measure and step of the last attempt rejected for accuracy within the step being tried,
  // and the level of rounding noise in the measure met recently (0: none).
  let rejectedMeasure = 0;
  let rejectedDt = 0;
  let noise = 0;
  // The logarithm of the shortening that accepted steps have asked for since the last probe.
  let shrinking = 0;
  const probeAt = Math.log(NOISE_PROBE);

  const self = {
    lastDt: 0,
    nextDt: opts.initialDt !== undefined && opts.initialDt > 0 ? opts.initialDt : 0,
    lastT: world.t,
    steps: 0,
    rejected: 0,
    evaluations: 0,
    lastIterations: 0,
    lastUnconverged: false,
    lastResidual: 0,
    lastMeasure: 0,
    noiseLimited: false,
    stalled: false,
    step,
    denseState,
    reset,
  };

  function reset(): void {
    phase = PHASE_COLD;
    startValid = false;
    count = -1;
    noise = 0;
    shrinking = 0;
    self.stalled = false;
    if (!(opts.initialDt !== undefined && opts.initialDt > 0)) self.nextDt = 0;
  }

  function evaluate(out: Float64Array): void {
    out.fill(0, 0, n3);
    for (let f = 0; f < forces.length; f++) forces[f]!.accel(world, out);
    self.evaluations++;
  }

  /** Take the world as it is now as the start of a step; notice if someone else changed it. */
  function sync(): void {
    let changed = world.count !== count;
    if (!changed) {
      const p = world.pos;
      const v = world.vel;
      for (let i = 0; i < n3; i++) {
        if (p[i] !== x1[i] || v[i] !== v1[i]) { changed = true; break; }
      }
      if (extra && !changed) {
        if (extra.size(world) !== ny) changed = true;
        else for (let i = 0; i < ny; i++) if (extra.state[i] !== y1[i]) { changed = true; break; }
      }
    }
    if (changed) {
      // An edit from outside: nothing carried over from earlier steps describes this world.
      count = world.count;
      n3 = 3 * count;
      ny = extra ? extra.size(world) : 0;
      phase = PHASE_COLD;
      startValid = false;
      csx.fill(0, 0, n3);
      csv.fill(0, 0, n3);
      csy.fill(0, 0, ny);
    }
    if (startValid) return;
    const p = world.pos;
    const v = world.vel;
    for (let i = 0; i < n3; i++) { x0[i] = p[i]!; v0[i] = v[i]!; }
    evaluate(a0);
    if (extra) {
      for (let i = 0; i < ny; i++) y0[i] = extra.state[i]!;
      extra.rate(world, f0);
    }
    startValid = true;
  }

  /**
   * Our choice (the paper takes the first step from the user): a fiftieth of the shortest
   * free-fall time, sqrt(distance to the nearest body / acceleration). It only has to be the
   * right order of magnitude; the step control corrects it within a step or two.
   */
  function guessDt(span: number): number {
    const p = world.pos;
    let best = Infinity;
    for (let i = 0; i < count; i++) {
      const ax = a0[3 * i]!;
      const ay = a0[3 * i + 1]!;
      const az = a0[3 * i + 2]!;
      const acc = Math.sqrt(ax * ax + ay * ay + az * az);
      if (!(acc > 0)) continue;
      let near = Infinity;
      for (let j = 0; j < count; j++) {
        if (j === i) continue;
        const dx = p[3 * j]! - p[3 * i]!;
        const dy = p[3 * j + 1]! - p[3 * i + 1]!;
        const dz = p[3 * j + 2]! - p[3 * i + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > 0 && d2 < near) near = d2;
      }
      let tau: number;
      if (near < Infinity) tau = Math.sqrt(Math.sqrt(near) / acc);
      else {
        // No neighbour to measure against: the time in which the force changes the velocity by itself.
        const v = world.vel;
        const speed = Math.sqrt(v[3 * i]! * v[3 * i]! + v[3 * i + 1]! * v[3 * i + 1]! + v[3 * i + 2]! * v[3 * i + 2]!);
        if (!(speed > 0)) continue;
        tau = speed / acc;
      }
      if (tau < best) best = tau;
    }
    return best < Infinity ? Math.min(0.02 * best, span) : span;
  }

  /** Set b, g and e for a step of size `dt` from what the previous attempt left (section 2.1). */
  function predict(dt: number): void {
    if (phase === PHASE_COLD || !(dtPrev > 0)) {
      // "In the very first iteration, we simply set all b_k = 0."
      b.fill(0, 0, ORDER * n3);
      g.fill(0, 0, ORDER * n3);
      e.fill(0, 0, ORDER * n3);
      yb.fill(0, 0, ORDER * ny);
      yg.fill(0, 0, ORDER * ny);
      ye.fill(0, 0, ORDER * ny);
      return;
    }
    const q = dt / dtPrev;
    if (phase === PHASE_CONVERGED) {
      // The new step starts where the old one ended. Shift the old polynomial there (the table
      // BIN in radau.ts): that is the plain extrapolation e. Then add what the last
      // extrapolation got wrong, b - e, "making the predicted values even better".
      shift(b, e, ORDER * n3, q);
      shift(yb, ye, ORDER * ny, q);
    } else {
      // The same step again, shorter: the same polynomial in time, so b_k scales by q^(k+1).
      rescale(b, e, ORDER * n3, q);
      rescale(yb, ye, ORDER * ny, q);
    }
    toG(b, g, ORDER * n3);
    toG(yb, yg, ORDER * ny);
  }

  function shift(bb: Float64Array, ee: Float64Array, len: number, q: number): void {
    for (let o = 0; o < len; o += ORDER) {
      let qp = q;
      for (let j = 0; j < ORDER; j++) {
        let sum = 0;
        for (let k = ORDER - 1; k >= j; k--) sum += BIN[k * ORDER + j]! * bb[o + k]!;
        const en = qp * sum;
        const corr = bb[o + j]! - ee[o + j]!;
        ee[o + j] = en;
        // b_j is not read again for a larger j, so it may be overwritten now.
        bb[o + j] = en + corr;
        qp *= q;
      }
    }
  }

  function rescale(bb: Float64Array, ee: Float64Array, len: number, q: number): void {
    for (let o = 0; o < len; o += ORDER) {
      let qp = q;
      for (let k = 0; k < ORDER; k++) {
        const scaled = bb[o + k]! * qp;
        const ok = Number.isFinite(scaled);
        bb[o + k] = ok ? scaled : 0;
        ee[o + k] = ok ? ee[o + k]! * qp : 0;
        qp *= q;
      }
    }
  }

  function toG(bb: Float64Array, gg: Float64Array, len: number): void {
    for (let o = 0; o < len; o += ORDER) {
      for (let k = 0; k < ORDER; k++) {
        let sum = 0;
        for (let j = ORDER - 1; j >= k; j--) sum += D[j * ORDER + k]! * bb[o + j]!;
        gg[o + k] = sum;
      }
    }
  }

  /** Put the predicted state at substep `n` into the world: equations 6 and 7. */
  function place(n: number, dt: number, px: Float64Array, pv: Float64Array, py: Float64Array | null): void {
    const h = H[n]!;
    const row = n * ORDER;
    const hdt = h * dt;
    const half = 0.5 * h * h * dt * dt;
    const dt2 = dt * dt;
    for (let i = 0; i < n3; i++) {
      const o = ORDER * i;
      // Smallest terms first, so that they are not lost against the larger ones.
      let sx = 0;
      let sv = 0;
      for (let k = ORDER - 1; k >= 0; k--) {
        const bk = b[o + k]!;
        sx += bk * XC[row + k]!;
        sv += bk * VC[row + k]!;
      }
      const dx = dt2 * sx + half * a0[i]! + hdt * v0[i]!;
      const dv = dt * sv + hdt * a0[i]!;
      px[i] = x0[i]! + (dx - csx[i]!);
      pv[i] = v0[i]! + (dv - csv[i]!);
    }
    if (py) {
      for (let i = 0; i < ny; i++) {
        const o = ORDER * i;
        let sy = 0;
        for (let k = ORDER - 1; k >= 0; k--) sy += yb[o + k]! * VC[row + k]!;
        py[i] = y0[i]! + ((dt * sy + hdt * f0[i]!) - csy[i]!);
      }
    }
  }

  /**
   * The state at the end of the step into x1, v1 and y1, by compensated summation (section 3.2;
   * Kahan 1965): the part of each increment that the addition could not hold is kept in cx1,
   * cv1 and cy1 and offered again at the next step.
   */
  function finish(dt: number): void {
    const row = SUBSTEPS * ORDER;
    const dt2 = dt * dt;
    for (let i = 0; i < n3; i++) {
      const o = ORDER * i;
      let sx = 0;
      let sv = 0;
      for (let k = ORDER - 1; k >= 0; k--) {
        const bk = b[o + k]!;
        sx += bk * XC[row + k]!;
        sv += bk * VC[row + k]!;
      }
      const yx = (dt2 * (sx + 0.5 * a0[i]!) + dt * v0[i]!) - csx[i]!;
      const tx = x0[i]! + yx;
      cx1[i] = (tx - x0[i]!) - yx;
      x1[i] = tx;
      const yv = dt * (sv + a0[i]!) - csv[i]!;
      const tv = v0[i]! + yv;
      cv1[i] = (tv - v0[i]!) - yv;
      v1[i] = tv;
    }
    for (let i = 0; i < ny; i++) {
      const o = ORDER * i;
      let sy = 0;
      for (let k = ORDER - 1; k >= 0; k--) sy += yb[o + k]! * VC[row + k]!;
      const yy = dt * (sy + f0[i]!) - csy[i]!;
      const ty = y0[i]! + yy;
      cy1[i] = (ty - y0[i]!) - yy;
      y1[i] = ty;
    }
  }

  /**
   * Fold the force just evaluated at substep `n` into g and b (equation 5), and return the
   * largest change it made to b_6 (zero unless n is 7, the only substep that touches b_6).
   */
  function fold(n: number, fn: Float64Array, fstart: Float64Array, bb: Float64Array, gg: Float64Array, len: number): number {
    const rn = n * SUBSTEPS;
    const cr = (n - 1) * ORDER;
    let biggest = 0;
    for (let i = 0; i < len; i++) {
      const o = ORDER * i;
      let gk = (fn[i]! - fstart[i]!) * R[rn]!;
      for (let m = 1; m < n; m++) gk = (gk - gg[o + m - 1]!) * R[rn + m]!;
      const dg = gk - gg[o + n - 1]!;
      gg[o + n - 1] = gk;
      for (let k = 0; k < n; k++) bb[o + k]! += C[cr + k]! * dg;
      if (n === ORDER) {
        const ad = Math.abs(dg);
        if (ad > biggest || ad !== ad) biggest = ad;
      }
    }
    return biggest;
  }

  /** The largest |values[i]| over the first `len` entries; NaN if any entry is NaN. */
  function largest(values: Float64Array, len: number): number {
    let m = 0;
    for (let i = 0; i < len; i++) {
      const a = Math.abs(values[i]!);
      if (a > m || a !== a) m = a;
    }
    return m;
  }

  /**
   * The size of the last term of the force series against the acceleration (equation 9): the
   * largest b_6 of any body over the largest acceleration of any body, or with `measure: 'local'`
   * the largest ratio body by body. NaN if any number involved is not one.
   */
  function lastTermRatio(): number {
    let ratio = 0;
    let maxB = 0;
    let maxA = 0;
    for (let i = 0; i < count; i++) {
      let b2 = 0;
      let acc2 = 0;
      for (let c = 0; c < 3; c++) {
        const k = 3 * i + c;
        const b6 = b[ORDER * k + ORDER - 1]!;
        // The larger of the acceleration at the start and at the last substep, as in `attempt`.
        const aEnd = Math.abs(at[k]!);
        const aStart = Math.abs(a0[k]!);
        const aa = aEnd > aStart || aEnd !== aEnd ? aEnd : aStart;
        b2 += b6 * b6;
        acc2 += aa * aa;
        const ab = Math.abs(b6);
        if (ab > maxB || ab !== ab) maxB = ab;
        if (aa > maxA || aa !== aa) maxA = aa;
      }
      if (local && acc2 > 0) {
        const r = Math.sqrt(b2 / acc2);
        if (r > ratio || r !== r) ratio = r;
      }
    }
    // A NaN anywhere is a failed evaluation, whoever it belongs to.
    if (maxB !== maxB || maxA !== maxA) return NaN;
    if (local) return ratio;
    return maxA > 0 ? maxB / maxA : 0;
  }

  /** Try one step of size `dt` from the start state. True when it was accepted. */
  function attempt(dt: number, forced: boolean): boolean {
    predict(dt);
    const pos = world.pos;
    const vel = world.vel;
    const ystate = extra ? extra.state : null;
    const startScale = largest(a0, n3);
    let last = Infinity;
    let iterations = 0;
    let unconverged = false;
    let residual = 0;
    for (let it = 0; it < MAX_ITERATIONS; it++) {
      iterations++;
      let change = 0;
      for (let n = 1; n < SUBSTEPS; n++) {
        place(n, dt, pos, vel, ystate);
        world.t = self.lastT + H[n]! * dt;
        evaluate(at);
        change = fold(n, at, a0, b, g, n3);
        if (extra) {
          extra.rate(world, ft);
          fold(n, ft, f0, yb, yg, ny);
        }
      }
      // Equation 8, global form: the change to b_6 against the acceleration.
      // The acceleration it is measured against is the larger of the step's start and its last
      // substep (our choice: one of them alone can pass through zero).
      const scale = Math.max(largest(at, n3), startScale);
      const delta = scale > 0 ? change / scale : 0;
      residual = delta;
      if (delta !== delta) break;
      if (delta < CONVERGED) break;
      // "We further terminate the predictor-corrector loop if it begins to oscillate."
      if (it > 1 && delta >= last) break;
      last = delta;
    }
    self.lastResidual = residual;
    world.t = self.lastT;

    finish(dt);
    const ratio = lastTermRatio();
    const bad = ratio !== ratio || residual !== residual;
    // Our choice. The paper only warns when the loop has not converged, "the timestep is almost
    // certainly too large". Here such a step is not kept: it is tried again at half the size,
    // from scratch. A loop that settles ends with a residual of 1e-12 or less; one that ends
    // with b_6 still changing by a little counts that change as part of the last term's size.
    unconverged = residual > NOISE_CEILING;
    const measure = residual > ratio ? residual : ratio;
    // Equation 11, on what the measure shows above the rounding noise allowed for (none, usually).
    const allowed = NOISE_MARGIN * noise;
    const excess = measure > allowed ? measure - allowed : 0;
    dtRequired = excess > 0 ? dt * Math.pow(epsilon / excess, 1 / 7) : Infinity;
    const probing = rejectedMeasure === 0 && (noise > 0 || shrinking >= probeAt);
    let tooLong = !bad && !unconverged && dtRequired < (probing ? 1 : ACCEPT) * dt;
    let noisy = false;
    if (!bad && !unconverged && rejectedMeasure > 0 && excess > epsilon && measure < NOISE_CEILING && measure > rejectedMeasure * Math.pow(dt / rejectedDt, 3.5)) {
      // Shortening the step did not shrink the measure as a smooth force would: it is rounding
      // noise (see NOISE_CEILING above). Keep the step and remember the level.
      noisy = true;
      tooLong = false;
      noise = measure;
      dtRequired = dt;
    }
    if (!forced && (bad || unconverged || tooLong)) {
      for (let i = 0; i < n3; i++) { pos[i] = x0[i]!; vel[i] = v0[i]!; }
      if (ystate) for (let i = 0; i < ny; i++) ystate[i] = y0[i]!;
      if (bad) {
        phase = PHASE_COLD;
        dtRequired = dt / GROW;
      } else if (unconverged) {
        phase = PHASE_COLD;
        dtRequired = 0.5 * dt;
      } else {
        phase = PHASE_REJECTED;
        dtPrev = dt;
        rejectedMeasure = measure;
        rejectedDt = dt;
        if (probing && dtRequired > 0.5 * dt) dtRequired = 0.5 * dt;
      }
      self.rejected++;
      return false;
    }
    if (bad) {
      // Even the shortest step gave no number. Leave the world as it was and say so.
      for (let i = 0; i < n3; i++) { pos[i] = x0[i]!; vel[i] = v0[i]!; }
      if (ystate) for (let i = 0; i < ny; i++) ystate[i] = y0[i]!;
      self.stalled = true;
      return true;
    }
    for (let i = 0; i < n3; i++) {
      pos[i] = x1[i]!;
      vel[i] = v1[i]!;
      csx[i] = cx1[i]!;
      csv[i] = cv1[i]!;
    }
    if (ystate) for (let i = 0; i < ny; i++) { ystate[i] = y1[i]!; csy[i] = cy1[i]!; }
    phase = PHASE_CONVERGED;
    dtPrev = dt;
    startValid = false;
    self.lastIterations = iterations;
    self.lastMeasure = measure;
    self.lastUnconverged = unconverged || tooLong;
    // The allowance for noise fades unless noise is met again.
    if (noisy || rejectedMeasure > 0) shrinking = 0;
    else if (dtRequired < dt) shrinking += Math.log(dt / dtRequired);
    if (!noisy) noise = allowed * NOISE_FADE > epsilon ? noise * NOISE_FADE : 0;
    self.noiseLimited = noise > 0;
    if (noise > 0 && dtRequired > NOISE_GROW * dt) dtRequired = NOISE_GROW * dt;
    return true;
  }

  function step(untilT: number, budgetMs?: number): number {
    const timed = budgetMs !== undefined && now !== undefined;
    const began = timed ? now() : 0;
    let taken = 0;
    self.stalled = false;
    while (world.t < untilT) {
      sync();
      const tStart = world.t;
      const span = untilT - tStart;
      let natural = self.nextDt > 0 ? self.nextDt : guessDt(span);
      if (natural > maxDt) natural = maxDt;
      let dt = natural;
      if (dt >= span) dt = span;
      // Do not leave a sliver for the next step: two even steps instead.
      else if (span - dt < 0.25 * dt) dt = 0.5 * span;
      // The shortest step that still moves the clock.
      const floor = 8 * Number.EPSILON * Math.max(Math.abs(tStart), Math.abs(untilT));
      self.lastT = tStart;
      rejectedMeasure = 0;
      rejectedDt = 0;
      for (;;) {
        const forced = dt <= floor;
        if (attempt(dt, forced)) break;
        dt = Math.max(dtRequired, floor);
        if (dt < natural) natural = dt;
      }
      if (self.stalled) {
        // Nothing was stepped: there is no last step to interpolate in.
        self.lastDt = 0;
        break;
      }
      const tEnd = dt === span ? untilT : tStart + dt;
      world.t = tEnd;
      self.lastDt = dt;
      self.steps++;
      taken++;
      // The next step: what equation 11 asks for, but not more than GROW times this one, unless
      // this one was cut short to land on `untilT`, in which case the uncut step is the measure.
      self.nextDt = Math.min(dtRequired, Math.max(GROW * dt, natural), maxDt);
      // Never propose a step the clock cannot count.
      if (self.nextDt < floor) self.nextDt = floor;
      if (onStep && onStep(dt) === true) break;
      if (timed && now() - began >= budgetMs) break;
    }
    return taken;
  }

  function denseState(t: number, pos: Float64Array, vel: Float64Array): void {
    const dt = self.lastDt;
    let h = dt > 0 ? (t - self.lastT) / dt : 0;
    if (!(h > 0)) h = 0;
    if (h > 1) h = 1;
    const hdt = h * dt;
    for (let i = 0; i < n3; i++) {
      const o = ORDER * i;
      // Horner form of equations 6 and 7, innermost term first.
      let sx = 0;
      let sv = 0;
      for (let k = ORDER - 1; k >= 0; k--) {
        const bk = b[o + k]!;
        sx = h * (sx + bk / ((k + 2) * (k + 3)));
        sv = h * (sv + bk / (k + 2));
      }
      pos[i] = x0[i]! + hdt * (v0[i]! + hdt * (0.5 * a0[i]! + sx));
      vel[i] = v0[i]! + hdt * (a0[i]! + sv);
    }
  }

  return self;
}
