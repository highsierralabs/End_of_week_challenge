// The lens layer (plan T04, architecture.md sections 5.2 and 7): the one layer of the lens
// stage. Each frame it puts the camera, the holes, their disks and the nearby bodies into lens
// coordinates and draws one full-screen triangle with the ray-marching shader, writing colour,
// the distance of the first opaque hit and, where the pixel is sky alone, the sky's direction
// and factor (rev 6, for the pipeline's full-size sky). The registry finds this file by its name.
//
// The one thing to know before changing anything: the layer keeps nothing in lens or render
// units from one frame to the next except behind an exact identity check (the same snapshot,
// camera and view objects and the same target size mean the same picture, which is what the
// pipeline's still-frame average relies on). Two programs come from the one shader: one for
// at most one hole, which marches in that hole's own frame, and one for two to four, compiled
// in the background after start-up. GL handles are read from the kit's wrappers every frame,
// never kept.
import { MAX_HOLES } from '../../contracts/physics';
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { holesOf } from '../../contracts/sim';
import { FULLSCREEN_VERT, type DataTexture, type Gfx, type Program, type Target, type TargetFormat } from '../../gfx/index';
import { BLACKBODY_TABLE } from '../../physics/disk/blackbody';
import { BLACKBODY_CHUNK, DISK_CHUNK } from '../../physics/disk/disk.glsl';
import { KERR_CHUNK } from '../../physics/kerr/kerr.glsl';
import { PLANET_SURFACE_CHUNK } from '../bodies/bodies.glsl';
import { HDR_SAFE_CHUNK, LENS_SKY_DISTANCE, SCENE_DEPTH_CHUNK, lensJitter } from '../pipeline/index';
import { lensDebugIndex } from './debug';
import { LENS_FRAG, LENS_SCENE_UNIFORMS } from './lens.glsl';
import { createLensSceneData, lensSceneValues, packLensDisks, packLensFrames, packLensSpheres, skyLod, type LensHoleInput } from './scene';
import { createLensUniformData, lensSetup, lensUniformValues, packLensUniforms } from './setup';

export const LENS_LAYER_ID = 'lens';

/** Bands the lens pass is drawn in, so that no single draw call is long (architecture.md section 7). */
const TILE_ROWS = 4;

/**
 * The program for several holes is warmed up this long after the lens pass has drawn this many
 * frames (see createLens). Counted in frames because the first draw is queued long before the
 * first picture shows: the one-hole program's own first-draw build takes about 2 s.
 */
const WARM_AFTER_DRAWS = 20;
const WARM_DELAY_MS = 1000;

function registerChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('kerr')) gfx.registerChunk('kerr', KERR_CHUNK);
  if (!gfx.hasChunk('disk')) gfx.registerChunk('disk', DISK_CHUNK);
  if (!gfx.hasChunk('blackbody')) gfx.registerChunk('blackbody', BLACKBODY_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('planetsurface')) gfx.registerChunk('planetsurface', PLANET_SURFACE_CHUNK);
}

