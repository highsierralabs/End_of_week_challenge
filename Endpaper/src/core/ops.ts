// The bath as mathematics. Every action on the bath is an operation that moves the floating
// colour: a drop pushes everything outward to make room for itself, a comb drags it along its
// teeth, a stylus carries it along its path. Each operation is a map of the plane that keeps
// areas (colour is never created or destroyed after it lands) and that can be run backwards.
//
// That is the whole renderer: to find the colour at a point of the finished paper, run the
// operations backwards from the last to the first. If the point falls inside a drop at the
// moment it landed, it has that drop's colour; if it survives to the beginning it is bare.
// Nothing is ever resampled, so the picture can be drawn at any size.
//
// The drop and the straight comb pass follow Lu, Jaffer, Jin, Zhao and Mao, "Mathematical
// Marbling" (2012); the freehand stroke is a moving-cylinder flow written as a stream function,
// stepped backwards with the midpoint rule.
//
// Units: the sheet's shorter side is 1. x runs right, y runs down.
//
// This file is the reference in double precision. src/gl/glsl.ts carries the same maps in GLSL;
// the smoke test compares the two.

export const OP_DROP = 0;
export const OP_COMB = 1;
export const OP_STROKE = 2;
export const OP_SWIRL = 3;
export const OP_NOISE = 4;
export const OP_WAVE = 5;
export const OP_ROW = 6;

/** Floats per packed operation: three RGBA texels. */
export const OP_FLOATS = 12;
/** Evaluations of the flow per stroke step (the midpoint rule, iterated). */
export const FLOW_ROUNDS = 6;
/** Most tines one stroke operation may carry (the GLSL loop bound). */
export const MAX_STROKE_TINES = 24;

/** A drop of ink of radius r lands at (x, y). */
export interface DropOp {
  readonly kind: 'drop';
  x: number;
  y: number;
  /** Radius the drop has spread to. Animated from 0 while it spreads. */
  r: number;
  /** Ink index, 0..15. */
  readonly ink: number;
  /** 0..1: a per-drop variation in how densely the pigment lies. */
  readonly tint: number;
}

/**
 * A comb or rake drawn straight across the whole bath. Tine k passes through
 * (ax, ay) + k * spacing * N and moves along L = (cos angle, sin angle), N = (-sin, cos).
 * Colour is dragged along L by z * sum over tines of exp(-distance / lambda).
 */
export interface CombOp {
  readonly kind: 'comb';
  readonly ax: number;
  readonly ay: number;
  readonly angle: number;
  /** Displacement right at a single tine. */
  readonly z: number;
  /** How far sideways a tine's pull reaches. */
  readonly lambda: number;
  readonly spacing: number;
  readonly tines: number;
  /**
   * While the comb is still crossing: how far along L (measured from (ax, ay)) the teeth have
   * come. Colour behind them has been dragged, colour ahead has not. COMB_DONE when finished.
   * The half-made pass is a picture for the eye and does not keep areas; only finished passes
   * are ever part of a piece, and those do exactly.
   */
  travel: number;
  /** Width of the transition at the teeth, while crossing. */
  readonly soft: number;
}

export const COMB_DONE = 1e6;

/**
 * One short step of a stylus (tines = 1) or a rake moving from A to B. Tine k sits at
 * offset (k - (tines - 1) / 2) * spacing along the bar direction (barAngle) from the path.
 * Each tine carries the colour around it like a cylinder of radius lambda moving through
 * still water.
 */
export interface StrokeOp {
  readonly kind: 'stroke';
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly lambda: number;
  /** 1 means colour touching the tine moves exactly as far as the tine does. */
  readonly strength: number;
  readonly tines: number;
  readonly spacing: number;
  readonly barAngle: number;
}

/**
 * One short step of a rake whose row of pins goes on right across the bath: a pin every
 * spacing along the bar, without end. The sum over all of them has a closed form, so a
 * comb of two hundred pins costs what a stylus does.
 */
export interface RowOp {
  readonly kind: 'row';
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly lambda: number;
  readonly strength: number;
  readonly spacing: number;
  readonly barAngle: number;
}

/** A stylus twirled on the spot, or stirred round a small ring. Turns colour about (x, y). */
export interface SwirlOp {
  readonly kind: 'swirl';
  readonly x: number;
  readonly y: number;
  /** Angle turned (radians) where the pull is strongest. Positive is clockwise on screen. */
  theta: number;
  readonly lambda: number;
  /** Radius of the ring the stylus is stirred round; 0 for a twirl on the spot. */
  readonly ring: number;
}

