// The rasterized bodies and their trails, as two layers of the scene stage (plan T16): stars,
// planets, probes and unresolved clouds as spheres worked out per pixel, and the path each body
// has taken as a thin fading line. The registry finds this file by its name.
//
// The one thing to know before changing anything: both layers depth-test against the buffer the
// pipeline filled from the lens stage's hit distance and write `sceneDepth(distance)` like every
// rasterized layer, so a planet behind the disk is hidden and one in front hides it. The bodies
// write depth; the trails only test, and are drawn after the bodies so that the end of a trail
// disappears into its own body.
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { holesOf } from '../../contracts/sim';
import { type Gfx } from '../../gfx/index';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { type LensingHole } from './apparent';
import { BODY_FRAG, BODY_VERT, PLANET_SURFACE_CHUNK, STAR_SURFACE_CHUNK, TRAIL_FRAG, TRAIL_VERT } from './bodies.glsl';
import { createBodyInstances, createTrailInstances, lensingHoles, packBodies, packTrails, sampleTrails } from './pack';
import { TrailStore, readTrailsPayload } from './trails';
import { createFlatView, pixelScale, setFlatView, type FlatView } from './view';

/** Half the width of a trail in CSS pixels. */
export const TRAIL_HALF_WIDTH_PX = 0.75;
/**
 * Rev 7: a trail fades out over this many masses of the heaviest hole either side of the lens
 * pass's surface (a hole's shadow sphere, sqrt(27) M in radius; plan T04 Rev 9), so that the
 * shadow's edge reads as a curve and not as the cut ends of nested rings.
 */
export const TRAIL_OCCLUSION_FADE_M = 1;

function registerChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
  if (!gfx.hasChunk('starsurface')) gfx.registerChunk('starsurface', STAR_SURFACE_CHUNK);
  if (!gfx.hasChunk('planetsurface')) gfx.registerChunk('planetsurface', PLANET_SURFACE_CHUNK);
}

/**
 * The camera's directions and opening as the two vertex shaders take them. Overwritten each
 * frame. A type alias, not an interface, so that it can be handed to `gfx.uniforms` as it is.
 */
type CameraUniforms = {
  u_right: Float32Array;
  u_up: Float32Array;
  u_fwd: Float32Array;
  u_tan: Float32Array;
  u_focal: number;
  u_viewport: Float32Array;
};

function createCameraUniforms(): CameraUniforms {
  return { u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2), u_focal: 1, u_viewport: new Float32Array(2) };
}

function setCameraUniforms(u: CameraUniforms, view: FlatView): void {
  u.u_right[0] = view.rx;
  u.u_right[1] = view.ry;
  u.u_right[2] = view.rz;
  u.u_up[0] = view.ux;
  u.u_up[1] = view.uy;
  u.u_up[2] = view.uz;
  u.u_fwd[0] = view.fx;
  u.u_fwd[1] = view.fy;
  u.u_fwd[2] = view.fz;
  u.u_tan[0] = view.tanX;
  u.u_tan[1] = view.tanY;
  u.u_focal = view.focal;
  u.u_viewport[0] = view.width;
  u.u_viewport[1] = view.height;
}

