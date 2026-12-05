// The simulation core: the one owner of the live world (plan T08, architecture.md section 4).
// It takes commands, advances the bodies with plan T07's integrator and forces, decides what
// happens when bodies meet, hosts the plug-in systems, and answers with snapshots. It uses no
// worker API, so the same class runs in the worker, on the main thread as a fallback, and in
// Node tests.
//
// The one thing to know before changing anything: everything that changes the world happens
// between integrator steps, never inside one, and after any such change the integrator is told
// to forget what it carried over (`reset`). Inside a step the world's positions are the
// integrator's trial values. The clock is read only between steps and only to keep to the time
// budget: with no clock, or an unlimited budget, the same commands give the same numbers.
import { type Vec3 } from '../../contracts/math';
import { MAX_MASSIVE_BODIES, MAX_PROBES } from '../../contracts/physics';
import { DEFAULT_OBSERVER, DEFAULT_VIEW, emptyScene, validateScene, type Body, type Scene } from '../../contracts/scene';
import {
  BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, OFF_VEL,
  type BodyMeta, type BodyPatch, type EditCommand, type Limiter, type SimCommand, type SimSnapshot, type SimSystemDef,
} from '../../contracts/sim';
import { SIM_TIME_S } from '../../contracts/units';
import { activeMass, createDetectors, createIntegrator, diagnostics, standardForces, type Detectors, type Force, type Integrator } from '../../physics/nbody/index';
import { EXTRA_DISABLED, MERGER_SYSTEM_ID } from './ids';
import { PLUNGE_REACH_M, collide, combineHoles, feed, horizonOf, onGeodesicsOf, plungeRadius, swallow } from './absorb';
import { createSystemRates, type LiveSystem, type SystemRates } from './rates';
import { EXTRA_TRAILS, createTrailRecorder } from './trails';
import { WORLD_CAPACITY, createWorld, metaOf, readBody, writeBody, type SimWorld } from './world';

// Kept importable from here; ids.ts is where anything outside the worker should take them from.
export { EXTRA_DISABLED, MERGER_SYSTEM_ID } from './ids';

/**
 * A body is "leaving" beyond this many times the scene's size (the farthest placed body from the
 * centre of mass when the scene was loaded or last edited), and never closer than
 * `ESCAPE_MIN_M` gravitational radii of everything together.
 */
export const ESCAPE_EXTENTS = 20;
export const ESCAPE_MIN_M = 1e4;

/**
 * After this many steps in a row from which the integrator asked for a next step no longer than
 * a few of the smallest differences the clock can hold, an advance gives up instead of stepping
 * for ever. The integrator's step can shrink without limit when rounding noise in the forces
 * looks to it like error (seen with a close pair far from the origin), and then time crawls by
 * one such difference per step. It is the step the integrator wants that is judged, not the
 * step taken: a step cut short to land on the time asked for is no sign of trouble.
 */
export const FROZEN_STEPS = 64;
/** "A few": this many times the spacing of numbers at the present time, or at the time asked for if that is larger. */
const FROZEN_ULPS = 16;

/** The seed of the world's random sequence, restarted at every load. */
const DEFAULT_SEED = 0x4552474f;

export interface SimCoreOptions {
  /** A clock in milliseconds. Without one the budget of `advance` is ignored and no warp is reported. */
  readonly now?: () => number;
  /** The plug-in systems to host. The worker passes the registry's list; tests pass their own. */
  readonly systems?: readonly SimSystemDef[];
  readonly seed?: number;
}

const NO_DISABLE = (): void => undefined;

/** A batch inside a batch inside a batch: allowed, but not without end (a command can come from anywhere). */
const MAX_BATCH_DEPTH = 8;

type SceneShell = Omit<Scene, 'bodies' | 't'>;

const finite = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const finite3 = (x: unknown): x is Vec3 => Array.isArray(x) && x.length === 3 && x.every(finite);

function sameMeta(a: BodyMeta, b: BodyMeta): boolean {
  const diskSame = a.disk === b.disk
    || (a.disk !== null && b.disk !== null && a.disk.mdot === b.disk.mdot && a.disk.outer === b.disk.outer && a.disk.displayKelvin === b.disk.displayKelvin);
  return a.id === b.id && a.kind === b.kind && a.name === b.name && a.color === b.color && diskSame && a.temperature === b.temperature
    && a.polytrope === b.polytrope && a.type === b.type && a.piloted === b.piloted && a.ghost === b.ghost;
}