/** A breath across the bath: a gentle, wandering, area-keeping drift. */
export interface NoiseOp {
  readonly kind: 'noise';
  amp: number;
  readonly scale: number;
  readonly seed: number;
}

/** A sideways shimmy: colour slides along `angle` by a sine of its position across it. */
export interface WaveOp {
  readonly kind: 'wave';
  readonly angle: number;
  amp: number;
  readonly wavelength: number;
  readonly phase: number;
}

export type Op = DropOp | CombOp | StrokeOp | SwirlOp | NoiseOp | WaveOp | RowOp;

/** Write one operation into `out` at float offset `at`. Layout is mirrored in src/gl/glsl.ts. */
export function packOp(op: Op, out: Float32Array, at: number): void {
  out.fill(0, at, at + OP_FLOATS);
  switch (op.kind) {
    case 'drop':
      out[at] = OP_DROP; out[at + 1] = op.x; out[at + 2] = op.y; out[at + 3] = op.r;
      out[at + 4] = op.ink; out[at + 5] = op.tint;
      break;
    case 'comb':
      out[at] = OP_COMB; out[at + 1] = op.ax; out[at + 2] = op.ay; out[at + 3] = op.angle;
      out[at + 4] = op.z; out[at + 5] = op.lambda; out[at + 6] = op.spacing; out[at + 7] = op.tines;
      out[at + 8] = op.travel; out[at + 9] = op.soft;
      break;
    case 'stroke':
      out[at] = OP_STROKE; out[at + 1] = op.ax; out[at + 2] = op.ay; out[at + 3] = op.bx;
      out[at + 4] = op.by; out[at + 5] = op.lambda; out[at + 6] = op.strength; out[at + 7] = op.tines;
      out[at + 8] = op.spacing; out[at + 9] = op.barAngle;
      break;
    case 'swirl':
      out[at] = OP_SWIRL; out[at + 1] = op.x; out[at + 2] = op.y; out[at + 3] = op.theta;
      out[at + 4] = op.lambda; out[at + 5] = op.ring;
      break;
    case 'noise':
      out[at] = OP_NOISE; out[at + 1] = op.amp; out[at + 2] = op.scale; out[at + 3] = op.seed;
      break;
    case 'row':
      out[at] = OP_ROW; out[at + 1] = op.ax; out[at + 2] = op.ay; out[at + 3] = op.bx;
      out[at + 4] = op.by; out[at + 5] = op.lambda; out[at + 6] = op.strength; out[at + 7] = op.spacing;
      out[at + 8] = op.barAngle;
      break;
    case 'wave':
      out[at] = OP_WAVE; out[at + 1] = op.angle; out[at + 2] = op.amp; out[at + 3] = op.wavelength;
      out[at + 4] = op.phase;
      break;
  }
}

/**
 * Pull of a whole comb at signed distance n across the teeth from tine 0, as a multiple of one
 * tine's pull: the sum over tines k = 0..tines-1 of exp(-|n - k s| / lambda), in closed form.
 */
export function combPull(n: number, spacing: number, lambda: number, tines: number): number {
  if (tines < 1.5) return Math.exp(-Math.abs(n) / lambda);
  const q = Math.exp(-spacing / lambda);
  const j = Math.min(Math.max(Math.floor(n / spacing), -1), tines - 1);
  const left = j >= 0 ? Math.exp(-(n - j * spacing) / lambda) * (1 - Math.pow(q, j + 1)) / (1 - q) : 0;
  const right = j < tines - 1 ? Math.exp(-((j + 1) * spacing - n) / lambda) * (1 - Math.pow(q, tines - 1 - j)) / (1 - q) : 0;
  return left + right;
}

/** The pull of a comb at one of its own inner teeth, used to set z from the drag wanted there. */
export function combPullAtTine(spacing: number, lambda: number, tines: number): number {
  if (tines < 1.5) return 1;
  return combPull(Math.floor((tines - 1) / 2) * spacing, spacing, lambda, tines);
}

function smooth01(t: number): number {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
}

