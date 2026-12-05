// The pipeline's logic against a stand-in kit that draws nothing (helpers.ts): the order of the
// stages and layers, what each layer is handed, what happens when a layer throws, sizes, the
// still-frame average, capture. The pixels are checked on a GPU by dev/post.html.
import { describe, expect, it, vi } from 'vitest';
import { type CapturedFrame } from '../../../src/contracts/hook';
import { TIER_BUDGET, type FrameContext, type RenderLayerDef, type Stage } from '../../../src/contracts/render';
import { DEFAULT_VIEW } from '../../../src/contracts/scene';
import { ShaderError, type Gfx } from '../../../src/gfx/index';
import { setLensPreparing } from '../../../src/render/lens/prepare';
import { ACCUM_FRAMES, LENS_SKY_DISTANCE, createPipeline, lensJitter, markPresented } from '../../../src/render/pipeline/index';
import { cameraAt, fakeGfx, snapshotOf, type FakeFloats, type FakeGfx, type TestBody } from './helpers';

const bodies: TestBody[] = [
  { id: 'hole', kind: 'blackhole', pos: [0, 0, 0], mass: 10 },
  { id: 'star', kind: 'star', pos: [100, 0, 0], mass: 1, radius: 5 },
  { id: 'far', kind: 'planet', pos: [1e6, 0, 0], mass: 0.001, radius: 3 },
];
const camera = cameraAt([0, -300, 0]);

interface Seen {
  readonly draws: string[];
  readonly contexts: Map<string, FrameContext>;
  readonly resizes: string[];
  readonly disposed: string[];
}

/** A layer that records being drawn; `onDraw` may throw or look at the context. */
function layer(seen: Seen, id: string, stage: Stage, order: number, onDraw?: (ctx: FrameContext) => void): RenderLayerDef {
  return {
    id,
    stage,
    order,
    create() {
      return {
        resize: (w: number, h: number) => void seen.resizes.push(`${id} ${w}x${h}`),
        draw(ctx: FrameContext) {
          seen.draws.push(id);
          seen.contexts.set(id, ctx);
          onDraw?.(ctx);
        },
        dispose: () => void seen.disposed.push(id),
      };
    },
  };
}

const newSeen = (): Seen => ({ draws: [], contexts: new Map(), resizes: [], disposed: [] });
const quiet = <T>(run: () => T): T => {
  const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  try {
    return run();
  } finally {
    spy.mockRestore();
  }
};

function setUp(
  defs: (seen: Seen) => RenderLayerDef[],
  tier: 'phone' | 'laptop' | 'desktop' | 'ultra' = 'desktop',
  floats: FakeFloats = { colorFloat32: true, colorFloat16: true },
): { fake: FakeGfx; seen: Seen; errors: string[]; pipeline: ReturnType<typeof createPipeline> } {
  const fake = fakeGfx(800, 600, floats);
  const seen = newSeen();
  const errors: string[] = [];
  const pipeline = quiet(() => createPipeline(fake.gfx, defs(seen), { tier, onLayerError: (id) => errors.push(id), now: () => 0 }));
  return { fake, seen, errors, pipeline };
}

const standard = (seen: Seen): RenderLayerDef[] => [
  layer(seen, 'overlay.rings', 'overlay', 5),
  layer(seen, 'post.output', 'post', 900, markPresented),
  layer(seen, 'bodies', 'scene', 10),
  layer(seen, 'lens', 'lens', 0),
  layer(seen, 'post.bloom', 'post', 100),
  layer(seen, 'gas', 'scene', 5),
];