function createLens(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const single: Program = gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, one hole', defines: { LENS_SINGLE: true } });
  // The program for two to four holes takes twice as long to compile (measured: 6.1 s against
  // 3.2 s on the development GPU's Direct3D compiler), and most scenes have one hole. So it is
  // not part of the first batch the page waits for: it is started a moment after the layer is
  // made and compiles in the background. A scene that needs it before it has linked waits
  // for it (the kit's `use` blocks), which is a pause at load, never a wrong picture.
  let several: Program | null = null;
  let disposed = false;
  const severalProgram = (): Program => {
    several ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, several holes' });
    return several;
  };
  // Linking is not the whole cost. On ANGLE's Direct3D 11 back end the program's pixel shader is
  // also built for the kind of target it first draws into, at that first draw, and that build
  // blocks the GPU process (measured: a 2.4 to 2.9 s frame with no picture the first time a
  // two-hole scene opened, eight seconds after boot, the link long finished). So once the first
  // picture has been on screen for a moment and the program has linked, the layer draws it once
  // into a target of one texel with the lens target's formats, outside any frame. The pause moves
  // to the first seconds after the first picture, where the page is still settling, instead of
  // the moment a visitor opens a merger.
  let severalWarm = false;
  let warmFormats: readonly TargetFormat[] | null = null;
  let warmTimer: ReturnType<typeof setTimeout> | null = null;
  let drawsBeforeWarm = 0;
  const warmSeveral = (): void => {
    if (disposed || gfx.lost || severalWarm || !warmFormats) return;
    const program = severalProgram();
    gfx.compile().then(
      () => {
        if (disposed || gfx.lost || severalWarm || program.status !== 'ready') return;
        severalWarm = true;
        const probe = gfx.target({ width: 1, height: 1, format: warmFormats ?? 'rgba16f' });
        gfx.bind(probe);
        gfx.state();
        gfx.uniforms(program, values);
        gfx.drawFullscreen();
        gfx.bind(null);
        probe.dispose();
      },
      () => {
        // A shader that failed is reported where it is used; there is nothing to warm.
        severalWarm = true;
      },
    );
  };
  const warmUp = setTimeout(() => {
    if (!disposed && !gfx.lost) severalProgram();
  }, 0);
  // The kit keeps the data and uploads it again after a lost context.
  const table: DataTexture = gfx.dataTexture({ width: BLACKBODY_TABLE.size, height: 1, format: 'rgba32f', data: BLACKBODY_TABLE.data, filter: 'nearest' });

  const uniformData = createLensUniformData();
  const sceneData = createLensSceneData();
  const values: Record<string, number | Float32Array | WebGLTexture | null> = {};
  const resolution = new Float32Array(2);
  const jitter = new Float32Array(2);
  const skyParams = new Float32Array(2);
  const inputs: LensHoleInput[] = [];
  const S = LENS_SCENE_UNIFORMS;

  // What the last set-up was made from. The pipeline redraws an unchanged scene up to 32 times
  // while it refines a still picture; those frames reuse the arrays as they are.
  let lastSnapshot: unknown = null;
  let lastTime = Number.NaN;
  let lastCamera: unknown = null;
  let lastView: unknown = null;
  let lastSky: unknown = null;
  let lastWidth = 0;
  let lastHeight = 0;
  let lastFar = 0;
  let lastSpheres = '';
  let isSingle = true;
  let distanceScale = 1;
  let tanFovY = 1;

  const drawBand = (): void => gfx.drawFullscreen();

  return {
    draw(ctx: FrameContext): void {
      const target = ctx.targets.lens;
      const width = Math.max(1, target.width);
      const height = Math.max(1, target.height);
      const spheres = ctx.lensSpheres.join(',');
      const same =
        ctx.snapshot === lastSnapshot &&
        ctx.time === lastTime &&
        ctx.camera === lastCamera &&
        ctx.view === lastView &&
        ctx.sky === lastSky &&
        width === lastWidth &&
        height === lastHeight &&
        ctx.budget.farLimitM === lastFar &&
        spheres === lastSpheres;
      if (!same) {
        inputs.length = 0;
        for (const h of holesOf(ctx.snapshot)) if (h.hole.mass > 0 && Number.isFinite(h.hole.mass) && inputs.length < MAX_HOLES) inputs.push({ hole: h.hole, disk: h.disk });
        const setup = lensSetup(ctx.camera, inputs.map((h) => h.hole), { aspect: width / height, lensHeight: height, farLimitM: ctx.budget.farLimitM, diskOuterM: inputs.map((h) => (h.disk ? h.disk.outer : 0)) });
        packLensUniforms(setup, uniformData);
        packLensDisks(sceneData, setup, inputs, ctx.view, ctx.time);
        packLensSpheres(sceneData, setup, ctx.snapshot, ctx.lensSpheres, ctx.camera);
        packLensFrames(sceneData, setup, ctx.sky ? ctx.sky.toSim : null);
        Object.assign(values, lensUniformValues(uniformData));
        lensSceneValues(sceneData, values as Record<string, number | Float32Array>);
        isSingle = setup.holes.length <= 1;
        distanceScale = setup.unit / (ctx.frame.unit > 0 ? ctx.frame.unit : 1);
        tanFovY = setup.tanFov[1];
        lastSnapshot = ctx.snapshot;
        lastTime = ctx.time;
        lastCamera = ctx.camera;
        lastView = ctx.view;
        lastSky = ctx.sky;
        lastWidth = width;
        lastHeight = height;
        lastFar = ctx.budget.farLimitM;
        lastSpheres = spheres;
      }

      resolution[0] = width;
      resolution[1] = height;
      const shift = lensJitter(ctx);
      jitter[0] = shift[0] ?? 0;
      jitter[1] = shift[1] ?? 0;
      skyParams[0] = ctx.sky ? 1 : 0;
      skyParams[1] = skyLod(tanFovY, height, ctx.budget.skyCube);
      values[S.resolution] = resolution;
      values[S.jitter] = jitter;
      values[S.maxSteps] = Math.max(1, Math.round(ctx.budget.maxSteps));
      // The cube's handle is new after a restored context: read it from the sky every frame.
      values[S.sky] = ctx.sky ? ctx.sky.cube : null;
      values[S.skyParams] = skyParams;
      values[S.blackbody] = table.texture;
      values[S.distanceScale] = distanceScale;
      values[S.debugView] = lensDebugIndex();

      if (!isSingle) severalWarm = true;
      else if (!severalWarm && warmTimer === null && ++drawsBeforeWarm >= WARM_AFTER_DRAWS) {
        const formats = (target as Partial<Target>).formats;
        warmFormats = formats && formats.length > 0 ? [...formats] : ['rgba16f', 'r32f'];
        warmTimer = setTimeout(warmSeveral, WARM_DELAY_MS);
      }
      gfx.uniforms(isSingle ? single : severalProgram(), values);
      gfx.drawTiled(TILE_ROWS, drawBand);
    },
    dispose(): void {
      disposed = true;
      clearTimeout(warmUp);
      if (warmTimer !== null) clearTimeout(warmTimer);
      single.dispose();
      several?.dispose();
      table.dispose();
    },
  };
}

/** The distance the lens stage writes for sky, re-exported for callers that only know this layer. */
export { LENS_SKY_DISTANCE };

export const layers: RenderLayerDef[] = [
  {
    id: LENS_LAYER_ID,
    stage: 'lens',
    order: 0,
    create(gfx: Gfx): RenderLayer {
      return createLens(gfx);
    },
  },
];