/** `body` with the fields of `patch` that apply to its kind. */
function patched(body: Body, patch: BodyPatch): Body {
  const out: Record<string, unknown> = { ...body };
  if (patch.name !== undefined) out.name = patch.name;
  if (patch.mass !== undefined) out.mass = patch.mass;
  if (patch.pos !== undefined) out.pos = patch.pos;
  if (patch.vel !== undefined) out.vel = patch.vel;
  if (body.kind === 'blackhole' && patch.chi !== undefined) out.chi = patch.chi;
  if (body.kind === 'blackhole' && patch.disk !== undefined) out.disk = patch.disk;
  if ('radius' in body && patch.radius !== undefined) out.radius = patch.radius;
  // A star's temperature is its effective temperature; its model and type key are a star's alone
  // (contract change CCR-2) and are ignored on every other kind.
  if (body.kind === 'star' && patch.temperature !== undefined) out.teff = patch.temperature;
  if (body.kind === 'star' && patch.polytrope !== undefined) out.polytrope = patch.polytrope;
  if (body.kind === 'star' && patch.type !== undefined) out.type = patch.type;
  if (body.kind === 'cloud' && patch.temperature !== undefined) out.temperature = patch.temperature;
  if (patch.color === null) delete out.color;
  else if (patch.color !== undefined) out.color = patch.color;
  return out as unknown as Body;
}

/** A body made safe by the scene validator (the only door into the world), or null if it had to be dropped. */
function checkedBody(body: unknown): Body | null {
  return validateScene({ ...emptyScene(), bodies: [body] }).scene.bodies[0] ?? null;
}

/** What is wrong with a patch's numbers, in a sentence, or null. The validator would repair these quietly; an edit should say no instead. */
function patchFault(patch: BodyPatch, kind: Body['kind']): string | null {
  if (typeof patch !== 'object' || patch === null) return 'That change could not be read.';
  if (patch.mass !== undefined && !(finite(patch.mass) && (kind === 'probe' ? patch.mass >= 0 : patch.mass > 0))) return 'A mass must be a positive number.';
  if (patch.pos !== undefined && !finite3(patch.pos)) return 'A position must be three numbers.';
  if (patch.vel !== undefined && !finite3(patch.vel)) return 'A velocity must be three numbers.';
  if (patch.chi !== undefined && !finite3(patch.chi)) return 'A spin must be three numbers.';
  if (patch.radius !== undefined && !(finite(patch.radius) && patch.radius > 0)) return 'A radius must be a positive number.';
  if (patch.temperature !== undefined && !(finite(patch.temperature) && patch.temperature > 0)) return 'A temperature must be a positive number.';
  if (kind === 'star' && patch.polytrope !== undefined && patch.polytrope !== 1.5 && patch.polytrope !== 3) return 'A stellar model must have the index 1.5 or 3.';
  if (kind === 'star' && patch.type !== undefined && !(typeof patch.type === 'string' && patch.type.length <= 80)) return 'A star type must be a short text.';
  return null;
}

export class SimCore {
  /** The live world. Systems and tests may read it; only the core and its systems change it. */
  readonly world: SimWorld = createWorld();

  private readonly now: (() => number) | undefined;
  private readonly defs: readonly SimSystemDef[];
  private readonly seed: number;
  private integrator: Integrator;
  private readonly forces: Force[];
  private readonly detectors: Detectors;
  /** The systems' extra first-order state, laid end to end for the integrator (see `rates.ts`). */
  private rates: SystemRates = createSystemRates([], NO_DISABLE);
  private readonly trails = createTrailRecorder(WORLD_CAPACITY);

  private live: LiveSystem[] = [];
  private disabledIds: string[] = [];
  private anyDied = false;
  /** 1 for a body some system has taken out of the ordinary laws and out of capture and collision. */
  private readonly claimed = new Uint8Array(WORLD_CAPACITY);
  private claimedCount = 0;

  // The state at the start of the step just taken, and a state inside it, from the integrator.
  private readonly startPos = new Float64Array(3 * WORLD_CAPACITY);
  private readonly startVel = new Float64Array(3 * WORLD_CAPACITY);
  private readonly densePos = new Float64Array(3 * WORLD_CAPACITY);
  private readonly denseVel = new Float64Array(3 * WORLD_CAPACITY);
  /** How far each body can have strayed from its end-of-step position during the step. */
  private readonly reach = new Float64Array(WORLD_CAPACITY);
  private readonly solid = new Int32Array(WORLD_CAPACITY);

  // What the integrator cannot see change by itself: masses, spins, who is there.
  private readonly massSeen = new Float64Array(WORLD_CAPACITY);
  private readonly chiSeen = new Float64Array(3 * WORLD_CAPACITY);
  private structureSeen = -1;

  private shell: SceneShell = { v: 1, name: 'Untitled', focus: null, camera: null, view: DEFAULT_VIEW, observer: DEFAULT_OBSERVER };
  /** Bodies that came from a scene or an `addBody` command: these are never removed for leaving. */
  private readonly placed = new Set<string>();
  /** Bodies already reported as leaving. */
  private readonly leaving = new Set<string>();
  private extent = 0;

  private rev = 0;
  private metaSeen: readonly BodyMeta[] = Object.freeze([]);
  private interrupted = false;
  private polluted = false;
  private stallReported = false;
  private frozenSteps = 0;
  private target = 0;
  private stuck = false;
  private resendTrails = false;
  private lastSteps = 0;
  private lastWarp = 0;
  private lastLimiter: Limiter = 'paused';
  private lastAnswer: number | null = null;