describe('a frame', () => {
  it('draws the stages in order and the layers of a stage by their order', () => {
    const { seen, pipeline } = setUp(standard);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.draws).toEqual(['lens', 'gas', 'bodies', 'post.bloom', 'post.output', 'overlay.rings']);
  });

  it('binds the right target before every layer, and puts the lens picture and depth into the scene in between', () => {
    const { fake, pipeline } = setUp((seen) => [
      layer(seen, 'lens', 'lens', 0, () => void fake.log.push('LAYER lens')),
      layer(seen, 'bodies', 'scene', 0, () => void fake.log.push('LAYER bodies')),
      layer(seen, 'bloom', 'post', 0, () => void fake.log.push('LAYER bloom')),
      layer(seen, 'output', 'post', 1, (ctx) => {
        fake.log.push('LAYER output');
        markPresented(ctx);
      }),
      layer(seen, 'rings', 'overlay', 0, () => void fake.log.push('LAYER rings')),
    ]);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    const lens = fake.targets.find((t) => t.formats.length === 3)!.label;
    const scene = fake.targets.find((t) => t.format === 'rgba16f' && t.formats.length === 1)!.label;
    const distance = fake.targets.find((t) => t.format === 'r32f')!.label;
    const interesting = fake.log.filter((line) => /^(bind|LAYER|pass|clear)/.test(line));
    // The last bind before each layer is its stage's target.
    const boundAt = (name: string): string => {
      const at = interesting.indexOf(`LAYER ${name}`);
      return interesting.slice(0, at).reverse().find((line) => line.startsWith('bind'))!;
    };
    expect(boundAt('lens')).toBe(`bind ${lens}`);
    expect(boundAt('bodies')).toBe(`bind ${scene}`);
    expect(boundAt('bloom')).toBe('bind canvas');
    expect(boundAt('output')).toBe('bind canvas');
    expect(boundAt('rings')).toBe('bind canvas');
    // The lens target is cleared to black and to the sky's distance before the lens layer draws.
    const clears = interesting.slice(0, interesting.indexOf('LAYER lens')).filter((line) => line.startsWith('clearBuffer'));
    expect(clears).toEqual(['clearBuffer 0 0', `clearBuffer 1 ${Math.fround(LENS_SKY_DISTANCE)}`, 'clearBuffer 2 0']);
    // Between the lens and scene stages: the distance to full size, then colour and depth into the scene.
    const between = interesting.slice(interesting.indexOf('LAYER lens') + 1, interesting.indexOf('LAYER bodies')).filter((line) => line.startsWith('pass') || line.startsWith('clear '));
    expect(between).toEqual([`pass pipeline distance -> ${distance}`, 'clear colour and depth', `pass pipeline compose -> ${scene}`]);
    expect(interesting[interesting.length - 1]).toBe('bind canvas');
  });

  it('fills every field of the context', () => {
    const { fake, seen, pipeline } = setUp(standard);
    const sky = { cube: {} as WebGLTexture, toSim: [1, 0, 0, 0, 1, 0, 0, 0, 1] as const };
    const snapshot = snapshotOf(bodies, 42);
    const view = { ...DEFAULT_VIEW, exposureTrim: 1 };
    pipeline.setSky(sky);
    pipeline.setSelection('star');
    pipeline.setFocus('hole');
    pipeline.render(snapshot, camera, view, 0.02);
    const ctx = seen.contexts.get('bodies')!;
    expect(ctx.gfx).toBe(fake.gfx);
    expect(ctx.tier).toBe('desktop');
    expect(ctx.time).toBe(42);
    expect(ctx.dt).toBe(0.02);
    expect(ctx.camera).toBe(camera);
    expect(ctx.snapshot).toBe(snapshot);
    expect(ctx.view).toBe(view);
    expect(ctx.frame).toEqual({ origin: [0, 0, 0], unit: 10, holeId: 'hole' });
    expect(ctx.width).toBe(800);
    expect(ctx.height).toBe(600);
    // The star is 9.5 M from the hole, inside the lens zone; the planet a hundred thousand M away is not.
    expect(ctx.lensSpheres).toEqual([1]);
    expect(ctx.selection).toBe('star');
    expect(ctx.sky).toBe(sky);
    expect(ctx.fluid).toBeNull();
    expect(ctx.gw).toBeNull();
    // The budget is the tier's, with this frame's lens scale and step cap in it.
    expect(ctx.budget).toEqual({ ...TIER_BUDGET.desktop, lensScaleMax: 1, maxSteps: TIER_BUDGET.desktop.maxSteps });
    expect(ctx.targets.lens.textures).toHaveLength(3);
    expect(ctx.targets.lens.width).toBe(800);
    expect(ctx.targets.scene.width).toBe(800);
    expect(ctx.targets.lensDistance).toBe(fake.targets.find((t) => t.format === 'r32f')!.textures[0]);

    const gw = { dt: 1, t0: 0, count: 0, q2: new Float32Array(0), origin: [0, 0, 0] as const };
    pipeline.setGw(gw);
    pipeline.setSelection(null);
    pipeline.render(snapshot, camera, view, 0.02);
    expect(seen.contexts.get('bodies')!.gw).toBe(gw);
    expect(seen.contexts.get('bodies')!.selection).toBeNull();
  });

  it('draws nothing while the context is lost and nothing after dispose', () => {
    const { fake, seen, pipeline } = setUp(standard);
    fake.lost = true;
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.draws).toEqual([]);
    fake.lost = false;
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.draws).toHaveLength(6);
    pipeline.dispose();
    expect(seen.disposed.sort()).toEqual(['bodies', 'gas', 'lens', 'overlay.rings', 'post.bloom', 'post.output']);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.draws).toHaveLength(6);
  });
});

