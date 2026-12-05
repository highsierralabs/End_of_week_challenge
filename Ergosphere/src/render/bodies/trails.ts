// The history of where each body has been, thinned so that a trail costs a few hundred points
// however long it runs (plan T16), and the reader for the points the simulation worker ships.
// Pure, Float64, absolute scene coordinates: the layer subtracts the camera when it draws.
//
// The one thing to know before changing anything: thinning must never move the drawn line by
// more than the tolerance it was given. A point is dropped only after every sample since the
// last kept point has been checked against the straight line that replaces it (an "opening
// window"); checking just the newest sample lets a slow curve drift away one sliver at a time.
// A trail is restarted, not joined, when a body jumps faster than light: that is an edit.

/** Numbers per stored point: x, y, z and the simulation time it was at. */
export const TRAIL_STRIDE = 4;
/** Samples held back between the last kept point and the newest; a full window forces a point to be kept. */
export const TRAIL_WINDOW = 48;

/** One body's trail. Read `count`, `x(i)`... oldest first; the last point is the newest sample. */
export class Trail {
  /** Kept points, a ring: `TRAIL_STRIDE` numbers each. */
  private readonly kept: Float64Array;
  private start = 0;
  private keptCount = 0;
  /** Samples since the last kept point, oldest first. The last one is the trail's tip. */
  private readonly window = new Float64Array(TRAIL_WINDOW * TRAIL_STRIDE);
  private windowCount = 0;

  constructor(readonly capacity: number) {
    this.kept = new Float64Array(Math.max(2, capacity) * TRAIL_STRIDE);
  }

  /** Points to draw: the kept ones and, when there is one, the newest sample. */
  get count(): number {
    return this.keptCount + (this.windowCount > 0 ? 1 : 0);
  }

  /** Offset of point `i` (0 is the oldest) in the array `source(i)` returns. */
  private at(i: number): number {
    if (i < this.keptCount) return ((this.start + i) % (this.kept.length / TRAIL_STRIDE)) * TRAIL_STRIDE;
    return (this.windowCount - 1) * TRAIL_STRIDE;
  }

  private source(i: number): Float64Array {
    return i < this.keptCount ? this.kept : this.window;
  }

  x(i: number): number {
    return this.source(i)[this.at(i)]!;
  }
  y(i: number): number {
    return this.source(i)[this.at(i) + 1]!;
  }
  z(i: number): number {
    return this.source(i)[this.at(i) + 2]!;
  }
  t(i: number): number {
    return this.source(i)[this.at(i) + 3]!;
  }

  clear(): void {
    this.start = 0;
    this.keptCount = 0;
    this.windowCount = 0;
  }

  private keep(x: number, y: number, z: number, t: number): void {
    const cap = this.kept.length / TRAIL_STRIDE;
    let slot: number;
    if (this.keptCount < cap) {
      slot = (this.start + this.keptCount) % cap;
      this.keptCount++;
    } else {
      // Full: the oldest point makes room.
      slot = this.start;
      this.start = (this.start + 1) % cap;
    }
    const k = slot * TRAIL_STRIDE;
    this.kept[k] = x;
    this.kept[k + 1] = y;
    this.kept[k + 2] = z;
    this.kept[k + 3] = t;
  }

