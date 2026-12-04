// A stand-in for the simulation worker, for looking at the editor before the worker (plan T08)
// and the app shell (plan T14) are in: a world that holds one scene, applies the edit commands,
// and moves every body but the heaviest along its Kepler orbit about the heaviest.
//
// The one thing to know before changing anything: this is not the simulation and proves nothing
// about it. It exists so that the editor's controls can be operated against values that move by
// themselves, and it publishes a snapshot after every command so an edit is seen at once. It is
// served only by the dev server (harness.html) and imported by no test.
import { signal } from '@preact/signals';
import { type Body, type Scene, emptyScene } from '../../../src/contracts/scene';
import { type BodyPatch, type SimCommand, type SimEvent, type SimSnapshot } from '../../../src/contracts/sim';
import { add, sub } from '../../../src/contracts/math';
import { propagateKepler } from '../../../src/physics/orbits/kepler';
import { type SimClientLike } from '../../../src/state/types';
import { snapshotOf } from '../../state/fake-client';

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
  return out as unknown as Body;
}

export class HarnessWorld implements SimClientLike {
  readonly snapshot = signal<SimSnapshot | null>(null);
  /** Every command but `advance`, newest last, for the page's log and the browser check. */
  readonly sent: SimCommand[] = [];
  scene: Scene = emptyScene();
  private rev = 0;
  private readonly listeners = new Set<(event: SimEvent) => void>();

  send(command: SimCommand): void {
    const s = this.scene;
    if (command.type !== 'advance') this.sent.push(command);
    if (command.type === 'load') { this.scene = command.scene; this.rev++; }
    else if (command.type === 'addBody') { this.scene = { ...s, bodies: [...s.bodies, command.body] }; this.rev++; }
    else if (command.type === 'removeBody') { this.scene = { ...s, bodies: s.bodies.filter((b) => b.id !== command.id) }; this.rev++; }
    else if (command.type === 'editBody') { this.scene = { ...s, bodies: s.bodies.map((b) => (b.id === command.id ? patched(b, command.patch) : b)) }; this.rev++; }
    else if (command.type === 'advance') this.advance(command.until);
    this.snapshot.value = snapshotOf(this.scene, this.rev);
  }

  private advance(until: number): void {
    const s = this.scene;
    const dt = until - s.t;
    if (!(dt > 0)) return;
    const centre = s.bodies.reduce<Body | null>((best, b) => (!best || b.mass > best.mass ? b : best), null);
    if (!centre) { this.scene = { ...s, t: until }; return; }
    const moved = s.bodies.map((b) => {
      if (b === centre) return b;
      const next = propagateKepler(sub(b.pos, centre.pos), sub(b.vel, centre.vel), centre.mass + b.mass, dt);
      const ok = next.pos.every(Number.isFinite) && next.vel.every(Number.isFinite);
      return ok ? { ...b, pos: add(centre.pos, next.pos), vel: add(centre.vel, next.vel) } : b;
    });
    this.scene = { ...s, t: until, bodies: moved };
  }

  exportScene(): Promise<Scene> {
    return Promise.resolve(this.scene);
  }

  onEvent(fn: (event: SimEvent) => void): () => void {
    this.listeners.add(fn);
    return () => { this.listeners.delete(fn); };
  }
}