/** Flow of one stroke step at point (px, py), written into v. */
function strokeFlow(op: StrokeOp, px: number, py: number, v: [number, number]): void {
  const dx = op.bx - op.ax;
  const dy = op.by - op.ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) { v[0] = 0; v[1] = 0; return; }
  const lx = dx / len;
  const ly = dy / len;
  const ux = Math.cos(op.barAngle);
  const uy = Math.sin(op.barAngle);
  const mx = 0.5 * (op.ax + op.bx);
  const my = 0.5 * (op.ay + op.by);
  const lam2 = op.lambda * op.lambda;
  const k0 = -0.5 * (op.tines - 1);
  let vx = 0;
  let vy = 0;
  for (let k = 0; k < op.tines; k++) {
    const off = (k0 + k) * op.spacing;
    const rx = px - (mx + ux * off);
    const ry = py - (my + uy * off);
    const q = lam2 / (lam2 + rx * rx + ry * ry);
    const gp = -2 * q * q / lam2;
    const n = -ly * rx + lx * ry;
    vx += lx * q + ry * (n * gp);
    vy += ly * q - rx * (n * gp);
  }
  const c = op.strength * len;
  v[0] = vx * c;
  v[1] = vy * c;
}

/**
 * Flow of one step of an endless row of pins at (px, py). With xi along the bar and eta across
 * it, measured from a pin, the sums over all pins of 1 / (rho^2 + lambda^2) and of
 * (xi - k s) / (rho^2 + lambda^2) are
 *   S0 = pi sinh(beta) / (s b D),  S1 = pi sin(theta) / (s D),
 * with theta = 2 pi xi / s, b^2 = lambda^2 + eta^2, beta = 2 pi b / s, D = cosh(beta) - cos(theta).
 * The stream function is c lambda^2 (mu S1 + nu eta S0), mu and nu being the components along
 * and across the bar of the normal to the direction of travel.
 */
function rowFlow(op: RowOp, px: number, py: number, v: [number, number]): void {
  const dx = op.bx - op.ax;
  const dy = op.by - op.ay;
  const len = Math.hypot(dx, dy);
  if (len < 1e-12) { v[0] = 0; v[1] = 0; return; }
  const lx = dx / len;
  const ly = dy / len;
  const ux = Math.cos(op.barAngle);
  const uy = Math.sin(op.barAngle);
  const rx = px - 0.5 * (op.ax + op.bx);
  const ry = py - 0.5 * (op.ay + op.by);
  const xi = ux * rx + uy * ry;
  const eta = -uy * rx + ux * ry;
  // N = (-ly, lx); its parts along U and along U-perp = (-uy, ux).
  const mu = -ly * ux + lx * uy;
  const nu = ly * uy + lx * ux;
  const s = op.spacing;
  const k = 2 * Math.PI / s;
  const b = Math.sqrt(op.lambda * op.lambda + eta * eta);
  // Far from the row the pins blur into a uniform sheet; clamping keeps cosh finite and changes
  // nothing that can be seen.
  const beta = Math.min(k * b, 20);
  const ch = Math.cosh(beta);
  const sh = Math.sinh(beta);
  const st = Math.sin(k * xi);
  const ct = Math.cos(k * xi);
  const D = ch - ct;
  const D2 = D * D;
  const ps = Math.PI / s;
  const S0 = ps * sh / (b * D);
  const S1xi = ps * k * (ct * ch - 1) / D2;
  const S1eta = -ps * k * (eta / b) * st * sh / D2;
  const S0xi = -ps * k * sh * st / (b * D2);
  const S0eta = ps * (eta / b) * (k * (1 - ch * ct) / (b * D2) - sh / (b * b * D));
  const c = op.strength * len * op.lambda * op.lambda;
  const psiXi = c * (mu * S1xi + nu * eta * S0xi);
  const psiEta = c * (mu * S1eta + nu * (S0 + eta * S0eta));
  // Gradient back in x, y, then turned a quarter turn: v = (d psi / dy, -d psi / dx).
  const gx = psiXi * ux - psiEta * uy;
  const gy = psiXi * uy + psiEta * ux;
  v[0] = gy;
  v[1] = -gx;
}

function noiseFlow(op: NoiseOp, px: number, py: number, v: [number, number]): void {
  let vx = 0;
  let vy = 0;
  for (let i = 0; i < 3; i++) {
    const alpha = op.seed * 2.399963 + i * 2.0943951;
    const f = (1 + 0.37 * i) / op.scale;
    const phi = 6.2831853 * fract(op.seed * 0.6180339 * (i + 1));
    const ca = Math.cos(alpha);
    const sa = Math.sin(alpha);
    const c = Math.cos(f * (px * ca + py * sa) + phi);
    vx += c * sa;
    vy -= c * ca;
  }
  v[0] = vx * op.amp;
  v[1] = vy * op.amp;
}

