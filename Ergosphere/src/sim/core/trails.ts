// Trails: a thinned history of where each body has been (plan T08). The worker half records
// points as the integrator steps and ships the new ones with each snapshot under
// `extras.trails`; the main-thread half (`createTrailStore`) puts them back together for the
// layer that draws them (plan T16).
//
// The one thing to know before changing anything: a point is kept when the body's direction of
// travel has turned by `TRAIL_ANGLE` since the last point kept, not after a fixed time or
// distance. A straight path costs one point and a tight orbit about 144 per turn, whatever the
// time warp. The integrator's steps are often longer than that turn, so points inside a step are
// read from the step's own polynomial (`denseState`), which costs no force evaluation.
// Positions are absolute Float64 scene coordinates: subtract the frame origin before drawing.
import { type SimSnapshot, type World } from '../../contracts/sim';
// `import type`: the main thread imports this file for the trail store, and must not get the
// integrator with it (see shell.ts).
import type { Integrator } from '../../physics/nbody/index';

/** The key of the trail payload in `SimSnapshot.extras`. */
export const EXTRA_TRAILS = 'trails';
/** Points kept per body, in the worker and in the store. */
export const TRAIL_POINTS = 256;
/** Numbers per point: x, y, z and the simulation time. */
export const TRAIL_STRIDE = 4;
/** A point is kept when the direction of travel has turned this far, in radians (2.5 degrees). */
export const TRAIL_ANGLE = (2.5 * Math.PI) / 180;
/**
 * A step is read at intervals of half the angle, so kept points are between one and one and a
 * half angles apart; at most this many readings are taken from one integrator step.
 */
export const TRAIL_SUBSAMPLES = 48;

/** What `extras.trails` holds: the points added since the previous snapshot. */
export interface TrailsExtra {
  /** Changes when a scene is loaded: every trail from before is to be thrown away. */
  readonly epoch: number;
  /** Bodies whose trail starts afresh with this payload (a new body, or one an edit moved). */
  readonly restart: readonly string[];
  /** `ids[k]` has `counts[k]` new points, oldest first, laid end to end in `points`. */
  readonly ids: readonly string[];
  readonly counts: readonly number[];
  /** `TRAIL_STRIDE` numbers per point: absolute scene position and simulation time. */
  readonly points: Float64Array;
}

/** The worker half: index-aligned with the world, told when slots change hands. */
export interface TrailRecorder {
  enabled: boolean;
  /** Forget everything: a scene was loaded. */
  clear(): void;
  /** Start (or restart) the trail of body `i` at its present position. */
  begin(world: World, i: number): void;
  /** The body in slot `from` moved to slot `to`. */
  move(to: number, from: number): void;
  /**
   * Add the points of the step the integrator just took. `startVel` holds every body's velocity
   * at the start of that step. Allocates nothing.
   */
  record(world: World, integrator: Integrator, startVel: Float64Array): void;
  /** The points not yet shipped, and mark them shipped. `all` ships every point held instead. */
  take(world: World, all?: boolean): TrailsExtra;
}

