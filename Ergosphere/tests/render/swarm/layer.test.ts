// The swarm layers inside a photo (plan T33 Rev 3), with a stand-in for the graphics kit that
// records what it is asked to do (no GPU; the pixels were checked in the app, see the plan).
// Two defects the review found: an unpaused tiled photo drew its tiles from one held snapshot
// while the screen stepped on, and the layer read the older time as a rewind and laid the belt
// out again; and the points ignored the photo window's viewport because the step's rebind reset
// it to the tile's size.
import { describe, expect, it } from 'vitest';
import { type FrameContext, type QualityTier } from '../../../src/contracts/render';
import { type SimSnapshot } from '../../../src/contracts/sim';
import { type Body } from '../../../src/contracts/scene';
import { type RocheDisruption } from '../../../src/sim/systems/roche/protocol';
import { type Gfx, type Target } from '../../../src/gfx/index';
import { layers } from '../../../src/render/swarm/layer';
import { snapshotOf } from '../../../src/sph/snapshot';
import { scenarios } from '../../../src/swarm/scenarios';
import { AU_SIM } from '../../../src/swarm/specs';
import { cameraAt, fakeGfx } from '../pipeline/helpers';

interface Recorder {
  gfx: Gfx;
  /** Texture uploads into a particle state (a layout), steps, pins. */
  seeds: number;
  steps: number;
  pins: number;
  /** The last pin: the texture it copied from and the one it wrote. */
  pinFrom: unknown;
  pinTo: unknown;
  /** Every points draw: the GL viewport in force and the position texture it read. */
  draws: { viewport: number[]; pos: unknown; u_cam: number[]; u_tan: number[] }[];
  /** Set the stage viewport as the pipeline does after binding. */
  viewport: number[];
}

function recorder(): Recorder {
  const base = fakeGfx(1600, 900);
  const rec: Recorder = { gfx: null as unknown as Gfx, seeds: 0, steps: 0, pins: 0, pinFrom: null, pinTo: null, draws: [], viewport: [0, 0, 1600, 900] };
  let lastUniforms: Record<string, unknown> = {};
  const gl = new Proxy({} as Record<string, unknown>, {
    get(_t, key) {
      if (key === 'VIEWPORT') return 0x0ba2;
      if (key === 'drawingBufferWidth') return 1600;
      if (key === 'drawingBufferHeight') return 900;
      if (key === 'viewport') return (x: number, y: number, w: number, h: number) => { rec.viewport = [x, y, w, h]; };
      if (key === 'getParameter') return (p: number) => (p === 0x0ba2 ? Int32Array.from(rec.viewport) : null);
      if (typeof key === 'string' && /^[A-Z0-9_]+$/.test(key)) return 0;
      return () => null;
    },
  }) as unknown as WebGL2RenderingContext;
  let made = 0;
  const target = (width: number, height: number): Target => {
    const t = { label: `t${made++}`, framebuffer: {}, textures: [{ id: made }, { id: made + 0.5 }], width, height, write: (): void => { rec.seeds++; }, resize: (): void => undefined, dispose: (): void => undefined };
    return t as unknown as Target;
  };
  const gfx = {
    ...base.gfx,
    gl,
    canvas: { width: 1600, height: 900 },
    bind: (t: Target | null) => { rec.viewport = [0, 0, t ? t.width : 1600, t ? t.height : 900]; },
    target: (spec: { width: number; height: number }) => target(spec.width, spec.height),
    doubleTarget: (spec: { width: number; height: number }) => {
      let a = target(spec.width, spec.height);
      let b = target(spec.width, spec.height);
      return {
        get read() { return a; },
        get write() { return b; },
        swap: (): void => { [a, b] = [b, a]; },
        resize: (): void => undefined,
        dispose: (): void => undefined,
      };
    },
    pass: (program: { name: string }, t: Target | null, values?: Record<string, unknown>) => {
      if (program.name === 'swarm step') rec.steps++;
      if (program.name === 'swarm pin') {
        rec.pins++;
        rec.pinFrom = values?.u_src;
        rec.pinTo = t?.textures[0];
      }
      rec.viewport = [0, 0, t ? t.width : 1600, t ? t.height : 900];
    },
    uniforms: (_p: unknown, values: Record<string, unknown>) => { lastUniforms = values; },
    points: () => ({
      draw: (): void => {
        rec.draws.push({ viewport: [...rec.viewport], pos: lastUniforms.u_pos, u_cam: Array.from(lastUniforms.u_cam as Float32Array), u_tan: Array.from(lastUniforms.u_tan as Float32Array) });
      },
      dispose: (): void => undefined,
    }),
    readFloatsAsync: () => new Promise<Float32Array>(() => undefined),
  };
  rec.gfx = gfx as unknown as Gfx;
  return rec;
}