function createBodies(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const program = gfx.program(BODY_VERT, BODY_FRAG, { name: 'bodies' });
  const instances = createBodyInstances();
  const geometry = gfx.quads(
    {
      a_center: { data: instances.center, size: 4 },
      a_look: { data: instances.look, size: 4 },
      a_color: { data: instances.color, size: 4 },
      a_light: { data: instances.light, size: 4 },
      a_axis: { data: instances.axis, size: 4 },
      a_tint: { data: instances.tint, size: 4 },
    },
    true,
  );
  const view = createFlatView();
  const holes: LensingHole[] = [];
  const uniforms = createCameraUniforms();

  return {
    draw(ctx: FrameContext): void {
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      lensingHoles(ctx.snapshot, holes);
      // The holes as the lens pass's shift wants them (heaviest first); a few small objects a frame.
      const shift = { camera: ctx.camera, holes: holesOf(ctx.snapshot).map((h) => h.hole) };
      const count = packBodies(instances, ctx.snapshot, view, ctx.lensSpheres, holes, shift, !ctx.view.trueColour);
      if (count === 0) return;
      geometry.set('a_center', instances.center);
      geometry.set('a_look', instances.look);
      geometry.set('a_color', instances.color);
      geometry.set('a_light', instances.light);
      geometry.set('a_axis', instances.axis);
      geometry.set('a_tint', instances.tint);
      setCameraUniforms(uniforms, view);
      gfx.state({ blend: 'premultiplied', depthTest: true, depthWrite: true });
      gfx.uniforms(program, uniforms);
      geometry.draw(program, count);
      gfx.state();
    },
    dispose(): void {
      geometry.dispose();
      program.dispose();
    },
  };
}

function createTrails(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const program = gfx.program(TRAIL_VERT, TRAIL_FRAG, { name: 'trails' });
  const instances = createTrailInstances();
  let p0 = instances.p0;
  let geometry = gfx.quads({ a_p0: { data: instances.p0, size: 4 }, a_p1: { data: instances.p1, size: 4 }, a_tint: { data: instances.tint, size: 4 } }, true);
  const store = new TrailStore();
  const view = createFlatView();
  const holes: LensingHole[] = [];
  const uniforms = createCameraUniforms();
  const trailValues: { u_fade: number; u_lensDistance: WebGLTexture | null } = { u_fade: 0, u_lensDistance: null };
  let rev = -1;

  return {
    draw(ctx: FrameContext): void {
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      // Sampled also while the trails are switched off, so that switching them on shows where
      // things have been.
      rev = sampleTrails(store, ctx.snapshot, view, rev, readTrailsPayload(ctx.snapshot.extras['trails']));
      if (!ctx.view.overlays.trails) return;
      lensingHoles(ctx.snapshot, holes);
      const half = TRAIL_HALF_WIDTH_PX * pixelScale(gfx.canvas, ctx.width);
      const count = packTrails(instances, store, ctx.snapshot, view, holes, half);
      if (count === 0) return;
      if (instances.p0 !== p0) {
        // The arrays grew: the geometry is made again around the new ones.
        geometry.dispose();
        geometry = gfx.quads({ a_p0: { data: instances.p0, size: 4 }, a_p1: { data: instances.p1, size: 4 }, a_tint: { data: instances.tint, size: 4 } }, true);
        p0 = instances.p0;
      } else {
        geometry.set('a_p0', instances.p0);
        geometry.set('a_p1', instances.p1);
        geometry.set('a_tint', instances.tint);
      }
      setCameraUniforms(uniforms, view);
      // Rev 7: a trail fades out at the lens's surface over this distance either side, in render
      // units: a share of the heaviest hole's mass, the scale of the shadow's sphere (T04 Rev 9).
      let heaviest = 0;
      for (const h of holes) if (h.mass > heaviest) heaviest = h.mass;
      trailValues.u_fade = view.unit > 0 && Number.isFinite(heaviest) ? (TRAIL_OCCLUSION_FADE_M * heaviest) / view.unit : 0;
      trailValues.u_lensDistance = ctx.targets.lensDistance;
      gfx.state({ blend: 'premultiplied', depthTest: true, depthWrite: false });
      gfx.uniforms(program, uniforms);
      gfx.uniforms(program, trailValues);
      geometry.draw(program, count);
      gfx.state();
    },
    dispose(): void {
      geometry.dispose();
      program.dispose();
      store.clear();
    },
  };
}

export const layers: RenderLayerDef[] = [
  { id: 'bodies', stage: 'scene', order: 10, create: (gfx: Gfx) => createBodies(gfx) },
  { id: 'bodies.trails', stage: 'scene', order: 20, create: (gfx: Gfx) => createTrails(gfx) },
];
