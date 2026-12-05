// From a body in a snapshot to the one-hole problem the orbit explorer analyses, and back
// (plan T35): which body it orbits, its position and velocity in that body's own frame, its
// constants of motion there, and the velocity that would give it other constants.
//
// The one thing to know before changing anything: this is a two-body picture by design. The
// primary is the body that pulls hardest; everything else is left out, and the panel says so.
// A black hole primary brings its Kerr metric (T02's `holeFrame`); a star or a planet brings the
// Schwarzschild metric of its mass with no spin, which is the exact field outside a spherical
// body that does not turn (Birkhoff's theorem) and therefore the right weak-field limit for
// planets. Velocities are subtracted as the simulation's law 2 does (T07), not boosted.
import { type Mat3, type Vec3, IDENTITY_MAT3, mat3MulVec, mat3Transpose } from '../../contracts/math';
import { type BodyKind } from '../../contracts/scene';
import { OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type SimSnapshot, numOf, vecOf } from '../../contracts/sim';
import { type KerrHole, holeFrame, kerrHole, ksRadius } from '../kerr/field';
import { constantsOfMotion, momentumFromVelocity, properTimeRate } from '../kerr/geodesic';
import { radialR, type RadialConstants } from './potential';

export interface TwoBody {
  /** Snapshot index of the body analysed and of its primary. */
  readonly index: number;
  readonly primary: number;
  readonly primaryKind: BodyKind;
  /** The metric: mass M (plus the body's own mass when it is a massive body) and spin a along +z. */
  readonly hole: KerrHole;
  /** Radius of the primary's surface for a star or planet; 0 for a hole. */
  readonly surface: number;
  /** Rows: the primary's frame axes in scene coordinates (spin along the third). */
  readonly rot: Mat3;
  readonly primaryPos: Vec3;
  readonly primaryVel: Vec3;
  /** The body's position and coordinate velocity relative to the primary, in its frame. */
  readonly x: Vec3;
  readonly v: Vec3;
}

/** Kinds that can be a primary: everything with a mass that pulls. Probes pull on nothing (T07 Rev 5). */
const PULLS: ReadonlySet<BodyKind> = new Set(['blackhole', 'star', 'planet', 'cloud']);

/**
 * The two-body problem of body `index`: its primary is the heavier body (by more than ten times)
 * that pulls on it hardest, M / d^2. Null when there is none.
 */
export function twoBodyOf(snapshot: SimSnapshot, index: number): TwoBody | null {
  if (index < 0 || index >= snapshot.n) return null;
  const meta = snapshot.meta;
  const pos = vecOf(snapshot, index, OFF_POS);
  const m = numOf(snapshot, index, OFF_MASS);
  let best = -1;
  let pull = 0;
  for (let k = 0; k < snapshot.n; k++) {
    if (k === index) continue;
    const mk = numOf(snapshot, k, OFF_MASS);
    const kind = meta[k]?.kind;
    if (!kind || !PULLS.has(kind) || !(mk > 10 * m) || meta[k]?.ghost) continue;
    const p = vecOf(snapshot, k, OFF_POS);
    const d2 = (pos[0] - p[0]) ** 2 + (pos[1] - p[1]) ** 2 + (pos[2] - p[2]) ** 2;
    if (!(d2 > 0)) continue;
    if (mk / d2 > pull) { pull = mk / d2; best = k; }
  }
  if (best < 0) return null;
  const kind = meta[best]!.kind;
  const own = meta[index]?.kind === 'probe' ? 0 : Math.max(0, m);
  const mass = numOf(snapshot, best, OFF_MASS) + own;
  const primaryPos = vecOf(snapshot, best, OFF_POS);
  const primaryVel = vecOf(snapshot, best, OFF_VEL);
  let hole: KerrHole;
  let rot: Mat3 = IDENTITY_MAT3;
  if (kind === 'blackhole') {
    const f = holeFrame({ mass, chi: vecOf(snapshot, best, OFF_CHI), pos: primaryPos, vel: primaryVel });
    hole = f.hole;
    rot = f.rot;
  } else hole = kerrHole(mass, 0);
  const vel = vecOf(snapshot, index, OFF_VEL);
  const x = mat3MulVec(rot, [pos[0] - primaryPos[0], pos[1] - primaryPos[1], pos[2] - primaryPos[2]]);
  const v = mat3MulVec(rot, [vel[0] - primaryVel[0], vel[1] - primaryVel[1], vel[2] - primaryVel[2]]);
  const surface = kind === 'blackhole' ? 0 : Math.max(0, numOf(snapshot, best, OFF_RADIUS));
  return { index, primary: best, primaryKind: kind, hole, surface, rot, primaryPos, primaryVel, x, v };
}

/** The scene velocity of a body given its coordinate velocity `v` in the primary's frame. */
export function sceneVelocity(tb: TwoBody, v: Vec3): Vec3 {
  const w = mat3MulVec(mat3Transpose(tb.rot), v);
  return [w[0] + tb.primaryVel[0], w[1] + tb.primaryVel[1], w[2] + tb.primaryVel[2]];
}

