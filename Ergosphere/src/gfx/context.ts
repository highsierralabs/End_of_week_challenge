// `createGfx`: make the WebGL2 context, probe it, and put the kit's parts together behind the
// `Gfx` interface. Also the handling of a lost and restored context.
//
// The one thing to know before changing anything: after `webglcontextrestored` the order is
// fixed. First the extensions are asked for again (a new context has none enabled), then every
// kit resource rebuilds itself in the order it was made, and only then are the `onRestore`
// listeners called, so a listener can already draw into the kit's targets with the kit's
// programs. Rebuilt targets are empty: whoever owns their contents refills them in a listener.
import { probe } from './caps';
import { ChunkRegistry, expandShader } from './chunks';
import { FullscreenTriangle, GeometryImpl } from './geometry';
import { QUAD_CHUNK, SELFTEST_CHUNK } from './kit.glsl';
import { track, type Kit, type Resource } from './kit';
import { ProgramImpl } from './program';
import { readPixelsAsync } from './readback';
import { runSelfTest } from './selftest';
import { DataTextureImpl, DoubleTargetImpl, TargetImpl } from './target';
import { tileCount, tileStart } from './tiles';
import { TimersImpl } from './timers';
import { nextFrame, warmAttachments } from './warm';
import {
  GfxError,
  type DataTexture,
  type DataTextureSpec,
  type DoubleTarget,
  type Geometry,
  type GeometrySpec,
  type Gfx,
  type Program,
  type ProgramOptions,
  type Rect,
  type SelfTestOptions,
  type StateSpec,
  type Target,
  type TargetSpec,
  type UniformValues,
} from './types';
import { findUniform, setUniform } from './uniforms';

export interface GfxOptions {
  /** Give the canvas itself a depth buffer. Default false: the frame is composed in targets. */
  readonly depth?: boolean;
}

function asProgram(program: Program): ProgramImpl {
  if (!(program instanceof ProgramImpl)) throw new GfxError('That program was not made by this kit.');
  return program;
}

/**
 * Make the kit for a canvas. Throws `GfxError` when the browser gives no WebGL2 context.
 * The context is made without antialiasing or alpha and asks for the fast GPU: the picture is
 * composed in float targets and copied to the canvas at the end.
 */
