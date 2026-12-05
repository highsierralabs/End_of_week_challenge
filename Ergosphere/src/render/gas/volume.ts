// The gas as a lensed volume, the gas layer's side (plan T23 Rev 6, with T04 Rev 7; backlog B2):
// which particles go into the lens pass's grid instead of being drawn as splats, and the numbers
// that take a particle from the fluid's textures into a cell of that grid. No GL: tested in Node.
// The deposit pass is deposit.ts; the grid itself, its atlas and the march are T04's
// (src/render/lens/volume.ts).
//
// The one thing to know before changing anything: every particle's light is split between the
// two ways of drawing it by one weight, `gasVolumeWeight`, which the splat shader and the deposit
// shader both compute from the same uniforms (its GLSL twin of the same name is in the `gas`
// chunk). The splat keeps 1 - w of the light, the volume gets w, so nothing is drawn twice or
// lost at the volume's edge, and both carry the same temperature, g^4 and display stretch. The
// weight is zero for a particle whose kernel would reach outside the grid, for one too diffuse
// for the grid's cells (its kernel spans more than the deposit's few slices) and for a star still
// whole, which keeps its own, unstretched light as splats.
import { type Vec3 } from '../../contracts/math';
import { type FluidTextures } from '../../contracts/sph';
import { type LensGasFrame } from '../lens/volume';
import { GAS_ACCUM_SCALE } from './physics';

export const GAS_VOLUME = {
  /** A particle's kernel is never narrower than this many cells in the grid: below it the cells would sample it unevenly. */
  minHCells: 1,
  /** The volume takes particles whose smoothing length is up to `hLoCells` cells, fading out to none at `hHiCells`. */
  hLoCells: 1.5,
  hHiCells: 2,
  /** The volume takes particles whose kernel (2 h) stays within `edgeIn` of the grid's half edge, fading out to none at `edgeOut`. */
  edgeIn: 0.7,
  edgeOut: 0.95,
} as const;

/** Slices one particle's kernel can touch: 2 h of at most hHiCells either side of its own. */
export const GAS_VOLUME_SLICES = 2 * Math.ceil(2 * GAS_VOLUME.hHiCells) + 1;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The share of a particle's light that goes into the volume, 0 to 1. `rel`: the particle from
 * the grid's centre and `h` its smoothing length, both in the fluid's length unit; `stretch`: the
 * share of its pool's light the display stretch acts on (debris 1, a star still whole 0);
 * `halfSize` and `cell`: the grid's half edge and cell in the same unit; `on`: the volume is used
 * this frame. Twin of the `gas` chunk's gasVolumeWeight.
 */
export function gasVolumeWeight(rel: Vec3, h: number, stretch: number, halfSize: number, cell: number, on: boolean): number {
  if (!on || !(cell > 0) || !(halfSize > 0)) return 0;
  const hEff = Math.max(h, GAS_VOLUME.minHCells * cell);
  const r = Math.hypot(rel[0], rel[1], rel[2]);
  const inner = 1 - smoothstep(GAS_VOLUME.edgeIn * halfSize, GAS_VOLUME.edgeOut * halfSize, r + 2 * hEff);
  const compact = 1 - smoothstep(GAS_VOLUME.hLoCells * cell, GAS_VOLUME.hHiCells * cell, hEff);
  return Math.min(1, Math.max(0, stretch)) * inner * compact;
}

/** The grid of this frame in the fluid's terms, kept for the splats of the same frame. */
export interface GasVolumeState {
  /** True once the deposit for this frame was made. */
  on: boolean;
  /** The grid's centre relative to the fluid's anchor, and its half edge and cell, in the fluid's length unit. */
  readonly centre: Float32Array;
  halfSize: number;
  cell: number;
  cells: number;
  tiles: number;
  /** Rotation from the scene's axes to the grid's (lens) axes, row-major (the kit transposes it for GLSL; Rev 8). */
  readonly rot: Float32Array;
  /**
   * Light per particle into emission per lens unit of path: A s^2 / c^3, with A the gas layer's
   * accumulation scale of this frame (GAS_ACCUM_SCALE by default; Rev 9, physics.ts
   * gasAccumScale), s the lens units per fluid unit and c a cell in lens units (kernel values come
   * per cell^3).
   */
  depositScale: number;
}

export function createGasVolumeState(): GasVolumeState {
  return { on: false, centre: new Float32Array(3), halfSize: 0, cell: 0, cells: 0, tiles: 0, rot: new Float32Array(9), depositScale: 0 };
}

/**
 * Fill `out` from the lens pass's grid and the fluid's frame, in Float64: the grid's centre goes
 * from lens coordinates to the scene and then to the fluid's anchor-relative unit. False when the
 * numbers cannot be used (no unit, a degenerate grid).
 */
export function packGasVolume(frame: LensGasFrame, fluid: FluidTextures, tiles: number, out: GasVolumeState, accumScale: number = GAS_ACCUM_SCALE): boolean {
  out.on = false;
  const { grid, rot, origin, unit } = frame;
  const fu = fluid.unit;
  if (!(fu > 0) || !(unit > 0) || !(grid.halfSize > 0) || !(grid.cells > 0) || rot.length < 9) return false;
  // Lens to scene is the transpose of the scene-to-lens rotation.
  const c = grid.centre;
  for (let i = 0; i < 3; i++) {
    const scene = origin[i]! + unit * (rot[i]! * c[0] + rot[3 + i]! * c[1] + rot[6 + i]! * c[2]);
    out.centre[i] = (scene - fluid.anchor[i]!) / fu;
  }
  out.halfSize = (grid.halfSize * unit) / fu;
  out.cells = grid.cells;
  out.cell = (2 * out.halfSize) / grid.cells;
  out.tiles = tiles;
  // Row-major, as the kit takes every matrix uniform (src/gfx/uniforms.ts transposes on the way to
  // GLSL's columns). Until Rev 8 this was written column-major, so the kit's transpose gave the
  // shader the inverse rotation: wrong cells for every hole whose lens frame is turned (a spinning
  // hole, T04 setup.ts `holeFrame`).
  for (let i = 0; i < 9; i++) out.rot[i] = rot[i]!;
  const s = fu / unit;
  const cellLens = (2 * grid.halfSize) / grid.cells;
  out.depositScale = (accumScale * s * s) / (cellLens * cellLens * cellLens);
  return Number.isFinite(out.depositScale) && Number.isFinite(out.halfSize);
}
