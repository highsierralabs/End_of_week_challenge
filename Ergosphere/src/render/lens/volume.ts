// The lensed gas volume, the lens pass's side (plan T04 Rev 7, with T23 Rev 6; backlog B2): where
// near a hole the march gathers the light of the fluid, how that light is laid out on the GPU,
// and the hand-over of what the march gathered to the gas layer of the scene stage.
//
// The one thing to know before changing anything: three parties meet here and none imports the
// others. The lens layer decides where the volume is (a cube round one hole, as wide as the
// region its rays are marched in) and calls the source; the source (the gas layer, plan T23)
// fills an atlas of slices with the gas's emission and returns it; the march reads the atlas and
// writes the gas's light into a target of its own, which it publishes here for the gas layer to
// add to its splats before the display stretch. A publication is taken once: a frame whose lens
// pass did not draw (a failed layer, a still picture) hands the gas layer nothing, and the gas is
// then drawn as splats alone. No GL calls here; tested in Node.
import { type Vec3 } from '../../contracts/math';
import { type FrameContext, type QualityTier } from '../../contracts/render';

/**
 * Cells along each edge of the volume, per tier: the cube is twice the tier's far limit wide,
 * so a cell is about 0.94 M on the desktop tier (30 M), 1.25 M on the laptop tier (25 M) and
 * 1 M on the ultra tier (40 M). The phone tier has no volume: its 2,048 particles would fill a
 * coarse grid with grain, and its lens pass has the least time to spare.
 */
export const LENS_GAS_CELLS: Readonly<Record<QualityTier, number>> = { phone: 0, laptop: 40, desktop: 64, ultra: 80 };

/**
 * Most samples of the volume (and skips over empty blocks) taken within one step of the march.
 * A step is at most about 15 M inside the volume; a step longer than LENS_GAS_SPREAD samples is
 * sampled more sparsely than LENS_GAS_SAMPLE_CELLS.
 */
export const LENS_GAS_MAX_SAMPLES = 32;
export const LENS_GAS_SPREAD = 24;

/** Samples are about this many cells apart along a ray: the grid's own resolution. */
export const LENS_GAS_SAMPLE_CELLS = 1;

/**
 * Cells along each edge of a block of the coarse occupancy grid the lens layer builds from the
 * atlas each frame. A sample in a block with no gas in it or within one cell of it skips to the
 * block's far side along the ray: most of the volume is empty.
 */
export const LENS_GAS_BLOCK = 4;

/** Blocks along each edge of the occupancy grid. */
export function lensGasBlocks(cells: number): number {
  return Math.ceil(cells / LENS_GAS_BLOCK);
}

/** Where the lens pass gathers gas: a cube in lens coordinates (setup.ts), made of `cells`^3 cells. */
export interface LensGasGrid {
  /** Centre, lens coordinates: the hole the fluid is anchored on. */
  readonly centre: Vec3;
  /** Half the cube's edge, lens units. Rays are marched wherever they pass this close to the hole. */
  readonly halfSize: number;
  readonly cells: number;
}

/** What the lens layer hands the source each frame. Sim lengths and directions are Float64. */
export interface LensGasFrame {
  readonly ctx: FrameContext;
  /** Sim position of the lens origin, sim lengths per lens unit, and the rotation from the scene's axes to lens axes (row-major). */
  readonly origin: Vec3;
  readonly unit: number;
  readonly rot: readonly number[];
  readonly grid: LensGasGrid;
}

/**
 * The emission the source deposited, as an atlas of `cells` slices of `cells` by `cells` texels,
 * `tiles` slices to a row (`lensGasTile`). Texel values are per lens unit of path, already times
 * the gas layer's accumulation scale, so that the march's sum is in the gas layer's units:
 * - `emission` (RGBA16F, linear): E, E vx, E vy, E vz, with v the gas velocity in units of c, lens axes;
 * - `colour` (RGBA16F, linear): E log2(T), with T the shown temperature before any shift.
 */
export interface LensGasVolume {
  readonly emission: WebGLTexture;
  readonly colour: WebGLTexture;
  readonly tiles: number;
  readonly width: number;
  readonly height: number;
}

export interface LensGasSource {
  /** Deposit this frame's gas into the grid; null when there is nothing to deposit. May bind targets of its own. */
  volume(frame: LensGasFrame): LensGasVolume | null;
}

let source: LensGasSource | null = null;

/** The gas layer names itself the source (null takes it back). */
export function setLensGasSource(next: LensGasSource | null): void {
  source = next;
}

export function lensGasSource(): LensGasSource | null {
  return source;
}

/** Slices to a row of the atlas: the smallest square that holds them all. */
export function lensGasTiles(cells: number): number {
  return cells > 0 ? Math.ceil(Math.sqrt(cells)) : 0;
}

/** Texel of the atlas where cell (0, 0) of slice `z` lies: the shader's `lensGasTile`. */
export function lensGasTile(z: number, tiles: number, cells: number): [number, number] {
  return [(z % tiles) * cells, Math.floor(z / tiles) * cells];
}

/**
 * Cell coordinates of a lens position: cell i spans [i, i + 1) along each axis, the grid's
 * centre at cells / 2. The deposit and the march both use this.
 */
export function lensGasCellOf(x: Vec3, grid: LensGasGrid): Vec3 {
  const cell = (2 * grid.halfSize) / grid.cells;
  const h = grid.cells / 2;
  return [(x[0] - grid.centre[0]) / cell + h, (x[1] - grid.centre[1]) / cell + h, (x[2] - grid.centre[2]) / cell + h];
}

/** What the march gathered this frame, for the gas layer. */
export interface LensGasOutput {
  /** RGBA16F at the lens target's size: the gas's light, in the gas layer's accumulated units. */
  readonly texture: WebGLTexture;
  readonly width: number;
  readonly height: number;
  /** Counts publications, so that one is taken once. */
  readonly serial: number;
}

let published: LensGasOutput | null = null;
let serial = 0;
let taken = 0;

/** The lens layer: this frame's march gathered gas into `texture`. */
export function publishLensGas(texture: WebGLTexture, width: number, height: number): void {
  serial++;
  published = { texture, width, height, serial };
}

/** The gas layer: what this frame's lens pass gathered, once; null when it gathered nothing since the last take. */
export function takeLensGas(): LensGasOutput | null {
  if (!published || published.serial === taken) return null;
  taken = published.serial;
  return published;
}

/** Forget any publication (a lost context, a test). */
export function resetLensGas(): void {
  published = null;
  taken = serial;
}
