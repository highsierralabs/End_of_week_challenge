// The tour's engine (plan T29): steps through the stops and brings the live app into each
// stop's state with the same commands the interface uses (`AppServices`), so whatever the tour
// shows, the visitor can then do and undo themselves.
//
// The one thing to know before changing anything: a stop's state is worked out from the stops
// before it within the same scene (spin, disk and switches are sticky; time is not), and the
// engine applies only the difference from where the app stands. That is what makes stepping
// back restore what a later stop changed, and lets a visitor wander off mid-tour and come back:
// a scene that is no longer loaded is loaded again, never patched. No DOM here: the tests drive
// it with a fake `AppServices`.
import { signal, type Signal } from '@preact/signals';
import { quatRotate, type Vec3 } from '../contracts/math';
import { type DiskSpec } from '../contracts/physics';
import { type CameraPose, type OverlaySettings, type Scene, type WaveViewSettings } from '../contracts/scene';
import { type ScenarioDef } from '../contracts/scenario';
import { indexOfBody, OFF_CHI, vecOf, type SimSnapshot } from '../contracts/sim';
import { type AppServices, type Readable } from '../contracts/ui';
import { poseLookingAt } from '../camera/pose';
import { TOUR_SCENES, type TourScene } from './scenes';
import { type CameraMove, type HoleState, type SceneRef, type TourSceneId, type TourStop, type TryContext } from './types';

/** After the tour loads a scene, the snapshot is trusted to show it only after this long, milliseconds. */
export const SETTLE_MS = 1500;
/** How long the tour waits for the visitor's own scene to be kept before it starts anyway, milliseconds. */
export const EXPORT_WAIT_MS = 2000;
/** How long a camera move waits for a just-loaded scene to appear in the snapshots, milliseconds. */
export const BODY_WAIT_MS = 3000;
/** A camera farther than this many times its scene's own placement after a load was pushed out, and is placed again. */
export const PUSHED_OUT = 3;
/** The rigs of the free camera (plan T11), the only ones the tour moves or places again. */
export const FREE_RIGS: readonly string[] = ['orbit', 'fly'];

export type TourPhase = 'idle' | 'running' | 'ended';

export interface TourState {
  readonly phase: TourPhase;
  /** Index into the stops of the one shown; -1 when none. */
  readonly index: number;
  /** Indices of the stops this build can show, in order. */
  readonly order: readonly number[];
  /** True once the visitor did what the stop's "try it" asks. */
  readonly tried: boolean;
  /** The stop the visitor left at, so the tour can be continued; -1 when there is none. */
  readonly resumeAt: number;
  /** True when a scene from before the tour is kept and can be gone back to. */
  readonly canReturn: boolean;
}

export interface TourDeps {
  /** The registered scenarios (src/registry/scenarios.ts). */
  readonly scenarios: readonly ScenarioDef[];
  readonly scenes?: Readonly<Record<TourSceneId, TourScene>>;
  /** Milliseconds, monotonic. */
  readonly now?: () => number;
  readonly reducedMotion?: () => boolean;
  /** False where opening a panel would cover the tour itself (a phone). */
  readonly allowPanels?: () => boolean;
  /** Called before a camera move that reduced motion turns into a cut, so the view can cross-fade. */
  readonly onCut?: () => void;
  /**
   * How far up the picture to put what a stop looks at, as a fraction of half the picture's
   * height: 0 on a wide window, about a half on a phone, where the tour's sheet covers the
   * lower half.
   */
  readonly lookShift?: () => number;
  /** A factor on every camera distance of a stop: above 1 in a tall window, where a picture composed for a wide one is cut at the sides. */
  readonly distanceScale?: () => number;
}

export interface Tour {
  readonly state: Readable<TourState>;
  readonly stops: readonly TourStop[];
  /** True when this build has what the stop needs. */
  available(index: number): boolean;
  /** Start at the first available stop, or at `index`. */
  start(index?: number): Promise<void>;
  next(): void;
  back(): void;
  goTo(index: number): void;
  /** Leave the tour with the scene as it stands. */
  leave(): void;
  /** Load the scene the visitor had before the tour, if it was kept, with the pause and warp they had. */
  returnToSaved(): void;
  dispose(): void;
}

