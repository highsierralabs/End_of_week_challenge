// What happens to the numbers when one body ends inside another: a body crossing a horizon, two
// ordinary bodies colliding, two holes touching with no merger model running (plan T08,
// architecture.md section 5.5). These functions change the survivor and leave the absorbed body
// in place; the caller removes it and emits the event.
//
// The one thing to know before changing anything: every rule here conserves the Newtonian
// momentum and the centre of mass of the pair, because that is what the laws of motion in
// src/physics/nbody conserve between events. What a hole gains in mass and spin is the
// conserved energy and angular momentum of the body's geodesic when the body is light enough to
// be on one, and the plain Newtonian sums otherwise. The join between the two is the contract's
// `lawWeights`, the same rule that chose the body's law of motion.
import { mat3MulVec, mat3Transpose, type Vec3 } from '../../contracts/math';
import { SPIN_MAX, type RemnantInfo } from '../../contracts/physics';
import { type World } from '../../contracts/sim';
import { holeFrame, kerrHole } from '../../physics/kerr/field';
import { momentumFromVelocity, properTimeRate } from '../../physics/kerr/geodesic';
import { horizonRadius, iscoRadius, marginallyBoundRadius } from '../../physics/kerr/radii';
import { activeMass, geodesicShare } from '../../physics/nbody/index';

const vec = (a: Float64Array, i: number): Vec3 => [a[3 * i]!, a[3 * i + 1]!, a[3 * i + 2]!];
/** Entry `b` minus entry `a` of a 3-per-body array. */
const between = (x: Float64Array, a: number, b: number): Vec3 => [x[3 * b]! - x[3 * a]!, x[3 * b + 1]! - x[3 * a + 1]!, x[3 * b + 2]! - x[3 * a + 2]!];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const finite3 = (v: Vec3): boolean => Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);

/** The horizon radius r+ = M + sqrt(M^2 - a^2) of body `i`, taken as a hole (architecture.md section 5.1). */
export function horizonOf(world: World, i: number): number {
  const mass = world.mass[i]!;
  const chi = Math.min(1, Math.hypot(world.chi[3 * i]!, world.chi[3 * i + 1]!, world.chi[3 * i + 2]!));
  return horizonRadius({ mass, a: chi * mass });
}

/**
 * True when body `b` is light enough, and close enough, to be moving on the geodesics of hole
 * `h`: the contract's rule for law 2 of architecture.md section 5.5.
 */
export function onGeodesicsOf(world: World, b: number, h: number): boolean {
  const d = Math.hypot(world.pos[3 * b]! - world.pos[3 * h]!, world.pos[3 * b + 1]! - world.pos[3 * h + 1]!, world.pos[3 * b + 2]! - world.pos[3 * h + 2]!);
  return geodesicShare(activeMass(world, b), world.meta[b]!.kind, activeMass(world, h), world.meta[h]!.kind, d) > 0.5;
}

/**
 * The separation at which a pair too heavy for the geodesic law is taken to have plunged
 * together. The post-Newtonian law that moves such a pair stops at first order: inside about
 * four total masses it turns repulsive, and a pair that should merge bounces apart instead
 * (measured 2026-12-04: two holes falling together from rest turn round at 2.9 total masses, a
 * circular pair that has spiralled in at 3.8). So the pair is taken off that law where its own
 * orbit would have ended: at the innermost stable circular orbit when it is bound, 6 M, and at
 * the marginally bound orbit when it is a flyby, 4 M, with M the total mass and no spin
 * (Bardeen, Press and Teukolsky 1972, ApJ 178, 347, eqs 2.21 and 2.19, through plan T02's
 * functions). Those are radii for a test body in Schwarzschild's coordinates, used here for a
 * pair of comparable bodies in the coordinates of the post-Newtonian law: an approximation.
 */
export function plungeRadius(world: World, a: number, b: number): number {
  const m = world.mass[a]! + world.mass[b]!;
  const r = between(world.pos, a, b);
  const v = between(world.vel, a, b);
  const d = Math.hypot(r[0], r[1], r[2]);
  const bound = d > 0 && 0.5 * (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]) - m / d < 0;
  const pair = kerrHole(m, 0);
  return bound ? iscoRadius(pair, 1) : marginallyBoundRadius(pair, 1);
}
/** No plunge radius is larger than this many total masses: the test to make before asking for one. */
export const PLUNGE_REACH_M = 6;