describe('a layer that throws', () => {
  it('in draw: is switched off and reported once, and the rest of the frame is drawn', () => {
    let armed = true;
    const { seen, errors, pipeline } = setUp((s) => [
      layer(s, 'lens', 'lens', 0),
      layer(s, 'bad', 'scene', 1, () => {
        if (armed) throw new Error('boom');
      }),
      layer(s, 'bodies', 'scene', 2),
      layer(s, 'output', 'post', 0),
    ]);
    quiet(() => pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016));
    expect(seen.draws).toEqual(['lens', 'bad', 'bodies', 'output']);
    expect(errors).toEqual(['bad']);
    armed = false;
    for (let i = 0; i < 3; i++) pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    // Never drawn again, never reported again, even though it would no longer throw.
    expect(seen.draws.filter((id) => id === 'bad')).toHaveLength(1);
    expect(errors).toEqual(['bad']);
    const stats = pipeline.stats();
    expect(stats.disabled).toEqual(['bad']);
    expect(stats.layers.find((l) => l.id === 'bad')).toMatchObject({ enabled: false, error: 'boom' });
    expect(stats.frames).toBe(4);
    // With no post layer drawing, the exposure reported is the plain one: no stops, nothing metered, not held.
    expect(stats.exposure).toEqual({ stops: 0, metered: null, locked: false });
  });

  it('in create or in resize: the same', () => {
    const { seen, errors, pipeline } = setUp((s) => [
      { id: 'unborn', stage: 'lens', order: 0, create: () => { throw new Error('no shader'); } },
      { ...layer(s, 'fussy', 'scene', 0), create: () => ({ resize: () => { throw new Error('too big'); }, draw: () => void s.draws.push('fussy'), dispose: () => undefined }) },
      layer(s, 'output', 'post', 0),
    ]);
    expect(errors).toEqual(['unborn']);
    quiet(() => pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016));
    expect(errors).toEqual(['unborn', 'fussy']);
    expect(seen.draws).toEqual(['output']);
    expect([...pipeline.stats().disabled].sort()).toEqual(['fussy', 'unborn']);
  });

  it('a broken error handler does not stop the frame either', () => {
    const fake = fakeGfx();
    const seen = newSeen();
    const pipeline = createPipeline(fake.gfx, [layer(seen, 'bad', 'scene', 0, () => { throw new Error('boom'); }), layer(seen, 'output', 'post', 0)], {
      tier: 'desktop',
      onLayerError: () => {
        throw new Error('the handler is broken too');
      },
    });
    quiet(() => pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016));
    expect(seen.draws).toEqual(['bad', 'output']);
  });

  it('when no post layer is left, a plain copy still puts the scene on the screen', () => {
    const { fake, pipeline } = setUp((s) => [layer(s, 'output', 'post', 0, () => { throw new Error('boom'); })]);
    quiet(() => pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016));
    expect(fake.log.filter((line) => line.startsWith('pass pipeline fallback'))).toEqual(['pass pipeline fallback -> canvas']);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fake.log.filter((line) => line.startsWith('pass pipeline fallback'))).toHaveLength(2);
    // With a working post layer the copy is never drawn.
    const fine = setUp(standard);
    fine.pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fine.fake.log.some((line) => line.startsWith('pass pipeline fallback'))).toBe(false);
  });

  it('when the layer that presents fails, the copy is drawn although the other post layers worked', () => {
    // Bloom draws only into targets of its own and exposure draws nothing: both succeed, the screen would stay blank or stale.
    let armed = true;
    const { fake, seen, errors, pipeline } = setUp((s) => [
      layer(s, 'post.bloom', 'post', 100),
      layer(s, 'post.exposure', 'post', 200),
      layer(s, 'post.output', 'post', 900, (ctx) => {
        if (armed) throw new Error('boom');
        markPresented(ctx);
      }),
      layer(s, 'overlay.rings', 'overlay', 0),
    ]);
    quiet(() => pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016));
    expect(errors).toEqual(['post.output']);
    expect(seen.draws).toEqual(['post.bloom', 'post.exposure', 'post.output', 'overlay.rings']);
    const copies = (): string[] => fake.log.filter((line) => line.startsWith('pass pipeline fallback'));
    expect(copies()).toEqual(['pass pipeline fallback -> canvas']);
    // The copy is drawn after the post stage and before the overlays, so the diagrams stay on top.
    const at = fake.log.indexOf('pass pipeline fallback -> canvas');
    expect(fake.log.lastIndexOf('bind canvas', at)).toBeGreaterThan(-1);
    // Switched off for good: every later frame gets the copy too.
    armed = false;
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(copies()).toHaveLength(2);
  });

  it('a post layer that returns without presenting also gets the copy, and so does a capture', async () => {
    let present = false;
    const { fake, pipeline } = setUp((s) => [
      layer(s, 'post.output', 'post', 900, (ctx) => {
        if (present) markPresented(ctx);
      }),
    ]);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fake.log.filter((line) => line.startsWith('pass pipeline fallback'))).toEqual(['pass pipeline fallback -> canvas']);
    await pipeline.capture(64, 32);
    const capture = fake.targets.find((t) => t.format === 'rgba8')!.label;
    expect(fake.log.filter((line) => line.startsWith('pass pipeline fallback'))).toEqual(['pass pipeline fallback -> canvas', `pass pipeline fallback -> ${capture}`]);
    // Presented: no copy over it.
    present = true;
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fake.log.filter((line) => line.startsWith('pass pipeline fallback'))).toHaveLength(2);
  });

  it('markPresented does nothing to a context that did not come from a pipeline', () => {
    const foreign = { width: 1 } as unknown as FrameContext;
    markPresented(foreign);
    expect(foreign).toEqual({ width: 1 });
  });
});

