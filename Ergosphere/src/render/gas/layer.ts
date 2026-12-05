// The gas of disrupted stars, as a layer of the scene stage (plan T23, architecture.md section
// 5.7): every particle of the fluid (plan T22) as a soft additive splat on its first lensed
// image, and, for the first moments after a star is turned into gas, the sphere it was, fading
// out while its splats fade in. The registry finds this file by its name.
//
// The one thing to know before changing anything: the splats read the particle textures
// directly (FrameContext.fluid); nothing is read back. They are added up in a half-float target
// of the layer's own, each tested against the lens stage's hit distance (StageTargets
// .lensDistance), so gas behind the shadow or the disk adds nothing; then one full-screen pass
// lays that target over the scene with the display stretch (physics.ts), after a pass that keeps
// the brightest and mean debris of each cell of the picture and a one-texel pass that finds the
// stretch's key and top from those cells (Rev 8). Overlapping gas adds up to a column brightness. Bodies the
// bodies layer drew do not hide gas behind them: only the lens stage's depth is tested.
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { holesOf } from '../../contracts/sim';
import { FULLSCREEN_VERT, type DataTexture, type Geometry, type Gfx, type Target } from '../../gfx/index';
import { BLACKBODY_TABLE } from '../../physics/disk/blackbody';
import { BLACKBODY_CHUNK } from '../../physics/disk/disk.glsl';
import { LENSMAP_CHUNK } from '../../physics/kerr/kerr.glsl';
import { lensDisplacement, type LensingHole } from '../bodies/apparent';
import { starDisplayScale, starRadiance } from '../bodies/appearance';
import { BODY_FRAG, BODY_KIND_CODE, BODY_VERT, PLANET_SURFACE_CHUNK, STAR_SURFACE_CHUNK } from '../bodies/bodies.glsl';
import { createBodyInstances, lensingHoles } from '../bodies/pack';
import { createFlatView, setFlatView } from '../bodies/view';
import { SPH_KERNEL_CHUNK } from '../../physics/tidal/sph.glsl';
import { lensGasSource, setLensGasSource, takeLensGas, type LensGasSource } from '../lens/volume';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { createGasDeposit } from './deposit';
import { GAS_CELLS_FRAG, GAS_CHUNK, GAS_COMPOSITE_FRAG, GAS_FRAG, GAS_KEY_FRAG, GAS_LENS_FRAG, GAS_VERT } from './gas.glsl';
import { gasSource, noteGas, noteScene, gasHistory } from './link';
import { createGasMemory, createGasUniforms, forgetGas, gasPoolsPlain, gasSceneOf, packGas, type GasPool } from './pack';
import { GAS_ACCUM_SCALE, KELVIN_PER_C2, emissivityLaw, gasAccumScale, gasFrameScale, gasKeyGrid, gasProbeFloor } from './physics';
import { createGasVolumeState } from './volume';

/** The id other features ask `has()` about. */
export const GAS_LAYER_ID = 'gas';

/** The largest pool the instance buffer is made for: the ultra tier's. */
const MAX_INSTANCES = 32768;

function registerChunks(gfx: Gfx): void {
  const want: [string, string][] = [
    ['scenedepth', SCENE_DEPTH_CHUNK],
    ['hdrsafe', HDR_SAFE_CHUNK],
    ['blackbody', BLACKBODY_CHUNK],
    ['lensmap', LENSMAP_CHUNK],
    ['gas', GAS_CHUNK],
    ['sphkernel', SPH_KERNEL_CHUNK],
    ['starsurface', STAR_SURFACE_CHUNK],
    ['planetsurface', PLANET_SURFACE_CHUNK],
  ];
  for (const [name, text] of want) if (!gfx.hasChunk(name)) gfx.registerChunk(name, text);
}

/**
 * What the last frame drew, for checks: texels of particles handed to the GPU, pools drawn,
 * whether the splats were drawn at all, and whether the lens pass's volume (Rev 6) drew part of it.
 */
