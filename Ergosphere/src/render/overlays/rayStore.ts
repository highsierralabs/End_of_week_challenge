// The light rays the "Trace a ray" tool has traced, as the ray-path layer draws them (plan T16
// Rev 6, for plan T20 Rev 5). Plain data, no GL and no page: the tool writes, the layer reads.
//
// The one thing to know before changing anything: the tool's code loads on first use and the
// layer's at boot, and they meet only here, through one module-level list. Paths are kept
// relative to an anchor hole and drawn relative to that hole's position in the newest snapshot,
// so a pinned ray stays with its hole; positions are Float64 sim lengths until the layer
// subtracts the camera.
import { type Vec3 } from '../../contracts/math';

export interface RayPathDraw {
  /** x, y, z per point, sim lengths, relative to `anchor` (or to the anchor hole's position now). */
  readonly points: Float64Array;
  readonly count: number;
  /** First point of the straight tail added past the tracer's far end (drawn fading out); `count` when there is none. */
  readonly tailFrom: number;
  /** Hole the path is measured from; null for a fixed point. */
  readonly anchorId: string | null;
  /** Scene position of the anchor when the ray was traced: used while the hole is not in the snapshot. */
  readonly anchor: Vec3;
  /** sRGB colour, 0 to 1. */
  readonly rgb: readonly [number, number, number];
  /** The ray being looked at: drawn brighter. */
  readonly current: boolean;
}

/** What the layer draws. `rev` grows on every change, so the layer can tell. */
export const rayPaths: { list: readonly RayPathDraw[]; rev: number } = { list: [], rev: 0 };

/** Replace the drawn rays. */
export function setRayPaths(list: readonly RayPathDraw[]): void {
  rayPaths.list = list;
  rayPaths.rev++;
}