interface Built {
  readonly key: string;
  readonly scene: Scene;
  readonly warp: number;
  /** Body whose spin and disk `hole` sets; null for a registered scenario. */
  readonly holeId: string | null;
}

interface HoleNow {
  readonly spin: number;
  readonly disk: DiskSpec | null;
}

const keyOf = (ref: SceneRef): string => ('scenario' in ref ? `scenario:${ref.scenario}` : `tour:${ref.tour}`);

const sameDisk = (a: DiskSpec | null, b: DiskSpec | null): boolean =>
  a === b || (a !== null && b !== null && a.mdot === b.mdot && a.outer === b.outer && a.displayKelvin === b.displayKelvin);

const sameHole = (a: HoleNow | null, b: HoleNow): boolean => a !== null && Math.abs(a.spin - b.spin) < 1e-12 && sameDisk(a.disk, b.disk);

/** Where the stop's scene comes from: the nearest stop at or before it that names one. */
export function sceneOfStop(stops: readonly TourStop[], index: number): { readonly ref: SceneRef; readonly from: number } | 'current' {
  for (let j = Math.min(index, stops.length - 1); j >= 0; j--) {
    const s = stops[j]!.scene;
    if (s === 'current') return 'current';
    if (s !== undefined) return { ref: s, from: j };
  }
  return 'current';
}

/** The sticky settings of a stop: everything set from its scene's first stop up to it. */
export function stickyOf(stops: readonly TourStop[], index: number, from: number): { hole: HoleState; overlays: Partial<OverlaySettings>; waves: Partial<WaveViewSettings>; exposureTrim: number | undefined } {
  let exposureTrim: number | undefined;
  let hole: HoleState = {};
  let overlays: Partial<OverlaySettings> = {};
  let waves: Partial<WaveViewSettings> = {};
  for (let j = from; j <= index; j++) {
    const s = stops[j]!;
    if (s.hole) hole = { ...hole, ...s.hole };
    if (s.overlays) overlays = { ...overlays, ...s.overlays };
    if (s.waves) waves = { ...waves, ...s.waves };
    if (s.exposureTrim !== undefined) exposureTrim = s.exposureTrim;
  }
  return { hole, overlays, waves, exposureTrim };
}

function holeIn(scene: Scene, id: string): HoleNow | null {
  const b = scene.bodies.find((x) => x.id === id);
  return b && b.kind === 'blackhole' ? { spin: b.chi[2], disk: b.disk } : null;
}

function holeInSnapshot(snapshot: SimSnapshot | null, id: string): HoleNow | null {
  if (!snapshot) return null;
  const i = indexOfBody(snapshot, id);
  if (i < 0 || snapshot.meta[i]!.kind !== 'blackhole') return null;
  return { spin: vecOf(snapshot, i, OFF_CHI)[2], disk: snapshot.meta[i]!.disk };
}

function withHole(scene: Scene, id: string, hole: HoleNow): Scene {
  return { ...scene, bodies: scene.bodies.map((b) => (b.id === id && b.kind === 'blackhole' ? { ...b, chi: [0, 0, hole.spin], disk: hole.disk } : b)) };
}

const backOf = (app: AppServices): Vec3 => quatRotate(app.camera.pose().orientation, [0, 0, 1]);