/** Put the survivor at the pair's centre of mass, moving with the pair's Newtonian momentum. */
function shareMotion(world: World, s: number, b: number): void {
  const ms = world.mass[s]!;
  const mb = world.mass[b]!;
  const m = ms + mb;
  if (!(m > 0) || !(mb > 0)) return;
  for (let c = 0; c < 3; c++) {
    world.pos[3 * s + c] = (ms * world.pos[3 * s + c]! + mb * world.pos[3 * b + c]!) / m;
    world.vel[3 * s + c] = (ms * world.vel[3 * s + c]! + mb * world.vel[3 * b + c]!) / m;
  }
}

/** Set hole `h` to mass `mass` and angular momentum `j` (sim units), the spin capped at SPIN_MAX. */
function setHole(world: World, h: number, mass: number, j: Vec3): void {
  world.mass[h] = mass;
  let chi: Vec3 = mass > 0 ? [j[0] / (mass * mass), j[1] / (mass * mass), j[2] / (mass * mass)] : [0, 0, 0];
  if (!finite3(chi)) chi = [0, 0, 0];
  const n = Math.hypot(chi[0], chi[1], chi[2]);
  // Thorne 1974 (ApJ 191, 507): a hole fed by a disk does not spin up past about 0.998.
  const k = n > SPIN_MAX ? SPIN_MAX / n : 1;
  world.chi[3 * h] = chi[0] * k;
  world.chi[3 * h + 1] = chi[1] * k;
  world.chi[3 * h + 2] = chi[2] * k;
}

/** The spin angular momentum chi M^2 of hole `h`. */
function spinOf(world: World, h: number): Vec3 {
  const m2 = world.mass[h]! * world.mass[h]!;
  return [world.chi[3 * h]! * m2, world.chi[3 * h + 1]! * m2, world.chi[3 * h + 2]! * m2];
}

/** The orbital angular momentum of the pair about its own centre of mass: mu (r x v). */
function orbitalAngMom(world: World, a: number, b: number): Vec3 {
  const ma = world.mass[a]!;
  const mb = world.mass[b]!;
  const mu = ma + mb > 0 ? (ma * mb) / (ma + mb) : 0;
  const l = cross(between(world.pos, a, b), between(world.vel, a, b));
  return [mu * l[0], mu * l[1], mu * l[2]];
}

/**
 * The smallest proper-time rate dtau/dt at which a body's coordinate velocity is taken as slower
 * than light. Below it, u^t = 1 / (dtau/dt) is above a million and is decided by rounding in the
 * velocity (about 1e-16 in v, so about 1e-8 in the rate), not by the motion: such a state is
 * treated as invalid, not as a body carrying a million times its mass in energy.
 */
export const MIN_CAPTURE_RATE = 1e-6;

/**
 * Hole `h` swallows body `b`. Returns the mass the hole gained, which is negative when the body
 * carried negative energy (see below).
 *
 * A body on the hole's geodesics brings its conserved energy at infinity, E = -p_t, and its
 * conserved angular momentum x cross p (Bardeen, Press and Teukolsky 1972, ApJ 178, 347,
 * section II: the constants of a Kerr geodesic; that a hole gains exactly dM = E dm and
 * dJ = L dm is the starting point of Thorne 1974, ApJ 191, 507). Only the component of x cross p
 * along the spin is conserved for a spinning hole; the other two are taken as they are at the
 * crossing. E is applied with its sign: inside a spinning hole's ergosphere a body can be on a
 * future-directed timelike geodesic with E < 0, and swallowing it lowers the hole's mass. That is
 * the Penrose process (Penrose 1969; Christodoulou 1970, Phys. Rev. Lett. 25, 1596, who showed
 * the irreducible mass still never falls, because such a body also brings angular momentum
 * against the spin).
 *
 * Validity. A body's coordinate velocity is a physical state only when it is slower than light
 * there (dtau/dt > MIN_CAPTURE_RATE, by plan T02's `properTimeRate`). In Kerr-Schild coordinates
 * every surface of constant t is spacelike (g^tt = -(1 + 2H) < 0 with H >= 0), so a timelike
 * velocity taken with dt > 0 is always future-directed: past-directed input cannot arise from a
 * coordinate velocity, and only the timelike test is needed. A state that fails it, or whose
 * constants are not finite, or that would leave the hole with no mass, is REJECTED: the hole
 * takes the body's rest mass and the pair's Newtonian angular momentum, as for a heavy body, and
 * `notice` (when given) is told why. The state is not repaired (no velocity is rescaled), because
 * any rescaling would invent the energy it then hands to the hole.
 *
 * A heavier body brings its rest mass and the pair's Newtonian orbital angular momentum; the
 * caller decides when such a body counts as swallowed (`plungeRadius`).
 */