  constructor(opts: SimCoreOptions = {}) {
    this.now = opts.now;
    this.seed = opts.seed ?? DEFAULT_SEED;
    this.defs = [...(opts.systems ?? [])].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const world = this.world;
    world.listener = {
      added: (i) => { this.trails.begin(world, i); },
      removing: () => undefined,
      moved: (to, from) => { this.trails.move(to, from); },
    };
    this.forces = [
      // First, so that every hook below reads its system's extra state as it is at this substep.
      { accel: () => this.rates.toSystems() },
      ...standardForces(),
      // A claimed body is moved by the system that claimed it: the ordinary laws give it nothing.
      { accel: (_w, out) => this.clearClaimed(out) },
      { accel: (_w, out) => this.systemsAccel(out) },
    ];
    this.integrator = this.makeIntegrator();
    this.detectors = createDetectors(world);
    this.startSystems();
  }

  /** An integrator carrying the present systems' extra state. Its arrays are sized once, so a new set of systems needs a new one. */
  private makeIntegrator(): Integrator {
    return createIntegrator(this.world, this.forces, { ...(this.now ? { now: this.now } : {}), extra: this.rates.set, onStep: (dt) => this.afterStep(dt) });
  }

  /** Ids of the systems that were disabled after an error, in the order it happened. */
  get disabled(): readonly string[] {
    return this.disabledIds;
  }

  /**
   * Carry out one command. `advance` and `load` answer with a snapshot, `exportScene` with a
   * scene, everything else with nothing. A command that cannot be carried out is refused with a
   * `refused` event in the next snapshot; nothing here throws for bad input.
   */
  handle(cmd: SimCommand): SimSnapshot | Scene | void {
    let answer: SimSnapshot | Scene | undefined;
    switch (cmd.type) {
      case 'advance':
        return this.advance(cmd.until, cmd.budgetMs);
      case 'exportScene':
        return this.exportScene();
      case 'report':
        this.report(cmd.system, cmd.payload);
        this.settleEdit();
        return;
      case 'load':
        this.load(cmd.scene);
        break;
      case 'addBody':
      case 'removeBody':
      case 'editBody':
      case 'batch':
        // Each edit is applied, and told to the systems, by itself; the world settles once.
        this.edit(cmd, 0);
        this.settleEdit();
        return;
      case 'accrete':
        this.accrete(cmd.holeId, cmd.mass, cmd.angMom);
        break;
      case 'setOption':
        this.setOption(cmd.key, cmd.value);
        break;
      case 'thrust':
        // The probe system (plan T19) hears this through `onCommand` below.
        break;
    }
    this.tell(cmd);
    this.settleEdit();
    if (cmd.type === 'load') answer = this.snapshot();
    return answer;
  }

  /** Let every system hear a command that has just been carried out. */
  private tell(cmd: SimCommand): void {
    for (const s of this.live) {
      if (s.dead || !s.system.onCommand) continue;
      try { s.system.onCommand(cmd, this.world); } catch (e) { this.disable(s, e); }
    }
  }

  /**
   * One edit, or a batch of them in order (contract change CCR-7). A batch is not all or
   * nothing: an edit in it that cannot be made is refused by itself, with its own `refused`
   * event, and the rest are made, exactly as if they had been sent one by one. The systems hear
   * each edit of a batch, not the batch. What makes it one step is that the caller settles the
   * world once afterwards: one restart of the integrator, and one new revision in the next
   * snapshot.
   */
  private edit(cmd: EditCommand, depth: number): void {
    switch (cmd.type) {
      case 'addBody':
        this.addBody(cmd.body);
        break;
      case 'removeBody':
        this.removeBody(cmd.id);
        break;
      case 'editBody':
        this.editBody(cmd.id, cmd.patch);
        break;
      case 'batch':
        if (!Array.isArray(cmd.edits)) return this.refuse('That batch of edits could not be read.');
        if (depth >= MAX_BATCH_DEPTH) return this.refuse('Batches of edits were nested too deeply.');
        for (const inner of cmd.edits as readonly unknown[]) {
          if (typeof inner === 'object' && inner !== null) this.edit(inner as EditCommand, depth + 1);
          else this.refuse('An entry of a batch of edits could not be read.');
        }
        return;
      default:
        return this.refuse('A batch holds only edits: adding, removing or changing a body.');
    }
    this.tell(cmd);
  }