export function createTrailRecorder(capacity: number): TrailRecorder {
  const ring = new Float64Array(capacity * TRAIL_POINTS * TRAIL_STRIDE);
  /** Per body: points held, the slot the next point goes to, points not yet shipped. */
  const held = new Int32Array(capacity);
  const next = new Int32Array(capacity);
  const fresh = new Int32Array(capacity);
  const restart = new Uint8Array(capacity);
  /** The velocity at the last point kept: the direction the turn is measured from. */
  const dir = new Float64Array(3 * capacity);
  const wanted = new Uint8Array(capacity);
  const densePos = new Float64Array(3 * capacity);
  const denseVel = new Float64Array(3 * capacity);
  const cosAngle = Math.cos(TRAIL_ANGLE);
  let epoch = 0;

  function push(i: number, pos: Float64Array, t: number): void {
    const o = (i * TRAIL_POINTS + next[i]!) * TRAIL_STRIDE;
    ring[o] = pos[3 * i]!;
    ring[o + 1] = pos[3 * i + 1]!;
    ring[o + 2] = pos[3 * i + 2]!;
    ring[o + 3] = t;
    next[i] = (next[i]! + 1) % TRAIL_POINTS;
    if (held[i]! < TRAIL_POINTS) held[i]!++;
    if (fresh[i]! < TRAIL_POINTS) fresh[i]!++;
  }

  /** True when `vel` of body `i` points more than the angle away from the direction last kept. */
  function turned(i: number, vel: Float64Array): boolean {
    const ax = dir[3 * i]!;
    const ay = dir[3 * i + 1]!;
    const az = dir[3 * i + 2]!;
    const bx = vel[3 * i]!;
    const by = vel[3 * i + 1]!;
    const bz = vel[3 * i + 2]!;
    const a2 = ax * ax + ay * ay + az * az;
    const b2 = bx * bx + by * by + bz * bz;
    // A body at rest has no direction; one that has just started moving takes its first.
    if (!(b2 > 0)) return false;
    if (!(a2 > 0)) {
      dir[3 * i] = bx;
      dir[3 * i + 1] = by;
      dir[3 * i + 2] = bz;
      return false;
    }
    return ax * bx + ay * by + az * bz < cosAngle * Math.sqrt(a2 * b2);
  }

  const recorder: TrailRecorder = {
    enabled: true,

    clear(): void {
      held.fill(0);
      next.fill(0);
      fresh.fill(0);
      restart.fill(0);
      dir.fill(0);
      epoch++;
    },

    begin(world: World, i: number): void {
      held[i] = 0;
      next[i] = 0;
      fresh[i] = 0;
      restart[i] = 1;
      dir[3 * i] = world.vel[3 * i]!;
      dir[3 * i + 1] = world.vel[3 * i + 1]!;
      dir[3 * i + 2] = world.vel[3 * i + 2]!;
      push(i, world.pos, world.t);
    },

    move(to: number, from: number): void {
      ring.copyWithin(to * TRAIL_POINTS * TRAIL_STRIDE, from * TRAIL_POINTS * TRAIL_STRIDE, (from + 1) * TRAIL_POINTS * TRAIL_STRIDE);
      dir.copyWithin(3 * to, 3 * from, 3 * from + 3);
      held[to] = held[from]!;
      next[to] = next[from]!;
      fresh[to] = fresh[from]!;
      restart[to] = restart[from]!;
    },

    record(world: World, integrator: Integrator, startVel: Float64Array): void {
      if (!recorder.enabled) return;
      const n = world.count;
      const vel = world.vel;
      // How finely this step has to be read: the largest turn any body made inside it.
      let parts = 0;
      for (let i = 0; i < n; i++) {
        wanted[i] = 0;
        if (!turned(i, vel)) continue;
        wanted[i] = 1;
        const ax = startVel[3 * i]!;
        const ay = startVel[3 * i + 1]!;
        const az = startVel[3 * i + 2]!;
        const bx = vel[3 * i]!;
        const by = vel[3 * i + 1]!;
        const bz = vel[3 * i + 2]!;
        const norms = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz));
        const c = norms > 0 ? (ax * bx + ay * by + az * bz) / norms : 1;
        const need = Math.ceil((2 * Math.acos(c > 1 ? 1 : c < -1 ? -1 : c)) / TRAIL_ANGLE);
        if (need > parts) parts = need;
        if (parts < 1) parts = 1;
      }
      if (parts === 0) return;
      if (parts > TRAIL_SUBSAMPLES) parts = TRAIL_SUBSAMPLES;
      const t0 = integrator.lastT;
      const dt = integrator.lastDt;
      for (let s = 1; s <= parts; s++) {
        const last = s === parts;
        const t = last ? world.t : t0 + (s / parts) * dt;
        if (!last) integrator.denseState(t, densePos, denseVel);
        const p = last ? world.pos : densePos;
        const v = last ? vel : denseVel;
        for (let i = 0; i < n; i++) {
          if (wanted[i] === 0 || !turned(i, v)) continue;
          push(i, p, t);
          dir[3 * i] = v[3 * i]!;
          dir[3 * i + 1] = v[3 * i + 1]!;
          dir[3 * i + 2] = v[3 * i + 2]!;
        }
      }
    },

    take(world: World, all = false): TrailsExtra {
      const n = world.count;
      const ids: string[] = [];
      const counts: number[] = [];
      const restarted: string[] = [];
      let total = 0;
      for (let i = 0; i < n; i++) {
        if (all) { fresh[i] = held[i]!; restart[i] = 1; }
        total += fresh[i]!;
      }
      const points = new Float64Array(total * TRAIL_STRIDE);
      let o = 0;
      for (let i = 0; i < n; i++) {
        const id = world.meta[i]!.id;
        if (restart[i] === 1) restarted.push(id);
        restart[i] = 0;
        const count = fresh[i]!;
        if (count === 0) continue;
        ids.push(id);
        counts.push(count);
        const base = i * TRAIL_POINTS;
        for (let k = count; k > 0; k--) {
          const slot = (next[i]! - k + TRAIL_POINTS) % TRAIL_POINTS;
          const from = (base + slot) * TRAIL_STRIDE;
          points[o++] = ring[from]!;
          points[o++] = ring[from + 1]!;
          points[o++] = ring[from + 2]!;
          points[o++] = ring[from + 3]!;
        }
        fresh[i] = 0;
      }
      return { epoch, restart: restarted, ids, counts, points };
    },
  };
  return recorder;
}

