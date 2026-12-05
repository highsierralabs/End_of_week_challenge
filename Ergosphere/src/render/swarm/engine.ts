// The swarm on the GPU (plan T33): the particle textures, the step pass and the points, for the
// layer and the dev page. It knows nothing of scenes or snapshots: it is handed particles in L
// relative to the anchor, step uniforms and draw uniforms.
//
// The one thing to know before changing anything: the state is two RGBA32F attachments in a
// ping-pong pair (position and population code; velocity and lag) and nothing else, so a
// readback of both is the whole swarm. (A copy of the positions, made by `pin` for photos, is
// drawn from but never stepped.) Without RGBA32F colour targets there is no engine
// (`createSwarmEngine` returns null): half floats cannot hold a position in a belt to a
// kilometre. After a lost context the textures are empty; the layer lays the swarm out again.
import { FULLSCREEN_VERT, type DoubleTarget, type Geometry, type Gfx, type Program, type Target } from '../../gfx/index';
import { KERR_CHUNK, LENSMAP_CHUNK } from '../../physics/kerr/kerr.glsl';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../pipeline/pipeline.glsl';
import { type StepUniforms } from './pack';
import { SWARM_COPY_FRAG, SWARM_LENS_CHUNK, SWARM_POINT_FRAG, SWARM_POINT_VERT, SWARM_STEP_FRAG, SWARM_TEX_WIDTH } from './swarm.glsl';

export interface PointUniforms {
  u_cam: Float32Array;
  u_toRender: number;
  u_right: Float32Array;
  u_up: Float32Array;
  u_fwd: Float32Array;
  u_tan: Float32Array;
  u_holeCount: number;
  u_hole: Float32Array;
  u_look: Float32Array;
}

export function createPointUniforms(): PointUniforms {
  return { u_cam: new Float32Array(3), u_toRender: 1, u_right: new Float32Array(3), u_up: new Float32Array(3), u_fwd: new Float32Array(3), u_tan: new Float32Array(2), u_holeCount: 0, u_hole: new Float32Array(16), u_look: new Float32Array(32) };
}

export interface SwarmEngine {
  /** Texels: a multiple of the texture width. */
  readonly capacity: number;
  /** True once both programs have linked. */
  readonly ready: boolean;
  /** Replace the particles: 4 floats each (x, y, z, code) and (vx, vy, vz, lag), `capacity` of them. */
  seed(pos: Float32Array, vel: Float32Array): void;
  /** Carry every particle through one frame. Leaves the GL state as the kit's default. */
  step(u: StepUniforms): void;
  /**
   * Copy the positions as they are now aside (Rev 3), for the tiles of a photo that holds this
   * instant while the screen steps on. Leaves another target bound.
   */
  pin(): void;
  /** Draw the first `count` particles as points into whatever target is bound; `pinned` draws the copy `pin` made. */
  draw(u: PointUniforms, count: number, pinned?: boolean): void;
  /** The whole state, read back without stalling. */
  read(): Promise<{ pos: Float32Array; vel: Float32Array }>;
  dispose(): void;
}

function registerChunks(gfx: Gfx): void {
  const want: [string, string][] = [
    ['kerr', KERR_CHUNK],
    ['lensmap', LENSMAP_CHUNK],
    ['scenedepth', SCENE_DEPTH_CHUNK],
    ['hdrsafe', HDR_SAFE_CHUNK],
    ['swarmlens', SWARM_LENS_CHUNK],
  ];
  for (const [name, text] of want) if (!gfx.hasChunk(name)) gfx.registerChunk(name, text);
}

/**
 * Rev 4 (backlog, the freeze investigation of 2026-12-05): the three programs, made once per kit
 * and shared by every engine (the belt's and each torn planet's). Until Rev 4 each engine linked
 * its own copies, so the debris layer linked the same programs again for every cloud, and the step
 * program, which writes two attachments, was built a second time at its first draw on ANGLE's
 * Direct3D 11 back end (T01 Rev 3, src/gfx/warm.ts): about 0.4 s with the page frozen, at the
 * moment the planet came apart. Now `gfx.prepare` links them and warms the step program once, one
 * per animation frame, before any engine steps.
 */
