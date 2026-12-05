// The dev page of plan T16: the bodies, trails and overlay layers running in the real frame
// pipeline (T06) over a stand-in for the lens stage, with made-up scenes whose bodies move on
// exact circles, and the plan's GPU checks: a star's light resolved and unresolved, planets in
// front of and behind a disk, a limb that must hold still 40 au from the origin, and (Rev 2) a
// star handed between this plan's layer and T04's real lens pass at the lens zone's edge. Open
// it in a browser, or drive it from a script through `window.bodiesDev`.
//
// The one thing to know before changing anything: the scenes here are not simulations. Bodies
// are placed on circles by formula so that a check has an exact answer, and the "lens" is three
// shapes seen along straight lines (src/render/bodies/dev.glsl.ts). What is being checked is
// the layers of plan T16, not the physics around them.
import { MAX_SPHERES, type DiskSpec } from '../src/contracts/physics';
import { type CameraState, type FrameContext, type RenderLayer, type RenderLayerDef } from '../src/contracts/render';
import { DEFAULT_VIEW, type BodyKind, type OverlaySettings, type ViewSettings } from '../src/contracts/scene';
import { BODY_STRIDE, OFF_CHI, OFF_MASS, OFF_POS, OFF_RADIUS, OFF_VEL, type BodyMeta, type SimSnapshot } from '../src/contracts/sim';
import { AU_M, GM_EARTH_M3_S2, GM_JUPITER_M3_S2, GM_SUN_M3_S2, R_EARTH_M, R_JUPITER_M, R_SUN_M, SIM_LENGTH_M } from '../src/contracts/units';
import { basisFromAxis, type Vec3 } from '../src/contracts/math';
import { FULLSCREEN_VERT, createGfx, type Gfx, type Target } from '../src/gfx/index';
import { circularOrbitState, kerrHole, sliceObserver } from '../src/physics/kerr/index';
import { layers as lensLayers } from '../src/render/lens/layer';
import { STAR_DISC_MEAN, starRadiance } from '../src/render/bodies/appearance';
import { DEV_LENS_FRAG } from '../src/render/bodies/dev.glsl';
import { layers as bodyLayers } from '../src/render/bodies/layer';
import { labelAnchors, type LabelAnchor } from '../src/render/overlays/anchors';
import { diagramOverlaysOn, layers as overlayLayers } from '../src/render/overlays/layer';
import { createPipeline, type Pipeline } from '../src/render/pipeline/index';
import { layers as postLayers } from '../src/render/post/layer';

interface DevBody {
  readonly id: string;
  readonly kind: BodyKind;
  readonly name: string;
  readonly mass: number;
  readonly radius: number;
  readonly chi?: Vec3;
  readonly disk?: DiskSpec | null;
  readonly temperature?: number;
  readonly color?: string;
  /** Where it is and how fast it moves at time t. */
  state(t: number): { pos: Vec3; vel: Vec3 };
  ghost?: boolean;
}

interface DevCamera {
  /** The point looked at, scene coordinates. */
  target: Vec3;
  /** Azimuth and elevation of the camera about that point, radians, and its distance. */
  az: number;
  el: number;
  dist: number;
  fovY: number;
  /** When set, the camera is placed and aimed by this instead (the Neptune check). */
  fixed?: { pos: Vec3; forward: Vec3; up: Vec3 };
}

interface DevScene {
  readonly bodies: DevBody[];
  readonly camera: DevCamera;
  readonly overlays: OverlaySettings;
  readonly focus: string | null;
  readonly selection: string | null;
  /** Radii of the stand-in disk in units of the first hole's mass; null for none. */
  readonly standInDisk: readonly [number, number] | null;
  readonly sky: number;
  /** Simulation time per second of wall time. */
  readonly rate: number;
  /** Draw the lens stage with T04's real lens pass instead of the stand-in (the hand-over check). */
  readonly realLens?: boolean;
}

const fixed = (pos: Vec3): DevBody['state'] => () => ({ pos, vel: [0, 0, 0] });

/** A circle of radius r about `centre` (mass `mu`, at rest) in the plane tilted by `tilt` about the x axis. */
function circle(centre: Vec3, mu: number, r: number, phase: number, tilt = 0): DevBody['state'] {
  const omega = Math.sqrt(mu / (r * r * r));
  const ct = Math.cos(tilt);
  const st = Math.sin(tilt);
  return (t) => {
    const a = phase + omega * t;
    const x = r * Math.cos(a);
    const y = r * Math.sin(a);
    const vx = -r * omega * Math.sin(a);
    const vy = r * omega * Math.cos(a);
    return { pos: [centre[0] + x, centre[1] + y * ct, centre[2] + y * st], vel: [vx, vy * ct, vy * st] };
  };
}

const ALL_ON: OverlaySettings = { horizon: true, ergosphere: true, photonOrbit: true, isco: true, tidalRadius: true, orbitPaths: true, trails: true, labels: true, grid: true, spinAxis: true };
const ALL_OFF: OverlaySettings = { horizon: false, ergosphere: false, photonOrbit: false, isco: false, tidalRadius: false, orbitPaths: false, trails: false, labels: false, grid: false, spinAxis: false };

const M_EARTH = GM_EARTH_M3_S2 / GM_SUN_M3_S2;
const M_JUPITER = GM_JUPITER_M3_S2 / GM_SUN_M3_S2;
const KM = 1000 / SIM_LENGTH_M;
const AU = AU_M / SIM_LENGTH_M;