  /**
   * Add a sample at simulation time `t`. `tolerance` is how far, in sim lengths, the drawn line
   * may stray from the samples (half a pixel at the body's distance, say). A sample that is not
   * later than the newest, or that is not finite, is ignored; time running backwards by more
   * than that, or a jump faster than light, starts the trail again.
   */
  add(x: number, y: number, z: number, t: number, tolerance: number): void {
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(t)) return;
    const tol = tolerance > 0 ? tolerance : 0;
    const n = this.count;
    if (n > 0) {
      const lx = this.x(n - 1);
      const ly = this.y(n - 1);
      const lz = this.z(n - 1);
      const lt = this.t(n - 1);
      if (t < lt) this.clear();
      else {
        const step = Math.hypot(x - lx, y - ly, z - lz);
        if (step === 0) return;
        // Velocities are in units of c: nothing travels more than (t - lt) in that time. The
        // slack is the rounding of a difference of positions this far from the scene's origin.
        // Rev 5 (2026-12-05): plus the tolerance. The worker's recorded point and the
        // snapshot's position of the same instant were seen to differ by about 1e-4 to 5e-3
        // sim lengths in GW150914; read as a jump faster than light, that restarted every trail
        // at every frame, and where frames are slow (Firefox) no trail grew longer than a few
        // segments. A step no one can see is not an edit; an edit made while time stands still
        // moves a body much farther than that and still restarts its trail.
        const slack = 1e-9 + 1e-12 * (Math.abs(x) + Math.abs(y) + Math.abs(z)) + tol;
        if (step > (t - lt) * 1.0001 + slack) this.clear();
        else if (t === lt) return;
      }
    }
    if (this.keptCount === 0) {
      this.keep(x, y, z, t);
      return;
    }
    if (this.windowCount > 0) {
      // The line from the last kept point to the new sample would replace every sample in the
      // window. If one of them is farther from it than the tolerance, keep the newest of them.
      const a = this.at(this.keptCount - 1);
      const ax = this.kept[a]!;
      const ay = this.kept[a + 1]!;
      const az = this.kept[a + 2]!;
      const bx = x - ax;
      const by = y - ay;
      const bz = z - az;
      const bb = bx * bx + by * by + bz * bz;
      let split = this.windowCount >= TRAIL_WINDOW;
      for (let i = 0; i < this.windowCount && !split; i++) {
        const k = i * TRAIL_STRIDE;
        const px = this.window[k]! - ax;
        const py = this.window[k + 1]! - ay;
        const pz = this.window[k + 2]! - az;
        const s = bb > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / bb)) : 0;
        if (Math.hypot(px - s * bx, py - s * by, pz - s * bz) > tol) split = true;
      }
      if (split) {
        const k = (this.windowCount - 1) * TRAIL_STRIDE;
        this.keep(this.window[k]!, this.window[k + 1]!, this.window[k + 2]!, this.window[k + 3]!);
        this.windowCount = 0;
      }
    }
    const k = this.windowCount * TRAIL_STRIDE;
    this.window[k] = x;
    this.window[k + 1] = y;
    this.window[k + 2] = z;
    this.window[k + 3] = t;
    this.windowCount++;
  }
}

/** Every body's trail, by id. */
export class TrailStore {
  private readonly trails = new Map<string, Trail>();
  private lastTime = -Infinity;
  private epoch: number | null = null;

  constructor(
    /** Points kept per massive body, and per probe. */
    readonly capacity = 256,
    readonly probeCapacity = 96,
  ) {}

  get size(): number {
    return this.trails.size;
  }

  get(id: string): Trail | undefined {
    return this.trails.get(id);
  }

  /** The trail of body `id`, made on first use. */
  open(id: string, probe = false): Trail {
    let trail = this.trails.get(id);
    if (!trail) {
      trail = new Trail(probe ? this.probeCapacity : this.capacity);
      this.trails.set(id, trail);
    }
    return trail;
  }

  /**
   * Obey a payload's marks before its points are added: a new epoch empties every trail, and a
   * body named in `restart` loses its own.
   */
  mark(payload: TrailsPayload): void {
    if (payload.epoch !== null && payload.epoch !== this.epoch) {
      if (this.epoch !== null) this.trails.clear();
      this.epoch = payload.epoch;
    }
    for (let i = 0; i < payload.restart.length; i++) this.trails.get(payload.restart[i]!)?.clear();
  }

  /** Tell the store what time it is. Time running backwards (a scene was loaded) empties every trail. */
  setTime(t: number): void {
    if (t < this.lastTime) this.clear();
    this.lastTime = t;
  }