describe('the hit distance on GPUs with and without float targets', () => {
  const distancePass = (fake: FakeGfx): Record<string, unknown> => fake.passes.find((p) => p.program === 'pipeline distance')!.values;

  it('keeps 32-bit distances up to the sky', () => {
    const { fake, pipeline } = setUp(standard);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fake.targets.find((t) => t.formats.length === 3)!.formats).toEqual(['rgba16f', 'r32f', 'rgba32f']);
    expect(distancePass(fake).u_skyFrom).toBe(LENS_SKY_DISTANCE);
  });

  it('with half floats only, reads anything from 65504 up as sky', () => {
    const { fake, pipeline } = setUp(standard, 'desktop', { colorFloat32: false, colorFloat16: true });
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(fake.targets.find((t) => t.formats.length === 3)!.formats).toEqual(['rgba16f', 'r16f', 'rgba16f']);
    // The largest finite IEEE 754 binary16 value: the lens stage's 1e30 is stored as that or as infinity.
    expect(distancePass(fake).u_skyFrom).toBe(65504);
  });

  it('with no float targets, writes sky everywhere: 0, which an 8-bit target holds, not 1e30, which it stores as 1', () => {
    const { fake, seen, pipeline } = setUp(standard, 'desktop', { colorFloat32: false, colorFloat16: false });
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    const lens = fake.targets.find((t) => t.formats.length === 3)!;
    const distance = fake.targets.find((t) => t.requested[0] === 'r32f' && t.formats.length === 1)!;
    expect(lens.formats).toEqual(['rgba8', 'r8', 'rgba8']);
    expect(distance.formats).toEqual(['r8']);
    expect(distancePass(fake).u_skyFrom).toBe(0);
    expect(fake.passes.find((p) => p.program === 'pipeline distance')!.target).toBe(distance.label);
    expect(seen.contexts.get('bodies')!.targets.lensDistance).toBe(distance.textures[0]);
  });
});