function sceneMain(): DevScene {
  const M = 4e6;
  const tiltedSpin: Vec3 = [0.3, 0, 0.85];
  return {
    bodies: [
      { id: 'hole', kind: 'blackhole', name: 'Hole', mass: M, radius: 0, chi: tiltedSpin, disk: { mdot: 0.1, outer: 22, displayKelvin: 6500 }, state: fixed([0, 0, 0]) },
      { id: 'giant', kind: 'star', name: 'Giant', mass: 8, radius: 1.6 * M, temperature: 4300, state: circle([0, 0, 0], M, 70 * M, 0.4, 0.5) },
      { id: 'blue', kind: 'star', name: 'Blue star', mass: 12, radius: 0.5 * M, temperature: 16000, state: circle([0, 0, 0], M, 46 * M, 2.6, -0.3) },
      { id: 'far', kind: 'star', name: 'Far star', mass: 1, radius: 0.04 * M, temperature: 5772, state: circle([0, 0, 0], M, 900 * M, 1.2, 0.2) },
      { id: 'planet', kind: 'planet', name: 'Banded planet', mass: 1e-3, radius: 1.1 * M, state: circle([0, 0, 0], M, 58 * M, 5.1, 0.1) },
      { id: 'rock', kind: 'planet', name: 'Rocky planet', mass: 3e-6, radius: 0.7 * M, state: circle([0, 0, 0], M, 84 * M, 3.6, -0.15) },
      { id: 'speck', kind: 'planet', name: 'Small planet', mass: 3e-6, radius: 0.02 * M, state: circle([0, 0, 0], M, 110 * M, 0.2, 0) },
      { id: 'cloud', kind: 'cloud', name: 'Cloud', mass: 1, radius: 2.2 * M, temperature: 3200, state: circle([0, 0, 0], M, 95 * M, 4.4, 0.8) },
      { id: 'probe1', kind: 'probe', name: 'Probe', mass: 0, radius: 0, state: circle([0, 0, 0], M, 40 * M, 1.0, 1.1) },
      { id: 'probe2', kind: 'probe', name: 'Probe 2', mass: 0, radius: 0, color: '#7fe0ff', state: circle([0, 0, 0], M, 64 * M, 3.0, -0.9) },
    ],
    camera: { target: [0, 0, 0], az: 0.6, el: 0.42, dist: 170 * M, fovY: 0.8 },
    overlays: ALL_ON,
    focus: 'hole',
    selection: 'giant',
    standInDisk: [6, 22],
    sky: 1,
    rate: 2.5e9,
  };
}

function sceneSolar(): DevScene {
  const sun: Vec3 = [0, 0, 0];
  const rSun = R_SUN_M / SIM_LENGTH_M;
  return {
    bodies: [
      { id: 'sun', kind: 'star', name: 'Star', mass: 1, radius: rSun, temperature: 5772, state: fixed(sun) },
      { id: 'inner', kind: 'planet', name: 'Inner planet', mass: M_EARTH, radius: R_EARTH_M / SIM_LENGTH_M, state: circle(sun, 1, 0.7 * AU, 0.3) },
      { id: 'earth', kind: 'planet', name: 'Middle planet', mass: M_EARTH, radius: R_EARTH_M / SIM_LENGTH_M, state: circle(sun, 1, AU, 2.2, 0.05) },
      { id: 'giant', kind: 'planet', name: 'Giant planet', mass: M_JUPITER, radius: R_JUPITER_M / SIM_LENGTH_M, state: circle(sun, 1, 2.2 * AU, 4.4, -0.04) },
      { id: 'probe', kind: 'probe', name: 'Probe', mass: 0, radius: 0, state: circle(sun, 1, 1.5 * AU, 1.1, 0.4) },
    ],
    camera: { target: sun, az: 0.9, el: 0.55, dist: 6 * AU, fovY: 0.8 },
    overlays: { ...ALL_OFF, orbitPaths: true, trails: true, labels: true, grid: true },
    focus: 'sun',
    selection: 'earth',
    standInDisk: null,
    sky: 1,
    rate: 6e12,
  };
}

function scenePlanets(): DevScene {
  return {
    bodies: [
      { id: 'star', kind: 'star', name: 'Star', mass: 1, radius: 1, temperature: 5772, state: fixed([0, 0, 0]) },
      { id: 'banded', kind: 'planet', name: 'Banded planet', mass: 1e-3, radius: 1.3, state: fixed([7, 2.2, 0]) },
      { id: 'rocky', kind: 'planet', name: 'Rocky planet', mass: 3e-6, radius: 0.9, state: fixed([6, -2.6, 0.4]) },
      { id: 'tinted', kind: 'planet', name: 'Tinted planet', mass: 3e-6, radius: 0.6, color: '#c0603a', state: fixed([8.5, -0.4, 1.6]) },
      { id: 'cloud', kind: 'cloud', name: 'Cloud', mass: 1, radius: 1.1, temperature: 3500, state: fixed([9.5, 3.2, -1.2]) },
    ],
    camera: { target: [7.2, 0, 0], az: -0.9, el: 0.25, dist: 11, fovY: 0.8 },
    overlays: ALL_OFF,
    focus: 'star',
    selection: null,
    standInDisk: null,
    sky: 0,
    rate: 0,
  };
}

function sceneFlux(): DevScene {
  return {
    bodies: [{ id: 'star', kind: 'star', name: 'Star', mass: 1, radius: 1, temperature: 5772, state: fixed([0, 0, 0]) }],
    camera: { target: [0, 0, 0], az: 0, el: 0, dist: 60, fovY: 0.8 },
    overlays: ALL_OFF,
    focus: 'star',
    selection: null,
    standInDisk: null,
    sky: 0,
    rate: 0,
  };
}