/** One body's trail on the main thread: a ring of points, oldest at `start`. */
export interface Trail {
  /** `TRAIL_POINTS * TRAIL_STRIDE` numbers; point `k` (0 is the oldest) starts at `((start + k) % TRAIL_POINTS) * TRAIL_STRIDE`. */
  readonly points: Float64Array;
  readonly start: number;
  readonly count: number;
}

/** The main-thread half: the trails put back together from the payloads of successive snapshots. */
export interface TrailStore {
  /** Take in the trail payload of a snapshot, if it has one. Give it every snapshot, in order. */
  apply(snapshot: SimSnapshot): void;
  /** The trail of the body with this id, or undefined when it has none. */
  get(id: string): Trail | undefined;
  /** Ids that have a trail. */
  ids(): string[];
  /** Bumped whenever any trail changed: redraw or re-upload only then. */
  readonly version: number;
}

interface MutableTrail {
  points: Float64Array;
  start: number;
  count: number;
}

function isTrailsExtra(x: unknown): x is TrailsExtra {
  if (typeof x !== 'object' || x === null) return false;
  const e = x as Partial<TrailsExtra>;
  return typeof e.epoch === 'number' && Array.isArray(e.ids) && Array.isArray(e.counts) && Array.isArray(e.restart) && e.points instanceof Float64Array;
}

export function createTrailStore(): TrailStore {
  const trails = new Map<string, MutableTrail>();
  let epoch = -1;
  let rev = -1;
  const store = {
    version: 0,

    apply(snapshot: SimSnapshot): void {
      const extra = snapshot.extras[EXTRA_TRAILS];
      if (!isTrailsExtra(extra)) return;
      if (extra.epoch !== epoch) {
        epoch = extra.epoch;
        if (trails.size > 0) store.version++;
        trails.clear();
      }
      for (const id of extra.restart) if (trails.delete(id)) store.version++;
      let o = 0;
      extra.ids.forEach((id, k) => {
        const count = extra.counts[k] ?? 0;
        let trail = trails.get(id);
        if (!trail) {
          trail = { points: new Float64Array(TRAIL_POINTS * TRAIL_STRIDE), start: 0, count: 0 };
          trails.set(id, trail);
        }
        for (let c = 0; c < count && o + TRAIL_STRIDE <= extra.points.length; c++, o += TRAIL_STRIDE) {
          const slot = (trail.start + trail.count) % TRAIL_POINTS;
          trail.points.set(extra.points.subarray(o, o + TRAIL_STRIDE), slot * TRAIL_STRIDE);
          if (trail.count < TRAIL_POINTS) trail.count++;
          else trail.start = (trail.start + 1) % TRAIL_POINTS;
        }
        if (count > 0) store.version++;
      });
      // A body that left the world takes its trail with it.
      if (snapshot.rev !== rev) {
        rev = snapshot.rev;
        const alive = new Set(snapshot.meta.map((m) => m.id));
        for (const id of [...trails.keys()]) if (!alive.has(id) && trails.delete(id)) store.version++;
      }
    },

    get(id: string): Trail | undefined {
      return trails.get(id);
    },

    ids(): string[] {
      return [...trails.keys()];
    },
  };
  return store;
}
