// A stand-in for the simulation client: a tiny world that holds one scene, applies the edit
// commands to it, and answers `exportScene` the way a worker does.
//
// The one thing to know before changing anything: the export is taken when it is asked for and
// delivered later, exactly as a worker handles its messages in order and answers afterwards.
// The undo tests depend on that, and `hold` lets a test keep the answers back to see what the
// store does while it waits.
import { signal } from '@preact/signals';
import { emptyScene, type Body, type Scene } from '../../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_TAU, OFF_VEL, type BodyMeta, type BodyPatch, type EditCommand, type SimCommand, type SimEvent, type SimSnapshot } from '../../src/contracts/sim';
import { type StorageLike } from '../../src/state/persist';
import { type SimClientLike } from '../../src/state/types';

function patched(body: Body, patch: BodyPatch): Body {
  const out: Record<string, unknown> = { ...body };
  if (patch.name !== undefined) out.name = patch.name;
  if (patch.mass !== undefined) out.mass = patch.mass;
  if (patch.pos !== undefined) out.pos = patch.pos;
  if (patch.vel !== undefined) out.vel = patch.vel;
  if (body.kind === 'blackhole' && patch.chi !== undefined) out.chi = patch.chi;
  if (body.kind === 'blackhole' && patch.disk !== undefined) out.disk = patch.disk;
  if ('radius' in body && patch.radius !== undefined) out.radius = patch.radius;
  if (body.kind === 'star' && patch.temperature !== undefined) out.teff = patch.temperature;
  if (body.kind === 'cloud' && patch.temperature !== undefined) out.temperature = patch.temperature;
  if (patch.color === null) delete out.color;
  else if (patch.color !== undefined) out.color = patch.color;
  return out as unknown as Body;
}

/** The scene after one edit command; a batch is its edits in order. */
function edited(scene: Scene, command: EditCommand): Scene {
  if (command.type === 'addBody') return { ...scene, bodies: [...scene.bodies, command.body] };
  if (command.type === 'removeBody') return { ...scene, bodies: scene.bodies.filter((b) => b.id !== command.id) };
  if (command.type === 'editBody') return { ...scene, bodies: scene.bodies.map((b) => (b.id === command.id ? patched(b, command.patch) : b)) };
  return command.edits.reduce(edited, scene);
}

/** True when the command adds or removes a body, which is what bumps a snapshot's revision. */
function changesBodies(command: EditCommand): boolean {
  return command.type === 'batch' ? command.edits.some(changesBodies) : command.type !== 'editBody';
}

export function snapshotOf(scene: Scene, rev: number, extra: Partial<SimSnapshot> = {}): SimSnapshot {
  const state = new Float64Array(scene.bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = scene.bodies.map((b, i) => {
    const k = i * BODY_STRIDE;
    state.set(b.pos, k + OFF_POS);
    state.set(b.vel, k + OFF_VEL);
    state[k + OFF_MASS] = b.mass;
    if (b.kind === 'blackhole') state.set(b.chi, k + OFF_CHI);
    if ('radius' in b) state[k + OFF_RADIUS] = b.radius;
    if (b.kind === 'probe') state[k + OFF_TAU] = b.tau;
    return {
      id: b.id, kind: b.kind, name: b.name, color: b.color ?? null,
      disk: b.kind === 'blackhole' ? b.disk : null,
      temperature: b.kind === 'star' ? b.teff : b.kind === 'cloud' ? b.temperature : null,
      polytrope: b.kind === 'star' ? b.polytrope : null,
      type: b.kind === 'star' ? b.type ?? null : null,
      piloted: b.kind === 'probe' && b.piloted,
      ghost: false,
    };
  });
  return {
    t: scene.t, rev, n: scene.bodies.length, state, meta, events: [], warpAchieved: 0, limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {},
    ...extra,
  };
}

export class FakeClient implements SimClientLike {
  readonly snapshot = signal<SimSnapshot | null>(null);
  /** Every command sent, in order. */
  readonly sent: SimCommand[] = [];
  scene: Scene = emptyScene();
  rev = 0;
  /** While true, exports are answered only by `release`. */
  hold = false;
  /** While true, exports fail. */
  fail = false;
  /** How far an `advance` gets: 1 reaches the time asked for, 0.5 half of the way from where it was. */
  reachFraction = 1;
  private held: (() => void)[] = [];
  private readonly listeners = new Set<(event: SimEvent) => void>();

  send(command: SimCommand): void {
    this.sent.push(command);
    const s = this.scene;
    if (command.type === 'load') {
      this.scene = command.scene;
      this.rev++;
    } else if (command.type === 'addBody' || command.type === 'removeBody' || command.type === 'editBody' || command.type === 'batch') {
      this.scene = edited(s, command);
      // A batch is one revision however many bodies it adds or removes.
      if (changesBodies(command)) this.rev++;
    } else if (command.type === 'advance') {
      if (command.until > s.t) this.scene = { ...s, t: s.t + (command.until - s.t) * this.reachFraction };
      this.publish();
    }
  }

  exportScene(): Promise<Scene> {
    const scene = this.scene;
    if (this.fail) return Promise.reject(new Error('the worker did not answer'));
    if (!this.hold) return Promise.resolve(scene);
    return new Promise((resolve) => { this.held.push(() => resolve(scene)); });
  }

  /** Answer every export that was held back. */
  release(): void {
    const held = this.held;
    this.held = [];
    for (const answer of held) answer();
  }

  onEvent(fn: (event: SimEvent) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }

  emit(event: SimEvent): void {
    for (const fn of [...this.listeners]) fn(event);
  }

  /** Publish a snapshot of the world as it is. */
  publish(extra: Partial<SimSnapshot> = {}): void {
    this.snapshot.value = snapshotOf(this.scene, this.rev, extra);
  }

  /** The commands sent, by type, for reading a test's expectation in one line. */
  types(): string[] {
    return this.sent.map((c) => c.type);
  }

  listenerCount(): number {
    return this.listeners.size;
  }
}

/** Let every promise that is ready run. */
export async function tick(times = 5): Promise<void> {
  for (let i = 0; i < times; i++) await Promise.resolve();
}

/** Storage in memory, counting its writes. */
export function memoryStorage(initial: Record<string, string> = {}): StorageLike & { readonly items: Map<string, string>; writes: number } {
  const items = new Map(Object.entries(initial));
  return {
    items,
    writes: 0,
    getItem: (key) => items.get(key) ?? null,
    setItem(key, value) { this.writes++; items.set(key, value); },
  };
}