function sceneOcclusion(): DevScene {
  const M = 1e6;
  const cam: DevCamera = { target: [0, 0, 0], az: 0, el: (25 * Math.PI) / 180, dist: 200 * M, fovY: 0.8 };
  const back: Vec3 = [-Math.cos(cam.el) * 50 * M, 0, -Math.sin(cam.el) * 50 * M];
  return {
    bodies: [
      { id: 'hole', kind: 'blackhole', name: 'Hole', mass: M, radius: 0, chi: [0, 0, 0], disk: { mdot: 0.1, outer: 90, displayKelvin: 6500 }, state: fixed([0, 0, 0]) },
      { id: 'front', kind: 'planet', name: 'In front of the disk', mass: 1e-3, radius: 3 * M, color: '#4fd1a0', state: fixed([45 * M, 0, 12 * M]) },
      // Under the near side of the disk, well away from the line of sight to the hole.
      { id: 'behind-disk', kind: 'planet', name: 'Behind the disk', mass: 1e-3, radius: 3 * M, color: '#4fd1a0', state: fixed([40 * M, 0, -16 * M]) },
      // Behind the hole and a little off the line through it: its light comes round the hole, so
      // it is drawn out at its first image and is NOT hidden. Not part of a check; it is here to be looked at.
      { id: 'lensed', kind: 'planet', name: 'Behind the hole, off axis', mass: 1e-3, radius: 3 * M, color: '#d14f9a', state: fixed([-40 * M, 0, -14 * M]) },
      { id: 'behind-hole', kind: 'planet', name: 'Behind the hole', mass: 1e-3, radius: 3 * M, color: '#4fd1a0', state: fixed(back) },
      { id: 'beside', kind: 'planet', name: 'Beside the hole', mass: 1e-3, radius: 3 * M, color: '#d1a04f', state: fixed([0, 75 * M, 6 * M]) },
    ],
    camera: cam,
    overlays: ALL_OFF,
    focus: 'hole',
    selection: null,
    standInDisk: [6, 90],
    sky: 0,
    rate: 0,
  };
}

const NEPTUNE_RADIUS = 24622 * KM;
const NEPTUNE_AT: Vec3 = [40 * AU, 0, 0];

/** The camera of the Neptune check at azimuth phi about the planet: 1,000 km above the surface, aimed at the limb with the planet below. */
function neptuneCamera(phi: number): DevCamera {
  const height = 1000 * KM;
  const d = NEPTUNE_RADIUS + height;
  const out: Vec3 = [Math.cos(phi), Math.sin(phi), 0];
  const along: Vec3 = [-Math.sin(phi), Math.cos(phi), 0];
  const gamma = Math.asin(NEPTUNE_RADIUS / d);
  const forward: Vec3 = [-Math.cos(gamma) * out[0] + Math.sin(gamma) * along[0], -Math.cos(gamma) * out[1] + Math.sin(gamma) * along[1], 0];
  const up: Vec3 = [Math.sin(gamma) * out[0] + Math.cos(gamma) * along[0], Math.sin(gamma) * out[1] + Math.cos(gamma) * along[1], 0];
  return {
    target: NEPTUNE_AT,
    az: phi,
    el: 0,
    dist: d,
    fovY: 0.8,
    fixed: { pos: [NEPTUNE_AT[0] + out[0] * d, NEPTUNE_AT[1] + out[1] * d, NEPTUNE_AT[2]], forward, up },
  };
}

function sceneNeptune(): DevScene {
  return {
    bodies: [
      { id: 'hole', kind: 'blackhole', name: 'Hole', mass: 1, radius: 0, chi: [0, 0, 0], disk: null, state: fixed([0, 0, 0]) },
      { id: 'neptune', kind: 'planet', name: 'Neptune', mass: 5.15e-5, radius: NEPTUNE_RADIUS, color: '#5b7fd6', state: fixed(NEPTUNE_AT) },
    ],
    camera: neptuneCamera(0.3),
    overlays: ALL_OFF,
    // The frame of reference stays on the hole, 40 au away: the hard case.
    focus: 'hole',
    selection: null,
    standInDisk: null,
    sky: 0,
    rate: 0,
  };
}

/** Mass of the hole of the hand-over scene, sim units; nothing in the picture depends on it. */
const HANDOVER_MASS = 10;

/**
 * The hand-over scene (plan T16 Rev 2): the case T04 measured. A hole of spin 0.3 seen from 120 M
 * at 60 degrees from its axis through a 40-degree field, and a star of radius 1.3 M (or a planet
 * of 0.8 M) on a circular orbit, its surface just inside or just outside the lens zone's 30 M.
 * Drawn with the real lens pass. `moving` false holds the body still on its orbit.
 */
function sceneHandover(kind: 'star' | 'planet', orbitM: number, moving: boolean, kelvin = 5800): DevScene {
  const M = HANDOVER_MASS;
  const spin = 0.3;
  const chi: Vec3 = [0, 0, spin];
  const hole = kerrHole(M, spin);
  const [ex, ey, ez] = basisFromAxis(chi);
  const toScene = (v: Vec3): Vec3 => [ex[0] * v[0] + ey[0] * v[1] + ez[0] * v[2], ex[1] * v[0] + ey[1] * v[1] + ez[1] * v[2], ex[2] * v[0] + ey[2] * v[1] + ez[2] * v[2]];
  const phase = kind === 'star' ? Math.PI / 2 : Math.PI / 2 + 1.8;
  const orbit = circularOrbitState(orbitM * M, hole, 1, phase);
  const pos = toScene(orbit.pos);
  const vel: Vec3 = moving ? toScene(orbit.vel) : [0, 0, 0];
  const inc = Math.PI / 3;
  const out: Vec3 = [ex[0] * Math.sin(inc) + ez[0] * Math.cos(inc), ex[1] * Math.sin(inc) + ez[1] * Math.cos(inc), ex[2] * Math.sin(inc) + ez[2] * Math.cos(inc)];
  const forward: Vec3 = [-out[0], -out[1], -out[2]];
  const along = ez[0] * forward[0] + ez[1] * forward[1] + ez[2] * forward[2];
  const up = unit([ez[0] - along * forward[0], ez[1] - along * forward[1], ez[2] - along * forward[2]]);
  const body: DevBody =
    kind === 'star'
      ? { id: 'star', kind: 'star', name: 'Star', mass: 1e-6, radius: 1.3 * M, temperature: kelvin, state: () => ({ pos, vel }) }
      : { id: 'planet', kind: 'planet', name: 'Planet', mass: 1e-6, radius: 0.8 * M, state: () => ({ pos, vel }) };
  return {
    bodies: [{ id: 'hole', kind: 'blackhole', name: 'Hole', mass: M, radius: 0, chi, disk: null, state: fixed([0, 0, 0]) }, body],
    camera: { target: [0, 0, 0], az: 0, el: 0, dist: 120 * M, fovY: (40 * Math.PI) / 180, fixed: { pos: [out[0] * 120 * M, out[1] * 120 * M, out[2] * 120 * M], forward, up } },
    overlays: ALL_OFF,
    focus: 'hole',
    selection: null,
    standInDisk: null,
    sky: 0,
    rate: 0,
    realLens: true,
  };
}