export function swallow(world: World, h: number, b: number, notice?: (reason: string) => void): number {
  const mass = world.mass[h]!;
  // A probe is a test body whose mass is only cosmetic (plan T07 Rev 5): it brings the hole nothing.
  const m = activeMass(world, b);
  if (!(m > 0)) return 0;
  let gained = m;
  let brought = orbitalAngMom(world, h, b);
  if (onGeodesicsOf(world, b, h)) {
    const frame = holeFrame({ mass, chi: vec(world.chi, h), pos: vec(world.pos, h), vel: vec(world.vel, h) });
    const x = mat3MulVec(frame.rot, between(world.pos, h, b));
    const v = mat3MulVec(frame.rot, between(world.vel, h, b));
    const rate = properTimeRate(x, v, frame.hole);
    let why: string | null = null;
    if (!(rate > MIN_CAPTURE_RATE)) {
      why = 'it was moving at or above the local speed of light, which no real body can';
    } else {
      const p = momentumFromVelocity(x, v, frame.hole);
      const energy = -p[0];
      const l = mat3MulVec(mat3Transpose(frame.rot), cross(x, [p[1], p[2], p[3]]));
      if (!Number.isFinite(energy) || !finite3(l)) why = 'its energy could not be computed';
      else if (!(mass + m * energy > 0)) why = 'its negative energy was larger than the whole hole';
      else {
        gained = m * energy;
        brought = [m * l[0], m * l[1], m * l[2]];
      }
    }
    if (why !== null && notice) {
      notice(`A body fell into a black hole in a state the physics cannot describe (${why}); the hole took the body's mass and nothing more.`);
    }
  }
  const j = spinOf(world, h);
  shareMotion(world, h, b);
  setHole(world, h, mass + gained, [j[0] + brought[0], j[1] + brought[1], j[2] + brought[2]]);
  return gained;
}

/**
 * Two holes become one with no merger model (the caller decides when: `plungeRadius`): masses add, spins and the orbital angular momentum
 * add, nothing is radiated and there is no recoil. Hole `s` survives. This is the stand-in of
 * architecture.md section 5.5 until the merger system (plan T25) claims pairs earlier.
 */
export function combineHoles(world: World, s: number, b: number): RemnantInfo {
  const js = spinOf(world, s);
  const jb = spinOf(world, b);
  const l = orbitalAngMom(world, s, b);
  const mass = world.mass[s]! + world.mass[b]!;
  shareMotion(world, s, b);
  setHole(world, s, mass, [js[0] + jb[0] + l[0], js[1] + jb[1] + l[1], js[2] + jb[2] + l[2]]);
  return { mass, chi: vec(world.chi, s), kick: [0, 0, 0], radiated: 0, outsideCalibration: false, modelled: false };
}

/**
 * Two ordinary bodies stick together: mass and momentum are conserved, the volumes add (both
 * bodies keep their density), and body `s` survives with its nature unchanged. The angular
 * momentum of the collision is not kept: bodies here do not spin.
 */
export function collide(world: World, s: number, b: number): void {
  // A probe that hits something is simply gone: its mass is cosmetic (plan T07 Rev 5), and a
  // body it pulled on nothing cannot be moved by it either.
  if (world.meta[b]!.kind === 'probe') return;
  shareMotion(world, s, b);
  world.mass[s] = world.mass[s]! + world.mass[b]!;
  world.radius[s] = Math.cbrt(world.radius[s]! ** 3 + world.radius[b]! ** 3);
}

/** Add mass and angular momentum to hole `h`: what the fluid, or anything outside the bodies, fed it. */
export function feed(world: World, h: number, mass: number, angMom: Vec3): void {
  const j = spinOf(world, h);
  setHole(world, h, world.mass[h]! + mass, [j[0] + angMom[0], j[1] + angMom[1], j[2] + angMom[2]]);
}
