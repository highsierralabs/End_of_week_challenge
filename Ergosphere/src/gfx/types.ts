// The public types of the WebGL2 kit (plan T01): what `createGfx` returns and what its members
// take and give back. Layers, the pipeline and the fluid write against these.
//
// The one thing to know before changing anything: after a lost context is restored every GL
// object is new. The kit keeps its wrapper objects (a `Target`, a `Program`, a `Geometry`) and
// swaps the handles inside them, so callers must read `target.textures[i]` and
// `target.framebuffer` each time they draw and never keep a raw handle from one frame to the
// next.
import { type GfxCaps, type GfxCore, type TargetCore } from '../contracts/render';

/** A failure of the kit itself: no WebGL2, an incomplete framebuffer, a lost context, misuse. */
export class GfxError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'GfxError';
  }
}

/** A shader that did not compile or a program that did not link. The message carries the source around each error. */
export class ShaderError extends Error {
  constructor(
    message: string,
    /** Name of the program, as given to `program()`. */
    readonly program: string,
  ) {
    super(message);
    this.name = 'ShaderError';
  }
}

/**
 * Formats of a colour attachment or a data texture. `r16f` and `r8` exist so that a fallback
 * can be named; ask for them directly only when that is really what you want.
 */
export type TargetFormat = 'rgba8' | 'rgba16f' | 'rgba32f' | 'r32f' | 'r16f' | 'r8';
export type TextureFilter = 'nearest' | 'linear';
export type TextureWrap = 'clamp' | 'repeat';

/** What the kit found out about this GPU: the contract's `GfxCaps` plus what the kit itself needs. */
export interface Caps extends GfxCaps {
  /** `EXT_color_buffer_float` is present (the test of a real 32F target is `colorFloat32`). */
  readonly extColorBufferFloat: boolean;
  /** `EXT_color_buffer_half_float` is present. */
  readonly extColorBufferHalfFloat: boolean;
  /** The format a request for `rgba32f` is given on this GPU. Not `rgba32f` means the kit fell back. */
  readonly float32Target: TargetFormat;
  /** The format a request for `rgba16f` is given on this GPU. */
  readonly float16Target: TargetFormat;
  readonly maxColorAttachments: number;
  readonly maxTextureUnits: number;
  /** The GPU vendor when the browser tells. */
  readonly vendor: string | null;
  /** One plain sentence for each thing that is missing or replaced, for the settings panel. Empty on a full GPU. */
  readonly notes: readonly string[];
}

export type DefineValue = string | number | boolean;

export interface ProgramOptions {
  /** A name for error messages and progress. */
  readonly name?: string;
  /** `#define NAME value` lines put after `#version`. `true` defines the name alone; `false` leaves it out. */
  readonly defines?: Readonly<Record<string, DefineValue>>;
}

/** `pending` until the link has finished; `use()` on a pending program waits for it, blocking. */
export type ProgramStatus = 'pending' | 'ready' | 'failed' | 'disposed';

export interface Program {
  readonly name: string;
  readonly status: ProgramStatus;
  /** The linked program, or null while the context is lost. */
  readonly handle: WebGLProgram | null;
  /** Uniform names that were given to `uniforms()` but are not active in this program (optimised out, or misspelt). */
  readonly ignored: ReadonlySet<string>;
  /** Colour attachments its fragment shader writes: one past the highest `layout(location = n) out` (Rev 3). */
  readonly outputs: number;
  /** True when `use` would not wait for the compiler (KHR_parallel_shader_compile's completion status). Never blocks (Rev 3). */
  ready(): boolean;
  /** Make it the current program. Finishes the link first if it is still pending; throws `ShaderError` if it failed. */
  use(): void;
  /** Location of a vertex input by name, or -1. */
  attribute(name: string): number;
  dispose(): void;
}

/**
 * A value for one uniform. A texture goes to a sampler: the kit gives every sampler of a
 * program its own texture unit at link time and binds the texture there.
 */
export type UniformValue = number | boolean | ArrayLike<number> | WebGLTexture | null;
export type UniformValues = Readonly<Record<string, UniformValue | undefined>>;

export interface TargetSpec {
  readonly width: number;
  readonly height: number;
  /** One format for every colour attachment, or one per attachment. Default `rgba8`. */
  readonly format?: TargetFormat | readonly TargetFormat[];
  /** Colour attachments, 1 to 4. Default 1, or the length of `format` when that is a list. */
  readonly count?: number;
  /** `true` adds a 24-bit depth renderbuffer; `'texture'` adds a depth texture that can be sampled. */
  readonly depth?: boolean | 'texture';
  /** Default `nearest`. `linear` on a 32F attachment becomes `nearest` where `caps.floatLinear` is false. */
  readonly filter?: TextureFilter;
  /** Default `clamp`. */
  readonly wrap?: TextureWrap;
}

