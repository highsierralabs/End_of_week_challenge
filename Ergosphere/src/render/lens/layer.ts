// The lens layer (plan T04, architecture.md sections 5.2 and 7): the one layer of the lens
// stage. Each frame it puts the camera, the holes, their disks and the nearby bodies into lens
// coordinates and draws one full-screen triangle with the ray-marching shader, writing colour,
// the distance of the first opaque hit and, where the pixel is sky alone, the sky's direction
// and factor (rev 6, for the pipeline's full-size sky). The registry finds this file by its name.
//
// The one thing to know before changing anything: the layer keeps nothing in lens or render
// units from one frame to the next except behind an exact identity check (the same snapshot,
// camera and view objects and the same target size mean the same picture, which is what the
// pipeline's still-frame average relies on). Every march program writes ONE output (Rev 11): a
// one-output program is built for its draw at link time, on the GPU's compiler threads, where a
// program writing several attachments is built again at its first draw on Direct3D 11 and stops
// the whole browser for seconds (src/gfx/warm.ts). So the colour, the hit distance and the sky
// go out packed in one integer texel into a target of the layer's own, and a small unpacking pass
// spreads them over the lens attachments (Rev 9); the gas volume's light has a program of its own
// (Rev 11). Programs, from the one shader: the first view's (one hole, one ray a pixel, no gas: the
// only one the first picture waits for), the one-hole program with the photon ring's extra rays
// (linked in the background after the first picture and used once ready), the several-hole one
// (linked in the background, first drawn when a scene needs it), the gas program (linked once
// there is a fluid). The kit's GL handles are read from its wrappers every frame, never kept; the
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
import { addLensUpgradeCheck, setLensPreparing } from './prepare';
import { LENS_FRAG, LENS_GAS_COARSE_FRAG, LENS_PACK_CHUNK, LENS_SCENE_UNIFORMS, LENS_UNPACK_FRAG, LENS_UNPACK_TEXTURE } from './lens.glsl';
import { createLensSceneData, lensSceneValues, packLensDisks, packLensFrames, packLensSpheres, skyLod, type LensHoleInput } from './scene';
import { createLensUniformData, lensSetup, lensUniformValues, packLensUniforms, type LensSetup } from './setup';
import { LENS_GAS_CELLS, lensGasBlocks, lensGasSource, lensGasTiles, publishLensGas, resetLensGas, type LensGasGrid } from './volume';

export const LENS_LAYER_ID = 'lens';

/** Bands the lens pass is drawn in, so that no single draw call is long (architecture.md section 7). */
const TILE_ROWS = 4;

/**
 * The program for several holes starts compiling after the lens pass has drawn this many frames
 * (Rev 8; since Rev 11 also only after the ring's and the gas's programs), where the GPU compiles
 * in parallel: the link then costs the page nothing, and a scene
 * with two holes opened later has only the first draw left to wait for.
 */
const LINK_AFTER_DRAWS = 120;
/**
 * Rev 11: the one-hole program with the photon ring's extra rays starts compiling after the lens
 * pass has drawn this many frames, so that the first picture is on screen before it starts.
 */
const RING_AFTER_DRAWS = 10;
/**
 * Rev 11: the first view's program (one hole, packed, no gas volume, one ray a pixel). Its link is
 * the one wait of the first picture: about 3.8 s against 4.9 s with the ring's extra rays and 6.3 s
 * for the program with the gas volume as well (measured on the development GPU, Direct3D 11, link
 * alone; the four-output program then added about 6 s at its first draw).
 */
