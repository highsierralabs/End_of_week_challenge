// The three.js scene (plan T04): an implementation of SceneApi from src/contracts/scene.ts.
// Desert expedition at dusk. Everything of a site is drawn from its SiteDef; the sky, dunes and
// camp are scenery. Colour has one meaning: cyan emptier, magenta denser.
import { type Group, HalfFloatType, NoToneMapping, Scene, SRGBColorSpace, Vector3, WebGLRenderer, WebGLRenderTarget } from 'three';
import type { Body, ClaimMarker, Peak, Placement, ReconResult, ReconView, SceneApi, SceneEvent, SceneStats, SiteDef } from '../contracts';
import { createBeams } from './beams';
import { createCamp } from './camp';
import { createRig, FOV, type Pose } from './camera';
import { createClaim } from './claim';
import { aimSun, createEnvironment } from './environment';
import { createGround } from './ground';
import { createInstruments } from './instruments';
import { layoutSite, type SiteLayout } from './layout';
import { createLineKit } from './lines';
import { createMuons } from './muons';
import { createPost } from './post';
import { createRecon } from './recon';
import { shapeBounds } from './shapes';
import { createSky } from './sky';
import { createStructure } from './structure';
import { WARM_CLAIM, WARM_PEAK, WARM_PLACEMENT, WARM_RECON, WARM_SECRET, WARM_SITE } from './warmup';

export interface SceneOptions {
  quality?: 'high' | 'low';
}

/**
 * Thrown by createScene when the 3D view cannot start on this device: no WebGL 2, or a shader that
 * does not compile. `name` is 'SceneInitError'; `message` is plain words fit for a page, and the
 * technical detail follows it in `detail`.
 */
export class SceneInitError extends Error {
  override name = 'SceneInitError';
  detail: string;
  constructor(message: string, detail = '', options?: { cause?: unknown }) {
    super(message, options);
    this.detail = detail;
  }
}

/** What createScene returns beyond the contract: the app uses the first two, the dev page the rest. */
export interface DevSceneApi extends SceneApi {
  /**
   * Whether the 3D view may take keyboard focus. The canvas is a Tab stop only in play mode and
   * only while this is on: switch it off while a dialog is open.
   */
  setInteractive(on: boolean): void;
  /**
   * Get these sites ready in the background, one small piece of work at a time, so entering one
   * later costs almost nothing (the rock of a hill or cone takes the longest to make). Call it once
   * after the first frame with every site; it does nothing for a site already built.
   */
  prepare(sites: SiteDef[]): void;
  /** fly to the opening view (SiteDef.view in play mode, the title view in title mode); for Try again and a new level */
  resetView(ms?: number): Promise<void>;
  dev: {
    /** the WebGL renderer string */
    renderer: string;
    /** draw this many frames back to back, waiting for the GPU after each */
    benchmark(frames: number): { meanMs: number; maxMs: number; width: number; height: number };
    /** where a world point is on the canvas, CSS px */
    project(point: [number, number, number]): { x: number; y: number };
    /** draw one frame now, wait for the GPU, and say how long that took (ms): a first-use cost shows here */
    probe(): number;
    /** what the renderer holds and drew last: leaks show as growth across site changes */
    info(): { geometries: number; textures: number; programs: number; calls: number; triangles: number; programNames: string[] };
    /** debug: how far the baked sand height is from the CPU height the camera uses, in site scales */
    groundError(): number | null;
    /** milliseconds spent in each part of the last setSite, and the first frame after it */
    timeSetSite(next: SiteDef, allowed: string[]): { total: number; firstFrame: number; secondFrame: number; bake: number; parts: Record<string, number> };
    /** show or hide one part of the scene, to find which draws wrongly */
    show(part: string, on: boolean): void;
    /** show or hide the structure's pieces drawn at one render order (10 stone back, 16 stone front ...) */
    showOrder(order: number, on: boolean): void;
  };
}

const DEG = Math.PI / 180;
/** after this long untouched, the quiet drizzle of play mode stops and nothing is redrawn */
const SLEEP_AFTER_S = 45;

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));
const easeInOut = (t: number) => t * t * (3 - 2 * t);

/** 0 do not draw, 1 slowly, 2 at an ambient rate, 3 every frame */
type Urgency = 0 | 1 | 2 | 3;

interface Reveal {
  t: number;
  from: number;
  to: number;
  centre: Vector3;
  radius: number;
  done: () => void;
}

export function createScene(canvas: HTMLCanvasElement, options: SceneOptions = {}): DevSceneApi {
  const quality = options.quality ?? 'high';
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
  } catch (error) {
    throw new SceneInitError('The 3D view needs WebGL 2, and this browser could not start it.', String(error instanceof Error ? error.message : error), { cause: error });
  }
  try {
    return assemble(canvas, quality, renderer);
  } catch (error) {
    renderer.dispose();
    if (error instanceof SceneInitError) throw error;
    throw new SceneInitError('The 3D view could not start on this device.', String(error instanceof Error ? error.message : error), { cause: error });
  }
}