export const gasStats = {
  splats: 0,
  pools: 0,
  drawn: false,
  volume: false,
  /**
   * Rev 8, for checks only: with `globalThis.ergosphereGasDebug` true, about twice a second the key
   * texel is read back: the display key (scene units), the tone curve's top, and the cells lit.
   */
  key: 0,
  top: 1,
  /** Rev 9: the scale the gas was added up at in the last frame (physics.ts gasAccumScale). */
  accum: GAS_ACCUM_SCALE,
  /** Rev 10, for checks: the factor the lens volume's light was rescaled by in the last frame (1: the deposit and the splats shared the scale), and the probe's floor. */
  rescale: 1,
  probe: 0,
  cellsLit: 0,
  cells: 0,
  particles: null as { alive: number; inView: number; x: number[]; y: number[] } | null,
  debugPools: null as { slot: number; poolId: string; bodyId: string; fade: number; ref: number[]; shift: number[] }[] | null,
};
(globalThis as { ergosphereGas?: typeof gasStats }).ergosphereGas = gasStats;

function createGas(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const program = gfx.program(GAS_VERT, GAS_FRAG, { name: 'gas' });
  const composite = gfx.program(FULLSCREEN_VERT, GAS_COMPOSITE_FRAG, { name: 'gas.composite' });
  const keyProgram = gfx.program(FULLSCREEN_VERT, GAS_KEY_FRAG, { name: 'gas.key' });
  const cellsProgram = gfx.program(FULLSCREEN_VERT, GAS_CELLS_FRAG, { name: 'gas.cells' });
  // First texel: the eased key of the gas picture and the tone curve's top (physics.ts GAS_KEY_*).
  // Rev 10, second texel: the count of lit cells of the last frame, for the scale's probe.
  const key: Target = gfx.target({ width: 2, height: 1, format: 'rgba16f' });
  // Rev 8: the brightest and the mean debris of each key cell.
  let cells: Target | null = null;
  const cellsSize = new Int32Array(2);
  const grid = new Int32Array(2);
  let debugFrame = 0;
  let debugBusy = false;
  let particleFrame = 0;
  const sphere = gfx.program(BODY_VERT, BODY_FRAG, { name: 'gas.sphere' });
  // The gas is added up here first, then laid over the scene with the display stretch.
  let accum: Target | null = null;
  const index = new Float32Array(MAX_INSTANCES);
  for (let i = 0; i < MAX_INSTANCES; i++) index[i] = i;
  const splats: Geometry = gfx.quads({ a_index: { data: index, size: 1 } });
  const table: DataTexture = gfx.dataTexture({ width: BLACKBODY_TABLE.size, height: 1, format: 'rgba32f', data: BLACKBODY_TABLE.data });
  const uniforms = createGasUniforms();
  const memory = createGasMemory();

  // Rev 6: the lens pass's volume. The lens layer asks for the deposit before it marches (this
  // layer draws later, in the scene stage); the splats of the same frame then leave out the share
  // the volume drew, and the light the march gathered is added in before the key and the stretch.
  const deposit = createGasDeposit(gfx, MAX_INSTANCES);
  const volumeState = createGasVolumeState();
  const lensAdd = gfx.program(FULLSCREEN_VERT, GAS_LENS_FRAG, { name: 'gas.lens' });
  const volumeUniform = new Float32Array(4);
  const volumeCell = new Float32Array(4);
  const lensSize = new Float32Array(2);
  // Rev 9: the scale the gas is added up at (physics.ts gasAccumScale), set at the end of a frame
  // for the next one from the key read back a few frames ago, so the deposit (which runs first, in
  // the lens stage) and the splats of one frame share it; the scale the deposit used, in case the
  // splats must lower it (a star still whole came in); the key last read back, scene units.
  let accumScale = GAS_ACCUM_SCALE;
  let depositAccum = GAS_ACCUM_SCALE;
  let keySeen = 0;
  let keyBusy = false;
  let keyFrame = 0;
  // Rev 10: the floor the probe holds the scale at while the key pass finds no lit cell (physics.ts gasProbeFloor; 0: none).
  let probeFloor = 0;
  const packFrame = (ctx: FrameContext, fluid: NonNullable<FrameContext['fluid']>): GasPool[] =>
    packGas(uniforms, memory, {
      textures: fluid,
      camera: ctx.camera,
      frame: ctx.frame,
      snapshot: ctx.snapshot,
      law: emissivityLaw(ctx.view.trueColour),
      trueColour: ctx.view.trueColour,
      source: gasSource(),
      resolvedAt: (id) => gasHistory(id)?.resolvedAt ?? null,
    });
  const lensSource: LensGasSource = {
    volume(frame) {
      volumeState.on = false;
      const fluid = frame.ctx.fluid;
      if (!fluid || fluid.count <= 0) return null;
      const pools = packFrame(frame.ctx, fluid);
      if (pools.length === 0) return null;
      // Rev 10: the frame's scale, chosen here from the packed pools as the splats choose it below.
      depositAccum = gasFrameScale(accumScale, gasPoolsPlain(pools, uniforms));
      return deposit.deposit(frame, fluid, uniforms, volumeState, depositAccum);
    },
  };
  setLensGasSource(lensSource);

  // The fading spheres: T16's own shader and instance layout, so the star looks as it did.
  const instances = createBodyInstances(8);
  const spheres = gfx.quads(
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
  const shift = new Float64Array(3);
  const rgb = new Float32Array(3);
  const camera = { u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2), u_focal: 1, u_viewport: new Float32Array(2) };

  // The stage's viewport, kept so that it can be set again after gfx.bind resets it (Rev 5).
  const gl = gfx.gl;
  const viewport = new Int32Array(4);
  let ownViewport = false;
  // True while drawing one window of a tiled photo: the key then stays as the whole picture
  // last had it, so the tiles share one display stretch and no seam shows between them.
  let windowed = false;
  function readViewport(ctx: FrameContext, w: number, h: number): void {
    // An ordinary frame draws the whole target; only a window (or a scaled stage) reads the GL
    // state, so the frame loop neither allocates nor queries.
    ownViewport = ctx.width !== w || ctx.height !== h;
    windowed = false;
    if (!ownViewport) return;
    viewport.set(gl.getParameter(gl.VIEWPORT) as Int32Array);
    windowed = viewport[0] !== 0 || viewport[1] !== 0 || viewport[2] !== w || viewport[3] !== h;
  }
  function restoreViewport(): void {
    if (ownViewport) gl.viewport(viewport[0]!, viewport[1]!, viewport[2]!, viewport[3]!);
  }

  // Rev 8, checks only: the key texel and the lit cells, read back without stalling, about twice a second.
  function readDebug(cellCount: number): void {
    if (!(globalThis as { ergosphereGasDebug?: boolean }).ergosphereGasDebug || debugBusy || ++debugFrame % 30 !== 0 || !cells) return;
    debugBusy = true;
    const c = cells;
    Promise.all([gfx.readFloatsAsync(key), gfx.readFloatsAsync(c)])
      .then(([k, cl]) => {
        gasStats.key = Math.exp(k[0]!);
        gasStats.top = 1 - k[1]!;
        let lit = 0;
        for (let i = 0; i < cl.length; i += 4) if (cl[i]! > 0) lit++;
        gasStats.cellsLit = lit;
        gasStats.cells = cellCount;
      })
      .catch(() => {})
      .finally(() => {
        debugBusy = false;
      });
  }

  // Rev 9: the key texel read back without stalling, every few frames, for the accumulation scale.
  // The key moves by under a tenth of an e-fold a frame (GAS_KEY_BLEND), and the scale keeps it
  // six decades clear of the half float's floor, so a read a few frames old is plenty.
  // Rev 10: with it the count of lit cells; none while the fluid holds gas raises the probe's floor.
  function readKey(scale: number, plain: boolean): void {
    if (keyBusy || ++keyFrame % 6 !== 0) return;
    keyBusy = true;
    gfx
      .readFloatsAsync(key)
      .then((k) => {
        const l = k[0]!;
        if (Number.isFinite(l)) keySeen = Math.exp(l);
        const lit = k[4]!;
        if (!Number.isNaN(lit)) probeFloor = gasProbeFloor(probeFloor, lit > 0, scale, plain);
      })
      .catch(() => {})
      .finally(() => {
        keyBusy = false;
      });
  }

  // Rev 8, checks only (the debug flag): where the particles fall on the screen, read from the
  // particle textures (a synchronous read, so never in an ordinary frame) and projected without
  // lensing: the share of live particles in view and the 5th and 95th percentiles of their screen
  // coordinates. It is how "the stream left the picture" was told apart from "the stream is too
  // faint" in visitor QA (2026-12-05).
  function particleDebug(fluid: NonNullable<FrameContext['fluid']>): void {
    const fb = gl.createFramebuffer();
    if (!fb) return;
    const n = fluid.width * fluid.height;
    const pos = new Float32Array(4 * n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, fluid.position, 0);
    gl.readPixels(0, 0, fluid.width, fluid.height, gl.RGBA, gl.FLOAT, pos);
    gl.deleteFramebuffer(fb);
    let alive = 0;
    let inView = 0;
    const nx: number[] = [];
    const ny: number[] = [];
    for (let i = 0; i < Math.min(n, fluid.count); i++) {
      if (!(pos[4 * i + 3]! > 0)) continue;
      alive++;
      const cx = pos[4 * i]! - uniforms.u_cam[0]!;
      const cy = pos[4 * i + 1]! - uniforms.u_cam[1]!;
      const cz = pos[4 * i + 2]! - uniforms.u_cam[2]!;
      const along = cx * camera.u_fwd[0]! + cy * camera.u_fwd[1]! + cz * camera.u_fwd[2]!;
      if (!(along > 0)) continue;
      const X = (cx * camera.u_right[0]! + cy * camera.u_right[1]! + cz * camera.u_right[2]!) / camera.u_tan[0]! / along;
      const Y = (cx * camera.u_up[0]! + cy * camera.u_up[1]! + cz * camera.u_up[2]!) / camera.u_tan[1]! / along;
      nx.push(X);
      ny.push(Y);
      if (Math.abs(X) < 1 && Math.abs(Y) < 1) inView++;
    }
    const q = (a: number[], f: number): number => (a.length ? a.sort((x, y) => x - y)[Math.floor(f * (a.length - 1))]! : Number.NaN);
    gasStats.particles = { alive, inView: alive > 0 ? inView / alive : 0, x: [q(nx, 0.05), q(nx, 0.95)], y: [q(ny, 0.05), q(ny, 0.95)] };
  }
  function drawSpheres(pools: readonly GasPool[], display: boolean): void {
    let count = 0;
    for (const p of pools) {
      if (p.fade >= 1 || p.body.polytrope === null || count >= 8) continue;
      const x = p.com[0];
      const y = p.com[1];
      const z = p.com[2];
      lensDisplacement(x, y, z, view.cx, view.cy, view.cz, holes, shift);
      const o = 4 * count;
      instances.center[o] = (x - view.cx + shift[0]!) / view.unit;
      instances.center[o + 1] = (y - view.cy + shift[1]!) / view.unit;
      instances.center[o + 2] = (z - view.cz + shift[2]!) / view.unit;
      instances.center[o + 3] = p.body.radius / view.unit;
      instances.look.fill(0, o, o + 4);
      instances.look[o] = BODY_KIND_CODE.star;
      starRadiance(p.body.kelvin, rgb);
      // The splats carry g^4 (the disk's display rule); the sphere must too, or the fade flashes.
      const g2 = p.g * p.g;
      // Rev 9 (with T16 Rev 8): in the display view a star's surface is held at the Sun's
      // luminance (`starDisplayScale`), as the bodies layer draws it, or the hand-over pops.
      const k = (1 - p.fade) * g2 * g2 * (display ? starDisplayScale(p.body.kelvin) : 1);
      instances.color[o] = rgb[0]! * k;
      instances.color[o + 1] = rgb[1]! * k;
      instances.color[o + 2] = rgb[2]! * k;
      instances.color[o + 3] = 1;
      instances.light.fill(0, o, o + 4);
      instances.axis.fill(0, o, o + 4);
      instances.axis[o + 2] = 1;
      instances.tint.fill(1, o, o + 4);
      count++;
    }
    if (count === 0) return;
    for (const name of ['a_center', 'a_look', 'a_color', 'a_light', 'a_axis', 'a_tint'] as const) {
      spheres.set(name, instances[name.slice(2) as 'center' | 'look' | 'color' | 'light' | 'axis' | 'tint']);
    }
    // Added, not laid over: a fading sphere must not darken what is behind it.
    gfx.state({ blend: 'add', depthTest: true, depthWrite: false });
    gfx.uniforms(sphere, camera);
    spheres.draw(sphere, count);
  }

  return {
    draw(ctx: FrameContext): void {
      const fluid = ctx.fluid;
      gasStats.drawn = false;
      // A new scene of the worker: the last one's histories and references go (Rev 2, review finding 6).
      noteScene(gasSceneOf(ctx.snapshot));
      if (!fluid || fluid.count <= 0) {
        forgetGas(memory, ctx.snapshot);
        gasStats.splats = 0;
        gasStats.pools = 0;
        accumScale = GAS_ACCUM_SCALE;
        probeFloor = 0;
        return;
      }
      const source = gasSource();
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      lensingHoles(ctx.snapshot, holes);
      const pools = packFrame(ctx, fluid);
      // Rev 6: what the lens pass gathered this frame, if it drew and filled the volume.
      const lensGas = takeLensGas();
      const inVolume = lensGas !== null && volumeState.on;
      gasStats.volume = inVolume;
      volumeUniform.fill(0);
      volumeCell.fill(0);
      if (inVolume) {
        volumeUniform.set(volumeState.centre);
        volumeUniform[3] = volumeState.halfSize;
        volumeCell[0] = volumeState.cell;
        volumeCell[1] = 1;
        volumeCell[2] = volumeState.cells;
        volumeCell[3] = volumeState.tiles;
      }
      // The history the panel reads: when each body became gas and when it passed closest to its
      // own hole (the fluid's pool says which; the heaviest only without the link; Rev 2, review
      // finding 7). The panel prefers the fluid's own measurement (PoolView.closestAt).
      const holeList = holesOf(ctx.snapshot);
      const views = source ? source.pools() : [];
      for (const p of pools) {
        const holeId = views.find((v) => v.id === p.poolId)?.holeId ?? holeList[0]?.id ?? null;
        const h = holeList.find((x) => x.id === holeId) ?? null;
        noteGas(p.bodyId, ctx.snapshot.t, p.com, h ? { id: h.id, pos: h.hole.pos } : null);
      }
      gasStats.pools = pools.length;
      gasStats.splats = fluid.count;
      if (pools.length === 0) return;

      camera.u_right.set([view.rx, view.ry, view.rz]);
      camera.u_up.set([view.ux, view.uy, view.uz]);
      camera.u_fwd.set([view.fx, view.fy, view.fz]);
      camera.u_tan.set([view.tanX, view.tanY]);
      camera.u_focal = view.focal;
      camera.u_viewport.set([view.width, view.height]);

      drawSpheres(pools, !ctx.view.trueColour);

      // Rev 9: a star still whole adds its own light, unstretched and as bright as a star: the
      // fixed scale then, at once. Rev 10: the lens pass's deposit chose the same scale from the
      // same pools (above); the rescale below is 1 unless the two packs differed.
      const plain = gasPoolsPlain(pools, uniforms);
      const accumNow = gasFrameScale(accumScale, plain);
      gasStats.accum = accumNow;

      const w = Math.max(1, ctx.targets.scene.width);
      const h = Math.max(1, ctx.targets.scene.height);
      // Rev 5: the viewport the pipeline set for this stage. In a window of a larger photo (T06
      // Rev 6-7) it is the whole picture placed so that the window falls on the target, and
      // gfx.bind resets it to the target, so it is put back after every bind below.
      readViewport(ctx, w, h);
      if (!accum) accum = gfx.target({ width: w, height: h, format: 'rgba16f' });
      else if (accum.width !== w || accum.height !== h) accum.resize(w, h);
      gfx.bind(accum);
      gfx.clear(0, 0, 0, 0);
      gfx.state({ blend: 'add' });
      if (inVolume && lensGas) {
        // The lens target covers what this target covers (the whole picture, or the window of a
        // tiled photo), so it is laid over all of it, before the stage's viewport is put back.
        lensSize[0] = w;
        lensSize[1] = h;
        gasStats.rescale = depositAccum > 0 ? accumNow / depositAccum : 1;
        gfx.uniforms(lensAdd, { u_lensGas: lensGas.texture, u_size: lensSize, u_rescale: gasStats.rescale });
        gfx.drawFullscreen();
      }
      restoreViewport();
      gfx.uniforms(program, {
        ...uniforms,
        u_pos: fluid.position,
        u_vel: fluid.velocity,
        u_state: fluid.state,
        u_blackbodyTable: table.texture,
        u_texWidth: fluid.width,
        u_right: camera.u_right,
        u_up: camera.u_up,
        u_fwd: camera.u_fwd,
        u_tan: camera.u_tan,
        u_focal: view.focal,
        u_kelvinPerC2: KELVIN_PER_C2,
        u_lensDistance: ctx.targets.lensDistance,
        u_volume: volumeUniform,
        u_volumeCell: volumeCell,
        u_accum: accumNow,
      });
      splats.draw(program, Math.min(fluid.count, MAX_INSTANCES));

      // The key, eased by alpha blending into its one texel; held in a window of a tiled photo.
      // Rev 8: from cells that keep their brightest and mean debris, so no stream falls between samples.
      if (!windowed) {
        const g = gasKeyGrid(w, h);
        if (!cells) cells = gfx.target({ width: g.cols, height: g.rows, format: 'rgba16f' });
        else if (cells.width !== g.cols || cells.height !== g.rows) cells.resize(g.cols, g.rows);
        gfx.bind(cells);
        gfx.state();
        cellsSize[0] = w;
        cellsSize[1] = h;
        gfx.uniforms(cellsProgram, { u_gas: accum.textures[0]!, u_size: cellsSize, u_cell: g.cell, u_stride: g.stride });
        gfx.drawFullscreen();
        gfx.bind(key);
        gfx.state({ blend: 'alpha' });
        grid[0] = g.cols;
        grid[1] = g.rows;
        gfx.uniforms(keyProgram, { u_cells: cells.textures[0]!, u_grid: grid, u_accum: accumNow });
        gfx.drawFullscreen();
        readDebug(g.cols * g.rows);
        readKey(accumNow, plain);
      }

      // Back to the scene target (the pipeline's own target object, which the contract types as TargetCore).
      gfx.bind(ctx.targets.scene as Target);
      restoreViewport();
      gfx.state({ blend: 'add' });
      gfx.uniforms(composite, { u_gas: accum.textures[0]!, u_key: key.textures[0]!, u_accum: accumNow });
      gfx.drawFullscreen();
      gfx.state();
      gasStats.drawn = true;
      // Rev 9: the next frame's scale, from the key last read back. Held in a window of a tiled
      // photo, as the key is, so every tile is added up alike.
      // Rev 10: never below the probe's floor, which rises while no cell is lit (physics.ts gasProbeFloor).
      if (!windowed) accumScale = Math.max(gasAccumScale(keySeen, plain), plain ? 0 : probeFloor);
      gasStats.probe = probeFloor;
      if ((globalThis as { ergosphereGasDebug?: boolean }).ergosphereGasDebug && ++particleFrame % 60 === 7) {
        particleDebug(fluid);
        gasStats.debugPools = pools.map((p) => ({ slot: p.slot, poolId: p.poolId, bodyId: p.bodyId, fade: p.fade, ref: [...uniforms.u_poolRef.subarray(4 * p.slot, 4 * p.slot + 4)], shift: [...uniforms.u_poolShift.subarray(4 * p.slot, 4 * p.slot + 4)] }));
        gfx.bind(ctx.targets.scene as Target);
        restoreViewport();
      }
    },
    dispose(): void {
      if (lensGasSource() === lensSource) setLensGasSource(null);
      deposit.dispose();
      lensAdd.dispose();
      splats.dispose();
      spheres.dispose();
      accum?.dispose();
      cells?.dispose();
      composite.dispose();
      keyProgram.dispose();
      cellsProgram.dispose();
      key.dispose();
      table.dispose();
      program.dispose();
      sphere.dispose();
    },
  };
}

export const layers: RenderLayerDef[] = [{ id: GAS_LAYER_ID, stage: 'scene', order: 30, create: (gfx: Gfx) => createGas(gfx) }];
