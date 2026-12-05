// Drawing a swarm's particles (plan T33), shared by the belt layer and the debris layer (Rev 2):
// the camera and the holes relative to the swarm's anchor, in its length unit, and each
// population's look, then the points into the scene target.
//
// The one thing to know before changing anything: the camera is subtracted from the anchor here,
// in Float64, before it becomes a Float32 uniform; the shader only ever sees small numbers. And
// the viewport is the pipeline's, not the target's: in a window of a tiled photo (T06 Rev 6) the
// stage draws the whole picture through a viewport that puts the window on the target, and the
// particle step rebinds targets, which resets it (Rev 3). Read it with `stageViewport` before
// the step and hand it back here.
import { type Vec3 } from '../../contracts/math';
import { type FrameContext } from '../../contracts/render';
import { type Gfx, type Target } from '../../gfx/index';
import { type SwarmField } from '../../swarm/integrate';
import { type SwarmLook } from '../../swarm/specs';
import { pixelScale, setFlatView, type FlatView } from '../bodies/view';
import { type PointUniforms, type SwarmEngine } from './engine';
import { packLensHoles } from './pack';
import { SWARM_MAX_POPULATIONS } from './swarm.glsl';

/**
 * The viewport the pipeline set for the scene stage, into `out`, when it is not simply the whole
 * target; false (and no GL query) on an ordinary frame, where the stage's size is the target's.
 * The same test as T23's gas layer (its Rev 5).
 */
export function stageViewport(gfx: Gfx, ctx: FrameContext, out: Int32Array): boolean {
  const scene = ctx.targets.scene;
  if (ctx.width === scene.width && ctx.height === scene.height) return false;
  out.set(gfx.gl.getParameter(gfx.gl.VIEWPORT) as Int32Array);
  return true;
}

/**
 * Draw `count` particles of `engine`, whose positions are in units of `unit` about `anchor`.
 * `viewport` is the stage's (from `stageViewport`), null for the whole target; `pinned` draws the
 * positions the engine pinned (`SwarmEngine.pin`) instead of its live ones.
 */
export function drawSwarmPoints(gfx: Gfx, engine: SwarmEngine, point: PointUniforms, view: FlatView, ctx: FrameContext, unit: number, anchor: Vec3 | null, field: SwarmField, looks: readonly SwarmLook[], count: number, viewport: Int32Array | null = null, pinned = false): void {
  const L = unit;
  setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
  const a = anchor ?? [0, 0, 0];
  point.u_cam[0] = (ctx.camera.pos[0] - a[0]) / L;
  point.u_cam[1] = (ctx.camera.pos[1] - a[1]) / L;
  point.u_cam[2] = (ctx.camera.pos[2] - a[2]) / L;
  point.u_toRender = L / view.unit;
  point.u_right.set([view.rx, view.ry, view.rz]);
  point.u_up.set([view.ux, view.uy, view.uz]);
  point.u_fwd.set([view.fx, view.fy, view.fz]);
  point.u_tan[0] = view.tanX;
  point.u_tan[1] = view.tanY;
  point.u_holeCount = packLensHoles(field, point.u_hole);
  const px = pixelScale(gfx.canvas, ctx.width);
  point.u_look.fill(0);
  looks.forEach((look, k) => {
    if (k >= SWARM_MAX_POPULATIONS) return;
    point.u_look[4 * k] = look.colour[0];
    point.u_look[4 * k + 1] = look.colour[1];
    point.u_look[4 * k + 2] = look.colour[2];
    point.u_look[4 * k + 3] = Math.max(look.sizePx * px, 1);
  });
  gfx.bind(ctx.targets.scene as Target);
  if (viewport) gfx.gl.viewport(viewport[0]!, viewport[1]!, viewport[2]!, viewport[3]!);
  engine.draw(point, count, pinned);
}