export interface Target extends TargetCore {
  /** The formats the attachments really have, after any fallback. */
  readonly formats: readonly TargetFormat[];
  /** The formats that were asked for. */
  readonly requested: readonly TargetFormat[];
  /** `formats[0]`. */
  readonly format: TargetFormat;
  /** The filter the attachments really have. */
  readonly filter: TextureFilter;
  readonly depthTexture: WebGLTexture | null;
  /** Change the size in place: the same wrapper and the same textures, their contents undefined afterwards. */
  resize(width: number, height: number): void;
  /** Fill one attachment from the CPU: `Float32Array` for a float format, `Uint8Array` for an 8-bit one, bottom row first. */
  write(attachment: number, data: Float32Array | Uint8Array): void;
  dispose(): void;
}

/** Two equal targets for ping-pong passes: read `read`, draw into `write`, then `swap()`. */
export interface DoubleTarget {
  readonly read: Target;
  readonly write: Target;
  swap(): void;
  resize(width: number, height: number): void;
  dispose(): void;
}

export interface DataTextureSpec {
  readonly width: number;
  readonly height: number;
  readonly format: TargetFormat;
  /** Texels bottom row first: `Float32Array` for float formats, `Uint8Array` for 8-bit ones. Null leaves it empty. */
  readonly data: Float32Array | Uint8Array | null;
  readonly filter?: TextureFilter;
  readonly wrap?: TextureWrap;
}

/** A texture filled from the CPU (a lookup table, initial particle state). The kit keeps `data` by reference and uploads it again after a context loss. */
export interface DataTexture {
  readonly texture: WebGLTexture | null;
  readonly width: number;
  readonly height: number;
  readonly format: TargetFormat;
  readonly filter: TextureFilter;
  /** Replace the contents (and, with a width and height, the size). */
  update(data: Float32Array | Uint8Array, width?: number, height?: number): void;
  dispose(): void;
}

/**
 * How a geometry's items are drawn. `quads` is instanced: every attribute is per quad, the four
 * corners come from the `quad` chunk's `quadCorner()` in the vertex shader.
 */
export type GeometryMode = 'points' | 'lines' | 'line-strip' | 'triangles' | 'triangle-strip' | 'quads';

export interface AttributeSpec {
  /** Floats, `size` per item. Kept by reference: the kit uploads it again after a context loss. */
  readonly data: Float32Array;
  readonly size: 1 | 2 | 3 | 4;
}

export interface GeometrySpec {
  readonly mode: GeometryMode;
  /** Vertex inputs by their name in the shader. */
  readonly attributes: Readonly<Record<string, AttributeSpec>>;
  /** True when `set` is called most frames. */
  readonly dynamic?: boolean;
}

export interface Geometry {
  readonly mode: GeometryMode;
  /** Items the shortest attribute holds. */
  readonly count: number;
  /** Replace one attribute's data. No allocation on the GPU unless the data grew. */
  set(name: string, data: Float32Array): void;
  /** Draw the first `count` items (default: all) with a program whose inputs are matched by name. */
  draw(program: Program, count?: number): void;
  dispose(): void;
}

export type BlendMode = 'none' | 'add' | 'alpha' | 'premultiplied';

/** The whole fixed-function state a pass needs. Anything left out is off. */
export interface StateSpec {
  readonly blend?: BlendMode;
  readonly depthTest?: boolean;
  readonly depthWrite?: boolean;
  readonly cull?: 'none' | 'back' | 'front';
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** GPU time per named pass when the timer-query extension exists, and the frame time always. */
export interface Timers {
  /** True when passes are really timed on the GPU. False: only `frameMs` means anything. */
  readonly gpu: boolean;
  /** Call once per frame with a clock reading in milliseconds; collects finished queries. */
  frame(nowMs: number): void;
  /** Wall time between the last two `frame` calls, and its running mean. */
  readonly frameMs: number;
  readonly frameMeanMs: number;
  /** Start timing a pass. Passes cannot nest: an inner `begin` is ignored, with its `end`. */
  begin(name: string): void;
  end(): void;
  /** The newest finished measurement of a pass in milliseconds, or null (none yet, or no extension). */
  last(name: string): number | null;
  /** The running mean of a pass in milliseconds, or null. */
  mean(name: string): number | null;
}

export interface SelfTestOptions {
  /** RGBA texels of input per case, 1 to 16. Default 1. Read them with `selfTestInput(j)`. */
  readonly texelsIn?: number;
  /** RGBA outputs per case, 1 to 4: the shader declares that many `layout(location = n) out vec4`. Default 1. */
  readonly outputs?: number;
  readonly defines?: Readonly<Record<string, DefineValue>>;
  /** Further uniforms of the test shader. */
  readonly uniforms?: UniformValues;
}

/** The kit. `createGfx(canvas)` makes one per canvas. */
export interface Gfx extends GfxCore {
  readonly canvas: HTMLCanvasElement | OffscreenCanvas;
  readonly caps: Caps;
  /** True between `webglcontextlost` and the end of the rebuild. Draw nothing while it is true. */
  readonly lost: boolean;
  /** Called when the context is lost. Returns a function that removes the listener. */
  onLost(listener: () => void): () => void;
  /**
   * Called after a restored context has had every kit resource rebuilt (empty targets, programs
   * compiling, data textures and geometry uploaded again): rebuild raw GL objects of your own
   * and refill targets here. Returns a function that removes the listener.
   */
  onRestore(listener: () => void): () => void;