const SCENES: Record<string, () => DevScene> = { main: sceneMain, solar: sceneSolar, planets: scenePlanets, flux: sceneFlux, occlusion: sceneOcclusion, neptune: sceneNeptune, handover: () => sceneHandover('star', 31.35, true) };

function buildSnapshot(scene: DevScene, t: number, rev: number): SimSnapshot {
  const n = scene.bodies.length;
  const state = new Float64Array(n * BODY_STRIDE);
  const meta: BodyMeta[] = [];
  scene.bodies.forEach((b, i) => {
    const k = i * BODY_STRIDE;
    const s = b.state(t);
    for (let c = 0; c < 3; c++) {
      state[k + OFF_POS + c] = s.pos[c]!;
      state[k + OFF_VEL + c] = s.vel[c]!;
      state[k + OFF_CHI + c] = b.chi?.[c] ?? 0;
    }
    state[k + OFF_MASS] = b.mass;
    state[k + OFF_RADIUS] = b.radius;
    meta.push({
      id: b.id,
      kind: b.kind,
      name: b.name,
      color: b.color ?? null,
      disk: b.disk ?? null,
      temperature: b.temperature ?? null,
      polytrope: b.kind === 'star' ? 3 : null,
      type: null,
      piloted: false,
      ghost: b.ghost ?? false,
    });
  });
  return {
    t,
    rev,
    n,
    state,
    meta,
    events: [],
    warpAchieved: 1,
    limiter: 'none',
    diag: { energy: 0, momentum: [0, 0, 0], angMom: [0, 0, 0], steps: 0, dt: 0 },
    extras: {},
  };
}

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

function buildCamera(scene: DevScene, cam: DevCamera, snapshot: SimSnapshot, moving: boolean): CameraState {
  let pos: Vec3;
  let forward: Vec3;
  let up: Vec3;
  if (cam.fixed) {
    pos = cam.fixed.pos;
    forward = unit(cam.fixed.forward);
    up = unit(cam.fixed.up);
  } else {
    const dir: Vec3 = [Math.cos(cam.el) * Math.cos(cam.az), Math.cos(cam.el) * Math.sin(cam.az), Math.sin(cam.el)];
    pos = [cam.target[0] + dir[0] * cam.dist, cam.target[1] + dir[1] * cam.dist, cam.target[2] + dir[2] * cam.dist];
    forward = unit(sub(cam.target, pos));
    up = unit(cross(cross(forward, [0, 0, 1]), forward));
  }
  const right = unit(cross(forward, up));
  const holes = scene.bodies
    .map((b, i) => ({ b, i }))
    .filter((e) => e.b.kind === 'blackhole')
    .map((e) => {
      const k = e.i * BODY_STRIDE;
      const s = snapshot.state;
      return { mass: e.b.mass, chi: e.b.chi ?? ([0, 0, 0] as Vec3), pos: [s[k]!, s[k + 1]!, s[k + 2]!] as Vec3, vel: [0, 0, 0] as Vec3 };
    });
  const frame = sliceObserver(pos, holes, { right, up, forward });
  return { pos, u: frame.u, tetrad: frame.tetrad, fovY: cam.fovY, rig: 'dev', moving };
}

interface Check {
  readonly name: string;
  readonly pass: boolean;
  readonly detail: string;
}

interface BodiesDev {
  readonly ready: Promise<void>;
  setScene(name: string): void;
  setOverlays(patch: Partial<OverlaySettings>): void;
  setCamera(patch: Partial<DevCamera>): void;
  setTime(t: number): void;
  setRunning(on: boolean): void;
  /** Draw one frame now and wait for the GPU. */
  frame(): Promise<void>;
  runChecks(): Promise<Check[]>;
  anchors(): LabelAnchor[];
  stats(): unknown;
  diagram(): boolean;
  /** Lose the WebGL context, restore it, draw, and say whether every layer is still drawing. */
  loseAndRestore(): Promise<{ restored: boolean; disabled: string[]; litBefore: number; litAfter: number }>;
}

declare global {
  interface Window {
    bodiesDev?: BodiesDev;
  }
}

