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
// in the background after the first picture and first drawn only when a scene needs it. The
// one-hole march draws through the layer's own four-attachment framebuffer, gas or not, so that
// the gas never asks for a second build of it (Rev 8). The several-hole march writes one packed
// integer texel into a target of the layer's own, spread over the lens attachments by a small
// unpacking pass (Rev 9): a one-output program is built for its draw at link time, off the page's
// path, where a four-output one stalls the browser for seconds at its first draw on Direct3D 11
// (src/gfx/warm.ts). The kit's GL handles are read from its wrappers every frame, never kept; the
// packed target's own handles are dropped on a restored context.
import { MAX_HOLES } from '../../contracts/physics';
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { holesOf } from '../../contracts/sim';
import { FULLSCREEN_VERT, type DataTexture, type Gfx, type Program, type Target } from '../../gfx/index';
import { BLACKBODY_TABLE } from '../../physics/disk/blackbody';
import { BLACKBODY_CHUNK, DISK_CHUNK } from '../../physics/disk/disk.glsl';
import { KERR_CHUNK } from '../../physics/kerr/kerr.glsl';
import { PLANET_SURFACE_CHUNK } from '../bodies/bodies.glsl';
import { HDR_SAFE_CHUNK, LENS_SKY_DISTANCE, SCENE_DEPTH_CHUNK, lensJitter } from '../pipeline/index';
import { LENS, LENS_RING_SAMPLES } from './constants';
import { lensDebugIndex, lensDebugView } from './debug';
import { setLensPreparing } from './prepare';
import { LENS_FRAG, LENS_GAS_COARSE_FRAG, LENS_PACK_CHUNK, LENS_SCENE_UNIFORMS, LENS_UNPACK_FRAG, LENS_UNPACK_TEXTURE } from './lens.glsl';
import { createLensSceneData, lensSceneValues, packLensDisks, packLensFrames, packLensSpheres, skyLod, type LensHoleInput } from './scene';
import { createLensUniformData, lensSetup, lensUniformValues, packLensUniforms, type LensSetup } from './setup';
import { LENS_GAS_CELLS, lensGasBlocks, lensGasSource, lensGasTiles, publishLensGas, resetLensGas, type LensGasGrid } from './volume';

export const LENS_LAYER_ID = 'lens';

/** Bands the lens pass is drawn in, so that no single draw call is long (architecture.md section 7). */
const TILE_ROWS = 4;

/**
 * The program for several holes starts compiling after the lens pass has drawn this many frames
 * (Rev 8), where the GPU compiles in parallel: the link then costs the page nothing, and a scene
 * with two holes opened later has only the first draw left to wait for.
 */
const LINK_AFTER_DRAWS = 120;
/**
 * How long the "preparing" flag is up before the program for several holes is first drawn
 * (Rev 8), milliseconds: long enough for the shell's caption to be painted before the stall.
 */
const PREPARE_SHOW_MS = 400;

/** Rays a lens pixel near the photon ring takes on this tier (Rev 9), within the shader's bound. */
function lensRingSamples(tier: string): number {
  const n = LENS_RING_SAMPLES[tier] ?? LENS.ringSamplesBound;
  return Math.max(1, Math.min(LENS.ringSamplesBound, Math.round(n)));
}

function registerChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('lenspack')) gfx.registerChunk('lenspack', LENS_PACK_CHUNK);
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
  // not part of the first batch the page waits for.
  //
  // Rev 8 (backlog D4): linking is not the whole cost. On ANGLE's Direct3D 11 back end a program
  // that writes several attachments is built again at its first draw, and that build blocks the
  // browser's GPU process: no frame at all for seconds (gfx/warm.ts; measured 2026-12-05: 4.5 to
  // 6.3 s on a busy development GPU, 2.4 to 2.9 s idle). Rev 4 drew it into a probe about 1.5 s
  // after the first picture, which froze every first visit for 3.6 to 5.2 s. Now nothing draws it
  // until a scene with two or more holes is on screen. It is linked in the background once the
  // first picture has settled (free where the GPU compiles in parallel). While it is not linked the
  // picture shows the heaviest hole alone with the one-hole program; then the layer raises the
  // "preparing" flag for the shell's caption and, a moment later, draws it: the stall is still
  // there, but it comes with the scene the visitor asked for and a sentence saying so.
  //
  // Rev 9 (visitor QA: 4.7 s with no frame on opening GW150914): the program for several holes
  // now writes ONE attachment, an integer texel that packs the colour, the hit distance and the
  // sky's direction and factor (LENS_PACKED, the `lenspack` chunk), into a target of this layer's
  // own. A one-attachment program is built for its draw at link time, and the link runs on the
  // GPU's compiler threads: no stall. A small program (LENS_UNPACK_FRAG) then spreads the texel
  // over the pipeline's lens attachments; its own first-draw build is the only wait left, about a
  // tenth of a second. Programs split by hole count were tried first (a pair's loops half as long):
  // no gain measured, because the D3D build's cost is the size of the march, not the hole loops.
  let several: Program | null = null;
  const severalProgram = (): Program => {
    several ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, several holes', defines: { LENS_PACKED: true } });
    return several;
  };
  const unpack: Program = gfx.program(FULLSCREEN_VERT, LENS_UNPACK_FRAG, { name: 'lens, unpack' });
  const unpackValues: Record<string, WebGLTexture | null> = {};
  // Only where the packed target cannot be made: the program with the four attachments (Rev 8).
  let severalPlain: Program | null = null;
  const severalPlainProgram = (): Program => {
    severalPlain ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, several holes, unpacked' });
    return severalPlain;
  };
  let drawsBeforeLink = 0;
  /** When the flag went up for the present wait (performance.now()), or null. */
  let preparingSince: number | null = null;
  /** True once the program for several holes is in use (its first draw is due or done). */
  let severalDrawn = false;
  /**
   * Whether this frame may march every hole with the program for several (Rev 8). Starts its
   * link if need be and raises the "preparing" flag; true once it has linked and the flag has been
   * up for PREPARE_SHOW_MS, or once it has been drawn before.
   */
  const severalUsable = (): boolean => {
    if (severalDrawn) return true;
    const program = severalProgram();
    const now = performance.now();
    if (preparingSince === null) {
      preparingSince = now;
      setLensPreparing(true);
    }
    // A program that failed is let through: `use` throws, and the pipeline reports the layer.
    if (program.status !== 'failed' && !(program.ready() && unpack.ready() && now - preparingSince >= PREPARE_SHOW_MS)) return false;
    // From this frame on it draws. The flag goes down before the draw, so that a draw that throws
    // does not leave it up.
    severalDrawn = true;
    preparingSince = null;
    setLensPreparing(false);
    return true;
  };
  const heaviest = (list: readonly LensHoleInput[]): LensHoleInput => {
    let best = list[0]!;
    for (const h of list) if (h.hole.mass > best.hole.mass) best = h;
    return best;
  };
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
  /** Whether the last set-up was made from every hole (false: the heaviest alone, while preparing). */
  let lastAllHoles = true;
  let distanceScale = 1;
  let tanFovY = 1;

  const drawBand = (): void => gfx.drawFullscreen();

  // Rev 7: the gas volume. The march writes the gas's light into a fourth attachment, which only
  // this layer's own framebuffer has: the pipeline's lens textures at their places and the gas
  // target at 3. Rebuilt whenever a handle changes (a resize keeps them, a restored context does not).
  const gl = gfx.gl;
  let lastSetup: LensSetup | null = null;
  let gasOut: Target | null = null;
  let gasFbo: WebGLFramebuffer | null = null;
  let gasFboBroken = false;
  const fboHandles: (WebGLTexture | null)[] = [null, null, null, null];
  const gasGrid = new Float32Array(4);
  const gasAtlas = new Float32Array(4);
  const gasClear = new Float32Array(4);
  // Rev 8: the fourth attachment when there is no gas, one byte a texel. Only which attachments are
  // bound decides the build on Direct3D 11, not their formats (gfx/warm.ts).
  let gasSpare: Target | null = null;
  const fourAttachments = (): boolean => gfx.caps.maxDrawBuffers >= 4 && !gasFboBroken;
  const coarse: Program = gfx.program(FULLSCREEN_VERT, LENS_GAS_COARSE_FRAG, { name: 'lens, gas occupancy' });
  let occupancy: Target | null = null;
  const blockLayout = new Float32Array(4);
  const gasBlockAtlas = new Float32Array(2);
  const offRestore = gfx.onRestore(() => {
    gasFbo = null;
    fboHandles.fill(null);
    resetLensGas();
    // A restored context builds every program again, first draws included.
    severalDrawn = false;
    packedFbo = null;
    packedTex = null;
    packedW = 0;
    packedH = 0;
  });
  // Rev 9: the integer target the program for several holes writes into, one RGBA32UI texel per
  // lens pixel (LENS_PACKED). Raw GL, because the kit has no integer formats; made on the kit's
  // scratch texture unit so that no sampler's binding is disturbed, and dropped on a restored context.
  let packedTex: WebGLTexture | null = null;
  let packedFbo: WebGLFramebuffer | null = null;
  let packedW = 0;
  let packedH = 0;
  let packedBroken = false;
  const packedFramebuffer = (target: FrameContext['targets']['lens'], w: number, h: number): WebGLFramebuffer | null => {
    if (packedBroken) return null;
    if (packedFbo && packedTex && packedW === w && packedH === h) return packedFbo;
    packedTex ??= gl.createTexture();
    packedFbo ??= gl.createFramebuffer();
    if (!packedTex || !packedFbo) return null;
    gl.activeTexture(gl.TEXTURE0 + Math.max(0, gfx.caps.maxTextureUnits - 1));
    gl.bindTexture(gl.TEXTURE_2D, packedTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null);
    // An integer texture is complete only with nearest filtering.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, packedFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, packedTex, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0]);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    if (!ok && !gl.isContextLost()) {
      // Seen nowhere (RGBA32UI is colour-renderable in every WebGL 2): fall back to the program's
      // four attachments, with the first-draw build of Rev 8.
      packedBroken = true;
      return null;
    }
    packedW = w;
    packedH = h;
    return packedFbo;
  };
  const gasFramebuffer = (target: FrameContext['targets']['lens'], out: Target): WebGLFramebuffer | null => {
    const textures = target.textures;
    const want = [textures[0] ?? null, textures[1] ?? null, textures[2] ?? null, out.textures[0] ?? null];
    if (gasFbo && want.every((t, i) => t === fboHandles[i])) return gasFbo;
    if (gasFbo) gl.deleteFramebuffer(gasFbo);
    gasFbo = gl.createFramebuffer();
    if (!gasFbo) return null;
    gl.bindFramebuffer(gl.FRAMEBUFFER, gasFbo);
    const buffers: number[] = [];
    for (let i = 0; i < 4; i++) {
      const t = want[i] ?? null;
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      buffers.push(t ? gl.COLOR_ATTACHMENT0 + i : gl.NONE);
      fboHandles[i] = t;
    }
    gl.drawBuffers(buffers);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    if (!ok && !gl.isContextLost()) {
      // Seen nowhere; if a GPU refuses the mix of formats, the gas is drawn as splats alone.
      gasFboBroken = true;
      gl.deleteFramebuffer(gasFbo);
      gasFbo = null;
      return null;
    }
    return gasFbo;
  };

  /** The grid round the hole the fluid is anchored on, or null (no fluid, no tier volume, a hole not marched). */
  const gasGridOf = (ctx: FrameContext, setup: LensSetup): LensGasGrid | null => {
    const fluid = ctx.fluid;
    const cells = LENS_GAS_CELLS[ctx.tier] ?? 0;
    if (!fluid || fluid.count <= 0 || !(cells > 0) || gasFboBroken || setup.holes.length === 0 || gfx.caps.maxDrawBuffers < 4) return null;
    if (lensDebugView() === 'splats') return null;
    const m = setup.rot;
    const a = fluid.anchor;
    const d = [a[0] - setup.origin[0], a[1] - setup.origin[1], a[2] - setup.origin[2]];
    const anchor = [0, 1, 2].map((i) => (m[3 * i]! * d[0]! + m[3 * i + 1]! * d[1]! + m[3 * i + 2]! * d[2]!) / setup.unit);
    let best = setup.holes[0]!;
    let nearest = Infinity;
    for (const h of setup.holes) {
      const r = Math.hypot(h.pos[0] - anchor[0]!, h.pos[1] - anchor[1]!, h.pos[2] - anchor[2]!);
      if (r < nearest) {
        nearest = r;
        best = h;
      }
    }
    // Rays are marched wherever they pass within `far` of the hole (0: too small to march).
    const halfSize = Math.min(ctx.budget.farLimitM * best.mass, best.far);
    if (!(halfSize > 0) || !Number.isFinite(halfSize)) return null;
    return { centre: [best.pos[0], best.pos[1], best.pos[2]], halfSize, cells };
  };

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
      }
      // Rev 8: every hole once the program for several is ready; until then the heaviest alone.
      const allHoles = inputs.length <= 1 || severalUsable();
      if (!same || allHoles !== lastAllHoles) {
        const used = allHoles ? inputs : [heaviest(inputs)];
        const setup = lensSetup(ctx.camera, used.map((h) => h.hole), { aspect: width / height, lensHeight: height, farLimitM: ctx.budget.farLimitM, diskOuterM: used.map((h) => (h.disk ? h.disk.outer : 0)) });
        packLensUniforms(setup, uniformData);
        packLensDisks(sceneData, setup, used, ctx.view, ctx.time);
        packLensSpheres(sceneData, setup, ctx.snapshot, ctx.lensSpheres, ctx.camera, !ctx.view.trueColour);
        packLensFrames(sceneData, setup, ctx.sky ? ctx.sky.toSim : null);
        Object.assign(values, lensUniformValues(uniformData));
        lensSceneValues(sceneData, values as Record<string, number | Float32Array>);
        isSingle = setup.holes.length <= 1;
        lastSetup = setup;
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
        lastAllHoles = allHoles;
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
      values[S.ringSamples] = lensRingSamples(ctx.tier);

      if (inputs.length <= 1 && preparingSince !== null) {
        // The scene that wanted several holes is gone before they were ready.
        preparingSince = null;
        setLensPreparing(false);
      }
      // Rev 8: link the program for several holes in the background once the first picture has
      // settled, where that costs the page nothing (no parallel compile: it waits for a scene).
      if (several === null && gfx.caps.parallelCompile && ++drawsBeforeLink >= LINK_AFTER_DRAWS) severalProgram();
      // Rev 9: several holes are marched into the packed target and spread over the lens
      // attachments by the unpacking pass. That path has one output, so it has no gas volume: the
      // gas round several holes is drawn as splats alone, as it was before Rev 7.
      if (!isSingle) {
        const packed = packedFramebuffer(target, width, height);
        if (packed) {
          values[S.gasOn] = 0;
          values[S.gasEmission] = null;
          values[S.gasColour] = null;
          values[S.gasBlocks] = null;
          gfx.uniforms(severalProgram(), values);
          gl.bindFramebuffer(gl.FRAMEBUFFER, packed);
          gfx.drawTiled(TILE_ROWS, drawBand);
          let spread: WebGLFramebuffer | null = null;
          if (fourAttachments()) {
            if (!gasSpare) gasSpare = gfx.target({ width, height, format: 'r8' });
            else gasSpare.resize(width, height);
            spread = gasFramebuffer(target, gasSpare);
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, spread ?? target.framebuffer);
          unpackValues[LENS_UNPACK_TEXTURE] = packedTex;
          gfx.uniforms(unpack, unpackValues);
          gfx.drawFullscreen();
          gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
          return;
        }
      }
      // Rev 7: this frame's gas into the volume, by the gas layer's source, before the march.
      const source = lensGasSource();
      const grid = source && lastSetup ? gasGridOf(ctx, lastSetup) : null;
      const volume = grid && lastSetup ? source!.volume({ ctx, origin: lastSetup.origin, unit: lastSetup.unit, rot: lastSetup.rot, grid }) : null;
      let fbo: WebGLFramebuffer | null = null;
      if (volume && grid) {
        // The occupancy grid the march skips empty space by, from the atlas just filled.
        const blocks = lensGasBlocks(grid.cells);
        const blockTiles = lensGasTiles(blocks);
        const side = blocks * blockTiles;
        if (!occupancy) occupancy = gfx.target({ width: side, height: side, format: 'rgba16f' });
        else occupancy.resize(side, side);
        blockLayout[0] = grid.cells;
        blockLayout[1] = volume.tiles;
        blockLayout[2] = blocks;
        blockLayout[3] = blockTiles;
        gasBlockAtlas[0] = blocks;
        gasBlockAtlas[1] = blockTiles;
        gfx.state();
        gfx.pass(coarse, occupancy, { u_fine: volume.emission, u_layout: blockLayout });
      }
      if (grid) {
        // The source may have drawn into targets of its own: the lens target is bound again as the pipeline bound it.
        gfx.bind(target as Target);
        gfx.state();
      }
      // Rev 8: the march always goes through the four-attachment framebuffer, with a one-byte
      // stand-in for the gas's attachment while there is no gas, so that the gas arriving does not
      // build the program again (on Direct3D 11 a new set of attachments means a new build).
      const gasNow = Boolean(volume && grid);
      if (gasNow || fourAttachments()) {
        let out: Target;
        if (gasNow) {
          if (!gasOut) gasOut = gfx.target({ width, height, format: 'rgba16f', filter: 'linear' });
          else gasOut.resize(width, height);
          out = gasOut;
        } else {
          if (!gasSpare) gasSpare = gfx.target({ width, height, format: 'r8' });
          else gasSpare.resize(width, height);
          out = gasSpare;
        }
        fbo = gasFramebuffer(target, out);
      }
      if (fbo && gasNow && volume && grid) {
        gasGrid[0] = grid.centre[0];
        gasGrid[1] = grid.centre[1];
        gasGrid[2] = grid.centre[2];
        gasGrid[3] = (2 * grid.halfSize) / grid.cells;
        gasAtlas[0] = grid.cells;
        gasAtlas[1] = volume.tiles;
        gasAtlas[2] = volume.width;
        gasAtlas[3] = volume.height;
        values[S.gasOn] = 1;
        values[S.gasEmission] = volume.emission;
        values[S.gasColour] = volume.colour;
        values[S.gasGrid] = gasGrid;
        values[S.gasAtlas] = gasAtlas;
        values[S.gasBlocks] = occupancy ? occupancy.textures[0]! : null;
        values[S.gasBlockAtlas] = gasBlockAtlas;
      } else {
        values[S.gasOn] = 0;
        values[S.gasEmission] = null;
        values[S.gasColour] = null;
        values[S.gasBlocks] = null;
      }
      gfx.uniforms(isSingle ? single : severalPlainProgram(), values);
      if (fbo) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        if (gasNow) gl.clearBufferfv(gl.COLOR, 3, gasClear);
        gfx.drawTiled(TILE_ROWS, drawBand);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        if (gasNow && gasOut) publishLensGas(gasOut.textures[0]!, width, height);
      } else {
        gfx.drawTiled(TILE_ROWS, drawBand);
      }
    },
    dispose(): void {
      offRestore();
      if (gasFbo && !gfx.lost) gl.deleteFramebuffer(gasFbo);
      gasFbo = null;
      gasOut?.dispose();
      gasSpare?.dispose();
      occupancy?.dispose();
      coarse.dispose();
      if (preparingSince !== null) setLensPreparing(false);
      single.dispose();
      several?.dispose();
      severalPlain?.dispose();
      unpack.dispose();
      if (!gfx.lost) {
        if (packedFbo) gl.deleteFramebuffer(packedFbo);
        if (packedTex) gl.deleteTexture(packedTex);
      }
      packedFbo = null;
      packedTex = null;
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