/** E, L_z and Q of the state, or null when the velocity is at or beyond the light cone (T02 Rev 2). */
export function constantsOf(x: Vec3, v: Vec3, hole: KerrHole): RadialConstants | null {
  const p = momentumFromVelocity(x, v, hole);
  if (!Number.isFinite(p[0])) return null;
  const c = constantsOfMotion(x, p, hole);
  if (!Number.isFinite(c.energy) || !Number.isFinite(c.lz) || !Number.isFinite(c.carter)) return null;
  return { energy: c.energy, lz: c.lz, carter: c.carter };
}

/** Whether the radius is growing: dr/dt has the sign of grad r . v, grad r along (x, y, (1 + a^2/r^2) z) (as T19's `orbitFacts`). */
export function isOutward(x: Vec3, v: Vec3, hole: KerrHole): boolean {
  const r = ksRadius(x, hole.a);
  const k = r > 0 ? 1 + (hole.a * hole.a) / (r * r) : 1;
  return x[0] * v[0] + x[1] * v[1] + k * x[2] * v[2] > 0;
}

export interface VelocitySolution {
  readonly v: Vec3;
  /** The constants the solution has, from T02's functions. */
  readonly constants: RadialConstants;
  /** Largest scaled miss: |dE|, |dL| / L_s, |dQ| / L_s^2, with L_s = max(sqrt(L^2 + Q), M). */
  readonly miss: number;
}

/**
 * A coordinate velocity at `x` (primary's frame) whose geodesic has the energy, axial angular
 * momentum and Carter constant asked for, found from the present velocity `v0` by damped
 * Gauss-Newton (Levenberg-Marquardt) on T02's constants with a central-difference Jacobian, so it
 * keeps the present direction of radial and vertical motion where it can. Only velocities inside
 * the light cone are tried. Null when nothing within `tol` was found.
 */
export function velocityFor(x: Vec3, v0: Vec3, hole: KerrHole, target: RadialConstants, tol = 1e-10): VelocitySolution | null {
  const ls = Math.max(Math.sqrt(target.lz * target.lz + Math.max(0, target.carter)), hole.mass, 1e-300);
  const resid = (v: Vec3): [number, number, number] | null => {
    const c = constantsOf(x, v, hole);
    if (!c) return null;
    return [c.energy - target.energy, (c.lz - target.lz) / ls, (c.carter - target.carter) / (ls * ls)];
  };
  const size = (f: readonly number[]): number => Math.max(Math.abs(f[0]!), Math.abs(f[1]!), Math.abs(f[2]!));
  let v: [number, number, number] = [v0[0], v0[1], v0[2]];
  let f = resid(v);
  if (!f) {
    // Start from rest if the present velocity is not a possible one.
    v = [0, 0, 0];
    f = resid(v);
    if (!f) return null;
  }
  // At a turning point (a circular orbit, a body at periapsis) E is stationary in the radial
  // velocity, so the Jacobian has nothing to say about which way to move: a change of E at fixed
  // L needs radial motion that the derivative at zero cannot ask for. Start instead from the
  // radial and vertical speeds the target needs, (Sigma dr/dtau)^2 = R and (Sigma dtheta/dtau)^2
  // = Theta (Bardeen, Press and Teukolsky 1972, eqs 2.9 and 2.10), with the present u^t, keeping
  // the present senses (outwards and upwards when there is none). Newton refines from there.
  const kicked = kickTowards(x, v, hole, target);
  if (kicked) {
    const fk = resid(kicked);
    if (fk) { v = [kicked[0], kicked[1], kicked[2]]; f = fk; }
  }
  let mu = 1e-6;
  for (let it = 0; it < 200 && size(f) > tol * 1e-3; it++) {
    const speed = Math.hypot(v[0], v[1], v[2]);
    // E, L and Q are smooth in v well inside the light cone, so a central difference of this size
    // is good to about 1e-10 and still well above rounding (a planet's E moves by about v h, 1e-13).
    const h = 1e-5 * Math.max(speed, 1e-4);
    const J: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    let ok = true;
    for (let j = 0; j < 3 && ok; j++) {
      const vp: [number, number, number] = [v[0], v[1], v[2]];
      const vm: [number, number, number] = [v[0], v[1], v[2]];
      vp[j] = vp[j]! + h;
      vm[j] = vm[j]! - h;
      const fp = resid(vp);
      const fm = resid(vm);
      if (!fp || !fm) { ok = false; break; }
      for (let i = 0; i < 3; i++) J[i]![j] = (fp[i]! - fm[i]!) / (2 * h);
    }
    if (!ok) break;
    // Each equation is divided by the length of its row of J, so that E (which moves by about v
    // per unit change of v) and L (about r) weigh alike; a row of zeros (Q of an equatorial
    // orbit, which is quadratic in the vertical velocity) is left as it is.
    const fs = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      const n = Math.hypot(J[i]![0]!, J[i]![1]!, J[i]![2]!);
      const k = n > 0 ? 1 / n : 0;
      for (let j = 0; j < 3; j++) J[i]![j]! *= k;
      fs[i] = f[i]! * k;
    }
    // Normal equations (J^T J + mu (diag + I)) d = -J^T f, solved by Cramer's rule.
    const A: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    const g = [0, 0, 0];
    for (let i = 0; i < 3; i++) {
      for (let k = 0; k < 3; k++) {
        let s = 0;
        for (let l = 0; l < 3; l++) s += J[l]![i]! * J[l]![k]!;
        A[i]![k] = s;
      }
      let s = 0;
      for (let l = 0; l < 3; l++) s += J[l]![i]! * fs[l]!;
      g[i] = -s;
    }
    let improved = false;
    for (let tries = 0; tries < 30 && !improved; tries++) {
      const B = A.map((row, i) => row.map((val, k) => (i === k ? val * (1 + mu) + mu : val)));
      const d = solve3(B, g);
      if (d) {
        const vn: [number, number, number] = [v[0] + d[0], v[1] + d[1], v[2] + d[2]];
        const fn = resid(vn);
        if (fn && size(fn) < size(f)) {
          v = vn;
          f = fn;
          mu = Math.max(1e-12, mu / 4);
          improved = true;
          break;
        }
      }
      mu *= 8;
    }
    if (!improved) break;
  }
  const c = constantsOf(x, v, hole);
  if (!c || !(size(f) <= tol)) return null;
  return { v, constants: c, miss: size(f) };
}