describe('sizes', () => {
  it('sets the canvas from CSS pixels with the tier cap, tells the layers, and redraws at once', () => {
    const { fake, seen, pipeline } = setUp(standard);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.resizes.filter((r) => r.startsWith('bodies'))).toEqual(['bodies 800x600']);
    seen.draws.length = 0;
    pipeline.resize(500, 400, 3);
    expect(fake.gfx.canvas.width).toBe(1000);
    expect(fake.gfx.canvas.height).toBe(800);
    // Drawn again inside resize, with no time in the frame.
    expect(seen.draws).toHaveLength(6);
    expect(seen.contexts.get('bodies')!.dt).toBe(0);
    expect(seen.contexts.get('bodies')!.width).toBe(1000);
    expect(seen.resizes.filter((r) => r.startsWith('bodies'))).toEqual(['bodies 800x600', 'bodies 1000x800']);
    expect(pipeline.stats()).toMatchObject({ width: 1000, height: 800, pixelRatio: 2, lensWidth: 1000, lensHeight: 800 });
    // The same size again does nothing.
    seen.draws.length = 0;
    pipeline.resize(500, 400, 3);
    expect(seen.draws).toEqual([]);
  });

  it('does not redraw from a snapshot whose buffer has been handed away', () => {
    const { seen, pipeline } = setUp(standard);
    const snapshot = snapshotOf(bodies);
    pipeline.render(snapshot, camera, DEFAULT_VIEW, 0.016);
    seen.draws.length = 0;
    // What a transfer to the worker leaves behind: the same object with an empty buffer.
    (snapshot as { state: Float64Array }).state = new Float64Array(0);
    pipeline.resize(640, 480, 1);
    expect(seen.draws).toEqual([]);
  });

  it('uses the controller scale on a moving frame and the tier range on every tier', () => {
    for (const tier of ['phone', 'laptop', 'desktop', 'ultra'] as const) {
      const { seen, pipeline } = setUp(standard, tier);
      pipeline.render(snapshotOf(bodies, 1), camera, DEFAULT_VIEW, 0.016);
      const budget = seen.contexts.get('lens')!.budget;
      expect(budget.lensScaleMax).toBe(TIER_BUDGET[tier].lensScaleMax);
      expect(pipeline.stats().lensWidth).toBe(Math.round(800 * TIER_BUDGET[tier].lensScaleMax));
    }
  });

  it('lowers the lens scale when frames keep missing the budget, and holds a scale it is told to hold', () => {
    const { fake, seen, pipeline } = setUp(standard);
    fake.frameMs = 40;
    for (let i = 0; i < 400; i++) pipeline.render(snapshotOf(bodies, i), camera, DEFAULT_VIEW, 0.04);
    const stats = pipeline.stats();
    expect(stats.adaptive.source).toBe('wall');
    expect(stats.lensScale).toBe(TIER_BUDGET.desktop.lensScaleMin);
    expect(stats.maxSteps).toBeLessThan(TIER_BUDGET.desktop.maxSteps);
    expect(seen.contexts.get('lens')!.budget.maxSteps).toBe(stats.maxSteps);
    expect(stats.lensWidth).toBe(400);
    pipeline.setLensScale(0.8);
    pipeline.render(snapshotOf(bodies, 1000), camera, DEFAULT_VIEW, 0.04);
    expect(pipeline.stats()).toMatchObject({ lensScale: 0.8, lensWidth: 640, maxSteps: TIER_BUDGET.desktop.maxSteps });
    expect(pipeline.stats().adaptive.held).toBe(true);
  });
});

