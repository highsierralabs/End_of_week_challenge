// What a render layer is handed each frame, the quality tiers and their budgets, and the frame
// of reference that keeps Float32 honest (architecture.md sections 4 and 7). FROZEN: a change
// here is a contract change request recorded in plans/T00-foundation.md.
//
// The one thing to know before changing anything: no absolute simulation coordinate may reach a
// shader. Every position goes through `toRender` (Float64 subtraction of the frame's origin,
// then scaling) before it is put in a Float32 uniform or buffer. A layer keeps nothing in render
// units from one frame to the next, because the origin may move between frames.
import { type GwHistory } from './gw';
import { type Mat3, type Vec3, type Vec4 } from './math';
import { type ViewSettings } from './scene';
import { type SimSnapshot } from './sim';
import { type FluidTextures } from './sph';

export const QUALITY_TIERS = ['phone', 'laptop', 'desktop', 'ultra'] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export interface TierBudget {
  /** Range of the lens stage's resolution as a fraction of the canvas, per axis. */
  readonly lensScaleMin: number;
  readonly lensScaleMax: number;
  /** Most integration steps one ray may take. */
  readonly maxSteps: number;
  /** Rays that stay farther than this many M from every hole take the weak-field shortcut. */
  readonly farLimitM: number;
  /** Texels along an edge of the sky cube. */
  readonly skyCube: number;
  /** Size of the fluid's particle pool. A power of two. */
  readonly fluidParticles: number;
  readonly targetFps: number;
  /** Cap on the device pixel ratio the canvas is created with. */
  readonly maxPixelRatio: number;
  /** Wall milliseconds per frame the worker may spend integrating. */
  readonly workerMs: number;
}

/** A tier changes cost, never physics (architecture.md section 7). */
export const TIER_BUDGET: Readonly<Record<QualityTier, TierBudget>> = {
  phone: { lensScaleMin: 0.25, lensScaleMax: 0.5, maxSteps: 128, farLimitM: 20, skyCube: 512, fluidParticles: 2048, targetFps: 30, maxPixelRatio: 1.5, workerMs: 8 },
  laptop: { lensScaleMin: 0.35, lensScaleMax: 0.75, maxSteps: 200, farLimitM: 25, skyCube: 1024, fluidParticles: 8192, targetFps: 30, maxPixelRatio: 1.5, workerMs: 8 },
  desktop: { lensScaleMin: 0.5, lensScaleMax: 1, maxSteps: 300, farLimitM: 30, skyCube: 2048, fluidParticles: 16384, targetFps: 60, maxPixelRatio: 2, workerMs: 8 },
  ultra: { lensScaleMin: 1, lensScaleMax: 1, maxSteps: 400, farLimitM: 40, skyCube: 2048, fluidParticles: 32768, targetFps: 60, maxPixelRatio: 2, workerMs: 8 },
};

/** The stages of a frame, in the order they are drawn. */
export const STAGES = ['lens', 'scene', 'post', 'overlay'] as const;
export type Stage = (typeof STAGES)[number];

/** Names of the shared GLSL chunks and the plan that owns each. Include with `#include <name>`. */
export const GLSL_CHUNKS = {
  kerr: 'T02',
  lensmap: 'T02',
  disk: 'T03',
  blackbody: 'T03',
  tonemap: 'T06',
  sphkernel: 'T21',
} as const;
export type GlslChunkName = keyof typeof GLSL_CHUNKS;

/** Where the GPU's origin is this frame and how long its unit is. */
export interface RenderFrame {
  /** Scene position of the render origin, sim units, Float64. */
  readonly origin: Vec3;
  /** Sim lengths per render unit: normally the focused hole's mass, so its horizon is of order 1. */
  readonly unit: number;
  /** The hole the frame is centred on, if any. */
  readonly holeId: string | null;
}

/** A scene position in render units, relative to the frame's origin. Safe to store as Float32. */
export function toRender(frame: RenderFrame, pos: Vec3): Vec3 {
  return [(pos[0] - frame.origin[0]) / frame.unit, (pos[1] - frame.origin[1]) / frame.unit, (pos[2] - frame.origin[2]) / frame.unit];
}

/**
 * The camera as an observer (architecture.md section 5.2). Everything is Float64 in the scene's
 * Kerr-Schild coordinates; the lens pass converts.
 */
