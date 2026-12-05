// Small builders shared by the pipeline's tests: a snapshot from a list of bodies, a camera
// looking along an axis, and a stand-in for the graphics kit that records what it is asked to
// do. No GPU: the tests that use the stand-in check the pipeline's logic (order, targets,
// sizes, what happens when a layer throws), and dev/post.html checks the pixels.
import { type CameraState, type GfxCaps } from '../../../src/contracts/render';
import { BODY_STRIDE, OFF_MASS, OFF_POS, OFF_RADIUS, type BodyMeta, type SimSnapshot } from '../../../src/contracts/sim';
import { type Vec3 } from '../../../src/contracts/math';
import { type BodyKind } from '../../../src/contracts/scene';
import { resolveFormat, type Caps, type Gfx, type Program, type Target, type TargetFormat, type TargetSpec, type UniformValues } from '../../../src/gfx/index';

export interface TestBody {
  readonly id: string;
  readonly kind: BodyKind;
  readonly pos: Vec3;
  readonly mass?: number;
  readonly radius?: number;
  readonly ghost?: boolean;
}

export function snapshotOf(bodies: readonly TestBody[], t = 0): SimSnapshot {
  const state = new Float64Array(bodies.length * BODY_STRIDE);
  const meta: BodyMeta[] = [];
  bodies.forEach((b, i) => {
    state.set(b.pos, i * BODY_STRIDE + OFF_POS);
    state[i * BODY_STRIDE + OFF_MASS] = b.mass ?? 0;
    state[i * BODY_STRIDE + OFF_RADIUS] = b.radius ?? 0;
    meta.push({ id: b.id, kind: b.kind, name: b.id, color: null, disk: null, temperature: null, polytrope: null, type: null, piloted: false, ghost: b.ghost ?? false });
  });
  return { t, rev: 1, n: bodies.length, state, meta, events: [], warpAchieved: 0, limiter: 'none', diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 }, extras: {} };
}

/** A camera at rest at `pos` looking along +y, with +x to the right and +z up. */
export function cameraAt(pos: Vec3, fovY = 0.8, moving = false): CameraState {
  return { pos, u: [1, 0, 0, 0], tetrad: [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 0, 1], [0, 0, 1, 0]], fovY, rig: 'test', moving };
}

const CAPS: GfxCaps = { colorFloat32: true, colorFloat16: true, floatLinear: true, floatBlend: true, parallelCompile: true, timerQuery: false, maxTextureSize: 8192, maxDrawBuffers: 8, renderer: null };

export interface FakeTarget extends Target {
  readonly label: string;
}

export interface FakeGfx {
  gfx: Gfx;
  /** Everything asked of the kit, in order: "bind lens", "pass pipeline compose -> scene", "clear", ... */
  readonly log: string[];
  readonly targets: FakeTarget[];
  /** What `readPixelsAsync` gives back for a target, by its label; default zeros. */
  readonly pixels: Map<string, Float32Array | Uint8Array>;
  lost: boolean;
  /** Milliseconds `timers.frameMs` reports. */
  frameMs: number;
  /** Call the listeners a restored context would call. */
  restore(): void;
  /** Every `pass`, with a copy of the uniform values it was given. */
  readonly passes: { readonly program: string; readonly target: string; readonly values: Record<string, unknown> }[];
}

/** Which float targets the stand-in GPU can draw into; a target asks for a format and gets what `resolveFormat` gives. */
export interface FakeFloats {
  readonly colorFloat32: boolean;
  readonly colorFloat16: boolean;
}

/**
 * A kit that draws nothing. Targets are named after their formats and the order they were made
 * in ("rgba16f+r32f#0"), programs after the name they were given.
 */
