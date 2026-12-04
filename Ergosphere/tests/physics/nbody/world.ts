// A small `World` (contracts/sim.ts) for the dynamics tests: the arrays the integrator and the
// forces read, and nothing of the worker's bookkeeping.
//
// The one thing to know before changing anything: the real world belongs to the simulation
// worker (plan T08). This stand-in keeps to the contract's layout so that the same forces run on
// both, but it emits no events and enforces no limits.
import { createRng, type Vec3 } from '../../../src/contracts/math';
import { type Body, type BodyKind } from '../../../src/contracts/scene';
import { type BodyMeta, type SimEvent, type World } from '../../../src/contracts/sim';

export interface TestBody {
  readonly kind?: BodyKind;
  readonly mass: number;
  readonly pos: Vec3;
  readonly vel: Vec3;
  readonly radius?: number;
  readonly chi?: Vec3;
}

function metaOf(id: string, kind: BodyKind): BodyMeta {
  return { id, kind, name: id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: false };
}

export function makeWorld(bodies: readonly TestBody[], capacity = Math.max(bodies.length, 1)): World & { readonly events: SimEvent[] } {
  const events: SimEvent[] = [];
  const world: World & { readonly events: SimEvent[] } = {
    t: 0,
    count: 0,
    capacity,
    pos: new Float64Array(3 * capacity),
    vel: new Float64Array(3 * capacity),
    mass: new Float64Array(capacity),
    chi: new Float64Array(3 * capacity),
    radius: new Float64Array(capacity),
    tau: new Float64Array(capacity),
    meta: [],
    rng: createRng(1),
    events,
    indexOf(id: string): number {
      return world.meta.findIndex((m) => m.id === id);
    },
    addBody(body: Body): number {
      if (world.count >= capacity) return -1;
      const i = world.count++;
      world.pos.set(body.pos, 3 * i);
      world.vel.set(body.vel, 3 * i);
      world.mass[i] = body.mass;
      world.chi.set(body.kind === 'blackhole' ? body.chi : [0, 0, 0], 3 * i);
      world.radius[i] = 'radius' in body ? body.radius : 0;
      world.tau[i] = body.kind === 'probe' ? body.tau : 0;
      world.meta[i] = metaOf(body.id, body.kind);
      return i;
    },
    removeBody(index: number): void {
      const last = --world.count;
      if (index !== last) {
        world.pos.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.vel.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.chi.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.mass[index] = world.mass[last]!;
        world.radius[index] = world.radius[last]!;
        world.tau[index] = world.tau[last]!;
        world.meta[index] = world.meta[last]!;
      }
      world.meta.length = last;
    },
    emit(event: SimEvent): void {
      events.push(event);
    },
  };
  bodies.forEach((b, i) => {
    const kind = b.kind ?? 'star';
    world.pos.set(b.pos, 3 * i);
    world.vel.set(b.vel, 3 * i);
    world.mass[i] = b.mass;
    world.chi.set(b.chi ?? [0, 0, 0], 3 * i);
    world.radius[i] = b.radius ?? 0;
    world.meta[i] = metaOf(`b${i}`, kind);
    world.count = i + 1;
  });
  return world;
}

/** Total Newtonian energy of point masses: the plain sum, written out so that tests of the diagnostics have something independent to compare with. */
export function newtonianEnergy(world: World): number {
  let e = 0;
  for (let i = 0; i < world.count; i++) {
    const vx = world.vel[3 * i]!;
    const vy = world.vel[3 * i + 1]!;
    const vz = world.vel[3 * i + 2]!;
    e += 0.5 * world.mass[i]! * (vx * vx + vy * vy + vz * vz);
    for (let j = i + 1; j < world.count; j++) {
      const d = Math.hypot(world.pos[3 * j]! - world.pos[3 * i]!, world.pos[3 * j + 1]! - world.pos[3 * i + 1]!, world.pos[3 * j + 2]! - world.pos[3 * i + 2]!);
      e -= (world.mass[i]! * world.mass[j]!) / d;
    }
  }
  return e;
}

/**
 * Two bodies with their centre of mass at rest at the origin, the second at `rel.pos` and
 * `rel.vel` relative to the first.
 */
export function pairWorld(first: { kind?: BodyKind; mass: number; radius?: number; chi?: Vec3 }, second: { kind?: BodyKind; mass: number; radius?: number }, rel: { pos: Vec3; vel: Vec3 }): World & { readonly events: SimEvent[] } {
  const m = first.mass + second.mass;
  const f1 = -second.mass / m;
  const f2 = first.mass / m;
  return makeWorld([
    { ...first, pos: [f1 * rel.pos[0], f1 * rel.pos[1], f1 * rel.pos[2]], vel: [f1 * rel.vel[0], f1 * rel.vel[1], f1 * rel.vel[2]] },
    { ...second, pos: [f2 * rel.pos[0], f2 * rel.pos[1], f2 * rel.pos[2]], vel: [f2 * rel.vel[0], f2 * rel.vel[1], f2 * rel.vel[2]] },
  ]);
}

/** Position of body `i` relative to body `j`. */
export function relPos(world: World, i: number, j: number): Vec3 {
  return [world.pos[3 * i]! - world.pos[3 * j]!, world.pos[3 * i + 1]! - world.pos[3 * j + 1]!, world.pos[3 * i + 2]! - world.pos[3 * j + 2]!];
}

/** Velocity of body `i` relative to body `j`. */
export function relVel(world: World, i: number, j: number): Vec3 {
  return [world.vel[3 * i]! - world.vel[3 * j]!, world.vel[3 * i + 1]! - world.vel[3 * j + 1]!, world.vel[3 * i + 2]! - world.vel[3 * j + 2]!];
}

/** Distance between bodies `i` and `j`. */
export function separation(world: World, i: number, j: number): number {
  const d = relPos(world, i, j);
  return Math.hypot(d[0], d[1], d[2]);
}