interface SwarmPrograms {
  readonly step: Program;
  readonly point: Program;
  readonly copy: Program;
  ready: boolean;
}

const shared = new WeakMap<Gfx, SwarmPrograms>();

function swarmPrograms(gfx: Gfx): SwarmPrograms {
  const known = shared.get(gfx);
  if (known && known.step.status !== 'disposed') return known;
  registerChunks(gfx);
  const made: SwarmPrograms = {
    step: gfx.program(FULLSCREEN_VERT, SWARM_STEP_FRAG, { name: 'swarm step' }),
    point: gfx.program(SWARM_POINT_VERT, SWARM_POINT_FRAG, { name: 'swarm points' }),
    copy: gfx.program(FULLSCREEN_VERT, SWARM_COPY_FRAG, { name: 'swarm pin' }),
    ready: false,
  };
  shared.set(gfx, made);
  // Never rejects: a program that failed keeps its error, thrown at its first use, and the
  // pipeline then turns the layer off with it.
  void gfx.prepare([made.step, made.point, made.copy]).finally(() => {
    made.ready = true;
  });
  return made;
}

/** Rev 4: true while the swarm's shared programs are being linked and warmed (for a caption; see the plan's report). */
export function swarmPreparing(gfx: Gfx): boolean {
  const p = shared.get(gfx);
  return p !== undefined && !p.ready;
}

/** An engine for `capacity` particles (rounded up to whole rows), or null where RGBA32F cannot be rendered to. */
export function createSwarmEngine(gfx: Gfx, capacity: number): SwarmEngine | null {
  if (!gfx.caps.colorFloat32) return null;
  const width = SWARM_TEX_WIDTH;
  const height = Math.max(1, Math.ceil(capacity / width));
  const texels = width * height;
  const programs = swarmPrograms(gfx);
  const stepProgram = programs.step;
  const pointProgram = programs.point;
  const copyProgram = programs.copy;
  // Made on the first pin: most sessions never take a photo.
  let pinned: Target | null = null;
  const copyValues: Record<string, unknown> = { u_src: null };
  const state: DoubleTarget = gfx.doubleTarget({ width, height, format: 'rgba32f', count: 2 });
  const index = new Float32Array(texels);
  for (let i = 0; i < texels; i++) index[i] = i;
  const points: Geometry = gfx.points({ a_index: { data: index, size: 1 } });
  const stepValues: Record<string, unknown> = {};

  return {
    capacity: texels,
    get ready() { return programs.ready; },
    seed(pos, vel) {
      state.read.write(0, pos);
      state.read.write(1, vel);
    },
    step(u) {
      Object.assign(stepValues, u);
      stepValues.u_pos = state.read.textures[0]!;
      stepValues.u_vel = state.read.textures[1]!;
      gfx.state();
      gfx.pass(stepProgram, state.write, stepValues as Parameters<Gfx['pass']>[2]);
      state.swap();
    },
    pin() {
      pinned ??= gfx.target({ width, height, format: 'rgba32f' });
      copyValues.u_src = state.read.textures[0]!;
      gfx.state();
      gfx.pass(copyProgram, pinned, copyValues as Parameters<Gfx['pass']>[2]);
    },
    draw(u, count, fromPin = false) {
      if (count <= 0) return;
      gfx.state({ blend: 'add', depthTest: true, depthWrite: false });
      const pos = fromPin && pinned ? pinned.textures[0]! : state.read.textures[0]!;
      gfx.uniforms(pointProgram, { ...u, u_pos: pos, u_texWidth: width });
      points.draw(pointProgram, Math.min(count, texels));
      gfx.state();
    },
    async read() {
      const pos = await gfx.readFloatsAsync(state.read, undefined, 0);
      const vel = await gfx.readFloatsAsync(state.read, undefined, 1);
      return { pos, vel };
    },
    dispose() {
      // The programs are shared by every engine of this kit and live as long as it does (Rev 4).
      points.dispose();
      state.dispose();
      pinned?.dispose();
    },
  };
}
