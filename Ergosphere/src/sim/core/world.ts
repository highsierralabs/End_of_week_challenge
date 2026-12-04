// The live world: the arrays the integrator, the forces and the systems read (the `World` of
// src/contracts/sim.ts), with the bookkeeping only the simulation core needs (plan T08,
// architecture.md section 4).
//
// The one thing to know before changing anything: bodies are kept packed. Removing body `i`
// moves the last body into slot `i`, so every table that is index-aligned with the world (the
// trails, the claim mask) must hear about it through `listener`, and no index survives a
// removal. `structure` counts additions and removals so that code holding indices can tell
// they went stale.
import { createRng, type Rng } from '../../contracts/math';
import { MAX_MASSIVE_BODIES, MAX_PROBES } from '../../contracts/physics';
import { type Body } from '../../contracts/scene';
import { type BodyMeta, type SimEvent, type World } from '../../contracts/sim';

/** Slots in the world: every massive body and every probe the contract allows. */
export const WORLD_CAPACITY = MAX_MASSIVE_BODIES + MAX_PROBES;

/** Told when slots change hands, so tables aligned with the world can follow. */
export interface WorldListener {
  /** Body `index` was just added. */
  added(index: number): void;
  /** Body `index` is about to be removed. */
  removing(index: number): void;
  /** The body in slot `from` now lives in slot `to` (`from` is free). */
  moved(to: number, from: number): void;
}

export interface SimWorld extends World {
  /** Bodies of a kind that pulls (everything but probes), and probes. */
  readonly massive: number;
  readonly probes: number;
  /** Bumped on every addition and removal. */
  readonly structure: number;
  listener: WorldListener | null;
  /** Empty the world, set its clock and restart the random sequence. */
  clear(t: number, seed: number): void;
  /** The events queued since the last call, oldest first. */
  takeEvents(): SimEvent[];
}

/** What stays the same about a body from step to step. */
export function metaOf(body: Body): BodyMeta {
  return {
    id: body.id,
    kind: body.kind,
    name: body.name,
    color: body.color ?? null,
    disk: body.kind === 'blackhole' ? body.disk : null,
    temperature: body.kind === 'star' ? body.teff : body.kind === 'cloud' ? body.temperature : null,
    polytrope: body.kind === 'star' ? body.polytrope : null,
    type: body.kind === 'star' ? (body.type ?? null) : null,
    piloted: body.kind === 'probe' && body.piloted,
    ghost: false,
  };
}

/** Write a body's numbers into slot `i`. The slot's meta is not touched. */
export function writeBody(world: World, i: number, body: Body): void {
  world.pos.set(body.pos, 3 * i);
  world.vel.set(body.vel, 3 * i);
  world.mass[i] = body.mass;
  if (body.kind === 'blackhole') world.chi.set(body.chi, 3 * i);
  else world.chi.fill(0, 3 * i, 3 * i + 3);
  world.radius[i] = 'radius' in body ? body.radius : 0;
  world.tau[i] = body.kind === 'probe' ? body.tau : 0;
}

/** Body `i` as the scene describes one: the inverse of `addBody`. */
export function readBody(world: World, i: number): Body {
  const m = world.meta[i]!;
  const common = {
    id: m.id,
    name: m.name,
    mass: world.mass[i]!,
    pos: [world.pos[3 * i]!, world.pos[3 * i + 1]!, world.pos[3 * i + 2]!] as const,
    vel: [world.vel[3 * i]!, world.vel[3 * i + 1]!, world.vel[3 * i + 2]!] as const,
    ...(m.color !== null ? { color: m.color } : {}),
  };
  switch (m.kind) {
    case 'blackhole':
      return { ...common, kind: 'blackhole', chi: [world.chi[3 * i]!, world.chi[3 * i + 1]!, world.chi[3 * i + 2]!], disk: m.disk };
    case 'star':
      return { ...common, kind: 'star', radius: world.radius[i]!, teff: m.temperature ?? 0, polytrope: m.polytrope ?? 3, ...(m.type !== null ? { type: m.type } : {}) };
    case 'planet':
      return { ...common, kind: 'planet', radius: world.radius[i]! };
    case 'probe':
      return { ...common, kind: 'probe', tau: world.tau[i]!, piloted: m.piloted };
    case 'cloud':
      return { ...common, kind: 'cloud', radius: world.radius[i]!, temperature: m.temperature ?? 0 };
  }
}

export function createWorld(capacity = WORLD_CAPACITY): SimWorld {
  let events: SimEvent[] = [];
  let random: Rng = createRng(0);
  // One object for the world's whole life: systems keep a reference to it across loads.
  const rng: Rng = { next: () => random.next() };

  const world = {
    t: 0,
    count: 0,
    capacity,
    pos: new Float64Array(3 * capacity),
    vel: new Float64Array(3 * capacity),
    mass: new Float64Array(capacity),
    chi: new Float64Array(3 * capacity),
    radius: new Float64Array(capacity),
    tau: new Float64Array(capacity),
    meta: [] as BodyMeta[],
    rng,
    massive: 0,
    probes: 0,
    structure: 0,
    listener: null as WorldListener | null,

    indexOf(id: string): number {
      const meta = world.meta;
      for (let i = 0; i < world.count; i++) if (meta[i]!.id === id) return i;
      return -1;
    },

    addBody(body: Body): number {
      const probe = body.kind === 'probe';
      if (probe ? world.probes >= MAX_PROBES : world.massive >= MAX_MASSIVE_BODIES) return -1;
      if (world.count >= capacity) return -1;
      const i = world.count++;
      writeBody(world, i, body);
      world.meta[i] = metaOf(body);
      if (probe) world.probes++;
      else world.massive++;
      world.structure++;
      world.listener?.added(i);
      return i;
    },

    removeBody(index: number): void {
      if (!(index >= 0 && index < world.count)) return;
      world.listener?.removing(index);
      if (world.meta[index]!.kind === 'probe') world.probes--;
      else world.massive--;
      const last = --world.count;
      if (index !== last) {
        world.pos.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.vel.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.chi.copyWithin(3 * index, 3 * last, 3 * last + 3);
        world.mass[index] = world.mass[last]!;
        world.radius[index] = world.radius[last]!;
        world.tau[index] = world.tau[last]!;
        world.meta[index] = world.meta[last]!;
        world.listener?.moved(index, last);
      }
      world.meta.length = last;
      world.structure++;
    },

    emit(event: SimEvent): void {
      events.push(event);
    },

    clear(t: number, seed: number): void {
      for (let i = world.count - 1; i >= 0; i--) world.listener?.removing(i);
      world.count = 0;
      world.massive = 0;
      world.probes = 0;
      world.meta.length = 0;
      world.t = t;
      world.structure++;
      random = createRng(seed);
    },

    takeEvents(): SimEvent[] {
      const out = events;
      events = [];
      return out;
    },
  };
  return world;
}