/**
 * The present velocity with its radial and polar parts set to roughly what the target constants
 * need where they fall short (see `velocityFor`); null when the result is not a possible motion.
 * Rough on purpose: the polar direction is the flat-space one, and u^t is the present one.
 */
function kickTowards(x: Vec3, v: Vec3, hole: KerrHole, t: RadialConstants): Vec3 | null {
  const a = hole.a;
  const r = ksRadius(x, a);
  const rate = properTimeRate(x, v, hole);
  if (!(r > 0) || !(rate > 0)) return null;
  const ut = 1 / rate;
  const z = x[2];
  const cz = Math.min(1, Math.max(-1, z / r));
  const sigma = r * r + a * a * cz * cz;
  const S = r ** 4 + a * a * z * z;
  // grad r in Kerr-Schild coordinates (T19's orbit.ts): dr/dt = g . v.
  const g: Vec3 = [(r ** 3 * x[0]) / S, (r ** 3 * x[1]) / S, (r * (r * r + a * a) * z) / S];
  const gg = g[0] * g[0] + g[1] * g[1] + g[2] * g[2];
  const out: [number, number, number] = [v[0], v[1], v[2]];
  const R = radialR(r, t, hole);
  const rdot = g[0] * v[0] + g[1] * v[1] + g[2] * v[2];
  if (R > 0 && gg > 0) {
    const want = Math.sqrt(R) / (sigma * ut);
    if (Math.abs(rdot) < 0.5 * want) {
      const d = (rdot < 0 ? -want : want) - rdot;
      for (let i = 0; i < 3; i++) out[i] = out[i]! + (d * g[i]!) / gg;
    }
  }
  const st = Math.sqrt(Math.max(0, 1 - cz * cz));
  if (st > 1e-6) {
    const theta = t.carter - cz * cz * (a * a * (1 - t.energy) * (1 + t.energy) + (t.lz * t.lz) / (st * st));
    if (theta > 0) {
      const want = Math.sqrt(theta) / (sigma * ut);
      const phi = Math.atan2(x[1], x[0]);
      const th: Vec3 = [cz * Math.cos(phi), cz * Math.sin(phi), -st];
      const thdot = (th[0] * out[0] + th[1] * out[1] + th[2] * out[2]) / r;
      if (Math.abs(thdot) < 0.5 * want) {
        // No polar motion now: go upwards (theta decreasing).
        const d = (thdot > 0 ? want : -want) - thdot;
        for (let i = 0; i < 3; i++) out[i] = out[i]! + d * r * th[i]!;
      }
    }
  }
  return properTimeRate(x, out, hole) > 0 ? out : null;
}

function solve3(A: number[][], b: number[]): [number, number, number] | null {
  const det = (m: number[][]): number =>
    m[0]![0]! * (m[1]![1]! * m[2]![2]! - m[1]![2]! * m[2]![1]!) - m[0]![1]! * (m[1]![0]! * m[2]![2]! - m[1]![2]! * m[2]![0]!) + m[0]![2]! * (m[1]![0]! * m[2]![1]! - m[1]![1]! * m[2]![0]!);
  const D = det(A);
  if (!(Math.abs(D) > 0) || !Number.isFinite(D)) return null;
  const out: [number, number, number] = [0, 0, 0];
  for (let j = 0; j < 3; j++) {
    const m = A.map((row, i) => row.map((val, k) => (k === j ? b[i]! : val)));
    out[j] = det(m) / D;
  }
  return out;
}
