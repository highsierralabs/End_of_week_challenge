// Runs a scene headless for the scenario tests: the bodies of a `Scene` in the small test world
// of plan T07, moved by plan T07's integrator and its three laws of motion.
//
// The one thing to know before changing anything: this is not the simulation worker (plan T08).
// Nothing here absorbs a body that crosses a horizon or merges two that touch, so a test that
// runs a scene with it must also show that no such thing came close to happening.
import { type Vec3 } from '../../src/contracts/math';
import { type Scene } from '../../src/contracts/scene';
import { type World } from '../../src/contracts/sim';
import { createIntegrator, diagnostics, standardForces, type Integrator } from '../../src/physics/nbody';
import { elementsFromState, semiMajorAxis, type OrbitElements } from '../../src/physics/orbits';
import { makeWorld } from '../physics/nbody/world';

/** The scene's bodies as a world, in the scene's order. */
export function worldOf(scene: Scene): World {
  const world = makeWorld([], Math.max(scene.bodies.length, 1));
  for (const body of scene.bodies) world.addBody(body);
  world.t = scene.t;
  return world;
}

/** A world of the scene and an integrator with the standard forces. */
export function start(scene: Scene): { readonly world: World; readonly integrator: Integrator } {
  const world = worldOf(scene);
  return { world, integrator: createIntegrator(world, standardForces()) };
}

export function at(world: World, id: string): number {
  const i = world.indexOf(id);
  if (i < 0) throw new Error(`no body "${id}" in the world`);
  return i;
}

export function posOf(world: World, i: number): Vec3 {
  return [world.pos[3 * i]!, world.pos[3 * i + 1]!, world.pos[3 * i + 2]!];
}

export function velOf(world: World, i: number): Vec3 {
  return [world.vel[3 * i]!, world.vel[3 * i + 1]!, world.vel[3 * i + 2]!];
}

/** Position and velocity of body `i` relative to body `j`. */
export function relative(world: World, i: number, j: number): { readonly pos: Vec3; readonly vel: Vec3 } {
  const p = posOf(world, i);
  const q = posOf(world, j);
  const u = velOf(world, i);
  const w = velOf(world, j);
  return { pos: [p[0] - q[0], p[1] - q[1], p[2] - q[2]], vel: [u[0] - w[0], u[1] - w[1], u[2] - w[2]] };
}

export function distance(world: World, i: number, j: number): number {
  const r = relative(world, i, j).pos;
  return Math.hypot(r[0], r[1], r[2]);
}

/** The Kepler orbit body `i` is on about body `j` at this moment, as if the two were alone. */
export function orbitAbout(world: World, i: number, j: number): OrbitElements {
  const r = relative(world, i, j);
  return elementsFromState(r.pos, r.vel, world.mass[i]! + world.mass[j]!);
}

/** Orbital energy per unit mass of body `i` about body `j`, as if the two were alone: negative when bound. */
export function energyAbout(world: World, i: number, j: number): number {
  const r = relative(world, i, j);
  return 0.5 * (r.vel[0] * r.vel[0] + r.vel[1] * r.vel[1] + r.vel[2] * r.vel[2]) - (world.mass[i]! + world.mass[j]!) / Math.hypot(r.pos[0], r.pos[1], r.pos[2]);
}

/**
 * The Kepler orbit of body `k` about the centre of mass of all the bodies before it in the
 * world's order (Jacobi coordinates), with their summed mass. For a planet this is the orbit
 * that stays put: seen from the Sun alone, an outer planet's orbit appears to breathe by up to
 * a percent as Jupiter swings the Sun about.
 */
export function jacobiOrbit(world: World, k: number): OrbitElements {
  let m = 0;
  const c = [0, 0, 0];
  const v = [0, 0, 0];
  for (let i = 0; i < k; i++) {
    const mi = world.mass[i]!;
    m += mi;
    for (let d = 0; d < 3; d++) {
      c[d]! += mi * world.pos[3 * i + d]!;
      v[d]! += mi * world.vel[3 * i + d]!;
    }
  }
  const pos: Vec3 = [world.pos[3 * k]! - c[0]! / m, world.pos[3 * k + 1]! - c[1]! / m, world.pos[3 * k + 2]! - c[2]! / m];
  const vel: Vec3 = [world.vel[3 * k]! - v[0]! / m, world.vel[3 * k + 1]! - v[1]! / m, world.vel[3 * k + 2]! - v[2]! / m];
  return elementsFromState(pos, vel, m + world.mass[k]!);
}

/** The semi-major axis of `jacobiOrbit`. */
export function jacobiSemiMajorAxis(world: World, k: number): number {
  return semiMajorAxis(jacobiOrbit(world, k));
}

/** Total energy as plan T07's diagnostics count it. */
export function energyOf(world: World): number {
  return diagnostics(world).energy;
}

/** True when every position and velocity of the world is a finite number. */
export function allFinite(world: World): boolean {
  for (let i = 0; i < 3 * world.count; i++) if (!Number.isFinite(world.pos[i]!) || !Number.isFinite(world.vel[i]!)) return false;
  return true;
}
