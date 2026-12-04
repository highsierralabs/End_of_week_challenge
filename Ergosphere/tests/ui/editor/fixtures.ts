// Scenes and a recording stand-in for the app's services, shared by the editor's tests.
//
// The one thing to know before changing anything: `recorder` is the "fake store" of plan T15's
// checks. It applies every edit to its scene and publishes a snapshot at once, so a test reads
// the result of an action the way a control does, and it keeps every `edit` call so a test can
// count them. It keeps no undo history; the tests that need one use the real store over plan
// T13's fake client.
import { signal } from '@preact/signals';
import { type Vec3 } from '../../../src/contracts/math';
import { type Body, type Scene, emptyScene } from '../../../src/contracts/scene';
import { type EditCommand, type SimSnapshot } from '../../../src/contracts/sim';
import { AU_M, GM_EARTH_M3_S2, GM_SUN_M3_S2, R_EARTH_M, R_SUN_M, SIM_LENGTH_M, T_EFF_SUN_K } from '../../../src/contracts/units';
import { type ActionServices } from '../../../src/ui/editor/actions';
import { FakeClient, snapshotOf } from '../../state/fake-client';

export const AU = AU_M / SIM_LENGTH_M;
export const R_SUN = R_SUN_M / SIM_LENGTH_M;
export const R_EARTH = R_EARTH_M / SIM_LENGTH_M;
export const M_EARTH = GM_EARTH_M3_S2 / GM_SUN_M3_S2;

export const hole = (id: string, mass: number, chi: Vec3 = [0, 0, 0], pos: Vec3 = [0, 0, 0], vel: Vec3 = [0, 0, 0]): Body =>
  ({ id, kind: 'blackhole', name: id, mass, pos, vel, chi, disk: null });
export const star = (id: string, pos: Vec3, vel: Vec3 = [0, 0, 0], mass = 1, radius = R_SUN): Body =>
  ({ id, kind: 'star', name: id, mass, pos, vel, radius, teff: T_EFF_SUN_K, polytrope: 3 });
export const planet = (id: string, pos: Vec3, vel: Vec3 = [0, 0, 0], mass = M_EARTH, radius = R_EARTH): Body =>
  ({ id, kind: 'planet', name: id, mass, pos, vel, radius });
export const probe = (id: string, pos: Vec3, vel: Vec3 = [0, 0, 0]): Body =>
  ({ id, kind: 'probe', name: id, mass: 0, pos, vel, tau: 0, piloted: false });

export function sceneOf(...bodies: Body[]): Scene {
  return { ...emptyScene('Test'), bodies };
}

export function snap(...bodies: Body[]): SimSnapshot {
  return snapshotOf(sceneOf(...bodies), 1);
}

export interface Recorder extends ActionServices {
  readonly client: FakeClient;
  readonly calls: { readonly label: string; readonly command: EditCommand }[];
  /** The scene as the edits have left it. */
  scene(): Scene;
  /** Replace the scene, as time passing in the worker would, and publish a snapshot of it. */
  setScene(scene: Scene): void;
  body(id: string): Body;
  /** Mark a body as resolved into gas: the worker still holds it, and its meta says `ghost`. */
  resolve(id: string): void;
}

/** A stand-in for the services that applies each edit at once and remembers every call. */
export function recorder(...bodies: Body[]): Recorder {
  const client = new FakeClient();
  client.send({ type: 'load', scene: sceneOf(...bodies) });
  const ghosts = new Set<string>();
  // The world as a snapshot, with the bodies marked as resolved into gas shown as ghosts.
  const shot = (): SimSnapshot => {
    const s = snapshotOf(client.scene, client.rev);
    return ghosts.size === 0 ? s : { ...s, meta: s.meta.map((m) => (ghosts.has(m.id) ? { ...m, ghost: true } : m)) };
  };
  const snapshot = signal<SimSnapshot | null>(shot());
  const calls: { label: string; command: EditCommand }[] = [];
  return {
    client,
    calls,
    snapshot,
    edit(label, command) {
      calls.push({ label, command });
      client.send(command);
      snapshot.value = shot();
    },
    scene: () => client.scene,
    setScene(scene) {
      client.scene = scene;
      snapshot.value = shot();
    },
    body(id) {
      const b = client.scene.bodies.find((x) => x.id === id);
      if (!b) throw new Error(`no body "${id}"`);
      return b;
    },
    resolve(id) {
      ghosts.add(id);
      snapshot.value = shot();
    },
  };
}

/** A relative difference, for comparing numbers of any size. */
export function rel(a: number, b: number): number {
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), Number.MIN_VALUE);
}