describe('still frames', () => {
  const run = (pipeline: ReturnType<typeof createPipeline>, frames: number, t = 0): void => {
    const snapshot = snapshotOf(bodies, t);
    for (let i = 0; i < frames; i++) pipeline.render(snapshot, camera, DEFAULT_VIEW, 0.016);
  };

  it('average shifted frames up to the limit, then stop drawing the lens stage', () => {
    const jitters: number[][] = [];
    const { fake, seen, pipeline } = setUp((s) => [layer(s, 'lens', 'lens', 0, (ctx) => void jitters.push(Array.from(lensJitter(ctx)))), layer(s, 'bodies', 'scene', 0), layer(s, 'output', 'post', 0)]);
    run(pipeline, 1);
    expect(pipeline.stats()).toMatchObject({ still: false, accumulated: 0 });
    run(pipeline, ACCUM_FRAMES + 10);
    expect(pipeline.stats()).toMatchObject({ still: true, accumulated: ACCUM_FRAMES });
    // One moving frame, then exactly ACCUM_FRAMES lens draws; the scene stage is drawn every frame.
    expect(seen.draws.filter((id) => id === 'lens')).toHaveLength(1 + ACCUM_FRAMES);
    expect(seen.draws.filter((id) => id === 'bodies')).toHaveLength(1 + ACCUM_FRAMES + 10);
    // The moving frame and the first still frame are not shifted; the others are, each differently.
    expect(jitters[0]).toEqual([0, 0]);
    expect(jitters[1]).toEqual([0, 0]);
    expect(new Set(jitters.slice(2).map((j) => j.join(','))).size).toBe(ACCUM_FRAMES - 1);
    // The first frame of the average is copied in, the rest are blended; the distance is written once.
    const accumulate = fake.log.filter((line) => line === 'state blend alpha' || line.startsWith('pass pipeline accumulate') || line.startsWith('pass pipeline distance'));
    expect(accumulate.filter((line) => line.startsWith('pass pipeline accumulate'))).toHaveLength(ACCUM_FRAMES);
    expect(accumulate.filter((line) => line === 'state blend alpha')).toHaveLength(ACCUM_FRAMES - 1);
    expect(accumulate.filter((line) => line.startsWith('pass pipeline distance'))).toHaveLength(2);
  });

  it('keep drawing the lens stage while it prepares the program for several holes, and start over on its first full frame (Rev 10)', () => {
    // A stand-in for the lens layer of plan T04 Rev 8: it raises the flag on its first draw and
    // finds the program ready on its 60th draw, which it then draws with the flag still up at the
    // frame's start, lowering it before the draw as the real layer does. Before Rev 10 the
    // average finished after ACCUM_FRAMES draws and the 60th draw never came.
    const READY_AT = 60;
    let lensDraws = 0;
    let full = 0;
    const { fake, seen, pipeline } = setUp((s) => [
      layer(s, 'lens', 'lens', 0, () => {
        lensDraws++;
        if (lensDraws === 1) setLensPreparing(true);
        if (lensDraws === READY_AT) setLensPreparing(false);
        if (lensDraws >= READY_AT) full++;
      }),
      layer(s, 'bodies', 'scene', 0),
      layer(s, 'output', 'post', 0),
    ]);
    try {
      run(pipeline, READY_AT + 2 * ACCUM_FRAMES);
      expect(READY_AT).toBeGreaterThan(ACCUM_FRAMES + 1);
      // Drawn every frame up to the first full one, then exactly an average's worth more.
      expect(lensDraws).toBe(READY_AT + ACCUM_FRAMES - 1);
      expect(full).toBe(ACCUM_FRAMES);
      expect(pipeline.stats()).toMatchObject({ still: true, accumulated: ACCUM_FRAMES });
      expect(seen.draws.filter((id) => id === 'bodies')).toHaveLength(READY_AT + 2 * ACCUM_FRAMES);
      // Each frame while preparing replaced the average and the distance; so did the first full
      // frame (one distance pass a frame up to it, none after, as for an ordinary average).
      const distance = fake.log.filter((line) => line.startsWith('pass pipeline distance'));
      expect(distance).toHaveLength(READY_AT);
    } finally {
      setLensPreparing(false);
    }
  });

  it('start over when anything changes, when the context comes back, and after a capture', async () => {
    const { fake, pipeline } = setUp(standard);
    run(pipeline, 10);
    expect(pipeline.stats().accumulated).toBe(9);
    run(pipeline, 1, 0.5);
    expect(pipeline.stats()).toMatchObject({ still: false, accumulated: 0 });
    run(pipeline, 5, 0.5);
    expect(pipeline.stats().accumulated).toBe(5);
    fake.restore();
    run(pipeline, 1, 0.5);
    expect(pipeline.stats().accumulated).toBe(0);
    run(pipeline, 4, 0.5);
    expect(pipeline.stats().accumulated).toBe(4);
    await pipeline.capture(64, 32);
    run(pipeline, 1, 0.5);
    expect(pipeline.stats().accumulated).toBe(0);
  });

  it('never start while the camera says it is moving, while there is gas, or when switched off', () => {
    const moving = setUp(standard);
    for (let i = 0; i < 5; i++) moving.pipeline.render(snapshotOf(bodies), cameraAt([0, -300, 0], 0.8, true), DEFAULT_VIEW, 0.016);
    expect(moving.pipeline.stats().still).toBe(false);

    const gas = setUp(standard);
    gas.pipeline.setFluid({ position: {}, velocity: {}, state: {}, width: 1, height: 1, count: 1, anchor: [0, 0, 0], unit: 1 });
    run(gas.pipeline, 5);
    expect(gas.pipeline.stats().still).toBe(false);

    const off = setUp(standard);
    off.pipeline.setAccumulation(false);
    run(off.pipeline, 5);
    expect(off.pipeline.stats()).toMatchObject({ still: false, accumulated: 0 });
  });

  it('use the tier maximum scale while the controller would use less', () => {
    const { fake, pipeline } = setUp(standard);
    // Forty frames that miss the budget take the scale down a step or two; then frames fit again.
    fake.frameMs = 20;
    for (let i = 0; i < 40; i++) pipeline.render(snapshotOf(bodies, i), camera, DEFAULT_VIEW, 0.02);
    fake.frameMs = 16;
    const moving = pipeline.stats().lensScale;
    expect(moving).toBeLessThan(1);
    expect(moving).toBeGreaterThan(0.6);
    run(pipeline, 3, 500);
    expect(pipeline.stats()).toMatchObject({ still: true, lensScale: 1, maxSteps: TIER_BUDGET.desktop.maxSteps });
    // The controller's own setting is untouched by the frames at rest.
    expect(pipeline.stats().adaptive.scale).toBe(moving);
    pipeline.render(snapshotOf(bodies, 501), camera, DEFAULT_VIEW, 0.02);
    expect(pipeline.stats().lensScale).toBe(moving);
  });
});

