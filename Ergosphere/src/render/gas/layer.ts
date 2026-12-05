// The gas of disrupted stars, as a layer of the scene stage (plan T23, architecture.md section
// 5.7): every particle of the fluid (plan T22) as a soft additive splat on its first lensed
// image, and, for the first moments after a star is turned into gas, the sphere it was, fading
// out while its splats fade in. The registry finds this file by its name.
//
// The one thing to know before changing anything: the splats read the particle textures
// directly (FrameContext.fluid); nothing is read back. They are added up in a half-float target
// of the layer's own, each tested against the lens stage's hit distance (StageTargets
// .lensDistance), so gas behind the shadow or the disk adds nothing; then one full-screen pass
// lays that target over the scene with the display stretch (physics.ts), after a one-texel pass
// that finds the stretch's key. Overlapping gas adds up to a column brightness. Bodies the
// bodies layer drew do not hide gas behind them: only the lens stage's depth is tested.
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { holesOf } from '../../contracts/sim';
import { FULLSCREEN_VERT, type DataTexture, type Geometry, type Gfx, type Target } from '../../gfx/index';
import { BLACKBODY_TABLE } from '../../physics/disk/blackbody';
import { BLACKBODY_CHUNK } from '../../physics/disk/disk.glsl';
import { LENSMAP_CHUNK } from '../../physics/kerr/kerr.glsl';
import { lensDisplacement, type LensingHole } from '../bodies/apparent';
import { starRadiance } from '../bodies/appearance';
import { BODY_FRAG, BODY_KIND_CODE, BODY_VERT, PLANET_SURFACE_CHUNK, STAR_SURFACE_CHUNK } from '../bodies/bodies.glsl';
import { createBodyInstances, lensingHoles } from '../bodies/pack';
import { createFlatView, setFlatView } from '../bodies/view';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/index';
import { GAS_CHUNK, GAS_COMPOSITE_FRAG, GAS_FRAG, GAS_KEY_FRAG, GAS_VERT } from './gas.glsl';
import { gasSource, noteGas, noteScene, gasHistory } from './link';
import { createGasMemory, createGasUniforms, forgetGas, gasSceneOf, packGas, type GasPool } from './pack';
import { KELVIN_PER_C2, emissivityLaw } from './physics';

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
    ['starsurface', STAR_SURFACE_CHUNK],
    ['planetsurface', PLANET_SURFACE_CHUNK],
  ];
  for (const [name, text] of want) if (!gfx.hasChunk(name)) gfx.registerChunk(name, text);
}

/** What the last frame drew, for checks: texels of particles handed to the GPU, pools drawn, and whether the splats were drawn at all. */
export const gasStats = { splats: 0, pools: 0, drawn: false };

function createGas(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const program = gfx.program(GAS_VERT, GAS_FRAG, { name: 'gas' });
  const composite = gfx.program(FULLSCREEN_VERT, GAS_COMPOSITE_FRAG, { name: 'gas.composite' });
  const keyProgram = gfx.program(FULLSCREEN_VERT, GAS_KEY_FRAG, { name: 'gas.key' });
  // One texel: the eased key of the gas picture (physics.ts GAS_KEY_*).
  const key: Target = gfx.target({ width: 1, height: 1, format: 'rgba16f' });
  const keySize = new Float32Array(2);
  const sphere = gfx.program(BODY_VERT, BODY_FRAG, { name: 'gas.sphere' });
  // The gas is added up here first, then laid over the scene with the display stretch.
  let accum: Target | null = null;
  const index = new Float32Array(MAX_INSTANCES);
  for (let i = 0; i < MAX_INSTANCES; i++) index[i] = i;
  const splats: Geometry = gfx.quads({ a_index: { data: index, size: 1 } });
  const table: DataTexture = gfx.dataTexture({ width: BLACKBODY_TABLE.size, height: 1, format: 'rgba32f', data: BLACKBODY_TABLE.data });
  const uniforms = createGasUniforms();
  const memory = createGasMemory();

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

  function drawSpheres(pools: readonly GasPool[]): void {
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
      const k = (1 - p.fade) * g2 * g2;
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
        return;
      }
      const source = gasSource();
      const law = emissivityLaw(ctx.view.trueColour);
      setFlatView(view, ctx.camera, ctx.frame, ctx.width, ctx.height);
      lensingHoles(ctx.snapshot, holes);
      const pools = packGas(uniforms, memory, {
        textures: fluid,
        camera: ctx.camera,
        frame: ctx.frame,
        snapshot: ctx.snapshot,
        law,
        trueColour: ctx.view.trueColour,
        source,
        resolvedAt: (id) => gasHistory(id)?.resolvedAt ?? null,
      });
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

      drawSpheres(pools);

      const w = Math.max(1, ctx.targets.scene.width);
      const h = Math.max(1, ctx.targets.scene.height);
      // Rev 5: the viewport the pipeline set for this stage. In a window of a larger photo (T06
      // Rev 6-7) it is the whole picture placed so that the window falls on the target, and
      // gfx.bind resets it to the target, so it is put back after every bind below.
      readViewport(ctx, w, h);
      if (!accum) accum = gfx.target({ width: w, height: h, format: 'rgba16f' });
      else if (accum.width !== w || accum.height !== h) accum.resize(w, h);
      gfx.bind(accum);
      restoreViewport();
      gfx.clear(0, 0, 0, 0);
      gfx.state({ blend: 'add' });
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
      });
      splats.draw(program, Math.min(fluid.count, MAX_INSTANCES));

      // The key, eased by alpha blending into its one texel; held in a window of a tiled photo.
      if (!windowed) {
        gfx.bind(key);
        gfx.state({ blend: 'alpha' });
        keySize[0] = w;
        keySize[1] = h;
        gfx.uniforms(keyProgram, { u_gas: accum.textures[0]!, u_size: keySize });
        gfx.drawFullscreen();
      }

      // Back to the scene target (the pipeline's own target object, which the contract types as TargetCore).
      gfx.bind(ctx.targets.scene as Target);
      restoreViewport();
      gfx.state({ blend: 'add' });
      gfx.uniforms(composite, { u_gas: accum.textures[0]!, u_key: key.textures[0]! });
      gfx.drawFullscreen();
      gfx.state();
      gasStats.drawn = true;
    },
    dispose(): void {
      splats.dispose();
      spheres.dispose();
      accum?.dispose();
      composite.dispose();
      keyProgram.dispose();
      key.dispose();
      table.dispose();
      program.dispose();
      sphere.dispose();
    },
  };
}

export const layers: RenderLayerDef[] = [{ id: GAS_LAYER_ID, stage: 'scene', order: 30, create: (gfx: Gfx) => createGas(gfx) }];