export interface CameraState {
  /** Scene position, sim units. */
  readonly pos: Vec3;
  /** Four-velocity (t, x, y, z components). A slice observer's for the free camera, the ship's for the ship. */
  readonly u: Vec4;
  /**
   * Orthonormal tetrad, contravariant components (t, x, y, z): `tetrad[0]` is `u`, then right,
   * up and forward. A pixel at normalised offsets (x, y) from the centre looks along
   * `forward + x tan(fovX/2) right + y tan(fovY/2) up`.
   */
  readonly tetrad: readonly [Vec4, Vec4, Vec4, Vec4];
  /** Vertical field of view, radians. */
  readonly fovY: number;
  /** Id of the rig that produced it. */
  readonly rig: string;
  /** True while the visitor or a transition is moving the camera (the pipeline may lower resolution). */
  readonly moving: boolean;
}

/** What the graphics kit found out about this GPU (T01 fills it in). */
export interface GfxCaps {
  /** RGBA32F can be rendered to. Without it the fluid is unavailable. */
  readonly colorFloat32: boolean;
  /** RGBA16F can be rendered to. Without it there is no HDR and the app says so. */
  readonly colorFloat16: boolean;
  /** 32F textures can be sampled with linear filtering. */
  readonly floatLinear: boolean;
  /** Float targets can be blended into. */
  readonly floatBlend: boolean;
  readonly parallelCompile: boolean;
  readonly timerQuery: boolean;
  readonly maxTextureSize: number;
  readonly maxDrawBuffers: number;
  /** The GPU's name when the browser tells, for the settings panel and bug reports. */
  readonly renderer: string | null;
}

/**
 * The least a layer may assume about the graphics kit. T01's `Gfx` extends this with programs,
 * targets and draw helpers; a layer declares `create(gfx: Gfx)` with T01's type.
 */
export interface GfxCore {
  readonly gl: WebGL2RenderingContext;
  readonly caps: GfxCaps;
}

/** The least a layer may assume about a render target. T01's target type extends this. */
export interface TargetCore {
  readonly framebuffer: WebGLFramebuffer | null;
  /** Colour attachments in order. */
  readonly textures: readonly WebGLTexture[];
  readonly width: number;
  readonly height: number;
}

/** The targets the pipeline owns. The pipeline binds the right one before a layer draws. */
export interface StageTargets {
  /** Scaled. Attachment 0: HDR colour. Attachment 1: coordinate distance of the first opaque hit, in render units (a large number for sky). */
  readonly lens: TargetCore;
  /** Full size HDR colour with a depth buffer, already holding the upsampled lens picture when the scene stage starts. */
  readonly scene: TargetCore;
  /** The lens stage's hit distance upsampled to full size, for layers that test against it. */
  readonly lensDistance: WebGLTexture;
}

/** The star map (T05), handed to the pipeline by the app shell. */
export interface SkyResource {
  /** HDR cube map in the equatorial J2000 frame. */
  readonly cube: WebGLTexture;
  /** Rotation from the sky's frame to the scene's. */
  readonly toSim: Mat3;
}

/** Everything a layer may read while drawing one frame. */
export interface FrameContext {
  readonly gfx: GfxCore;
  readonly tier: QualityTier;
  /** The tier's budget with this frame's adaptive values (lens scale, step cap) applied to `lensScaleMax` and `maxSteps`. */
  readonly budget: TierBudget;
  /** Simulation time of the snapshot, and wall seconds since the previous frame. */
  readonly time: number;
  readonly dt: number;
  readonly camera: CameraState;
  readonly frame: RenderFrame;
  readonly snapshot: SimSnapshot;
  readonly view: ViewSettings;
  readonly targets: StageTargets;
  /** Size of the canvas in device pixels. */
  readonly width: number;
  readonly height: number;
  /** Indices into the snapshot of the bodies the lens stage draws as spheres this frame (at most MAX_SPHERES). The bodies layer skips these. */
  readonly lensSpheres: readonly number[];
  /** Id of the selected body, for highlights. */
  readonly selection: string | null;
  readonly sky: SkyResource | null;
  /** The fluid's particle textures while a pool is alive. */
  readonly fluid: FluidTextures | null;
  /** The wave history, once a system provides one. */
  readonly gw: GwHistory | null;
}

export interface RenderLayer {
  resize?(width: number, height: number): void;
  /** Draw into the stage's target, which is already bound with its viewport set. */
  draw(ctx: FrameContext): void;
  dispose(): void;
}

export interface RenderLayerDef {
  readonly id: string;
  readonly stage: Stage;
  /** Layers of a stage draw in ascending order. */
  readonly order: number;
  /** Method syntax on purpose: an implementation may narrow `gfx` to T01's full `Gfx`. */
  create(gfx: GfxCore): RenderLayer;
}