const FIRST_VIEW_DEFINES: Readonly<Record<string, number | boolean>> = { LENS_SINGLE: true, LENS_PACKED: true, LENS_RING_BOUND: 1 };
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
  // Rev 11 (the first picture took 12 to 14 s): the boot waits for every program made so far, and
  // the one-hole program then was one with four outputs and the gas volume: about 6 s to link and
  // 6 s more for its first-draw build (measured on the development GPU, Direct3D 11). The first
  // view's program is now packed (one output: no first-draw build), has no gas volume (a program of
  // its own, below) and, where the GPU compiles in parallel, takes one ray a pixel: the photon
  // ring's extra rays cost about a second of link (LENS_RING_BOUND). The program with them links in
  // the background once the first picture is up and takes over when it is ready. Without parallel
  // compile every link blocks the page, so there it is made at once and the first view uses it.
  const parallel = gfx.caps.parallelCompile;
  const firstView: Program | null = parallel ? gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, one hole, first view', defines: FIRST_VIEW_DEFINES }) : null;
  let single: Program | null = null;
  const singleProgram = (): Program => {
    single ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, one hole', defines: { LENS_SINGLE: true, LENS_PACKED: true } });
    return single;
  };
  if (!parallel) singleProgram();
  /** True once the program with the ring's extra rays has taken over from the first view's. */
  let ringed = !parallel;
  /** Polish rev (2026-12-05): true when the ringed program linked but could not be used; the first view's then stays. */
  let ringBroken = false;
  /** The program for one hole this frame: the ringed one once it has linked, the first view's until then. */
  const singleNow = (): Program => {
    if (!ringed && !ringBroken && single !== null && single.status !== 'failed' && single.ready()) {
      // `use` reads the link's result; one that failed keeps the first view's program, which works.
      try {
        single.use();
        ringed = true;
      } catch {
        // The error stays on the program.
        ringBroken = true;
      }
    }
    // A first view's program that failed to build gives way to the other at once (its link then blocks).
    if (!ringed && firstView !== null && firstView.status === 'failed') ringed = true;
    return ringed || firstView === null ? singleProgram() : firstView;
  };
  /** The gas program when it has linked and built (Rev 11), else null: the gas is then drawn as splats alone. */
  const gasUsable = (): Program | null => {
    const p = gasProgramNow();
    if (p.status === 'failed' || !p.ready()) return null;
    try {
      p.use();
      return p;
    } catch {
      return null;
    }
  };
  // Rev 11: the gas volume's light, from a program that writes it alone (LENS_GAS_ONLY), into a
  // target of its own. Linked once the scene has a fluid (in the background where the GPU compiles
  // in parallel; until it has linked, the gas is drawn as splats alone) and used once ready.
  let gasProgram: Program | null = null;
  const gasProgramNow = (): Program => {
    gasProgram ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, gas volume', defines: { LENS_SINGLE: true, LENS_GAS: true, LENS_GAS_ONLY: true } });
    return gasProgram;
  };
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
  // Rev 11: three outputs, drawn straight into the lens target. Its first-draw build is about a
  // tenth of a second; the pipeline's compile makes it before the first picture (T06 Rev 8).
  const unpack: Program = gfx.program(FULLSCREEN_VERT, LENS_UNPACK_FRAG, { name: 'lens, unpack' });
  const unpackValues: Record<string, WebGLTexture | null> = {};
  // Only where the packed target cannot be made (seen nowhere): programs that write the lens
  // attachments themselves, with the first-draw build of Rev 8.
  let singlePlain: Program | null = null;
  let severalPlain: Program | null = null;
  const plainProgram = (one: boolean): Program => {
    if (one) singlePlain ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, one hole, unpacked', defines: { LENS_SINGLE: true } });
    else severalPlain ??= gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens, several holes, unpacked' });
    return one ? singlePlain! : severalPlain!;
  };
  let drawsBeforeLink = 0;
  /** Polish rev (2026-12-05): the last draw had gas to march but no gas program ready to march it with. */
  let gasWaiting = false;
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

  // Polish rev (2026-12-05, final review): the pipeline asks every frame, drawn or not, whether a
  // better program is ready that the last draw did not use: the ringed one while the first view's
  // drew, or the gas program while the gas was drawn as splats alone (and one not yet linked, whose
  // link starts only in a draw). A yes restarts a still picture's average, so a paused scene takes
  // it up; it stays yes for one draw only, because that draw takes the program up.
  const settledProgram = (p: Program | null): boolean => p !== null && (p.status === 'failed' || p.ready());
  const offUpgrade = addLensUpgradeCheck((): boolean => {
    if (!parallel || !isSingle) return false;
    if (!ringed && !ringBroken && single !== null && single.status !== 'failed' && single.ready()) return true;
    if (!gasWaiting) return false;
    if (gasProgram === null) return settledProgram(single);
    return gasProgram.status !== 'failed' && gasProgram.ready();
  });

  // Rev 7: the gas volume. Rev 11: its light is marched by the gas program (LENS_GAS_ONLY) into a
  // target of its own, which the gas layer takes (publishLensGas).
  const gl = gfx.gl;
  let lastSetup: LensSetup | null = null;
  let gasOut: Target | null = null;
  const gasGrid = new Float32Array(4);
  const gasAtlas = new Float32Array(4);
  const coarse: Program = gfx.program(FULLSCREEN_VERT, LENS_GAS_COARSE_FRAG, { name: 'lens, gas occupancy' });
  let occupancy: Target | null = null;
  const blockLayout = new Float32Array(4);
  const gasBlockAtlas = new Float32Array(2);
  const offRestore = gfx.onRestore(() => {
    resetLensGas();
    // A restored context builds every program again, first draws included; the first view's
    // program links first again, so it draws until the ringed one is ready.
    severalDrawn = false;
    ringed = firstView === null;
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
      // Seen nowhere (RGBA32UI is colour-renderable in every WebGL 2): fall back to programs that
      // write the lens attachments themselves, with the first-draw build of Rev 8.
      packedBroken = true;
      return null;
    }
    packedW = w;
    packedH = h;
    return packedFbo;
  };

  /** The grid round the hole the fluid is anchored on, or null (no fluid, no tier volume, a hole not marched). */
  const gasGridOf = (ctx: FrameContext, setup: LensSetup): LensGasGrid | null => {
    const fluid = ctx.fluid;
    const cells = LENS_GAS_CELLS[ctx.tier] ?? 0;
    if (!fluid || fluid.count <= 0 || !(cells > 0) || setup.holes.length === 0) return null;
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

  /**
   * Rev 7, Rev 11: this frame's gas into the volume (by the gas layer's source), the occupancy grid
   * from it, and the gas program's march of its light into `gasOut`, handed to the gas layer. Does
   * nothing while there is no fluid near a marched hole or the gas program is not ready (the gas is
   * then drawn as splats alone). Leaves the lens target bound as the pipeline bound it.
   */
  const drawGas = (ctx: FrameContext, target: Target, width: number, height: number): void => {
    const source = lensGasSource();
    const grid = source && lastSetup ? gasGridOf(ctx, lastSetup) : null;
    gasWaiting = false;
    if (!source || !grid || !lastSetup) return;
    const program = gasUsable();
    gasWaiting = program === null;
    if (!program) return;
    const volume = source.volume({ ctx, origin: lastSetup.origin, unit: lastSetup.unit, rot: lastSetup.rot, grid });
    if (volume) {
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
      if (!gasOut) gasOut = gfx.target({ width, height, format: 'rgba16f', filter: 'linear' });
      else gasOut.resize(width, height);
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
      values[S.gasBlocks] = occupancy.textures[0]!;
      values[S.gasBlockAtlas] = gasBlockAtlas;
      // Every texel is written (no discard), so the target needs no clearing.
      gfx.bind(gasOut);
      gfx.state();
      gfx.uniforms(program, values);
      gfx.drawTiled(TILE_ROWS, drawBand);
      values[S.gasOn] = 0;
      values[S.gasEmission] = null;
      values[S.gasColour] = null;
      values[S.gasBlocks] = null;
      publishLensGas(gasOut.textures[0]!, width, height);
    }
    // The source may have drawn into targets of its own: the lens target is bound again as the pipeline bound it.
    gfx.bind(target);
    gfx.state();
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
      // Rev 8, Rev 11: link the other programs in the background once the first picture is up,
      // where that costs the page nothing (no parallel compile: each waits until it is needed).
      if (parallel) {
        // One at a time (Rev 11), so that the GPU's compiler threads are not all busy with them
        // when a scene's own programs (the fluid's, the swarm's) are compiled: the ring's first, as
        // it improves the picture on screen; then the gas program (about 1.4 s), on a tier with a
        // volume; then the several-hole one (about 6 s). A scene that needs one starts it at once.
        drawsBeforeLink++;
        const settled = (p: Program | null): boolean => p !== null && (p.status === 'failed' || p.ready());
        const gasWanted = lensGasSource() !== null && (LENS_GAS_CELLS[ctx.tier] ?? 0) > 0;
        if (single === null) {
          if (drawsBeforeLink >= RING_AFTER_DRAWS) singleProgram();
        } else if (settled(single)) {
          if (gasProgram === null && gasWanted) gasProgramNow();
          else if (several === null && (settled(gasProgram) || !gasWanted) && drawsBeforeLink >= LINK_AFTER_DRAWS) severalProgram();
        }
      }
      // Rev 9, Rev 11: every march goes into the packed target and is spread over the lens
      // attachments by the unpacking pass.
      const packed = packedFramebuffer(target, width, height);
      if (packed) {
        gfx.uniforms(isSingle ? singleNow() : severalProgram(), values);
        gl.bindFramebuffer(gl.FRAMEBUFFER, packed);
        gfx.drawTiled(TILE_ROWS, drawBand);
        gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
        unpackValues[LENS_UNPACK_TEXTURE] = packedTex;
        gfx.uniforms(unpack, unpackValues);
        gfx.drawFullscreen();
      } else {
        gfx.uniforms(plainProgram(isSingle), values);
        gfx.drawTiled(TILE_ROWS, drawBand);
      }
      // The gas round several holes is drawn as splats alone, as it was before Rev 7.
      if (isSingle) drawGas(ctx, target as Target, width, height);
      else gasWaiting = false;
    },
    dispose(): void {
      offRestore();
      offUpgrade();
      gasOut?.dispose();
      occupancy?.dispose();
      coarse.dispose();
      if (preparingSince !== null) setLensPreparing(false);
      firstView?.dispose();
      single?.dispose();
      several?.dispose();
      gasProgram?.dispose();
      singlePlain?.dispose();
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