  /** The world as it is now. Takes the queued events with it: the next snapshot starts a new list. */
  snapshot(): SimSnapshot {
    const w = this.world;
    const n = w.count;
    const state = new Float64Array(n * BODY_STRIDE);
    let metaChanged = this.metaSeen.length !== n;
    for (let i = 0; i < n; i++) {
      const k = i * BODY_STRIDE;
      state[k + OFF_POS] = w.pos[3 * i]!;
      state[k + OFF_POS + 1] = w.pos[3 * i + 1]!;
      state[k + OFF_POS + 2] = w.pos[3 * i + 2]!;
      state[k + OFF_VEL] = w.vel[3 * i]!;
      state[k + OFF_VEL + 1] = w.vel[3 * i + 1]!;
      state[k + OFF_VEL + 2] = w.vel[3 * i + 2]!;
      state[k + OFF_MASS] = w.mass[i]!;
      state[k + OFF_CHI] = w.chi[3 * i]!;
      state[k + OFF_CHI + 1] = w.chi[3 * i + 1]!;
      state[k + OFF_CHI + 2] = w.chi[3 * i + 2]!;
      state[k + OFF_RADIUS] = w.radius[i]!;
      state[k + OFF_TAU] = w.tau[i]!;
      if (w.meta[i] !== this.metaSeen[i]) metaChanged = true;
    }
    // Systems change a body's meta by replacing the entry, so a new entry is a new revision.
    if (metaChanged) {
      this.metaSeen = Object.freeze(w.meta.slice(0, n));
      this.rev++;
    }
    const extras: Record<string, unknown> = {};
    for (const s of this.live) {
      if (s.dead || !s.system.snapshot) continue;
      try { s.system.snapshot(w, extras); } catch (e) { this.disable(s, e); }
    }
    this.prune();
    if (this.trails.enabled) extras[EXTRA_TRAILS] = this.trails.take(w, this.resendTrails);
    this.resendTrails = false;
    extras[EXTRA_DISABLED] = [...this.disabledIds];
    const d = diagnostics(w);
    return {
      t: w.t,
      rev: this.rev,
      n,
      state,
      meta: this.metaSeen,
      events: w.takeEvents(),
      warpAchieved: this.lastWarp,
      limiter: this.lastLimiter,
      diag: { energy: d.energy, momentum: d.momentum, angMom: d.angMom, steps: this.lastSteps, dt: this.integrator.lastDt },
      extras,
    };
  }

  /** The live world as a scene at the present time, with the settings of the scene last loaded. */
  exportScene(): Scene {
    const w = this.world;
    const bodies: Body[] = [];
    const ids = new Set<string>();
    for (let i = 0; i < w.count; i++) {
      bodies.push(readBody(w, i));
      ids.add(w.meta[i]!.id);
    }
    const { focus, camera } = this.shell;
    return {
      ...this.shell,
      t: w.t,
      bodies,
      focus: focus !== null && ids.has(focus) ? focus : null,
      camera: camera !== null && (camera.target === null || ids.has(camera.target)) ? camera : null,
    };
  }

  // ----- time -----

  private advance(until: number, budgetMs: number): SimSnapshot {
    const w = this.world;
    const now = this.now;
    const t0 = w.t;
    const timed = now !== undefined && budgetMs !== Infinity;
    const budget = finite(budgetMs) && budgetMs > 0 ? budgetMs : 0;
    const began = timed ? now() : 0;
    let steps = 0;
    let limiter: Limiter = 'none';
    if (!(finite(until) && until > t0)) {
      // Nothing was asked for: the world is paused, and still answers so that edits show.
      limiter = 'paused';
    } else if (w.count === 0) {
      w.t = until;
    } else {
      this.target = until;
      for (;;) {
        this.interrupted = false;
        steps += this.integrator.step(until, timed ? budget - (now() - began) : undefined);
        // A step that was given up leaves the systems holding a trial value: give them the true one.
        this.rates.toSystems();
        if (this.integrator.stalled || this.stuck) {
          const why = this.stuck
            ? 'its steps have become too short to move the clock, which happens when two bodies pass very close to each other far from the middle of the scene'
            : 'a force on a body was not a number';
          if (!this.stallReported) w.emit({ type: 'notice', t: w.t, reason: `The simulation cannot get past this moment: ${why}. Moving or removing a body lets it go on.` });
          this.stallReported = true;
          this.stuck = false;
          this.frozenSteps = 0;
          limiter = 'cpu';
          break;
        }
        if (!(w.t < until)) break;
        // The integrator came back early: because the world changed under it, or out of time.
        if (!this.interrupted || (timed && now() - began >= budget)) {
          limiter = 'cpu';
          break;
        }
      }
      this.checkLeaving();
    }
    this.lastSteps = steps;
    this.lastLimiter = limiter;
    this.lastWarp = 0;
    if (now) {
      const end = now();
      const wall = this.lastAnswer !== null ? (end - this.lastAnswer) / 1000 : 0;
      // Simulation seconds per wall second, over the time since the previous answer: at a steady
      // frame rate that is the frame, so a world that keeps up reports the warp it was asked for.
      if (wall > 0 && w.t > t0) this.lastWarp = ((w.t - t0) * SIM_TIME_S) / wall;
      this.lastAnswer = end;
    }
    return this.snapshot();
  }