function start(): BodiesDev {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const status = document.getElementById('status')!;
  const gfx: Gfx = createGfx(canvas);

  // The stand-in lens layer and a probe that remembers the scene target for reading back.
  let sceneTarget: Target | null = null;
  let scene: DevScene = sceneMain();
  let cam: DevCamera = { ...scene.camera };
  let view: ViewSettings = { ...DEFAULT_VIEW, overlays: scene.overlays };
  let time = 0;
  let rev = 1;
  let running = true;
  let dragging = false;

  const lensLayer: RenderLayerDef = {
    id: 'dev.lens',
    stage: 'lens',
    order: 0,
    create: () => {
      const program = gfx.program(FULLSCREEN_VERT, DEV_LENS_FRAG, { name: 'dev lens' });
      // T04's lens pass, made on first use by the hand-over check.
      let real: RenderLayer | null = null;
      return {
        draw(ctx: FrameContext): void {
          if (scene.realLens) {
            real ??= lensLayers[0]!.create(gfx);
            real.draw(ctx);
            return;
          }
          const hole = ctx.snapshot.meta.findIndex((m) => m.kind === 'blackhole');
          const u = ctx.frame.unit;
          const s = ctx.snapshot.state;
          const k = Math.max(hole, 0) * BODY_STRIDE;
          const mass = hole >= 0 ? s[k + OFF_MASS]! : 0;
          const chi: Vec3 = [s[k + OFF_CHI]!, s[k + OFF_CHI + 1]!, s[k + OFF_CHI + 2]!];
          const axis = Math.hypot(chi[0], chi[1], chi[2]) > 0 ? unit(chi) : ([0, 0, 1] as Vec3);
          const f = ctx.camera.tetrad[3];
          const r = ctx.camera.tetrad[1];
          const up = ctx.camera.tetrad[2];
          const tanY = Math.tan(ctx.camera.fovY / 2);
          gfx.uniforms(program, {
            u_camera: [(ctx.camera.pos[0] - s[k]!) / u, (ctx.camera.pos[1] - s[k + 1]!) / u, (ctx.camera.pos[2] - s[k + 2]!) / u],
            u_right: unit([r[1], r[2], r[3]]),
            u_up: unit([up[1], up[2], up[3]]),
            u_fwd: unit([f[1], f[2], f[3]]),
            u_tan: [(tanY * ctx.width) / ctx.height, tanY],
            u_axis: axis,
            u_disk: scene.standInDisk && hole >= 0 ? [(scene.standInDisk[0] * mass) / u, (scene.standInDisk[1] * mass) / u, 1] : [0, 0, 0],
            u_shadow: hole >= 0 ? (Math.sqrt(27) * mass) / u : 0,
            u_sky: scene.sky,
          });
          gfx.drawFullscreen();
        },
        dispose(): void {
          program.dispose();
          real?.dispose();
          real = null;
        },
      };
    },
  };
  const probeLayer: RenderLayerDef = {
    id: 'dev.probe',
    stage: 'scene',
    order: 9999,
    create: () => ({
      draw(ctx: FrameContext): void {
        sceneTarget = ctx.targets.scene as Target;
      },
      dispose(): void {
        sceneTarget = null;
      },
    }),
  };

  const errors: string[] = [];
  const pipeline: Pipeline = createPipeline(gfx, [lensLayer, ...bodyLayers, probeLayer, ...postLayers, ...overlayLayers], {
    tier: 'desktop',
    onLayerError: (id, error) => errors.push(`${id}: ${error instanceof Error ? error.message : String(error)}`),
  });
  pipeline.setLensScale(1);
  pipeline.setAccumulation(false);

  let lastSnapshot = buildSnapshot(scene, time, rev);
  let lastCamera = buildCamera(scene, cam, lastSnapshot, false);

  /** Mean time of `pipeline.render` on the CPU, milliseconds: every layer's set-up and draw calls. */
  let cpuMs = 0;
  const draw = (dt: number): void => {
    lastSnapshot = buildSnapshot(scene, time, rev);
    lastCamera = buildCamera(scene, cam, lastSnapshot, dragging);
    const before = performance.now();
    pipeline.render(lastSnapshot, lastCamera, view, dt);
    cpuMs += 0.05 * (performance.now() - before - cpuMs);
  };

  /** Texels of the canvas that are not black. */
  const litTexels = async (): Promise<number> => {
    const px = await gfx.readPixelsAsync(null);
    let lit = 0;
    for (let i = 0; i < px.length; i += 4) if (px[i]! + px[i + 1]! + px[i + 2]! > 24) lit++;
    return lit;
  };

  const loseAndRestore = async (): Promise<{ restored: boolean; disabled: string[]; litBefore: number; litAfter: number }> => {
    const ext = gfx.gl.getExtension('WEBGL_lose_context');
    if (!ext) throw new Error('This browser has no WEBGL_lose_context to simulate a loss with.');
    draw(0);
    const litBefore = await litTexels();
    const restored = new Promise<void>((resolve) => {
      const off = gfx.onRestore(() => {
        off();
        resolve();
      });
    });
    ext.loseContext();
    await new Promise((resolve) => setTimeout(resolve, 300));
    ext.restoreContext();
    await restored;
    await pipeline.compile();
    // Nothing in the layers is remade here: the kit rebuilt their programs and geometry.
    draw(0);
    draw(0);
    const litAfter = await litTexels();
    return { restored: !gfx.lost, disabled: [...pipeline.stats().disabled], litBefore, litAfter };
  };

  const settle = async (): Promise<void> => {
    // One read of a single pixel is the cheapest way to know the GPU has finished the frame.
    await gfx.readPixelsAsync(null, { x: 0, y: 0, width: 1, height: 1 });
  };

  const useScene = (next: DevScene): void => {
    scene = next;
    cam = { ...scene.camera };
    view = { ...DEFAULT_VIEW, overlays: scene.overlays };
    time = 0;
    rev++;
    pipeline.setFocus(scene.focus);
    pipeline.setSelection(scene.selection);
    buildToggles();
  };
  const applyScene = (name: string): void => useScene((SCENES[name] ?? sceneMain)());

  const toggles = document.getElementById('toggles')!;
  function buildToggles(): void {
    toggles.replaceChildren();
    for (const key of Object.keys(ALL_ON) as (keyof OverlaySettings)[]) {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.checked = view.overlays[key];
      box.addEventListener('change', () => {
        view = { ...view, overlays: { ...view.overlays, [key]: box.checked } };
      });
      label.append(box, ` ${key}`);
      toggles.append(label);
    }
  }

  const sizeToBox = (): void => pipeline.resize(canvas.clientWidth, canvas.clientHeight, window.devicePixelRatio);
  new ResizeObserver(sizeToBox).observe(canvas);

  // Drag to turn, wheel to move in and out.
  let lastX = 0;
  let lastY = 0;
  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging || cam.fixed) return;
    cam.az -= (e.clientX - lastX) * 0.006;
    cam.el = Math.min(1.5, Math.max(-1.5, cam.el + (e.clientY - lastY) * 0.006));
    lastX = e.clientX;
    lastY = e.clientY;
  });
  const release = (): void => {
    dragging = false;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!cam.fixed) cam.dist *= Math.exp(e.deltaY * 0.001);
    },
    { passive: false },
  );
  (document.getElementById('scene') as HTMLSelectElement).addEventListener('change', (e) => applyScene((e.target as HTMLSelectElement).value));
  (document.getElementById('run') as HTMLInputElement).addEventListener('change', (e) => {
    running = (e.target as HTMLInputElement).checked;
  });

  let lastWall = performance.now();
  let checking = false;
  const loop = (now: number): void => {
    const dt = Math.min(0.1, (now - lastWall) / 1000);
    lastWall = now;
    if (!checking) {
      if (running) time += dt * scene.rate;
      draw(dt);
      const st = pipeline.stats();
      status.textContent = `${st.width} by ${st.height}, frame ${st.frameMeanMs.toFixed(1)} ms${errors.length ? `, ${errors.length} layer error(s): ${errors[0]}` : ''}${diagramOverlaysOn(view) ? ', diagram overlays on' : ''}`;
    }
    requestAnimationFrame(loop);
  };

  // ---- the checks ----

  const readScene = async (): Promise<{ width: number; height: number; data: Float32Array }> => {
    if (!sceneTarget) throw new Error('No frame has been drawn yet.');
    const data = await gfx.readFloatsAsync(sceneTarget);
    return { width: sceneTarget.width, height: sceneTarget.height, data };
  };

  const fmt = (x: number, digits = 4): string => (Number.isFinite(x) ? x.toPrecision(digits) : String(x));

  async function checkFlux(): Promise<Check[]> {
    applyScene('flux');
    pipeline.resize(960, 540, 1);
    const out: Check[] = [];
    const rgb = [0, 0, 0];
    starRadiance(5772, rgb);
    const focal = 540 / (2 * Math.tan(cam.fovY / 2));
    const sums: { theta: number; ratio: number; bad: number }[] = [];
    // Disc radii in pixels, from well resolved to far below a pixel, with the star nudged off
    // the pixel grid by a different amount each time.
    const cases: [number, number, number][] = [[60, 0, 0], [20, 0.3, 0.1], [6, 0.2, 0.7], [2.5, 0.5, 0.5], [1.5, 0.1, 0.6], [1.0, 0.7, 0.2], [0.5, 0, 0], [0.5, 0.5, 0.5], [0.5, 0.25, 0.8], [0.12, 0.4, 0.4], [0.02, 0.9, 0.1]];
    for (const [theta, ox, oy] of cases) {
      // tan of the angular radius is theta / focal, and the sphere's radius is 1.
      const d = Math.sqrt(1 + (focal / theta) * (focal / theta));
      // Shift the target sideways by a fraction of a pixel at that distance.
      const px = d / focal;
      cam = { ...cam, dist: d, target: [0, ox * px, oy * px] };
      draw(0);
      const img = await readScene();
      let sum = 0;
      let bad = 0;
      for (let i = 0; i < img.data.length; i += 4) {
        const v = img.data[i + 1]!;
        if (!Number.isFinite(v) || !Number.isFinite(img.data[i]!) || !Number.isFinite(img.data[i + 2]!)) bad++;
        else sum += v;
      }
      // The disc's light: its solid angle in pixels, pi theta^2, times the mean intensity.
      const expected = rgb[1]! * STAR_DISC_MEAN * Math.PI * theta * theta;
      sums.push({ theta, ratio: sum / expected, bad });
    }
    const worst = sums.reduce((m, s) => Math.max(m, Math.abs(s.ratio - 1)), 0);
    out.push({
      name: 'A star gives the same light resolved and smaller than a pixel',
      pass: worst < 0.05 && sums.every((s) => s.bad === 0),
      detail: `summed radiance over pi theta^2 times the mean intensity, by disc radius in pixels: ${sums.map((s) => `${s.theta}: ${fmt(s.ratio, 5)}`).join(', ')}; worst departure from 1 is ${fmt(worst * 100, 3)} percent (limit 5); non-finite texels ${sums.reduce((m, s) => m + s.bad, 0)}`,
    });
    return out;
  }

  async function checkOcclusion(): Promise<Check[]> {
    applyScene('occlusion');
    pipeline.resize(960, 540, 1);
    draw(0);
    const withBodies = await readScene();
    const anchors = labelAnchors(lastSnapshot, lastCamera, pipeline.stats().frame, withBodies.width, withBodies.height).map((a) => ({ ...a }));
    const lensSpheres = pipeline.stats().lensSpheres;
    for (const b of scene.bodies) if (b.kind === 'planet') b.ghost = true;
    rev++;
    draw(0);
    const without = await readScene();
    for (const b of scene.bodies) b.ghost = false;
    rev++;
    const at = (img: { width: number; data: Float32Array }, a: LabelAnchor): number[] => {
      const o = (Math.floor(a.py) * img.width + Math.floor(a.px)) * 4;
      return [img.data[o]!, img.data[o + 1]!, img.data[o + 2]!];
    };
    const differs = (id: string): { changed: boolean; text: string } => {
      const a = anchors.find((x) => x.id === id)!;
      const p = at(withBodies, a);
      const q = at(without, a);
      const delta = Math.max(Math.abs(p[0]! - q[0]!), Math.abs(p[1]! - q[1]!), Math.abs(p[2]! - q[2]!));
      return { changed: delta > 1e-3, text: `${id} at (${a.px.toFixed(0)}, ${a.py.toFixed(0)}): with ${p.map((v) => fmt(v, 3)).join(' ')}, without ${q.map((v) => fmt(v, 3)).join(' ')}` };
    };
    const front = differs('front');
    const behindDisk = differs('behind-disk');
    const behindHole = differs('behind-hole');
    const beside = differs('beside');
    draw(0);
    return [
      { name: 'A planet in front of the disk hides it', pass: front.changed && beside.changed && lensSpheres === 0, detail: `${front.text}; ${beside.text}; bodies given to the lens stage: ${lensSpheres}` },
      { name: 'A planet behind the disk is hidden', pass: !behindDisk.changed, detail: behindDisk.text },
      { name: 'A planet exactly behind the hole is hidden', pass: !behindHole.changed, detail: behindHole.text },
    ];
  }

  async function checkLimb(): Promise<Check[]> {
    applyScene('neptune');
    pipeline.resize(960, 540, 1);
    const columns = [120, 300, 480, 660, 840];
    const rows: number[][] = [];
    let bad = 0;
    const steps = 48;
    for (let i = 0; i < steps; i++) {
      cam = neptuneCamera((2 * Math.PI * i) / steps + 0.1);
      draw(0);
      const img = await readScene();
      const found: number[] = [];
      for (const x of columns) {
        // Luminance up the column; the planet is below, the sky above. The limb is where it
        // falls through half the value a few rows inside.
        const lum = (y: number): number => {
          const o = (y * img.width + x) * 4;
          const v = img.data[o]! + img.data[o + 1]! + img.data[o + 2]!;
          if (!Number.isFinite(v)) bad++;
          return v;
        };
        let edge = NaN;
        for (let y = img.height - 2; y > 8; y--) {
          const here = lum(y);
          if (here > 1e-4 && lum(y + 1) < here) {
            // A low threshold: the planet's pattern changes the brightness inside the limb, and a
            // crossing near the bottom of the one-pixel ramp moves least when it does.
            const inside = lum(y - 6);
            const halfway = inside * 0.04;
            for (let k = y + 2; k > y - 6; k--) {
              const a = lum(k);
              const b = lum(k - 1);
              if (a < halfway && b >= halfway) {
                edge = k - (halfway - a) / (b - a);
                break;
              }
            }
            break;
          }
        }
        found.push(edge);
      }
      rows.push(found);
    }
    let worst = 0;
    const means: number[] = [];
    columns.forEach((_, c) => {
      const values = rows.map((r) => r[c]!);
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      means.push(mean);
      for (const v of values) worst = Math.max(worst, Math.abs(v - mean));
    });
    const st = pipeline.stats();
    return [
      {
        name: 'The limb of Neptune holds still 40 au from the origin',
        pass: worst < 0.05 && bad === 0 && means.every((m) => Number.isFinite(m)),
        detail: `${steps} camera positions round the planet, 1,000 km above it, frame origin ${fmt(Math.hypot(lastCamera.pos[0] - st.frame.origin[0], lastCamera.pos[1] - st.frame.origin[1], lastCamera.pos[2] - st.frame.origin[2]) / AU, 4)} au from the camera, ${fmt(st.frame.unit, 3)} sim lengths per render unit; height at which the limb reaches 4 percent of the brightness inside it, at columns ${columns.join(', ')}: ${means.map((m) => m.toFixed(3)).join(', ')} px; greatest departure from the mean ${worst.toExponential(2)} px (limit 0.05); non-finite texels ${bad}`,
      },
    ];
  }

  /** One side of the hand-over: the body's light in the scene target (linear), its centre and spread, and who drew it. */
  interface Side {
    readonly by: string;
    readonly light: number;
    readonly cx: number;
    readonly cy: number;
    readonly rms: number;
  }

  const measureSide = async (kind: 'star' | 'planet', orbitM: number, moving: boolean, kelvin = 5800): Promise<Side> => {
    useScene(sceneHandover(kind, orbitM, moving, kelvin));
    pipeline.resize(1280, 720, 1);
    // The lens pass's programs are made on its first draw; a few frames let them finish.
    for (let i = 0; i < 3; i++) draw(0);
    const img = await readScene();
    const spheres = pipeline.stats().lensSpheres;
    const a = labelAnchors(lastSnapshot, lastCamera, pipeline.stats().frame, img.width, img.height).find((x) => x.id === kind)!;
    // A window of 40 pixels either side of where the bodies layer puts the body; the lens pass's
    // faint second image on the far side of the hole is outside it.
    let light = 0;
    let sx = 0;
    let sy = 0;
    const lum = (o: number): number => 0.2126 * img.data[o]! + 0.7152 * img.data[o + 1]! + 0.0722 * img.data[o + 2]!;
    const x0 = Math.max(0, Math.floor(a.px) - 40);
    const x1 = Math.min(img.width - 1, Math.floor(a.px) + 40);
    const y0 = Math.max(0, Math.floor(a.py) - 40);
    const y1 = Math.min(img.height - 1, Math.floor(a.py) + 40);
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const l = lum((y * img.width + x) * 4);
        if (!(l > 0)) continue;
        light += l;
        sx += l * (x + 0.5);
        sy += l * (y + 0.5);
      }
    }
    const cx = sx / light;
    const cy = sy / light;
    let s2 = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const l = lum((y * img.width + x) * 4);
        if (l > 0) s2 += l * ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2);
      }
    }
    return { by: spheres > 0 ? 'lens pass' : 'bodies layer', light, cx, cy, rms: Math.sqrt(s2 / light) };
  };

  /**
   * The check with T04 (plan T16 Rev 2): a body whose surface crosses the lens zone's edge,
   * drawn on one side by the lens pass and on the other by this layer, 0.1 M of orbit apart.
   * The two pictures are compared in the scene target, before exposure and tone mapping.
   */
  async function checkHandover(): Promise<Check[]> {
    const out: Check[] = [];
    const describe = (s: Side): string => `${s.by}: light ${fmt(s.light, 5)}, centre (${s.cx.toFixed(2)}, ${s.cy.toFixed(2)}), spread ${s.rms.toFixed(2)} px`;
    // Rev 8: a hot star too, whose surface the display view scales by starDisplayScale on both sides.
    for (const [kind, kelvin] of [['star', 5800], ['star', 30000], ['planet', 5800]] as const) {
      const [inner, outer] = kind === 'star' ? [31.25, 31.35] : [30.75, 30.85];
      const rows: string[] = [];
      let worstLight = 0;
      let worstJump = 0;
      let handed = true;
      for (const moving of [false, true]) {
        const a = await measureSide(kind, inner, moving, kelvin);
        const b = await measureSide(kind, outer, moving, kelvin);
        handed = handed && a.by === 'lens pass' && b.by === 'bodies layer';
        const ratio = b.light / a.light;
        const jump = Math.hypot(b.cx - a.cx, b.cy - a.cy);
        worstLight = Math.max(worstLight, Math.abs(ratio - 1));
        worstJump = Math.max(worstJump, jump);
        rows.push(`${moving ? 'on its orbit' : 'held still'}: ${describe(a)}; ${describe(b)}; light ratio ${fmt(ratio, 4)}, centre moved ${jump.toFixed(2)} px`);
      }
      if (kind === 'star') {
        out.push({
          name: kelvin > 10000 ? 'A hot star (30,000 K, the display view scaled) crossing into the lens zone keeps its light and its place' : 'A star crossing into the lens zone keeps its light and its place',
          pass: handed && worstLight < 0.03 && worstJump < 1.5,
          detail: `${rows.join('; ')}. Limits: light within 3 percent, centre within 1.5 px (the orbit itself moves it about 0.8 px)`,
        });
      } else {
        // Reported, not judged: the bodies layer cannot turn the visible side of a planet as the
        // bent light does, and T02's map puts a point far behind the hole a few pixels too far out.
        out.push({ name: 'A planet crossing into the lens zone (reported, not judged)', pass: handed, detail: rows.join('; ') });
      }
    }
    return out;
  }

  async function checkFinite(): Promise<Check[]> {
    const out: string[] = [];
    let bad = 0;
    for (const name of ['main', 'solar']) {
      applyScene(name);
      pipeline.resize(960, 540, 1);
      for (let i = 0; i < 12; i++) {
        time += scene.rate * 0.4;
        draw(0.016);
      }
      const img = await readScene();
      let n = 0;
      for (let i = 0; i < img.data.length; i++) if (!Number.isFinite(img.data[i]!)) n++;
      bad += n;
      out.push(`${name}: ${n}`);
    }
    const st = pipeline.stats();
    return [
      { name: 'No NaN or infinity in the scene target', pass: bad === 0, detail: `non-finite numbers after 12 frames, ${out.join(', ')}` },
      { name: 'No layer was switched off', pass: st.disabled.length === 0 && errors.length === 0, detail: st.disabled.length ? `disabled: ${st.disabled.join(', ')}; ${errors.join(' | ')}` : `layers: ${st.layers.map((l) => l.id).join(', ')}` },
    ];
  }

  const results = document.getElementById('results')!;
  const show = (checks: Check[]): void => {
    results.replaceChildren();
    for (const c of checks) {
      const row = document.createElement('tr');
      const verdict = document.createElement('td');
      verdict.className = c.pass ? 'pass' : 'fail';
      verdict.textContent = c.pass ? 'ok' : 'FAIL';
      const name = document.createElement('th');
      name.textContent = c.name;
      const detail = document.createElement('td');
      detail.textContent = c.detail;
      row.append(verdict, name, detail);
      results.append(row);
    }
  };

  const runChecks = async (): Promise<Check[]> => {
    checking = true;
    try {
      const before = (document.getElementById('scene') as HTMLSelectElement).value;
      const checks = [...(await checkFlux()), ...(await checkOcclusion()), ...(await checkLimb()), ...(await checkHandover()), ...(await checkFinite())];
      show(checks);
      applyScene(before);
      sizeToBox();
      return checks;
    } finally {
      checking = false;
    }
  };
  document.getElementById('checks')!.addEventListener('click', () => void runChecks());

  const ready = (async (): Promise<void> => {
    const failures = await pipeline.compile();
    for (const f of failures) errors.push(f.message);
    applyScene('main');
    sizeToBox();
    requestAnimationFrame(loop);
  })();

  return {
    ready,
    setScene(name) {
      (document.getElementById('scene') as HTMLSelectElement).value = name;
      applyScene(name);
    },
    setOverlays(patch) {
      view = { ...view, overlays: { ...view.overlays, ...patch } };
      buildToggles();
    },
    setCamera(patch) {
      cam = { ...cam, ...patch };
    },
    setTime(t) {
      time = t;
    },
    setRunning(on) {
      running = on;
      (document.getElementById('run') as HTMLInputElement).checked = on;
    },
    async frame() {
      draw(0.016);
      await settle();
    },
    runChecks,
    anchors: () => labelAnchors(lastSnapshot, lastCamera, pipeline.stats().frame, gfx.gl.drawingBufferWidth, gfx.gl.drawingBufferHeight).map((a) => ({ ...a })),
    stats: () => ({ ...pipeline.stats(), errors: [...errors], maxSpheres: MAX_SPHERES, cpuMs }),
    diagram: () => diagramOverlaysOn(view),
    loseAndRestore,
  };
}

window.bodiesDev = start();