export function fakeGfx(width = 800, height = 600, floats: FakeFloats = { colorFloat32: true, colorFloat16: true }): FakeGfx {
  const log: string[] = [];
  const targets: FakeTarget[] = [];
  const pixels = new Map<string, Float32Array | Uint8Array>();
  const restoreListeners = new Set<() => void>();
  const canvas = { width, height };
  const chunks = new Set<string>();
  // Every GL constant reads as 0 and every GL call does nothing, except the two sizes.
  const gl = new Proxy(
    {},
    {
      get(_target, key) {
        if (key === 'drawingBufferWidth') return canvas.width;
        if (key === 'drawingBufferHeight') return canvas.height;
        if (typeof key === 'string' && /^[A-Z0-9_]+$/.test(key)) return 0;
        return (...args: unknown[]): null => {
          if (key === 'clearBufferfv') log.push(`clearBuffer ${String(args[1])} ${Array.from(args[2] as Float32Array)[0]}`);
          return null;
        };
      },
    },
  ) as WebGL2RenderingContext;

  const label = (t: Target | null): string => (t === null ? 'canvas' : (t as FakeTarget).label);
  const fake: FakeGfx = {
    log,
    targets,
    pixels,
    lost: false,
    frameMs: 16,
    restore() {
      for (const listener of restoreListeners) listener();
    },
    gfx: null as unknown as Gfx,
    passes: [],
  };

  const makeTarget = (spec: TargetSpec): FakeTarget => {
    const requested: TargetFormat[] = spec.format === undefined ? ['rgba8'] : typeof spec.format === 'string' ? [spec.format] : [...spec.format];
    const formats = requested.map((f) => resolveFormat(f, floats));
    const target = {
      label: `${formats.join('+')}#${targets.length}`,
      framebuffer: {} as WebGLFramebuffer,
      textures: formats.map(() => ({}) as WebGLTexture),
      width: spec.width,
      height: spec.height,
      formats,
      requested,
      format: formats[0]!,
      filter: spec.filter ?? 'nearest',
      depthTexture: null,
      resize(w: number, h: number): void {
        if (target.width === w && target.height === h) return;
        target.width = w;
        target.height = h;
        log.push(`resize ${target.label} ${w}x${h}`);
      },
      write(): void {},
      dispose(): void {
        log.push(`dispose ${target.label}`);
      },
    };
    targets.push(target);
    return target;
  };

  const gfx = {
    canvas,
    gl,
    caps: { ...CAPS, ...floats } as Caps,
    get lost() {
      return fake.lost;
    },
    onLost: () => () => undefined,
    onRestore(listener: () => void) {
      restoreListeners.add(listener);
      return () => restoreListeners.delete(listener);
    },
    registerChunk: (name: string) => void chunks.add(name),
    hasChunk: (name: string) => chunks.has(name),
    program(_vertex: string, _fragment: string, options?: { name?: string }): Program {
      const name = options?.name ?? 'program';
      return { name, status: 'ready', handle: {} as WebGLProgram, ignored: new Set<string>(), outputs: 1, ready: () => true, use: () => void log.push(`use ${name}`), attribute: () => -1, dispose: () => void log.push(`dispose ${name}`) };
    },
    compile: () => Promise.resolve(),
    warm: () => false,
    prepare: () => {
      log.push('prepare');
      return Promise.resolve();
    },
    uniforms: (program: Program) => void log.push(`uniforms ${program.name}`),
    target: makeTarget,
    doubleTarget: () => {
      throw new Error('not used');
    },
    dataTexture: () => {
      throw new Error('not used');
    },
    bind: (target: Target | null) => void log.push(`bind ${label(target)}`),
    clear: (_r?: number, _g?: number, _b?: number, _a?: number, depth?: boolean) => void log.push(depth ? 'clear colour and depth' : 'clear colour'),
    state: (spec?: { blend?: string; depthTest?: boolean }) => {
      if (spec?.blend && spec.blend !== 'none') log.push(`state blend ${spec.blend}`);
      if (spec?.depthTest) log.push('state depth');
    },
    drawFullscreen: () => void log.push('draw'),
    pass: (program: Program, target: Target | null, values?: UniformValues) => {
      log.push(`pass ${program.name} -> ${label(target)}`);
      fake.passes.push({ program: program.name, target: label(target), values: { ...values } });
    },
    geometry: () => {
      throw new Error('not used');
    },
    points: () => {
      throw new Error('not used');
    },
    quads: () => {
      throw new Error('not used');
    },
    drawTiled: () => undefined,
    readPixelsAsync(target: Target | null) {
      const key = label(target);
      const w = target ? target.width : canvas.width;
      const h = target ? target.height : canvas.height;
      const float = target !== null && target.format !== 'rgba8';
      return Promise.resolve(pixels.get(key) ?? (float ? new Float32Array(w * h * 4) : new Uint8Array(w * h * 4)));
    },
    readFloatsAsync: () => Promise.reject(new Error('not used')),
    timers: {
      gpu: false,
      frame: () => undefined,
      get frameMs() {
        return fake.frameMs;
      },
      get frameMeanMs() {
        return fake.frameMs;
      },
      begin: () => undefined,
      end: () => undefined,
      last: () => null,
      mean: () => null,
    },
    runSelfTest: () => Promise.reject(new Error('not used')),
    dispose: () => undefined,
  };
  fake.gfx = gfx as unknown as Gfx;
  return fake;
}