  /** Add a named piece of GLSL for `#include <name>`. The same name with other text is an error. */
  registerChunk(name: string, source: string): void;
  hasChunk(name: string): boolean;
  /** Start compiling a program. Returns at once; see `compile` and `Program.use`. */
  program(vertexSource: string, fragmentSource: string, options?: ProgramOptions): Program;
  /**
   * Resolves when every program started so far has linked, without blocking the page where the
   * GPU can compile in parallel. Rejects with the first `ShaderError`.
   */
  compile(onProgress?: (done: number, total: number) => void): Promise<void>;
  /**
   * Draw a linked program once into a target of 1 x 1 texel with `attachments` colour attachments
   * (default: as many as it writes), outside any frame, so that its real first draw does not
   * stall: on ANGLE's Direct3D 11 back end a program writing two or more attachments is built
   * again at its first draw, blocking the GPU process for up to seconds (warm.ts). Returns false,
   * drawing nothing, while the program is still compiling, failed or the context is lost. Pass
   * the attachment count the real draw binds. Draws nothing for a one-attachment program unless
   * `attachments` is given. Rev 3.
   */
  warm(program: Program, attachments?: number): boolean;
  /**
   * Wait, without blocking the page, until each program (default: every program started so far)
   * has linked, then warm those that write two or more attachments, one per animation frame.
   * Never rejects: a failed program keeps its error for `use` to throw. Rev 3.
   */
  prepare(programs?: readonly Program[], onProgress?: (done: number, total: number) => void): Promise<void>;
  /** Set uniforms of a program by name. Makes it the current program. Names the program lacks are noted in `program.ignored`. */
  uniforms(program: Program, values: UniformValues): void;

  target(spec: TargetSpec): Target;
  doubleTarget(spec: TargetSpec): DoubleTarget;
  dataTexture(spec: DataTextureSpec): DataTexture;
  /** Bind a target (null: the canvas) for drawing and set the viewport to all of it. Turns the scissor off. */
  bind(target: Target | null): void;
  /** Clear the bound target: every colour attachment, and the depth buffer when `depth` is true. */
  clear(r?: number, g?: number, b?: number, a?: number, depth?: boolean): void;
  /** Set blend, depth and cull state as a whole. */
  state(spec?: StateSpec): void;

  /** Draw the full-screen triangle with the current program (pair it with `FULLSCREEN_VERT`). */
  drawFullscreen(): void;
  /** Bind `target`, use `program`, set `values`, draw the full-screen triangle. State is left as it is. */
  pass(program: Program, target: Target | null, values?: UniformValues): void;
  geometry(spec: GeometrySpec): Geometry;
  /** A geometry drawn as points. */
  points(attributes: GeometrySpec['attributes'], dynamic?: boolean): Geometry;
  /** A geometry drawn as instanced quads. */
  quads(attributes: GeometrySpec['attributes'], dynamic?: boolean): Geometry;
  /**
   * Split the bound target into `rows` horizontal bands and call `each` once per band with the
   * scissor set to it, so one long pass becomes several short draw calls (architecture section
   * 7). `each` draws; the viewport stays whole, so `gl_FragCoord` is the same as untiled.
   * `first` and `count` draw only some of the bands, for a pass spread over several frames.
   */
  drawTiled(rows: number, each: (index: number, y0: number, y1: number) => void, first?: number, count?: number): void;

  /**
   * Read a rectangle (default: everything) of one colour attachment without stalling the frame:
   * through a pixel-pack buffer and a fence. Always four channels per texel, bottom row first:
   * a `Float32Array` for a float format, a `Uint8Array` for an 8-bit one or the canvas (null).
   */
  readPixelsAsync(target: Target | null, rect?: Rect, attachment?: number): Promise<Float32Array | Uint8Array>;
  /** `readPixelsAsync` for a float target; rejects if the target is not float. */
  readFloatsAsync(target: Target, rect?: Rect, attachment?: number): Promise<Float32Array>;

  readonly timers: Timers;

  /**
   * Evaluate a fragment shader once per case on the GPU and read the results back, to compare a
   * GLSL function with its TypeScript reference. See `selftest.ts` for the shader's side.
   * `inputs` holds `4 * texelsIn` floats per case; the result holds `4 * outputs` per case.
   * Rejects where RGBA32F cannot be rendered to: half floats would not test anything.
   */
  runSelfTest(name: string, fragmentSource: string, inputs: Float32Array, options?: SelfTestOptions): Promise<Float32Array>;

  /** Delete everything the kit made and stop listening to the canvas. */
  dispose(): void;
}