function assemble(canvas: HTMLCanvasElement, quality: 'high' | 'low', renderer: WebGLRenderer): DevSceneApi {
  let shaderFault: string | null = null;
  // three only logs a shader that fails to link; keep the first such report to refuse to start
  renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
    const log = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(glVertexShader), gl.getShaderInfoLog(glFragmentShader)].filter(Boolean).join(' | ');
    shaderFault ??= log.trim().slice(0, 400) || 'a shader program did not link';
    console.error('Muon Hunt: a shader failed to compile.', log);
  };
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping;
  const gl = renderer.getContext();

  const scene = new Scene();
  const overlay = new Scene();
  const env = createEnvironment();
  const rig = createRig();
  const kit = createLineKit();
  const sky = createSky(env);
  const ground = createGround(env, quality, renderer);
  const camp = createCamp(env);
  const structure = createStructure(env, kit);
  const recon = createRecon(kit, quality);
  const beams = createBeams();
  const instruments = createInstruments(kit);
  const claim = createClaim(kit);
  const muons = createMuons(quality);
  const post = createPost(renderer, scene, overlay, rig.camera, quality);

  scene.add(sky.group, ground.group, camp.group, structure.group, structure.secrets, recon.group, muons.sky);
  overlay.add(beams.group, instruments.group, muons.aimed, claim.group);
  // the slow shaders (sky, sand, its bake) start building now, side by side, while the rest is made
  ground.precompile(structure.casters, rig.camera);
  post.precompile([scene, overlay]);

  const listeners = new Set<(event: SceneEvent) => void>();
  const emit = (event: SceneEvent) => {
    for (const handler of [...listeners]) handler(event);
  };
  const stats: SceneStats = { frames: 0, frameMs: 16.7 };
  const motion = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calm = () => !!motion?.matches;

  let site: SiteDef | null = null;
  let layout: SiteLayout | null = null;
  let allowedPads: string[] = [];
  let mode: 'title' | 'play' = 'play';
  let exposing = false;
  let placements: Placement[] = [];
  let sunAzimuth = 200;
  let ghost = 1;
  let titleClock = 0;
  let idle = 0;
  let width = 1;
  let height = 1;
  let pixelRatio = 1;
  let sized = { w: 0, h: 0 };
  let resolutionScale = 1;
  let slowFor = 0;
  let dirty = true;
  let raf = 0;
  let last = 0;
  let lastDraw = 0;
  let disposed = false;
  let revealing: Reveal | null = null;
  let lastSetSite: Record<string, number> = {};
  // The hidden bodies are open (shown) or not. The camera nudges towards them only the first time
  // they open, and goes back only if the visitor has not moved it since: showing a changed set
  // again never moves the camera.
  let shown = false;
  let nudgeFrom: Pose | null = null;
  const steer = {
    rotate(a: number, e: number) {
      nudgeFrom = null;
      rig.rotate(a, e);
    },
    zoom(f: number) {
      nudgeFrom = null;
      rig.zoom(f);
    },
    pan(x: number, y: number) {
      nudgeFrom = null;
      rig.pan(x, y);
    },
  };
  // what the caller last asked for, replayed if the GPU context is lost and comes back
  const asked: {
    selected: string | null;
    peaks: Peak[];
    peaksVisible: boolean;
    recon: ReconResult | null;
    reconView: ReconView;
    claim: ClaimMarker | null;
    draggable: boolean;
  } = { selected: null, peaks: [], peaksVisible: false, recon: null, reconView: { visible: false, threshold: 0.5, slice: null }, claim: null, draggable: false };

  const touchScene = () => {
    dirty = true;
    const slept = idle > SLEEP_AFTER_S;
    idle = 0;
    if (slept) rates();
  };

  const sitePose = (s: SiteDef): Pose => ({
    target: new Vector3(...s.view.target),
    distance: s.view.distance,
    azimuth: s.view.azimuthDeg * DEG,
    elevation: s.view.elevationDeg * DEG,
  });

  /** the sun stays in the frame, on whichever side lets more of the visible walls catch it */
  function titleAzimuth(): number {
    const score = (camera: number) => {
      let sum = 0;
      for (const face of [0, 90, 180, 270]) {
        const seen = Math.cos((face - camera) * DEG);
        const lit = Math.cos((face - sunAzimuth) * DEG);
        if (seen > 0 && lit > 0) sum += seen * lit;
      }
      return sum;
    };
    // and on the side of the window the menus leave clear
    const inset = rig.insetsGoal();
    const room = Math.max(-1, Math.min(1, ((inset.left - inset.right) / Math.max(width, 1)) * 3));
    const a = sunAzimuth + 180 - 25;
    const b = sunAzimuth + 180 + 25;
    const pick = score(a) + 0.3 * room >= score(b) - 0.3 * room ? a : b;
    // a square-on wall is dull: turn a box to show two faces (a pyramid already gives a lit and a shaded one)
    const kind = layout?.hostKind;
    if (kind === 'box') {
      const wrap = (x: number) => ((x % 360) + 360) % 360;
      const nearest = Math.round(pick / 90) * 90;
      const off = Math.atan2(Math.sin((pick - nearest) * DEG), Math.cos((pick - nearest) * DEG)) / DEG;
      if (Math.abs(off) < 18) {
        const options = [nearest + 36, nearest - 36];
        const sunOff = (cam: number) => Math.abs(Math.atan2(Math.sin((sunAzimuth - (cam + 180)) * DEG), Math.cos((sunAzimuth - (cam + 180)) * DEG)) / DEG);
        return wrap(sunOff(options[0]!) <= sunOff(options[1]!) ? options[0]! : options[1]!);
      }
    }
    return pick;
  }

  /** low and three quarters towards the sun, the whole structure standing against the sky */
  function titlePose(): Pose {
    const l = layout!;
    const h = l.host.max.y;
    const w = Math.max(l.host.max.x - l.host.min.x, l.host.max.z - l.host.min.z);
    const half = Math.tan((FOV * DEG) / 2);
    const distance = Math.max(h / (0.44 * 2 * half), (w * 1.3) / (0.6 * 2 * half * 1.7));
    return {
      target: new Vector3((l.host.min.x + l.host.max.x) / 2, h * 0.47, (l.host.min.z + l.host.max.z) / 2),
      distance,
      azimuth: titleAzimuth() * DEG,
      elevation: 6.5 * DEG,
    };
  }

  /** how many streaks fall now */
  function rates(): void {
    const high = quality === 'high';
    const detectors = placements.length;
    let falling = idle > SLEEP_AFTER_S ? 0 : high ? 13 : 7;
    let aimed = 0;
    if (mode === 'title') {
      falling = high ? 105 : 48;
      aimed = detectors ? 8 : 0;
    } else if (exposing) {
      falling = high ? 85 : 40;
      aimed = Math.min(11, 4 + detectors * 2);
    }
    if (calm()) {
      falling = mode === 'title' || exposing ? falling * 0.2 : 0;
      aimed = Math.min(aimed, 4);
    }
    muons.setRates(falling, aimed);
  }

  function applyMode(): void {
    rig.setHorizon(mode === 'title' ? 0.64 : 0.2);
    instruments.group.visible = mode === 'play';
    beams.group.visible = mode === 'play';
    claim.group.visible = mode === 'play' && !!claim.centre();
  }

  function resize(): void {
    if (disposed) return;
    width = Math.max(1, canvas.clientWidth || window.innerWidth);
    height = Math.max(1, canvas.clientHeight || window.innerHeight);
    const native = Math.min(window.devicePixelRatio || 1, quality === 'high' ? 2 : 1.5);
    const ratio = Math.max(Math.min(1, native), native * resolutionScale);
    // setting a canvas size, even to what it was, makes the browser rebuild its buffer: do it only on a change
    if (ratio === pixelRatio && width === sized.w && height === sized.h) {
      rig.setViewport(width, height);
      dirty = true;
      return;
    }
    sized = { w: width, h: height };
    pixelRatio = ratio;
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    post.setSize(width, height, pixelRatio);
    kit.resize(width, height, pixelRatio);
    muons.setResolution(width, height, pixelRatio);
    beams.setResolution(width, height, pixelRatio);
    rig.setViewport(width, height);
    dirty = true;
  }

  // ---- animation ------------------------------------------------------------------------------

  function endReveal(): void {
    const r = revealing;
    if (!r) return;
    revealing = null;
    structure.setSweep(-1e9);
    structure.setSecretHeight(1e9);
    structure.setOpen(r.centre, r.radius);
    dirty = true;
    r.done();
  }

  /** advance everything and say how eagerly the result should be drawn */
  function step(dt: number): Urgency {
    env.uTime.value += dt;
    let urgency: Urgency = dirty ? 3 : 0;
    const raise = (u: Urgency) => {
      if (u > urgency) urgency = u;
    };
    const wasIdle = idle;
    idle += dt;
    if (wasIdle <= SLEEP_AFTER_S && idle > SLEEP_AFTER_S) rates();

    if (mode === 'title' && layout && !calm()) {
      titleClock += dt;
      const pose = titlePose();
      pose.azimuth += Math.sin(titleClock * 0.065) * 0.2;
      pose.distance *= 1 + Math.sin(titleClock * 0.043) * 0.04;
      // glide in from wherever the camera was
      if (titleClock < 2.4) {
        const from = rig.pose;
        const e = 1 - Math.exp(-dt * (1 + titleClock * 3));
        pose.target.lerpVectors(from.target, pose.target, e);
        pose.distance = from.distance + (pose.distance - from.distance) * e;
        pose.azimuth = from.azimuth + Math.atan2(Math.sin(pose.azimuth - from.azimuth), Math.cos(pose.azimuth - from.azimuth)) * e;
        pose.elevation = from.elevation + (pose.elevation - from.elevation) * e;
      }
      rig.set(pose);
      raise(2);
    }
    if (rig.update(dt)) raise(mode === 'title' ? 2 : 3);

    const wantGhost = mode === 'title' ? 0 : 1;
    if (ghost !== wantGhost) {
      ghost += (wantGhost - ghost) * (1 - Math.exp(-dt * 3.2));
      if (Math.abs(wantGhost - ghost) < 0.004) ghost = wantGhost;
      structure.setGhost(ghost);
      ground.setGlass(ghost);
      raise(3);
    }

    if (revealing) {
      const r = revealing;
      r.t += dt;
      const y = r.from + (r.to - r.from) * easeInOut(clamp01(r.t / 1.8));
      structure.setSweep(y);
      structure.setSecretHeight(y);
      structure.setOpen(r.centre, r.radius * easeInOut(clamp01((r.t - 0.9) / 1.2)));
      raise(3);
      if (r.t >= 2.4) endReveal();
    }

    muons.update(dt, mode === 'play' ? instruments.targets() : [], (id, x, y) => {
      instruments.flash(id, x, y);
      if (exposing || mode === 'title') emit({ type: 'muon-hit', detectorId: id });
    });
    if (muons.alive()) raise(calm() ? 1 : exposing || mode === 'title' ? 2 : 1);

    if (instruments.update(dt, rig.camera, { width, height, insets: rig.insetsNow(), reach: rig.homeReach() }, calm() || (idle > SLEEP_AFTER_S && !exposing))) raise(3);
    if (recon.update(dt, rig.camera, height, calm())) raise(3);
    claim.update(rig.camera, height);
    return urgency;
  }

  function draw(): void {
    post.render();
    stats.frames++;
    dirty = false;
  }

  function frame(now: number): void {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const gap = last ? now - last : 16.7;
    last = now;
    stats.frameMs += (Math.min(gap, 250) - stats.frameMs) * 0.05;
    if (!site) return;
    const urgency = step(Math.min(0.1, gap / 1000));
    if (!urgency) return;
    const wait = urgency === 3 ? 0 : urgency === 2 ? 14 : 31;
    if (now - lastDraw < wait) return;
    lastDraw = now;
    draw();

    // if the machine cannot keep up, give away resolution (never below one pixel per CSS pixel)
    slowFor = gap > 27 && gap < 250 && urgency >= 2 ? slowFor + gap : Math.max(0, slowFor - gap);
    if (slowFor > 4000 && pixelRatio > 1) {
      slowFor = 0;
      resolutionScale *= 0.82;
      resize();
    }
  }

  const start = () => {
    if (!raf && !disposed) {
      last = 0;
      raf = requestAnimationFrame(frame);
    }
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVisibility = () => {
    if (document.hidden) {
      stop();
      // nobody is watching: finish what a caller may be waiting for
      rig.finish();
      endReveal();
    } else {
      touchScene();
      rates();
      start();
    }
  };

  // ---- pointer and keys -----------------------------------------------------------------------

  const pointers = new Map<number, { x: number; y: number }>();
  let gesture: { kind: 'click' | 'orbit' | 'pan' | 'claim' | 'pinch'; x: number; y: number; button: number } | null = null;

  const local = (e: { clientX: number; clientY: number }) => {
    const box = canvas.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const onDown = (e: PointerEvent) => {
    touchScene();
    if (mode !== 'play' || !site) return;
    const p = local(e);
    pointers.set(e.pointerId, p);
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // the pointer is already gone
    }
    if (pointers.size === 2) {
      claim.endDrag();
      gesture = { kind: 'pinch', x: p.x, y: p.y, button: 0 };
      return;
    }
    if (pointers.size > 2) return;
    const handle = e.button === 0 ? claim.grab(p.x, p.y, rig.camera, width, height, e.pointerType === 'touch') : null;
    if (handle) {
      claim.startDrag(handle, p.x, p.y, rig.camera, width, height);
      gesture = { kind: 'claim', x: p.x, y: p.y, button: 0 };
      canvas.style.cursor = handle === 'height' ? 'ns-resize' : 'grabbing';
      return;
    }
    gesture = { kind: 'click', x: p.x, y: p.y, button: e.button };
  };

  const onMove = (e: PointerEvent) => {
    if (mode !== 'play' || !site) return;
    const p = local(e);
    const before = pointers.get(e.pointerId);
    if (!before) {
      if (e.pointerType === 'touch') return;
      // hovering
      touchScene();
      const handle = claim.grab(p.x, p.y, rig.camera, width, height, false);
      const hit = handle ? null : instruments.pick(p.x, p.y, rig.camera, width, height, false);
      instruments.setHover(hit);
      canvas.style.cursor = handle === 'height' ? 'ns-resize' : handle ? 'move' : hit ? 'pointer' : 'grab';
      return;
    }
    touchScene();
    pointers.set(e.pointerId, p);
    if (!gesture) return;
    if (gesture.kind === 'pinch') {
      const other = [...pointers.entries()].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const was = Math.hypot(before.x - other.x, before.y - other.y);
        const is = Math.hypot(p.x - other.x, p.y - other.y);
        if (was > 4 && is > 4) steer.zoom(was / is);
        steer.pan((p.x - before.x) / 2, (p.y - before.y) / 2);
      }
      return;
    }
    if (gesture.kind === 'claim') {
      const moved = claim.drag(p.x, p.y, rig.camera, width, height);
      if (moved) emit({ type: 'claim-move', center: [moved.x, moved.y, moved.z] });
      return;
    }
    if (gesture.kind === 'click') {
      if (Math.hypot(p.x - gesture.x, p.y - gesture.y) < (e.pointerType === 'touch' ? 10 : 5)) return;
      gesture.kind = gesture.button === 2 || gesture.button === 1 || e.shiftKey ? 'pan' : 'orbit';
      canvas.style.cursor = 'grabbing';
      instruments.setHover(null);
    }
    if (gesture.kind === 'orbit') steer.rotate((p.x - before.x) * 0.0052, (p.y - before.y) * 0.0042);
    else if (gesture.kind === 'pan') steer.pan(p.x - before.x, p.y - before.y);
  };

  const onUp = (e: PointerEvent) => {
    if (!pointers.delete(e.pointerId)) return;
    touchScene();
    if (gesture?.kind === 'click' && e.type === 'pointerup' && gesture.button === 0) {
      const p = local(e);
      const hit = instruments.pick(p.x, p.y, rig.camera, width, height, e.pointerType === 'touch');
      if (hit) emit(hit.type === 'pad' ? { type: 'pad', padId: hit.id } : { type: 'detector', id: hit.id });
    }
    if (gesture?.kind === 'claim') claim.endDrag();
    if (pointers.size === 0) gesture = null;
    else if (gesture?.kind === 'pinch') gesture = { kind: 'orbit', x: 0, y: 0, button: 0 };
    canvas.style.cursor = 'grab';
  };

  const onLeave = () => {
    if (pointers.size) return;
    instruments.setHover(null);
    dirty = true;
  };

  const onWheel = (e: WheelEvent) => {
    if (mode !== 'play' || !site) return;
    e.preventDefault();
    touchScene();
    const unit = e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 400 : 1;
    steer.zoom(Math.exp(Math.max(-300, Math.min(300, e.deltaY * unit)) * 0.0012));
  };

  // orbit and zoom from the keyboard while the canvas has focus
  const onKey = (e: KeyboardEvent) => {
    if (!interactive || mode !== 'play' || !site || e.ctrlKey || e.metaKey || e.altKey) return;
    const moves: Record<string, () => void> = {
      ArrowLeft: () => steer.rotate(0.12, 0),
      ArrowRight: () => steer.rotate(-0.12, 0),
      ArrowUp: () => steer.rotate(0, 0.08),
      ArrowDown: () => steer.rotate(0, -0.08),
      '+': () => steer.zoom(0.88),
      '=': () => steer.zoom(0.88),
      '-': () => steer.zoom(1.14),
      Home: () => void api.resetView(),
    };
    const move = moves[e.key];
    if (!move) return;
    e.preventDefault();
    touchScene();
    move();
  };

  const onContext = (e: Event) => e.preventDefault();
  const onLost = (e: Event) => {
    e.preventDefault();
    stop();
  };
  const onRestored = () => {
    if (site) {
      const keep = { ...asked, placements };
      api.setSite(site, allowedPads);
      api.setDetectors(keep.placements, keep.selected);
      api.setPeaks(keep.peaks, keep.peaksVisible);
      api.setRecon(keep.recon, keep.reconView);
      api.setClaim(keep.claim, keep.draggable);
    }
    start();
  };

  canvas.style.touchAction = 'none';
  canvas.style.cursor = 'grab';
  canvas.style.outline = 'none';

  // Keyboard: the canvas is a Tab stop only in play mode, with a site, and while the app allows it
  // (not under a dialog). A ring drawn round the clear part of the window shows where focus is.
  let interactive = true;
  const ring = document.createElement('div');
  ring.setAttribute('aria-hidden', 'true');
  ring.style.cssText =
    'position:fixed;display:none;pointer-events:none;box-sizing:border-box;border:3px solid #f3e6cc;border-radius:12px;box-shadow:0 0 0 2px #120f18,0 0 0 5px #d9a45b,inset 0 0 0 2px #120f18;';
  canvas.parentElement?.insertBefore(ring, canvas.nextSibling);
  const placeRing = () => {
    const i = rig.insetsGoal();
    const m = 8;
    ring.style.left = `${i.left + m}px`;
    ring.style.right = `${i.right + m}px`;
    ring.style.top = `${i.top + m}px`;
    ring.style.bottom = `${i.bottom + m}px`;
  };
  const focusRing = () => {
    let visible = true;
    try {
      visible = canvas.matches(':focus-visible');
    } catch {
      // an old browser: show it
    }
    placeRing();
    ring.style.display = visible ? 'block' : 'none';
  };
  const unfocusRing = () => {
    ring.style.display = 'none';
  };
  const updateFocusable = () => {
    const focusable = interactive && mode === 'play' && !!site;
    canvas.tabIndex = focusable ? 0 : -1;
    canvas.setAttribute('role', focusable ? 'application' : 'img');
    canvas.setAttribute('aria-label', focusable ? '3D view. Arrow keys orbit, plus and minus zoom.' : '3D view of the site');
    if (!focusable) {
      unfocusRing();
      if (document.activeElement === canvas) canvas.blur();
    }
  };
  updateFocusable();
  const bindings: [string, EventListener, AddEventListenerOptions?][] = [
    ['pointerdown', onDown as EventListener],
    ['pointermove', onMove as EventListener],
    ['pointerup', onUp as EventListener],
    ['pointercancel', onUp as EventListener],
    ['pointerleave', onLeave],
    ['wheel', onWheel as EventListener, { passive: false }],
    ['keydown', onKey as EventListener],
    ['focus', focusRing],
    ['blur', unfocusRing],
    ['contextmenu', onContext],
    ['webglcontextlost', onLost],
    ['webglcontextrestored', onRestored],
  ];
  for (const [type, handler, opts] of bindings) canvas.addEventListener(type, handler, opts);
  document.addEventListener('visibilitychange', onVisibility);
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
  observer?.observe(canvas);

  // ---- the contract ---------------------------------------------------------------------------

  const info = gl.getExtension('WEBGL_debug_renderer_info');
  let warming = false;
  const api: DevSceneApi = {
    setInteractive(on) {
      interactive = on;
      if (!on) {
        gesture = null;
        pointers.clear();
      }
      updateFocusable();
    },
    prepare(sites) {
      // Three works out a material's program the first time it draws the material (a third of a
      // millisecond or so each, and the geometry goes to the GPU then too), so the first frame of a
      // site with dozens of them is a long one. Each site built ahead is therefore also drawn once
      // here, into a one-pixel target, a few objects at a time between frames.
      const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
      const primeTarget = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
      const holder = new Scene();
      const PIECES = 8;
      const prime = async (group: Group) => {
        const pieces = [...group.children];
        for (let at = 0; at < pieces.length; at += PIECES) {
          // entered meanwhile (then it is drawn for real), or dropped from the cache: leave it be
          if (disposed || group.parent) return;
          const chunk = pieces.slice(at, at + PIECES).filter((o) => o.parent === group);
          if (!chunk.length) return;
          holder.add(...chunk);
          const previous = renderer.getRenderTarget();
          renderer.setRenderTarget(primeTarget);
          try {
            renderer.render(holder, rig.camera);
          } finally {
            renderer.setRenderTarget(previous);
            group.add(...chunk);
          }
          await pause(4);
        }
      };
      void (async () => {
        await pause(200);
        for (const s of sites) {
          if (disposed) break;
          if (document.hidden) continue;
          try {
            const l = layoutSite(s);
            const group = structure.prebuild(s.known, l.scale, s.view.azimuthDeg * DEG);
            await pause(5);
            await prime(group);
          } catch {
            // a site that cannot be prepared is built when it is entered, as before
          }
          await pause(30);
        }
        primeTarget.dispose();
        pinPrograms();
      })();
    },
    resetView(ms = 900) {
      if (!site) return Promise.resolve();
      nudgeFrom = null;
      touchScene();
      return rig.fly(mode === 'title' ? titlePose() : sitePose(site), calm() || document.hidden ? 0 : ms);
    },
    dev: {
      renderer: String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)),
      benchmark(frames) {
        const pixel = new Uint8Array(4);
        let total = 0;
        let worst = 0;
        // three warm-up frames are not counted
        for (let i = -3; i < frames; i++) {
          const t0 = performance.now();
          step(1 / 60);
          draw();
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
          const ms = performance.now() - t0;
          if (i < 0) continue;
          total += ms;
          worst = Math.max(worst, ms);
        }
        return { meanMs: total / frames, maxMs: worst, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
      },
      groundError: () => ground.heightError(),
      timeSetSite(next, allowed) {
        const t0 = performance.now();
        api.setSite(next, allowed);
        const total = performance.now() - t0;
        const pixel = new Uint8Array(4);
        // the bake and the sun's depth map are queued on the GPU: wait for them alone, then for frames
        const tb = performance.now();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const bake = performance.now() - tb;
        const t1 = performance.now();
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        const firstFrame = performance.now() - t1;
        const t2 = performance.now();
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return { total, firstFrame, secondFrame: performance.now() - t2, bake, parts: { ...lastSetSite } };
      },
      probe() {
        const pixel = new Uint8Array(4);
        const t0 = performance.now();
        step(1 / 60);
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        return performance.now() - t0;
      },
      info() {
        const i = renderer.info;
        const names = (i.programs ?? []).map((p) => `${p.name}#${p.id}|${p.cacheKey.slice(0, 80)}`);
        return { geometries: i.memory.geometries, textures: i.memory.textures, programs: names.length, calls: i.render.calls, triangles: i.render.triangles, programNames: names };
      },
      show(part, on) {
        const parts: Record<string, { visible: boolean }> = {
          sky: sky.group,
          ground: ground.group,
          camp: camp.group,
          structure: structure.group,
          secrets: structure.secrets,
          recon: recon.group,
          rain: muons.sky,
          aimed: muons.aimed,
          beams: beams.group,
          instruments: instruments.group,
          claim: claim.group,
        };
        const target = parts[part];
        if (target) target.visible = on;
        dirty = true;
      },
      showOrder(order, on) {
        for (const child of structure.group.children) if (child.renderOrder === order) child.visible = on;
        dirty = true;
      },
      project(point) {
        const p = new Vector3(...point).project(rig.camera);
        return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
      },
    },
    setSite(next, allowed) {
      const marks: Record<string, number> = {};
      let lapStart = performance.now();
      const lap = (name: string) => {
        const now = performance.now();
        marks[name] = (marks[name] ?? 0) + now - lapStart;
        lapStart = now;
      };
      endReveal();
      shown = false;
      nudgeFrom = null;
      site = next;
      allowedPads = [...allowed];
      layout = layoutSite(next);
      const s = layout.scale;
      sunAzimuth = aimSun(env, next.view.azimuthDeg);
      env.uHaze.value = 0.047 / s;
      lap('layout');
      sky.setScale(s);
      lap('sky');
      ground.build(s, layout.flats, layout.footprint, layout.pit);
      lap('ground');
      structure.build(next.known, s, next.view.azimuthDeg * DEG);
      lap('structure');
      structure.setPit(layout.pit);
      structure.setSecrets(null, s);
      structure.setSweep(-1e9);
      structure.setOpen(new Vector3(), 0);
      const centre = layout.host.min.clone().add(layout.host.max).multiplyScalar(0.5);
      ground.bakeShadow(renderer, structure.casters, centre, layout.host.min.distanceTo(layout.host.max) * 0.55);
      lap('shadow');
      camp.place(next, layout, ground.heightAt);
      ground.setLamp(camp.lamp);
      muons.setWorld(next.known, s, layout.footprint);
      beams.setWorld(next, s);
      claim.setWorld(next, s);
      recon.set(null, { visible: false, threshold: 0.5, slice: null });
      placements = [];
      asked.selected = null;
      asked.peaks = [];
      asked.peaksVisible = false;
      asked.recon = null;
      asked.claim = null;
      lap('rest');
      instruments.setPads(next, allowed, s);
      lap('pads');
      const { min, max } = layout.host;
      const foot = Math.max(0, min.y);
      const base = [
        new Vector3(min.x, foot, min.z),
        new Vector3(max.x, foot, min.z),
        new Vector3(min.x, foot, max.z),
        new Vector3(max.x, foot, max.z),
      ];
      // what the camera must fit: the foot, the top, and for a box its top corners too
      const kind = structure.classified.hosts[0]?.shape.kind;
      const top = new Vector3((min.x + max.x) / 2, max.y, (min.z + max.z) / 2);
      const crown =
        kind === 'box' || kind === 'cylinder'
          ? [new Vector3(min.x, max.y, min.z), new Vector3(max.x, max.y, min.z), new Vector3(min.x, max.y, max.z), new Vector3(max.x, max.y, max.z)]
          : [];
      rig.setWorld(s, ground.heightAt, base, [...base, top, ...crown]);
      ghost = mode === 'title' ? 0 : 1;
      structure.setGhost(ghost);
      ground.setGlass(ghost);
      const main = structure.classified.hosts[0];
      if (main) {
        const b = shapeBounds(main.shape);
        const kind = main.shape.kind;
        const turned = main.shape.kind === 'box' && !!main.shape.yaw;
        ground.setPlan(
          (b.min.x + b.max.x) / 2,
          (b.min.z + b.max.z) / 2,
          turned || b.min.y > 0.5 ? 0 : (b.max.x - b.min.x) / 2,
          turned || b.min.y > 0.5 ? 0 : (b.max.z - b.min.z) / 2,
          kind === 'dome' || kind === 'frustum' || kind === 'ellipsoid' || kind === 'cylinder',
        );
      }
      applyMode();
      updateFocusable();
      titleClock = 100;
      const first = mode === 'title' ? titlePose() : sitePose(next);
      rig.setHome(first);
      rig.set(first);
      idle = 0;
      resize();
      rates();
      muons.prefill();
      lap('camera');
      lastSetSite = marks;
    },
    setMode(next) {
      if (next === mode) return;
      mode = next;
      nudgeFrom = null;
      gesture = null;
      pointers.clear();
      instruments.setHover(null);
      canvas.style.cursor = next === 'play' ? 'grab' : 'default';
      updateFocusable();
      touchScene();
      if (!site) return;
      titleClock = 0;
      applyMode();
      rig.setHome(next === 'play' ? sitePose(site) : titlePose());
      if (next === 'play') void rig.fly(sitePose(site), calm() || document.hidden ? 0 : 1800);
      else if (calm()) rig.set(titlePose());
      rates();
      if (next === 'title') muons.prefill();
    },
    setDetectors(next, selectedId) {
      placements = next.map((p) => ({ ...p }));
      asked.selected = selectedId;
      instruments.setDetectors(placements, selectedId);
      touchScene();
      rates();
    },
    setExposing(on) {
      if (on === exposing) return;
      exposing = on;
      touchScene();
      rates();
    },
    setPeaks(peaks, visible) {
      asked.peaks = peaks;
      asked.peaksVisible = visible;
      beams.setPeaks(peaks, visible);
      touchScene();
    },
    setRecon(result, view) {
      const first = !!result && view.visible && !asked.recon;
      asked.recon = result;
      asked.reconView = view;
      recon.set(result, view);
      touchScene();
      // The first picture after the button is pressed (not a rebuild of one already shown): if it
      // would be a few pixels at this distance, move gently towards it.
      if (first && mode === 'play' && !warming && !calm() && !document.hidden) {
        const m = recon.markers()[0];
        if (m) {
          const here = rig.pose;
          const perPx = (2 * rig.camera.position.distanceTo(m.pos) * Math.tan((FOV * DEG) / 2)) / height;
          const px = m.radius / perPx;
          if (px < 42) {
            nudgeFrom = null;
            void rig.fly(
              {
                target: here.target.clone().lerp(m.pos, 0.5),
                distance: here.distance * Math.max(0.6, px / 42),
                azimuth: here.azimuth,
                elevation: here.elevation,
              },
              1400,
            );
          }
        }
      }
    },
    setClaim(marker: ClaimMarker | null, draggable) {
      asked.claim = marker;
      asked.draggable = draggable;
      claim.set(marker, draggable);
      if (mode !== 'play') claim.group.visible = false;
      touchScene();
    },
    reveal(secrets: Body[] | null) {
      endReveal();
      touchScene();
      if (!layout || !secrets || !secrets.length) {
        const wasShown = shown;
        shown = false;
        structure.setSecrets(null, layout?.scale ?? 1);
        structure.setSweep(-1e9);
        structure.setOpen(new Vector3(), 0);
        // put the camera back where the nudge found it, unless the visitor has moved it since
        if (wasShown && nudgeFrom && mode === 'play') void rig.fly(nudgeFrom, calm() || document.hidden ? 0 : 900);
        nudgeFrom = null;
        return Promise.resolve();
      }
      const s = layout.scale;
      structure.setSecrets(secrets, s);
      const min = new Vector3(Infinity, Infinity, Infinity);
      const max = min.clone().negate();
      for (const body of secrets) {
        const b = shapeBounds(body.shape);
        min.min(b.min);
        max.max(b.max);
      }
      const centre = min.clone().add(max).multiplyScalar(0.5);
      const radius = Math.max(s * 0.07, (min.distanceTo(max) / 2) * 1.25);
      const from = Math.min(0, min.y) - s * 0.03;
      const to = Math.max(layout.host.max.y, max.y) + s * 0.06;
      // already open (a changed set, as in the lab): show it at once, with no sweep and no camera move
      if (shown || calm() || document.hidden) {
        shown = true;
        structure.setSecretHeight(1e9);
        structure.setOpen(centre, radius);
        return Promise.resolve();
      }
      shown = true;
      structure.setSecretHeight(from);
      if (mode === 'play') {
        // one nudge towards what was hidden, from the pose it can go back to
        const here = rig.pose;
        nudgeFrom = { target: here.target.clone(), distance: here.distance, azimuth: here.azimuth, elevation: here.elevation };
        void rig.fly(
          {
            target: here.target.clone().lerp(centre, 0.6),
            distance: here.distance * 0.8,
            azimuth: here.azimuth + 0.14,
            elevation: here.elevation,
          },
          2400,
        );
      }
      return new Promise<void>((done) => {
        revealing = { t: 0, from, to, centre, radius, done };
      });
    },
    flyTo(pose, ms) {
      touchScene();
      nudgeFrom = null;
      return rig.fly(
        { target: new Vector3(...pose.target), distance: pose.distance, azimuth: pose.azimuthDeg * DEG, elevation: pose.elevationDeg * DEG },
        calm() || document.hidden ? 0 : ms,
      );
    },
    setInsets(insets) {
      rig.setInsets(insets);
      if (ring.style.display === 'block') placeRing();
      touchScene();
    },
    on(handler) {
      listeners.add(handler);
      return () => {
        listeners.delete(handler);
      };
    },
    stats: () => ({ ...stats }),
    resize,
    dispose() {
      if (disposed) return;
      endReveal();
      rig.finish();
      disposed = true;
      stop();
      observer?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      for (const [type, handler, opts] of bindings) canvas.removeEventListener(type, handler, opts);
      ring.remove();
      listeners.clear();
      muons.dispose();
      claim.dispose();
      instruments.dispose();
      beams.dispose();
      recon.dispose();
      structure.dispose();
      camp.dispose();
      ground.dispose();
      sky.dispose();
      post.dispose();
      renderer.dispose();
    },
  };
  resize();

  // Three deletes a program when the last material that uses it is disposed, and links it again the
  // next time one is needed: the pad rings of a site left, the lines of a pit filled in. One extra
  // hold on each program that exists when this runs keeps it for the life of the renderer. (A shader
  // material's program can still be rebuilt under a new key; the telescope's two are therefore pooled
  // in instruments.ts.)
  const pinned = new WeakSet<object>();
  function pinPrograms(): void {
    for (const program of renderer.info.programs ?? []) {
      if (pinned.has(program)) continue;
      pinned.add(program);
      program.usedTimes++;
    }
  }

  // Draw every kind of thing once, in a made-up site, before any real one: a shader that does not
  // compile on this device is found here and refused, not met later as a black window.
  warming = true;
  try {
    api.setSite(WARM_SITE, []);
    api.setDetectors([WARM_PLACEMENT], WARM_PLACEMENT.id);
    api.setPeaks([WARM_PEAK], true);
    api.setRecon(WARM_RECON, { visible: true, threshold: 0.3, slice: null });
    api.setClaim(WARM_CLAIM, true);
    structure.setSecrets([WARM_SECRET], layout!.scale);
    structure.setSecretHeight(1e9);
    muons.setRates(200, 20);
    muons.prefill();
    muons.update(0.3, instruments.targets(), () => {});
    // the structure, pads, telescope, lines and marker exist now: build their programs together too
    post.precompile([scene, overlay]);
    ground.precompile(structure.casters, rig.camera);
    step(1 / 60);
    draw();
    const pixel = new Uint8Array(4);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    if (gl.isContextLost()) shaderFault ??= 'the graphics context was lost';
    pinPrograms();
  } catch (error) {
    api.dispose();
    throw new SceneInitError('The 3D view could not start on this device.', String(error instanceof Error ? error.message : error), { cause: error });
  }
  if (shaderFault) {
    const detail = shaderFault;
    api.dispose();
    throw new SceneInitError('The 3D view could not start: this device\'s graphics could not build one of its effects.', detail);
  }
  // back to nothing shown, as before: the app sets the real site. The window shows the dusk indigo
  // meanwhile, not the made-up site.
  renderer.setRenderTarget(null);
  renderer.setClearColor(0x171a36, 1);
  renderer.clear();
  api.setDetectors([], null);
  api.setPeaks([], false);
  api.setRecon(null, { visible: false, threshold: 0.5, slice: null });
  api.setClaim(null, false);
  structure.setSecrets(null, 1);
  structure.setSecretHeight(-1e9);
  structure.setSweep(-1e9);
  rig.finish();
  muons.setRates(0, 0);
  site = null;
  layout = null;
  shown = false;
  asked.recon = null;
  asked.claim = null;
  warming = false;
  idle = 0;
  lastDraw = 0;
  updateFocusable();
  start();
  return api;
}