export function createTour(app: AppServices, stops: readonly TourStop[], deps: TourDeps): Tour {
  const scenes = deps.scenes ?? TOUR_SCENES;
  const now = deps.now ?? (() => Date.now());
  const reduced = deps.reducedMotion ?? (() => false);
  const allowPanels = deps.allowPanels ?? (() => true);
  const lookShift = deps.lookShift ?? (() => 0);
  const distanceScale = deps.distanceScale ?? (() => 1);

  /** The same view with the point looked at moved down the screen, so the subject sits higher. */
  const shifted = (pose: CameraPose): CameraPose => {
    const k = lookShift();
    if (!(k > 0)) return pose;
    const up = quatRotate(pose.orientation, [0, 1, 0]);
    const s = Math.tan(pose.fovY / 2) * k * pose.distance;
    return { ...pose, offset: [pose.offset[0] - up[0] * s, pose.offset[1] - up[1] * s, pose.offset[2] - up[2] * s] };
  };

  const state: Signal<TourState> = signal({ phase: 'idle', index: -1, order: [], tried: false, resumeAt: -1, canReturn: false });
  const builtCache = new Map<string, Built>();
  /** Bumped on every stop change and on leaving: an older camera sequence or watch stops at once. */
  let generation = 0;
  let loadedKey: string | null = null;
  let loadedAt = -Infinity;
  let appliedHole: HoleNow | null = null;
  const openedPanels = new Set<string>();
  let stopWatch: (() => void) | null = null;
  let saved: Scene | null = null;
  /** The visitor's pause and requested warp when their scene was kept: a scene carries neither, and the tour's stops change both. */
  let savedTime: { readonly paused: boolean; readonly warp: number } | null = null;

  const set = (patch: Partial<TourState>): void => {
    state.value = { ...state.peek(), ...patch };
  };

  function build(ref: SceneRef): Built | null {
    const key = keyOf(ref);
    const hit = builtCache.get(key);
    if (hit) return hit;
    let built: Built | null = null;
    try {
      if ('scenario' in ref) {
        const def = deps.scenarios.find((d) => d.id === ref.scenario);
        if (def) built = { key, scene: def.build(), warp: def.warp, holeId: null };
      } else {
        const t = scenes[ref.tour];
        if (t) built = { key, scene: t.build(), warp: t.warp, holeId: t.holeId };
      }
    } catch {
      built = null;
    }
    if (built) builtCache.set(key, built);
    return built;
  }

  function available(index: number): boolean {
    const stop = stops[index];
    if (!stop) return false;
    if (stop.needs && !stop.needs.every((id) => app.has(id))) return false;
    if (stop.needsAny && !stop.needsAny.some((id) => app.has(id))) return false;
    const where = sceneOfStop(stops, index);
    if (where === 'current') return true;
    if ('scenario' in where.ref) {
      const id = where.ref.scenario;
      const def = deps.scenarios.find((d) => d.id === id);
      if (!def || !def.needs.every((n) => app.has(n))) return false;
    }
    return build(where.ref) !== null;
  }

  /** True when none of the scene's bodies is in the newest snapshot, long enough after a load to trust it. */
  function sceneGone(built: Built): boolean {
    if (now() - loadedAt < SETTLE_MS) return false;
    const snap = app.snapshot.peek();
    if (!snap) return false;
    return !built.scene.bodies.some((b) => indexOfBody(snap, b.id) >= 0);
  }

  /** True once the newest snapshot holds exactly the bodies of the scene just loaded. */
  function showsScene(built: Built): boolean {
    const snap = app.snapshot.peek();
    return snap !== null && snap.n === built.scene.bodies.length && built.scene.bodies.every((b) => indexOfBody(snap, b.id) >= 0);
  }

  function waitForScene(built: Built, gen: number): Promise<boolean> {
    if (showsScene(built)) return Promise.resolve(true);
    return new Promise((resolve) => {
      let done = false;
      const finish = (ok: boolean): void => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        unsub();
        resolve(ok);
      };
      const timer = setTimeout(() => finish(false), BODY_WAIT_MS);
      const unsub = app.snapshot.subscribe(() => {
        if (gen !== generation) finish(false);
        else if (showsScene(built)) finish(true);
      });
    });
  }

  /**
   * After a load, once the snapshot shows the new scene: if the camera ended up far beyond the
   * scene's own placement, put it back. Observed in Chromium (2026-12-04): the camera's keep-out
   * is worked out against the snapshot of the scene before, so a small scene loaded after a giant
   * hole opens with the camera pushed out to that hole's horizon, hundreds of times too far.
   */
  async function settle(built: Built, gen: number): Promise<boolean> {
    if (!(await waitForScene(built, gen)) || gen !== generation) return false;
    const own = built.scene.camera;
    // Only the free camera's rigs have the keep-out; a ship's camera is the ship, and placing it
    // again lost the ship in Chromium (2026-12-04), so it is left as the scene put it.
    if (own && FREE_RIGS.includes(own.rig) && app.camera.pose().distance > PUSHED_OUT * own.distance) await app.camera.goTo(own, 0);
    return gen === generation;
  }

  async function runCamera(moves: readonly CameraMove[], built: Built | null, reloaded: boolean, gen: number, settled: () => void): Promise<void> {
    if (reloaded && built && !(await settle(built, gen))) return;
    if (gen !== generation) return;
    settled();
    const now0 = app.camera.pose();
    if (reloaded && moves.length === 0 && lookShift() > 0 && FREE_RIGS.includes(now0.rig)) await app.camera.goTo(shifted(now0), 0);
    for (const move of moves) {
      if (gen !== generation) return;
      const target = move.target ?? built?.scene.focus ?? null;
      const body = target === null ? undefined : built?.scene.bodies.find((b) => b.id === target);
      if (!body || target === null) return;
      const pose = shifted(poseLookingAt({
        target,
        distance: move.distanceM * body.mass * distanceScale(),
        azimuth: (move.azimuthDeg * Math.PI) / 180,
        elevation: (move.elevationDeg * Math.PI) / 180,
        ...(move.fovDeg !== undefined ? { fovY: (move.fovDeg * Math.PI) / 180 } : {}),
      }));
      const cut = reduced();
      if (cut) deps.onCut?.();
      await app.camera.goTo(pose, cut ? 0 : move.seconds);
      if (gen !== generation) return;
      // A move the visitor interrupted ends early: the camera is theirs, so the rest is dropped.
      const at = app.camera.pose();
      const q = at.orientation;
      const p = pose.orientation;
      const aligned = Math.abs(q[0] * p[0] + q[1] * p[1] + q[2] * p[2] + q[3] * p[3]) > 0.9999;
      if (!aligned || Math.abs(at.distance - pose.distance) > 1e-3 * pose.distance) return;
    }
  }

  const wantedPanels = (stop: TourStop): string[] => (allowPanels() && app.openPanel ? (stop.panels ?? []).filter((id) => app.has(id)) : []);

  /** Close the panels the tour opened that this stop does not want. */
  function closePanels(stop: TourStop): void {
    const want = wantedPanels(stop);
    for (const id of [...openedPanels]) {
      if (!want.includes(id)) {
        app.closePanel?.(id);
        openedPanels.delete(id);
      }
    }
  }

  /**
   * Open the panels this stop wants. After a load this waits for the new scene's snapshot: the
   * ship's panel, opened on the old one, offered to launch a ship while the scene's own ship was
   * already falling (seen in Chromium, 2026-12-04).
   */
  function openPanels(stop: TourStop): void {
    for (const id of wantedPanels(stop)) {
      if (!openedPanels.has(id)) {
        app.openPanel?.(id);
        openedPanels.add(id);
      }
    }
  }

  function watch(stop: TourStop, warp: number, gen: number, cameraDone: Promise<void>): void {
    stopWatch?.();
    stopWatch = null;
    const tryIt = stop.tryIt;
    if (!tryIt) return;
    let back: Vec3 | null = null;
    let armed = false;
    void cameraDone.then(() => {
      if (gen !== generation) return;
      back = backOf(app);
      armed = true;
    });
    const check = (): void => {
      if (!armed || gen !== generation || state.peek().tried) return;
      const ctx: TryContext = { app, warp, back };
      let ok = false;
      try {
        ok = tryIt.done(ctx);
      } catch {
        ok = false;
      }
      if (ok) {
        set({ tried: true });
        stopWatch?.();
        stopWatch = null;
      }
    };
    const a = app.snapshot.subscribe(check);
    const b = app.time.subscribe(check);
    stopWatch = () => {
      a();
      b();
    };
  }

  function enter(index: number): void {
    const stop = stops[index];
    if (!stop) return;
    const gen = ++generation;
    const where = sceneOfStop(stops, index);
    let built: Built | null = null;
    let reloaded = false;
    let warp = app.time.peek().warp;

    if (where !== 'current') {
      built = build(where.ref);
      if (built) {
        const sticky = stickyOf(stops, index, where.from);
        const base = built.holeId ? holeIn(built.scene, built.holeId) : null;
        const wantHole: HoleNow | null = base ? { spin: sticky.hole.spin ?? base.spin, disk: sticky.hole.disk !== undefined ? sticky.hole.disk : base.disk } : null;

        if (built.key !== loadedKey || stop.fresh === true || sceneGone(built)) {
          if ('scenario' in where.ref) app.openScenario(where.ref.scenario);
          else app.loadScene(wantHole && built.holeId ? withHole(built.scene, built.holeId, wantHole) : built.scene);
          loadedKey = built.key;
          loadedAt = now();
          appliedHole = wantHole;
          reloaded = true;
        } else if (wantHole && built.holeId) {
          const live = now() - loadedAt >= SETTLE_MS ? holeInSnapshot(app.snapshot.peek(), built.holeId) : null;
          if (!sameHole(appliedHole, wantHole) || (live !== null && !sameHole(live, wantHole))) {
            app.edit(`Tour: ${stop.title}`, { type: 'editBody', id: built.holeId, patch: { chi: [0, 0, wantHole.spin], disk: wantHole.disk } });
            appliedHole = wantHole;
          }
        }
        app.setView({
          overlays: { ...built.scene.view.overlays, ...sticky.overlays },
          waves: { ...built.scene.view.waves, ...sticky.waves },
          exposureTrim: sticky.exposureTrim ?? built.scene.view.exposureTrim,
        });
        warp = stop.time?.warp ?? built.warp;
        app.setWarp(warp);
        app.setPaused(stop.time?.paused ?? false);
      }
    }

    closePanels(stop);
    set({ phase: 'running', index, tried: false, resumeAt: index });
    const cameraDone = runCamera(stop.camera ?? [], built, reloaded, gen, () => openPanels(stop));
    watch(stop, warp, gen, cameraDone);
  }

  const orderNow = (): number[] => stops.map((_, i) => i).filter((i) => available(i));

  function stopRunning(): void {
    generation++;
    stopWatch?.();
    stopWatch = null;
  }

  return {
    state,
    stops,
    available,

    start(index) {
      const order = orderNow();
      set({ order });
      if (order.length === 0) return Promise.resolve();
      const first = index !== undefined && order.includes(index) ? index : order[0]!;
      const go = (): void => {
        // The scene the app shows now is not one the tour loaded.
        loadedKey = null;
        enter(first);
      };
      if (state.peek().phase !== 'idle' || state.peek().canReturn) {
        go();
        return Promise.resolve();
      }
      // Keep the visitor's own scene, so they can go back to it after the tour. The store reads
      // the scene's name, view and camera when the worker answers, so the tour waits for the
      // answer before it changes any of them.
      const gen = ++generation;
      // Read at the call, as the scene is (the store reads it at the call too): nothing the tour
      // does has touched time yet.
      const time0 = app.time.peek();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const late = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), EXPORT_WAIT_MS); });
      return Promise.race([app.exportScene().catch(() => null), late]).then((scene) => {
        clearTimeout(timer);
        if (scene) {
          saved = scene;
          savedTime = { paused: time0.paused, warp: time0.warp };
          set({ canReturn: true });
        }
        if (gen === generation) go();
      });
    },

    next() {
      const s = state.peek();
      if (s.phase !== 'running') return;
      const after = s.order.find((i) => i > s.index);
      if (after === undefined) {
        stopRunning();
        set({ phase: 'ended', tried: false });
        return;
      }
      enter(after);
    },

    back() {
      const s = state.peek();
      if (s.phase === 'ended') {
        const last = s.order[s.order.length - 1];
        if (last !== undefined) enter(last);
        return;
      }
      if (s.phase !== 'running') return;
      const before = [...s.order].reverse().find((i) => i < s.index);
      if (before !== undefined) enter(before);
    },

    goTo(index) {
      if (!state.peek().order.includes(index)) return;
      enter(index);
    },

    leave() {
      stopRunning();
      set({ phase: 'idle', index: -1, tried: false });
    },

    returnToSaved() {
      if (!saved) return;
      stopRunning();
      app.loadScene(saved);
      // In the same call as the load, so no frame advances the visitor's scene at the last stop's
      // warp, or plays it when they had it paused (review 2026-12-05). After the load, so nothing
      // the load does to time can undo it.
      if (savedTime) {
        app.setWarp(savedTime.warp);
        app.setPaused(savedTime.paused);
      }
      saved = null;
      savedTime = null;
      loadedKey = null;
      set({ phase: 'idle', index: -1, tried: false, canReturn: false, resumeAt: -1 });
    },

    dispose() {
      stopRunning();
    },
  };
}