const belt = scenarios.find((d) => d.id === 'swarm-asteroid-belt')!.build();

/** A frame context: the scene stage's target of `tw` x `th`, the whole picture `w` x `h`. */
function context(snapshot: SimSnapshot, dt: number, w = 1600, h = 900, tw = w, th = h, tier: QualityTier = 'phone'): FrameContext {
  const sun = belt.bodies.find((b) => b.id === 'sun')!;
  return {
    gfx: null as never,
    tier,
    budget: null as never,
    time: snapshot.t,
    dt,
    camera: cameraAt([sun.pos[0], sun.pos[1] - 5 * AU_SIM, sun.pos[2] + AU_SIM]),
    frame: { origin: sun.pos, unit: AU_SIM, holeId: null },
    snapshot,
    view: null as never,
    targets: { lens: null as never, scene: { width: tw, height: th } as never, lensDistance: null as never },
    width: w,
    height: h,
    lensSpheres: [],
    selection: null,
    sky: null,
    fluid: null,
    gw: null,
  };
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('the swarm layer in a photo taken while time runs (Rev 3)', () => {
  it('draws the held instant from its pin and neither steps nor lays the belt out again', async () => {
    const rec = recorder();
    const layer = layers.find((l) => l.id === 'swarm')!.create(rec.gfx);
    const s99 = snapshotOf(99, belt.bodies);
    layer.draw(context(s99, 0.016));
    await settle(); // the engine's programs compile
    layer.draw(context(s99, 0.016));
    expect(rec.seeds).toBe(2); // laid out once: position and velocity
    const s100 = snapshotOf(100, belt.bodies);
    layer.draw(context(s100, 0.016));
    expect(rec.steps).toBe(1);
    // Tile 1 of a photo holding t = 100: a still draw, which pins.
    layer.draw(context(s100, 0));
    expect(rec.pins).toBe(1);
    const tile1 = rec.draws.at(-1)!;
    // The screen steps on to 101.
    layer.draw(context(snapshotOf(101, belt.bodies), 0.016));
    expect(rec.steps).toBe(2);
    const live = rec.draws.at(-1)!;
    // Tile 2 at the held 100 again: before the fix, a rewind, and the belt was laid out afresh.
    layer.draw(context(s100, 0));
    expect(rec.seeds).toBe(2);
    expect(rec.steps).toBe(2);
    const tile2 = rec.draws.at(-1)!;
    // Tile 2 reads the copy pinned from the positions tile 1 drew, not the stepped-on ones.
    expect(rec.pinFrom).toBe(tile1.pos);
    expect(tile2.pos).toBe(rec.pinTo);
    expect(tile2.pos).not.toBe(live.pos);
    // The screen goes on from where it was, not from a fresh belt.
    layer.draw(context(snapshotOf(102, belt.bodies), 0.016));
    expect(rec.seeds).toBe(2);
    expect(rec.steps).toBe(3);
    // A real rewind (a scene loaded again: a snapshot never drawn) still lays it out afresh.
    layer.draw(context(snapshotOf(0, belt.bodies), 0.016));
    expect(rec.seeds).toBe(4);
    layer.dispose();
  });

  it('puts each point of a tiled photo where the whole picture has it', async () => {
    // A 7,680 x 4,320 photo in tiles of 1,696 x 1,600 (the review's case). The pipeline binds a
    // tile's target and sets the viewport (-x0, -(H - y0 - th), W, H), so that GL's viewport
    // transform puts normalised device x at x0' = vx + (x + 1) W / 2 on the tile. A point's pixel
    // in the stitched photo is then (x + 1) W / 2 whatever the tile: the full frame's projection.
    const rec = recorder();
    const layer = layers.find((l) => l.id === 'swarm')!.create(rec.gfx);
    const s = snapshotOf(5, belt.bodies);
    layer.draw(context(s, 0.016));
    await settle();
    layer.draw(context(s, 0.016));
    const W = 7680;
    const H = 4320;
    const tw = 1696;
    const th = 1600;
    const ndc = [0.37, -0.61];
    const full = [((ndc[0]! + 1) * W) / 2, ((ndc[1]! + 1) * H) / 2];
    const s2 = snapshotOf(6, belt.bodies);
    layer.draw(context(s2, 0.016));
    for (const [x0, y0] of [[0, 0], [1696, 1600], [5984, 2720]] as const) {
      const vp = [0 - x0, 0 - (H - y0 - th), W, H];
      rec.viewport = [...vp];
      layer.draw(context(s2, 0, W, H, tw, th));
      const d = rec.draws.at(-1)!;
      // Before the fix: (0, 0, 1696, 1600), the tile's own size.
      expect(d.viewport).toEqual(vp);
      // Stitched: the tile's left edge plus the pixel in the tile; rows counted from the bottom.
      const px = x0 + d.viewport[0]! + ((ndc[0]! + 1) * d.viewport[2]!) / 2;
      const py = H - y0 - th + d.viewport[1]! + ((ndc[1]! + 1) * d.viewport[3]!) / 2;
      expect(px).toBeCloseTo(full[0]!, 9);
      expect(py).toBeCloseTo(full[1]!, 9);
      // And the projection itself is the whole picture's in every tile.
      expect(d.u_cam).toEqual(rec.draws[rec.draws.length - 2]!.u_cam);
    }
    // An ordinary frame draws over the whole target, as before.
    layer.draw(context(snapshotOf(7, belt.bodies), 0.016));
    expect(rec.draws.at(-1)!.viewport).toEqual([0, 0, 1600, 900]);
    layer.dispose();
  });
});

describe('the debris layer in a photo taken while time runs (Rev 3)', () => {
  // A hole of 10 and a planet torn 1,000 from it at t = 50; the cloud is stepped from then on.
  const hole: Body = { kind: 'blackhole', id: 'h', name: 'h', mass: 10, pos: [0, 0, 0], vel: [0, 0, 0], chi: [0, 0, 0], disk: null };
  const record: RocheDisruption = {
    seq: 1, t: 50, bodyId: 'p', name: 'p', color: null, mass: 1e-3, radius: 5, rigidity: 'rigid',
    pos: [1000, 0, 0], vel: [0, 0.1, 0], primaryId: 'h', primaryName: 'h', primaryKind: 'blackhole', primaryMass: 10,
    primaryPos: [0, 0, 0], primaryVel: [0, 0, 0], rocheLimit: 400, distance: 1000,
  };
  const snap = (t: number): SimSnapshot => {
    const s = snapshotOf(t, [hole]);
    return { ...s, extras: { roche: { scene: 1, disruptions: [record] } } };
  };
  it('keeps its clouds when a tile of the held instant comes after the screen stepped on', async () => {
    const rec = recorder();
    const layer = layers.find((l) => l.id === 'swarm-debris')!.create(rec.gfx);
    const s99 = snap(99);
    layer.draw(context(s99, 0.016));
    await settle();
    const s100 = snap(100);
    layer.draw(context(s100, 0.016));
    expect(rec.seeds).toBe(2);
    const stepsBefore = rec.steps;
    layer.draw(context(s100, 0)); // tile 1: pins
    expect(rec.pins).toBe(1);
    layer.draw(context(snap(101), 0.016)); // the screen steps on
    expect(rec.steps).toBe(stepsBefore + 1);
    const draws = rec.draws.length;
    layer.draw(context(s100, 0)); // tile 2: before the fix, every cloud was cleared here
    expect(rec.draws.length).toBe(draws + 1);
    expect(rec.draws.at(-1)!.pos).toBe(rec.pinTo);
    layer.draw(context(snap(102), 0.016));
    expect(rec.seeds).toBe(2);
    expect(rec.steps).toBe(stepsBefore + 2);
    expect(rec.draws.length).toBe(draws + 2);
    layer.dispose();
  });
});