export function createGfx(canvas: HTMLCanvasElement | OffscreenCanvas, options: GfxOptions = {}): Gfx {
  const gl = canvas.getContext('webgl2', {
    antialias: false,
    alpha: false,
    depth: options.depth ?? false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  }) as WebGL2RenderingContext | null;
  if (!gl) throw new GfxError('This browser has no WebGL2, which is needed to draw anything here.');

  const first = probe(gl);
  const kit: Kit = {
    gl,
    caps: first.caps,
    ext: first.ext,
    lost: gl.isContextLost(),
    resources: new Set<Resource>(),
    bound: null,
    viewWidth: gl.drawingBufferWidth,
    viewHeight: gl.drawingBufferHeight,
    readLayouts: new Map(),
  };

  const chunks = new ChunkRegistry();
  chunks.register('quad', QUAD_CHUNK);
  chunks.register('selftest', SELFTEST_CHUNK);
  const programs = new Set<ProgramImpl>();
  /** Targets of 1 x 1 texel with 1, 2, ... rgba8 attachments, for `warm` (Rev 3). */
  const probes = new Map<number, TargetImpl>();
  const timers = new TimersImpl(kit);
  const triangle = new FullscreenTriangle(kit);
  const lostListeners = new Set<() => void>();
  const restoreListeners = new Set<() => void>();

  const baseState = (): void => {
    // Rows of any width, also one-channel 8-bit ones, without padding.
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);
  };
  baseState();
  track(kit, triangle);

  const bind = (target: Target | null): void => {
    kit.bound = target;
    kit.viewWidth = target ? target.width : gl.drawingBufferWidth;
    kit.viewHeight = target ? target.height : gl.drawingBufferHeight;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target ? target.framebuffer : null);
    gl.viewport(0, 0, kit.viewWidth, kit.viewHeight);
    gl.disable(gl.SCISSOR_TEST);
  };

  const uniforms = (program: Program, values: UniformValues): void => {
    const p = asProgram(program);
    p.use();
    if (p.status !== 'ready' || !p.handle) return;
    for (const name in values) {
      const value = values[name];
      if (value === undefined) continue;
      const entry = findUniform(gl, p.handle, p.table, name);
      if (entry) setUniform(gl, entry, value);
      else p.ignored.add(name);
    }
  };

  /** Resolves when the given programs have linked; polls so that the page keeps running meanwhile. */
  const whenLinked = (list: readonly ProgramImpl[], onProgress?: (done: number, total: number) => void): Promise<void> =>
    new Promise((resolve, reject) => {
      const waiting = new Set(list);
      const total = list.length;
      const step = (): void => {
        // Without the parallel-compile extension every finish blocks for one link, so one
        // program is finished per turn and the page can paint its progress line in between.
        let budget = kit.ext.parallel ? Infinity : 1;
        for (const p of waiting) {
          if (p.status === 'pending' && !p.isComplete()) continue;
          if (p.status === 'pending' && budget <= 0) continue;
          try {
            if (p.status === 'pending') budget--;
            p.finish();
          } catch (error) {
            reject(error instanceof Error ? error : new GfxError(String(error)));
            return;
          }
          // Still pending after finish: the context is lost and the restore will start it again.
          if (p.status === 'pending') continue;
          waiting.delete(p);
          onProgress?.(total - waiting.size, total);
        }
        if (waiting.size === 0) resolve();
        else setTimeout(step, kit.lost ? 50 : 4);
      };
      step();
    });

  /**
   * Rev 3 (backlog D4): draw a linked program once into a probe with `attachments` attachments,
   * so that ANGLE's Direct3D 11 back end builds the pixel shader it will need now, at a moment
   * the caller chose, instead of at the program's first real draw (warm.ts says why).
   */
  const warm = (program: Program, attachments?: number): boolean => {
    const p = asProgram(program);
    if (kit.lost || p.status === 'failed' || p.status === 'disposed') return false;
    if (p.status === 'pending' && !p.isComplete()) return false;
    try {
      p.finish();
    } catch {
      // The error stays on the program; `use` throws it where the program is drawn.
      return false;
    }
    if (p.status !== 'ready') return false;
    if (attachments === undefined && p.outputs < 2) return false;
    const n = warmAttachments(p.outputs, kit.caps.maxDrawBuffers, attachments);
    let probe = probes.get(n);
    if (!probe) {
      probe = new TargetImpl(kit, { width: 1, height: 1, format: new Array<'rgba8'>(n).fill('rgba8') });
      track(kit, probe);
      probes.set(n, probe);
    }
    const before = kit.bound;
    // Blending does not change what is built; it is off only so the probe never blends a float output.
    const blend = gl.isEnabled(gl.BLEND);
    bind(probe);
    gl.disable(gl.BLEND);
    p.use();
    triangle.draw();
    // Hand the build to the GPU process now, not with the next frame's work.
    gl.flush();
    if (blend) gl.enable(gl.BLEND);
    // `kit.bound` is only ever set by `bind`, from a Target.
    bind(before as Target | null);
    if (n === warmAttachments(p.outputs, kit.caps.maxDrawBuffers)) p.warmed = true;
    return true;
  };

  /** Rev 3: link without blocking, then warm the multi-attachment programs one per animation frame. */
  const prepare = async (list?: readonly Program[], onProgress?: (done: number, total: number) => void): Promise<void> => {
    const chosen = (list ?? [...programs]).map(asProgram).filter((p) => p.status !== 'disposed');
    const total = chosen.length;
    let done = 0;
    const left = new Set(chosen);
    // Linking: the completion status costs nothing where the GPU compiles in parallel.
    while (left.size > 0) {
      let budget = kit.ext.parallel ? Infinity : 1;
      for (const p of [...left]) {
        if (p.status === 'disposed' || p.status === 'failed') {
          left.delete(p);
          continue;
        }
        if (kit.lost || (p.status === 'pending' && (!p.isComplete() || budget <= 0))) continue;
        if (p.status === 'pending') budget--;
        try {
          p.finish();
        } catch {
          // Kept on the program for `use`.
        }
        if (p.status === 'pending') continue;
        if (p.status !== 'ready' || p.outputs < 2 || p.warmed) {
          left.delete(p);
          onProgress?.(++done, total);
        }
      }
      // Warming: one program per frame, so the page draws between two of them.
      const next = [...left].find((p) => p.status === 'ready');
      if (next) {
        await nextFrame();
        if (next.status === 'ready' && !next.warmed && !kit.lost) warm(next);
        left.delete(next);
        onProgress?.(++done, total);
      } else if (left.size > 0) {
        await new Promise((resolve) => setTimeout(resolve, kit.lost ? 50 : 8));
      }
    }
  };

  const onLost = (event: Event): void => {
    // Without this the browser never restores the context.
    event.preventDefault();
    kit.lost = true;
    timers.reset();
    for (const listener of [...lostListeners]) listener();
  };

  const onRestored = (): void => {
    const again = probe(gl);
    kit.caps = again.caps;
    kit.ext = again.ext;
    kit.lost = false;
    kit.bound = null;
    kit.readLayouts.clear();
    baseState();
    let failure: unknown = null;
    for (const resource of [...kit.resources]) {
      try {
        resource.allocate();
      } catch (error) {
        failure ??= error;
      }
    }
    bind(null);
    for (const listener of [...restoreListeners]) {
      try {
        listener();
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure !== null) throw failure;
  };

  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);

  const gfx: Gfx = {
    canvas,
    gl,
    get caps() {
      return kit.caps;
    },
    get lost() {
      return kit.lost;
    },
    onLost(listener) {
      lostListeners.add(listener);
      return () => lostListeners.delete(listener);
    },
    onRestore(listener) {
      restoreListeners.add(listener);
      return () => restoreListeners.delete(listener);
    },

    registerChunk(name, source) {
      chunks.register(name, source);
    },
    hasChunk(name) {
      return chunks.has(name);
    },
    program(vertexSource, fragmentSource, opts: ProgramOptions = {}) {
      const name = opts.name ?? `program ${programs.size + 1}`;
      const vertex = expandShader(vertexSource, chunks, { name: `${name} (vertex)`, defines: opts.defines });
      const fragment = expandShader(fragmentSource, chunks, { name: `${name} (fragment)`, defines: opts.defines });
      const program = new ProgramImpl(kit, name, vertex, fragment);
      programs.add(program);
      track(kit, program);
      return program;
    },
    compile(onProgress) {
      for (const p of programs) if (p.status === 'disposed') programs.delete(p);
      return whenLinked([...programs].filter((p) => p.status === 'pending'), onProgress);
    },
    warm,
    prepare,
    uniforms,

    target(spec: TargetSpec): Target {
      const target = new TargetImpl(kit, spec);
      track(kit, target);
      return target;
    },
    doubleTarget(spec: TargetSpec): DoubleTarget {
      return new DoubleTargetImpl(gfx.target(spec), gfx.target(spec));
    },
    dataTexture(spec: DataTextureSpec): DataTexture {
      const texture = new DataTextureImpl(kit, spec);
      track(kit, texture);
      return texture;
    },
    bind,
    clear(r = 0, g = 0, b = 0, a = 0, depth = false) {
      gl.clearColor(r, g, b, a);
      if (depth) {
        gl.depthMask(true);
        gl.clearDepth(1);
      }
      gl.clear(depth ? gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT : gl.COLOR_BUFFER_BIT);
    },
    state(spec: StateSpec = {}) {
      const blend = spec.blend ?? 'none';
      if (blend === 'none') gl.disable(gl.BLEND);
      else {
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        if (blend === 'add') gl.blendFunc(gl.ONE, gl.ONE);
        else if (blend === 'alpha') gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      }
      if (spec.depthTest) {
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
      } else gl.disable(gl.DEPTH_TEST);
      gl.depthMask(spec.depthWrite ?? false);
      const cull = spec.cull ?? 'none';
      if (cull === 'none') gl.disable(gl.CULL_FACE);
      else {
        gl.enable(gl.CULL_FACE);
        gl.cullFace(cull === 'back' ? gl.BACK : gl.FRONT);
      }
    },

    drawFullscreen() {
      triangle.draw();
    },
    pass(program, target, values) {
      bind(target);
      if (values) uniforms(program, values);
      else program.use();
      triangle.draw();
    },
    geometry(spec: GeometrySpec): Geometry {
      const geometry = new GeometryImpl(kit, spec);
      track(kit, geometry);
      return geometry;
    },
    points(attributes, dynamic = false) {
      return gfx.geometry({ mode: 'points', attributes, dynamic });
    },
    quads(attributes, dynamic = false) {
      return gfx.geometry({ mode: 'quads', attributes, dynamic });
    },
    drawTiled(rows, each, first = 0, count = Infinity) {
      const height = kit.viewHeight;
      const n = tileCount(height, rows);
      const from = Math.max(0, Math.floor(first));
      const to = Math.min(n, from + Math.max(0, count));
      gl.enable(gl.SCISSOR_TEST);
      for (let i = from; i < to; i++) {
        const y0 = tileStart(height, n, i);
        const y1 = tileStart(height, n, i + 1);
        if (y1 <= y0) continue;
        gl.scissor(0, y0, kit.viewWidth, y1 - y0);
        each(i, y0, y1);
        // Hand each band to the GPU as its own piece of work before the next is queued.
        gl.flush();
      }
      gl.disable(gl.SCISSOR_TEST);
    },

    readPixelsAsync(target: Target | null, rect?: Rect, attachment = 0) {
      return readPixelsAsync(kit, target, rect, attachment);
    },
    async readFloatsAsync(target: Target, rect?: Rect, attachment = 0) {
      const data = await readPixelsAsync(kit, target, rect, attachment);
      if (!(data instanceof Float32Array)) throw new GfxError(`Attachment ${attachment} is ${target.formats[attachment] ?? 'missing'}, not a float format.`);
      return data;
    },

    timers,

    runSelfTest(name: string, fragmentSource: string, inputs: Float32Array, opts?: SelfTestOptions) {
      return runSelfTest(gfx, (program) => whenLinked([asProgram(program)]), name, fragmentSource, inputs, opts);
    },

    dispose() {
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
      for (const resource of [...kit.resources]) resource.release();
      kit.resources.clear();
      programs.clear();
      probes.clear();
      lostListeners.clear();
      restoreListeners.clear();
    },
  };
  return gfx;
}