describe('capture', () => {
  it('rejects before the first frame', async () => {
    const { pipeline } = setUp(standard);
    await expect(pipeline.capture(64, 32)).rejects.toThrow(/render once/);
  });

  it('draws once at the given size and the tier maximum, and leaves the canvas alone', async () => {
    const { fake, seen, pipeline } = setUp(standard);
    pipeline.setLensScale(0.5);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    seen.draws.length = 0;
    fake.log.length = 0;
    const frame: CapturedFrame = await pipeline.capture(64, 32);
    expect(seen.draws).toEqual(['lens', 'gas', 'bodies', 'post.bloom', 'post.output', 'overlay.rings']);
    const ctx = seen.contexts.get('post.output')!;
    expect([ctx.width, ctx.height, ctx.dt]).toEqual([64, 32, 0]);
    expect(ctx.targets.lens.width).toBe(64);
    expect(ctx.budget.lensScaleMax).toBe(TIER_BUDGET.desktop.lensScaleMax);
    const output = fake.targets.find((t) => t.format === 'rgba8')!;
    expect([output.width, output.height]).toEqual([64, 32]);
    // The post and overlay stages drew into the capture's own target, not the canvas.
    const at = fake.log.lastIndexOf(`bind ${output.label}`);
    expect(at).toBeGreaterThan(-1);
    expect(fake.gfx.canvas.width).toBe(800);
    expect(frame).toMatchObject({ width: 64, height: 32, badTexels: 0 });
    expect(frame.data).toHaveLength(64 * 32 * 4);
    // The next frame is back at the canvas's size.
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    expect(seen.contexts.get('post.output')!.width).toBe(800);
  });

  it('gives the rows top first and counts texels that are not numbers', async () => {
    const { fake, pipeline } = setUp(standard);
    pipeline.render(snapshotOf(bodies), camera, DEFAULT_VIEW, 0.016);
    await pipeline.capture(2, 3);
    const output = fake.targets.find((t) => t.format === 'rgba8')!;
    const lens = fake.targets.find((t) => t.formats.length === 3)!;
    const scene = fake.targets.find((t) => t.format === 'rgba16f' && t.formats.length === 1)!;
    // Bottom row first, as the GPU gives it: row r holds the value 10 r + column.
    const bottomUp = new Uint8Array(2 * 3 * 4);
    for (let r = 0; r < 3; r++) for (let c = 0; c < 2; c++) bottomUp.fill(10 * r + c, (r * 2 + c) * 4, (r * 2 + c) * 4 + 4);
    fake.pixels.set(output.label, bottomUp);
    const lensFloats = new Float32Array(2 * 3 * 4);
    lensFloats[0] = Number.NaN;
    lensFloats[1] = Infinity; // the same texel: counted once
    lensFloats[9] = -Infinity;
    const sceneFloats = new Float32Array(2 * 3 * 4);
    sceneFloats[20] = Number.NaN;
    fake.pixels.set(lens.label, lensFloats);
    fake.pixels.set(scene.label, sceneFloats);
    const frame = await pipeline.capture(2, 3);
    expect(Array.from(frame.data.filter((_, i) => i % 4 === 0))).toEqual([20, 21, 10, 11, 0, 1]);
    expect(frame.badTexels).toBe(3);
  });
});