function fract(x: number): number {
  return x - Math.floor(x);
}

const scratch: [number, number] = [0, 0];

/**
 * Run one operation backwards on the point p (changed in place). Returns true when the point
 * lies inside the drop this operation laid down: p then has that drop's colour.
 */
export function unapply(op: Op, p: [number, number]): boolean {
  switch (op.kind) {
    case 'drop': {
      const vx = p[0] - op.x;
      const vy = p[1] - op.y;
      const d2 = vx * vx + vy * vy;
      const r2 = op.r * op.r;
      if (d2 < r2) return true;
      const s = Math.sqrt(1 - r2 / d2);
      p[0] = op.x + vx * s;
      p[1] = op.y + vy * s;
      return false;
    }
    case 'comb': {
      const lx = Math.cos(op.angle);
      const ly = Math.sin(op.angle);
      const rx = p[0] - op.ax;
      const ry = p[1] - op.ay;
      const n = -ly * rx + lx * ry;
      let f = op.z * combPull(n, op.spacing, op.lambda, op.tines);
      if (op.travel < COMB_DONE) f *= smooth01((op.travel - (lx * rx + ly * ry)) / op.soft);
      p[0] -= lx * f;
      p[1] -= ly * f;
      return false;
    }
    case 'stroke':
    case 'row': {
      // The implicit midpoint rule keeps area exactly; six rounds of substitution bring a step of
      // 0.7 lambda within a fifth of a per cent of it, right beside the tine where it is worst.
      const flow = op.kind === 'stroke' ? strokeFlow : rowFlow;
      (flow as (o: Op, x: number, y: number, v: [number, number]) => void)(op, p[0], p[1], scratch);
      for (let it = 0; it < FLOW_ROUNDS - 1; it++) {
        (flow as (o: Op, x: number, y: number, v: [number, number]) => void)(op, p[0] - 0.5 * scratch[0], p[1] - 0.5 * scratch[1], scratch);
      }
      p[0] -= scratch[0];
      p[1] -= scratch[1];
      return false;
    }
    case 'swirl': {
      const vx = p[0] - op.x;
      const vy = p[1] - op.y;
      const d = Math.hypot(vx, vy);
      const th = op.theta * Math.exp(-Math.abs(d - op.ring) / op.lambda);
      const c = Math.cos(th);
      const s = Math.sin(th);
      p[0] = op.x + c * vx + s * vy;
      p[1] = op.y - s * vx + c * vy;
      return false;
    }
    case 'noise': {
      noiseFlow(op, p[0], p[1], scratch);
      const hx = p[0] - 0.5 * scratch[0];
      const hy = p[1] - 0.5 * scratch[1];
      noiseFlow(op, hx, hy, scratch);
      p[0] -= scratch[0];
      p[1] -= scratch[1];
      return false;
    }
    case 'wave': {
      const lx = Math.cos(op.angle);
      const ly = Math.sin(op.angle);
      const n = -ly * p[0] + lx * p[1];
      const f = op.amp * Math.sin(6.2831853 * n / op.wavelength + op.phase);
      p[0] -= lx * f;
      p[1] -= ly * f;
      return false;
    }
  }
}

/**
 * The colour at (x, y) after operations 0..count-1: the index of the drop the point traces
 * back into, or -1 for bare bath.
 */
export function traceBack(ops: readonly Op[], x: number, y: number, count = ops.length): number {
  const p: [number, number] = [x, y];
  for (let i = count - 1; i >= 0; i--) {
    if (unapply(ops[i]!, p)) return i;
  }
  return -1;
}

/**
 * Where a drop's own outward push sends a point: the forward map of a drop, used to check the
 * backward one and by anything that floats on the surface.
 */
export function applyDrop(op: DropOp, p: [number, number]): void {
  const vx = p[0] - op.x;
  const vy = p[1] - op.y;
  const d2 = vx * vx + vy * vy;
  if (d2 < 1e-24) return;
  const s = Math.sqrt(1 + op.r * op.r / d2);
  p[0] = op.x + vx * s;
  p[1] = op.y + vy * s;
}
