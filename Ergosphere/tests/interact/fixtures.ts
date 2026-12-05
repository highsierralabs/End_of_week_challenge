// Shared set-up for the tests of src/interact (plan T20): small scenes as body lists, and a
// stand-in for the app's services (the real store over the store's fake client, and a camera
// that looks straight down the scene's z axis).
//
// The one thing to know before changing anything: the stand-in camera is an orthographic one,
// on purpose. Pixel (x, y) is the scene point (x - 400, 300 - y) times `scale` on the z = 0
// plane, seen along -z, so a test can say exactly where a pointer event lands without any
// perspective arithmetic. It is not the app's camera; the browser check uses that.
import { type Vec3 } from '../../src/contracts/math';
import { type Body, type Scene, emptyScene } from '../../src/contracts/scene';
import { type AppServices, type ToolPointer } from '../../src/contracts/ui';
import { AU_M, SIM_LENGTH_M } from '../../src/contracts/units';
import { buildStore, type Store } from '../../src/state/store';
import { type BodyView, bodiesOf } from '../../src/ui/editor/model';
import { FakeClient, snapshotOf } from '../state/fake-client';

export const AU = AU_M / SIM_LENGTH_M;

/** Sagittarius A*'s mass as the catalog has it, in solar masses (plan T09). */
export const SGR_MASS = 4.297e6;

export function hole(id: string, mass: number, pos: Vec3 = [0, 0, 0], vel: Vec3 = [0, 0, 0], chi: Vec3 = [0, 0, 0]): Body {
  return { id, kind: 'blackhole', name: id, mass, pos, vel, chi, disk: null };
}

export function star(id: string, mass: number, radius: number, pos: Vec3, vel: Vec3 = [0, 0, 0]): Body {
  return { id, kind: 'star', name: id, mass, pos, vel, radius, teff: 5772, polytrope: 3 };
}

export function planetBody(id: string, mass: number, radius: number, pos: Vec3, vel: Vec3 = [0, 0, 0]): Body {
  return { id, kind: 'planet', name: id, mass, pos, vel, radius };
}

export function sceneOf(bodies: readonly Body[], focus: string | null = null): Scene {
  return { ...emptyScene('Test'), bodies, focus };
}

/** The bodies as the tools read them from a snapshot. */
export function viewsOf(bodies: readonly Body[]): BodyView[] {
  return bodiesOf(snapshotOf(sceneOf(bodies), 1));
}

export interface TestApp {
  readonly app: AppServices;
  readonly store: Store;
  readonly client: FakeClient;
  /** Everything the tool said through `caption`. */
  readonly said: string[];
  /** Scene lengths per pixel of the stand-in camera. */
  scale: number;
  focus: string | null;
  /** Features `has` answers true for. */
  readonly features: Set<string>;
  /** The store's clock, milliseconds: a test moves it to put time between edits. */
  clock: number;
  /** Publish the fake world's present state as a snapshot, as a frame would. */
  publish(): void;
  /** Let the store's queued work (exports for undo) finish. */
  settle(): Promise<void>;
}

/** The real store over the fake client, with the stand-in camera described at the top of this file. */
export function testApp(bodies: readonly Body[], focus: string | null, scale: number): TestApp {
  const client = new FakeClient();
  // The clock lives outside the object below because the store may read it while being built.
  const time = { ms: 0 };
  const store = buildStore(client, { scenarios: [], storage: null, now: () => time.ms });
  const said: string[] = [];
  const features = new Set<string>();
  const t: TestApp = {
    app: null as unknown as AppServices,
    store,
    client,
    said,
    scale,
    focus,
    features,
    get clock(): number { return time.ms; },
    set clock(ms: number) { time.ms = ms; },
    publish: () => client.publish(),
    settle: () => store.settled(),
  };
  const app: AppServices = {
    ...store,
    camera: {
      rigs: () => ['orbit'],
      setRig: () => undefined,
      focus: (id) => { t.focus = id; },
      frame: () => undefined,
      goTo: () => Promise.resolve(),
      pose: () => ({ rig: 'orbit', target: t.focus, offset: [0, 0, 0], distance: 1000 * t.scale, orientation: [0, 0, 0, 1], fovY: 0.8 }),
      state: () => null,
      project: (pos) => ({ x: 400 + pos[0] / t.scale, y: 300 - pos[1] / t.scale }),
      rayThrough: (x, y) => ({ origin: [(x - 400) * t.scale, (300 - y) * t.scale, 1000 * t.scale], dir: [0, 0, -1] }),
    },
    openNote: () => undefined,
    caption: (text) => { said.push(text); },
    has: (id) => features.has(id),
  };
  (t as { app: AppServices }).app = app;
  store.load(sceneOf(bodies, focus), 'scene');
  client.publish();
  return t;
}

/** A pointer event as the camera's input layer hands it to a tool. A press or a drag has the main button down. */
export function pointer(type: ToolPointer['type'], x: number, y: number, over: Partial<ToolPointer> = {}): ToolPointer {
  const pressed = type === 'down' || (type === 'move' && over.buttons === undefined);
  return { type, x, y, pointerId: 1, pointerType: 'mouse', buttons: pressed ? 1 : 0, shift: false, alt: false, ctrl: false, ...over };
}

/** A move with no button down: the pointer passing over the canvas. */
export function hoverAt(x: number, y: number, over: Partial<ToolPointer> = {}): ToolPointer {
  return pointer('move', x, y, { buttons: 0, ...over });
}