describe('compile', () => {
  it('waits for every shader and returns the failures instead of rejecting', async () => {
    const fake = fakeGfx();
    let calls = 0;
    (fake.gfx as { compile: Gfx['compile'] }).compile = () => {
      calls++;
      return calls <= 2 ? Promise.reject(new ShaderError(`bad shader ${calls}`, `program ${calls}`)) : Promise.resolve();
    };
    const pipeline = createPipeline(fake.gfx, [], { tier: 'laptop' });
    const failures = await pipeline.compile();
    expect(failures.map((f) => f.program)).toEqual(['program 1', 'program 2']);
    expect(calls).toBe(3);
  });

  it('then warms every program that writes several attachments, once all have linked (Rev 8, backlog D4)', async () => {
    const fake = fakeGfx();
    const order: string[] = [];
    (fake.gfx as { compile: Gfx['compile'] }).compile = () => {
      order.push('compile');
      return Promise.resolve();
    };
    (fake.gfx as { prepare: Gfx['prepare'] }).prepare = (list) => {
      order.push(list === undefined ? 'prepare every program' : 'prepare some');
      return Promise.resolve();
    };
    await createPipeline(fake.gfx, [], { tier: 'laptop' }).compile();
    expect(order).toEqual(['compile', 'prepare every program']);
  });

  it('passes on an error that is not about a shader', async () => {
    const fake = fakeGfx();
    (fake.gfx as { compile: Gfx['compile'] }).compile = () => Promise.reject(new Error('context lost'));
    await expect(createPipeline(fake.gfx, [], { tier: 'laptop' }).compile()).rejects.toThrow('context lost');
  });
});