  /** Forget the trails of bodies for which `alive` is false. */
  prune(alive: (id: string) => boolean): void {
    for (const id of this.trails.keys()) if (!alive(id)) this.trails.delete(id);
  }

  clear(): void {
    this.trails.clear();
    this.lastTime = -Infinity;
    this.epoch = null;
  }

  forEach(fn: (trail: Trail, id: string) => void): void {
    this.trails.forEach(fn);
  }
}

/**
 * New trail points from the simulation worker, as this layer reads `snapshot.extras.trails`.
 * It is the shape plan T08's recorder ships (`TrailsExtra` in src/sim/core/trails.ts), read
 * structurally so that the renderer does not import the simulation.
 */
export interface TrailsPayload {
  /** Changes when a scene is loaded: every trail from before is thrown away. */
  readonly epoch: number | null;
  /** Bodies whose trail starts afresh with this payload. */
  readonly restart: readonly string[];
  /** Ids of the bodies that have new points, one entry per run. */
  readonly ids: readonly string[];
  /** How many points each run has. */
  readonly counts: ArrayLike<number>;
  /** x, y, z, t per point: scene coordinates and simulation time, runs in the order of `ids`, oldest first. */
  readonly points: Float64Array;
}

const NO_IDS: readonly string[] = [];

/** The payload if `value` is one and its lengths agree, else null. Never throws: the worker is another plan's code. */
export function readTrailsPayload(value: unknown): TrailsPayload | null {
  if (typeof value !== 'object' || value === null) return null;
  const v = value as { epoch?: unknown; restart?: unknown; ids?: unknown; counts?: unknown; points?: unknown };
  if (!Array.isArray(v.ids) || !(v.points instanceof Float64Array)) return null;
  const counts = v.counts as ArrayLike<number> | undefined;
  if (typeof counts !== 'object' || counts === null || typeof counts.length !== 'number' || counts.length !== v.ids.length) return null;
  let total = 0;
  for (let i = 0; i < v.ids.length; i++) {
    const c = counts[i];
    if (typeof v.ids[i] !== 'string' || typeof c !== 'number' || !Number.isInteger(c) || c < 0) return null;
    total += c;
  }
  if (total * TRAIL_STRIDE !== v.points.length) return null;
  const restart = Array.isArray(v.restart) && v.restart.every((id) => typeof id === 'string') ? (v.restart as string[]) : NO_IDS;
  return { epoch: typeof v.epoch === 'number' ? v.epoch : null, restart, ids: v.ids as string[], counts, points: v.points };
}

/**
 * The greatest distance from any of `samples` (x, y, z, ... with the given stride) to the
 * polyline a trail draws. For tests and for the dev page's check of the tolerance.
 */
export function trailDeviation(trail: Trail, samples: ArrayLike<number>, stride: number): number {
  const n = trail.count;
  let worst = 0;
  for (let s = 0; s + 2 < samples.length; s += stride) {
    const px = samples[s]!;
    const py = samples[s + 1]!;
    const pz = samples[s + 2]!;
    let best = Infinity;
    for (let i = 0; i + 1 < n; i++) {
      const ax = trail.x(i);
      const ay = trail.y(i);
      const az = trail.z(i);
      const bx = trail.x(i + 1) - ax;
      const by = trail.y(i + 1) - ay;
      const bz = trail.z(i + 1) - az;
      const bb = bx * bx + by * by + bz * bz;
      const u = bb > 0 ? Math.min(1, Math.max(0, ((px - ax) * bx + (py - ay) * by + (pz - az) * bz) / bb)) : 0;
      const dist = Math.hypot(px - ax - u * bx, py - ay - u * by, pz - az - u * bz);
      if (dist < best) best = dist;
    }
    if (n === 1) best = Math.hypot(px - trail.x(0), py - trail.y(0), pz - trail.z(0));
    if (best > worst && best !== Infinity) worst = best;
  }
  return worst;
}