  /** Between two integrator steps: trails, the systems, then what the bodies did to each other. */
  private afterStep(dt: number): boolean {
    const w = this.world;
    const integ = this.integrator;
    if (integ.nextDt > FROZEN_ULPS * Number.EPSILON * Math.max(Math.abs(w.t), Math.abs(this.target))) this.frozenSteps = 0;
    else if (++this.frozenSteps >= FROZEN_STEPS) {
      this.stuck = true;
      return true;
    }
    integ.denseState(integ.lastT, this.startPos, this.startVel);
    this.trails.record(w, integ, this.startVel);
    // The step is done: give each system its extra state at the step's end before its hooks run.
    this.rates.toSystems();
    // Spins the integrator advanced itself (the spin system's extra state is world.chi, plan T07
    // Rev 6) are not an edit; a change a system's afterStep or a command makes is still seen.
    for (let c = 0; c < 3 * w.count; c++) this.chiSeen[c] = w.chi[c]!;
    const structure = w.structure;
    for (let k = 0; k < this.live.length; k++) {
      const s = this.live[k]!;
      if (s.dead || !s.system.afterStep) continue;
      try { s.system.afterStep(w, dt); } catch (e) { this.disable(s, e); }
    }
    let changed = this.refreshClaims();
    // The systems go first so that one of them can claim a pair before the plain rules take it.
    // If a system added or removed a body, indices no longer match the integrator's step.
    if (this.settle(w.structure === structure, dt)) changed = true;
    if (this.touched()) changed = true;
    if (this.polluted) changed = true;
    this.polluted = false;
    if (!changed) return false;
    integ.reset();
    this.interrupted = true;
    return true;
  }

  // ----- what bodies do to each other -----

  /** Apply captures, hole pairs and collisions until none is left. True when the world changed. */
  private settle(dense: boolean, dt: number): boolean {
    const w = this.world;
    if (dense) {
      // A body moves at most its greatest speed times the step; twice that is a safe bound for
      // "could these two have met inside the step".
      const n = w.count;
      for (let i = 0; i < n; i++) {
        const a = Math.hypot(this.startVel[3 * i]!, this.startVel[3 * i + 1]!, this.startVel[3 * i + 2]!);
        const b = Math.hypot(w.vel[3 * i]!, w.vel[3 * i + 1]!, w.vel[3 * i + 2]!);
        this.reach[i] = 2 * dt * (a > b ? a : b);
      }
    }
    let changed = false;
    for (let guard = 0; guard <= WORLD_CAPACITY; guard++) {
      if (!(this.captureOnce() || this.holePairOnce() || this.collisionOnce(dense && !changed))) break;
      changed = true;
    }
    return changed;
  }

  /**
   * A hole swallows a body (architecture.md section 5.5): a body on the hole's geodesics when it
   * is inside the horizon, a heavier one where its orbit round the hole ends (`plungeRadius`).
   */
  private captureOnce(): boolean {
    const w = this.world;
    const n = w.count;
    for (let j = 0; j < n; j++) {
      const mj = w.mass[j]!;
      if (w.meta[j]!.kind !== 'blackhole' || this.claimed[j] === 1 || !(mj > 0)) continue;
      for (let i = 0; i < n; i++) {
        if (i === j || this.claimed[i] === 1) continue;
        const dx = w.pos[3 * i]! - w.pos[3 * j]!;
        const dy = w.pos[3 * i + 1]! - w.pos[3 * j + 1]!;
        const dz = w.pos[3 * i + 2]! - w.pos[3 * j + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        // Inside the horizon the Kerr-Schild radius is below r+ <= 2M, and the plain distance is
        // then below sqrt(r+^2 + a^2) <= 2M; no plunge radius is beyond 6 total masses. Farther
        // bodies need no closer look.
        const far = PLUNGE_REACH_M * (mj + w.mass[i]!);
        if (!(d2 < far * far)) continue;
        const light = onGeodesicsOf(w, i, j);
        // Another hole is swallowed like a body only when it is light enough to be on this
        // hole's geodesics; a comparable pair is `holePairOnce`'s.
        if (w.meta[i]!.kind === 'blackhole' && !(light && w.mass[i]! < mj)) continue;
        if (light) {
          if (!(this.detectors.horizonDepth(w, w.pos, w.vel, i, j) < 0)) continue;
        } else {
          const plunge = plungeRadius(w, j, i);
          if (!(d2 < plunge * plunge)) continue;
        }
        const bodyId = w.meta[i]!.id;
        const holeId = w.meta[j]!.id;
        const mass = swallow(w, j, i, (reason) => w.emit({ type: 'notice', t: w.t, reason }));
        w.emit({ type: 'capture', t: w.t, bodyId, holeId, mass });
        this.remove(i);
        return true;
      }
    }
    return false;
  }

  /**
   * Two comparable holes that no system has claimed simply combine: where their orbit ends, or,
   * while a merger system is running and should have claimed them long before, only when their
   * horizons touch.
   */
  private holePairOnce(): boolean {
    const w = this.world;
    const n = w.count;
    let modelled = false;
    for (let k = 0; k < this.live.length; k++) if (this.live[k]!.id === MERGER_SYSTEM_ID && !this.live[k]!.dead) modelled = true;
    for (let i = 0; i < n; i++) {
      if (w.meta[i]!.kind !== 'blackhole' || this.claimed[i] === 1) continue;
      for (let j = i + 1; j < n; j++) {
        if (w.meta[j]!.kind !== 'blackhole' || this.claimed[j] === 1) continue;
        const dx = w.pos[3 * i]! - w.pos[3 * j]!;
        const dy = w.pos[3 * i + 1]! - w.pos[3 * j + 1]!;
        const dz = w.pos[3 * i + 2]! - w.pos[3 * j + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        // A horizon radius is at most 2M, a plunge radius at most 6 total masses.
        const far = PLUNGE_REACH_M * (w.mass[i]! + w.mass[j]!);
        if (!(d2 < far * far)) continue;
        const s = w.mass[i]! >= w.mass[j]! ? i : j;
        const b = s === i ? j : i;
        // A hole light enough to be on the other's geodesics is the capture rule's.
        if (onGeodesicsOf(w, b, s)) continue;
        const reach = modelled ? horizonOf(w, i) + horizonOf(w, j) : plungeRadius(w, s, b);
        if (!(d2 < reach * reach)) continue;
        const from = [w.meta[s]!.id, w.meta[b]!.id] as const;
        const info = combineHoles(w, s, b);
        w.emit({ type: 'remnant', t: w.t, id: from[0], from, info });
        this.remove(b);
        return true;
      }
    }
    return false;
  }

  /**
   * Two ordinary bodies that overlap merge; the heavier keeps its identity. With `dense`, a pair
   * that met and parted again inside the step just taken counts too (plan T07's note: light
   * bodies can pass through each other within one step).
   */
  private collisionOnce(dense: boolean): boolean {
    const w = this.world;
    const n = w.count;
    const det = this.detectors;
    let solids = 0;
    for (let i = 0; i < n; i++) {
      if (w.radius[i]! > 0 && w.meta[i]!.kind !== 'blackhole' && this.claimed[i] === 0) this.solid[solids++] = i;
    }
    for (let k = 0; k < solids; k++) {
      const a = this.solid[k]!;
      for (let j = 0; j < n; j++) {
        if (j === a || this.claimed[j] === 1 || w.meta[j]!.kind === 'blackhole') continue;
        // Two bodies that both have a size are looked at once, from the lower index.
        if (j < a && w.radius[j]! > 0) continue;
        const radii = w.radius[a]! + w.radius[j]!;
        const far = radii + (dense ? this.reach[a]! + this.reach[j]! : 0);
        const dx = w.pos[3 * a]! - w.pos[3 * j]!;
        const dy = w.pos[3 * a + 1]! - w.pos[3 * j + 1]!;
        const dz = w.pos[3 * a + 2]! - w.pos[3 * j + 2]!;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (!(d2 < far * far)) continue;
        let hit = d2 < radii * radii;
        if (!hit && dense && det.approachRate(w, this.startPos, this.startVel, a, j) < 0 && det.approachRate(w, w.pos, w.vel, a, j) >= 0) {
          // Closing at the start of the step and parting at its end: the closest approach is inside.
          const t = det.locate(this.integrator, det.approachRate, a, j);
          this.integrator.denseState(t, this.densePos, this.denseVel);
          hit = det.gap(w, this.densePos, this.denseVel, a, j) < 0;
        }
        if (!hit) continue;
        // The heavier survives, by active mass: a probe never survives a body that pulls (plan
        // T07 Rev 5: a probe's mass is only cosmetic).
        const s = activeMass(w, a) >= activeMass(w, j) ? a : j;
        const b = s === a ? j : a;
        const survivorId = w.meta[s]!.id;
        const absorbedId = w.meta[b]!.id;
        collide(w, s, b);
        w.emit({ type: 'collision', t: w.t, survivorId, absorbedId });
        this.remove(b);
        return true;
      }
    }
    return false;
  }

  /** Once per advance: report bodies that are leaving for good, and drop those nobody placed. */
  private checkLeaving(): void {
    const w = this.world;
    let total = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < w.count; i++) {
      const m = activeMass(w, i);
      total += m;
      cx += m * w.pos[3 * i]!;
      cy += m * w.pos[3 * i + 1]!;
      cz += m * w.pos[3 * i + 2]!;
    }
    if (!(total > 0)) return;
    cx /= total;
    cy /= total;
    cz /= total;
    const radius = Math.max(ESCAPE_EXTENTS * this.extent, ESCAPE_MIN_M * total);
    let removed = false;
    // Downwards, because a removal moves the last body into the freed slot.
    for (let i = w.count - 1; i >= 0; i--) {
      const dx = w.pos[3 * i]! - cx;
      const dy = w.pos[3 * i + 1]! - cy;
      const dz = w.pos[3 * i + 2]! - cz;
      if (!(dx * dx + dy * dy + dz * dz > radius * radius) || this.claimed[i] === 1) continue;
      const id = w.meta[i]!.id;
      if (this.leaving.has(id) || !this.detectors.escaping(i, radius)) continue;
      this.leaving.add(id);
      w.emit({ type: 'escape', t: w.t, bodyId: id });
      if (!this.placed.has(id)) {
        this.remove(i);
        removed = true;
      }
    }
    if (removed) this.settleEdit();
  }

  private remove(index: number): void {
    const id = this.world.meta[index]!.id;
    this.placed.delete(id);
    this.leaving.delete(id);
    this.world.removeBody(index);
  }

  // ----- systems -----

  private startSystems(): void {
    this.live = [];
    this.disabledIds = [];
    this.anyDied = false;
    this.claimed.fill(0);
    this.claimedCount = 0;
    for (const def of this.defs) {
      try {
        this.live.push({ id: def.id, system: def.create(this.world), dead: false });
      } catch (e) {
        this.disable({ id: def.id, system: {}, dead: false }, e);
      }
    }
    this.prune();
    this.rates = createSystemRates(this.live, (s, e) => this.disable(s, e));
    this.rates.fromSystems(this.world);
    this.integrator = this.makeIntegrator();
  }

  /** A system that throws is switched off for the rest of this scene; the world goes on without it. */
  private disable(s: LiveSystem, error: unknown): void {
    if (s.dead) return;
    s.dead = true;
    this.anyDied = true;
    this.polluted = true;
    this.disabledIds.push(s.id);
    const reason = error instanceof Error ? error.message : String(error);
    this.world.emit({ type: 'system-disabled', t: this.world.t, system: s.id, reason });
  }

  private prune(): void {
    if (!this.anyDied) return;
    this.anyDied = false;
    this.live = this.live.filter((s) => !s.dead);
  }

  private systemsAccel(out: Float64Array): void {
    for (let k = 0; k < this.live.length; k++) {
      const s = this.live[k]!;
      if (s.dead || !s.system.accel) continue;
      try { s.system.accel(this.world, out); } catch (e) { this.disable(s, e); }
    }
  }

  private clearClaimed(out: Float64Array): void {
    if (this.claimedCount === 0) return;
    const n = this.world.count;
    for (let i = 0; i < n; i++) {
      if (this.claimed[i] === 0) continue;
      out[3 * i] = 0;
      out[3 * i + 1] = 0;
      out[3 * i + 2] = 0;
    }
  }

  /** Ask the systems which bodies they hold. True when the answer changed. */
  private refreshClaims(): boolean {
    const w = this.world;
    const n = w.count;
    let changed = false;
    let count = 0;
    for (let i = 0; i < n; i++) {
      let c = 0;
      for (let k = 0; k < this.live.length && c === 0; k++) {
        const s = this.live[k]!;
        if (s.dead || !s.system.claims) continue;
        try { if (s.system.claims(w, i)) c = 1; } catch (e) { this.disable(s, e); }
      }
      if (this.claimed[i] !== c) changed = true;
      this.claimed[i] = c;
      count += c;
    }
    this.claimedCount = count;
    return changed;
  }

  /** True when a mass, a spin or the list of bodies is not what it was at the last look. */
  private touched(): boolean {
    const w = this.world;
    const n = w.count;
    let changed = w.structure !== this.structureSeen;
    this.structureSeen = w.structure;
    // A system may have changed its extra state, or how much of it is live: take it as it is now.
    if (this.rates.fromSystems(w)) changed = true;
    for (let i = 0; i < n; i++) {
      if (w.mass[i] !== this.massSeen[i]) { changed = true; this.massSeen[i] = w.mass[i]!; }
      for (let c = 3 * i; c < 3 * i + 3; c++) {
        if (w.chi[c] !== this.chiSeen[c]) { changed = true; this.chiSeen[c] = w.chi[c]!; }
      }
    }
    return changed;
  }

  /** After anything outside a step may have changed the world: start the integrator afresh. */
  private settleEdit(): void {
    this.prune();
    this.refreshClaims();
    this.touched();
    this.polluted = false;
    this.stallReported = false;
    this.stuck = false;
    this.frozenSteps = 0;
    this.integrator.reset();
  }

  // ----- commands -----

  private refuse(reason: string): void {
    this.world.emit({ type: 'refused', t: this.world.t, reason });
  }

  private load(input: Scene): void {
    const { scene, usable } = validateScene(input);
    if (!usable) {
      this.refuse('That was not a scene, so nothing was loaded.');
      return;
    }
    const w = this.world;
    this.trails.clear();
    w.clear(scene.t, this.seed);
    this.placed.clear();
    this.leaving.clear();
    for (const body of scene.bodies) {
      if (w.addBody(body) >= 0) this.placed.add(body.id);
    }
    this.shell = { v: 1, name: scene.name, focus: scene.focus, camera: scene.camera, view: scene.view, observer: scene.observer };
    this.extent = 0;
    this.measureExtent();
    this.lastSteps = 0;
    this.lastWarp = 0;
    this.lastLimiter = 'paused';
    this.lastAnswer = this.now ? this.now() : null;
    this.startSystems();
  }

  private addBody(input: Body): void {
    const w = this.world;
    let body = checkedBody(input);
    if (!body) return this.refuse('That body had no usable mass or position, so it was not added.');
    if (w.indexOf(body.id) >= 0) return this.refuse(`There is already a body with the id "${body.id}".`);
    if (body.kind === 'probe' && w.probes >= MAX_PROBES) return this.refuse(`A scene holds at most ${MAX_PROBES} probes.`);
    if (body.kind !== 'probe' && w.massive >= MAX_MASSIVE_BODIES) return this.refuse(`A scene holds at most ${MAX_MASSIVE_BODIES} bodies with mass.`);
    // Only one probe is flown.
    if (body.kind === 'probe' && body.piloted && w.meta.some((m) => m.piloted)) body = { ...body, piloted: false };
    if (w.addBody(body) < 0) return this.refuse('There is no room for another body.');
    this.placed.add(body.id);
    this.measureExtent();
  }

  private removeBody(id: string): void {
    const i = typeof id === 'string' ? this.world.indexOf(id) : -1;
    if (i < 0) return this.refuse(`There is no body with the id "${String(id)}".`);
    this.remove(i);
  }

  private editBody(id: string, patch: BodyPatch): void {
    const w = this.world;
    const i = typeof id === 'string' ? w.indexOf(id) : -1;
    if (i < 0) return this.refuse(`There is no body with the id "${String(id)}".`);
    const before = readBody(w, i);
    const fault = patchFault(patch, before.kind);
    if (fault) return this.refuse(fault);
    const after = checkedBody(patched(before, patch));
    if (!after || after.id !== before.id) return this.refuse('That change would leave the body unusable, so it was not made.');
    writeBody(w, i, after);
    const old = w.meta[i]!;
    const meta = { ...metaOf(after), ghost: old.ghost };
    if (!sameMeta(old, meta)) w.meta[i] = meta;
    if (patch.pos !== undefined || patch.vel !== undefined) {
      // The body was picked up and put down: its old path does not lead here.
      this.trails.begin(w, i);
      this.leaving.delete(id);
    }
    this.measureExtent();
  }

  private accrete(holeId: string, mass: number, angMom: Vec3): void {
    const w = this.world;
    const i = typeof holeId === 'string' ? w.indexOf(holeId) : -1;
    if (i < 0 || w.meta[i]!.kind !== 'blackhole') return this.refuse(`There is no black hole with the id "${String(holeId)}".`);
    if (!finite(mass) || !finite3(angMom)) return this.refuse('What a hole is fed must be a mass and three numbers of angular momentum.');
    // Gas from a spinning hole's ergosphere brings negative energy (plan T22 Rev 5), as a point body
    // can (absorb.ts, swallow): taken with its sign, but never more than the whole hole.
    if (!(w.mass[i]! + mass > 0)) return this.refuse('That would take more energy out of the hole than its whole mass, so it was not done.');
    feed(w, i, mass, angMom);
  }

  private report(system: string, payload: unknown): void {
    for (const s of this.live) {
      if (s.id !== system || s.dead || !s.system.onReport) continue;
      try { s.system.onReport(payload, this.world); } catch (e) { this.disable(s, e); }
    }
  }

  /** The core's own options: `trails` true or false switches recording, 'resend' ships every point held once more. */
  private setOption(key: string, value: unknown): void {
    if (key !== 'trails') return;
    if (value === 'resend') this.resendTrails = true;
    else if (typeof value === 'boolean') {
      if (value && !this.trails.enabled) {
        this.trails.clear();
        for (let i = 0; i < this.world.count; i++) this.trails.begin(this.world, i);
      }
      this.trails.enabled = value;
    }
  }

  /** The scene's size: the farthest placed body from the centre of mass. It only grows between loads. */
  private measureExtent(): void {
    const w = this.world;
    let total = 0;
    let cx = 0;
    let cy = 0;
    let cz = 0;
    for (let i = 0; i < w.count; i++) {
      const m = activeMass(w, i);
      total += m;
      cx += m * w.pos[3 * i]!;
      cy += m * w.pos[3 * i + 1]!;
      cz += m * w.pos[3 * i + 2]!;
    }
    if (!(total > 0)) return;
    for (let i = 0; i < w.count; i++) {
      if (!this.placed.has(w.meta[i]!.id)) continue;
      const d = Math.hypot(w.pos[3 * i]! - cx / total, w.pos[3 * i + 1]! - cy / total, w.pos[3 * i + 2]! - cz / total);
      if (d > this.extent) this.extent = d;
    }
  }
}
