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
//
// Rev 4: the stops shown are a *track*: the main tour, or one side branch (`TourBranch`) entered
// from a main stop. Every rule above holds within a track; the scene loaded is shared, so a
// branch that starts on the scene its main stop had keeps it running. Leaving a branch, by its
// end card or by stepping back from its first stop, enters the main stop it was entered from.
import { signal, type Signal } from '@preact/signals';
import { quatRotate, type Vec3 } from '../contracts/math';
import { type DiskSpec } from '../contracts/physics';
import { type CameraPose, type OverlaySettings, type Scene, type WaveViewSettings } from '../contracts/scene';
import { type ScenarioDef } from '../contracts/scenario';
import { indexOfBody, OFF_CHI, vecOf, type SimSnapshot } from '../contracts/sim';
import { type AppServices, type Readable } from '../contracts/ui';
import { poseLookingAt } from '../camera/pose';
import { TOUR_SCENES, type TourScene } from './scenes';
import { type CameraMove, type HoleState, type SceneRef, type TourBranch, type TourSceneId, type TourStop, type TryContext } from './types';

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
  /** Index into the stops of the track shown (the main tour's, or the branch's); -1 when none. */
  readonly index: number;
  /** Indices of the stops of the track that this build can show, in order. */
  readonly order: readonly number[];
  /** True once the visitor did what the stop's "try it" asks. */
  readonly tried: boolean;
  /** The stop the visitor left at, so the tour can be continued; -1 when there is none. */
  readonly resumeAt: number;
  /** True when a scene from before the tour is kept and can be gone back to. */
  readonly canReturn: boolean;
  /** Rev 4: id of the side branch shown, or null for the main tour. 'ended' with a branch is the branch's end card. */
  readonly branch: string | null;
  /** Rev 4: the main stop the branch was entered from, gone back to when it is left; -1 on the main tour. */
  readonly origin: number;
  /** Rev 4: the branch `resumeAt` counts in, or null for the main tour. */
  readonly resumeBranch: string | null;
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
  /** Rev 4: the side branches, offered at the main stops they name. */
  readonly branches?: readonly TourBranch[];
}

export interface Tour {
  readonly state: Readable<TourState>;
  /** The main tour's stops. */
  readonly stops: readonly TourStop[];
  /** Rev 4: every side branch, available or not. */
  readonly branches: readonly TourBranch[];
  /** True when this build has what the main stop needs. */
  available(index: number): boolean;
  /** Rev 4: the stops of the track shown: the branch's while in one, else the main tour's. */
  track(): readonly TourStop[];
  /** Rev 4: true when this build can show at least two of the branch's stops and the main stop it is offered at. */
  branchAvailable(id: string): boolean;
  /** Rev 4: the branches offered at this main stop. */
  branchesAt(index: number): readonly TourBranch[];
  /** Rev 4: the index of the main stop a branch is offered at, or -1 when it is not offered. */
  originOf(id: string): number;
  /** Start the main tour at its first available stop, or at `index`; with `branch`, start that branch instead (at its stop `index`). */
  start(index?: number, branch?: string): Promise<void>;
  /** Rev 4: start again where the visitor left, in the main tour or in a branch. */
  resume(): Promise<void>;
  next(): void;
  back(): void;
  goTo(index: number): void;
  /** Rev 4: from a main stop, go into one of the branches offered there. */
  enterBranch(id: string): void;
  /** Rev 4: leave the branch for the main stop it was entered from. */
  backToMain(): void;
  /** Leave the tour with the scene as it stands. From a branch's end card the tour is then continued at the main stop the branch came from. */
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

  const branches = deps.branches ?? [];
  const state: Signal<TourState> = signal({ phase: 'idle', index: -1, order: [], tried: false, resumeAt: -1, canReturn: false, branch: null, origin: -1, resumeBranch: null });
  /** The stops of the track shown (Rev 4): the main tour's, or a branch's. */
  let trackStops: readonly TourStop[] = stops;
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

  function availableIn(list: readonly TourStop[], index: number): boolean {
    const stop = list[index];
    if (!stop) return false;
    if (stop.needs && !stop.needs.every((id) => app.has(id))) return false;
    if (stop.needsAny && !stop.needsAny.some((id) => app.has(id))) return false;
    const where = sceneOfStop(list, index);
    if (where === 'current') return true;
    if ('scenario' in where.ref) {
      const id = where.ref.scenario;
      const def = deps.scenarios.find((d) => d.id === id);
      if (!def || !def.needs.every((n) => app.has(n))) return false;
    }
    return build(where.ref) !== null;
  }

  const available = (index: number): boolean => availableIn(stops, index);
  const orderOf = (list: readonly TourStop[]): number[] => list.map((_, i) => i).filter((i) => availableIn(list, i));
  const branchById = (id: string | null): TourBranch | null => (id === null ? null : branches.find((b) => b.id === id) ?? null);

  /** The main stop a branch is offered at: the first of its `from` stops this build shows; -1 for none. */
  function originOf(id: string): number {
    const b = branchById(id);
    if (!b) return -1;
    for (const from of b.from) {
      const i = stops.findIndex((s) => s.id === from);
      if (i >= 0 && available(i)) return i;
    }
    return -1;
  }

  const branchAvailable = (id: string): boolean => {
    const b = branchById(id);
    return b !== null && originOf(id) >= 0 && orderOf(b.stops).length >= 2;
  };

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
    const stops = trackStops;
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
    const branch = state.peek().branch;
    set({ phase: 'running', index, tried: false, resumeAt: index, resumeBranch: branch });
    const cameraDone = runCamera(stop.camera ?? [], built, reloaded, gen, () => openPanels(stop));
    watch(stop, warp, gen, cameraDone);
  }

  function stopRunning(): void {
    generation++;
    stopWatch?.();
    stopWatch = null;
  }

  /** Show the main tour, or a branch entered from main stop `origin`, from here on. */
  function useTrack(branch: TourBranch | null, origin: number): number[] {
    trackStops = branch ? branch.stops : stops;
    const order = orderOf(trackStops);
    set({ order, branch: branch ? branch.id : null, origin: branch ? origin : -1 });
    return order;
  }

  /** Back to the main tour at the stop the branch was entered from (or the nearest shown before it). */
  function toMain(): void {
    const origin = state.peek().origin;
    const order = useTrack(null, -1);
    const at = order.includes(origin) ? origin : ([...order].reverse().find((i) => i < origin) ?? order[0]);
    if (at !== undefined) enter(at);
  }

  const api: Tour = {
    state,
    stops,
    branches,
    available,
    track: () => trackStops,
    branchAvailable,
    originOf,
    branchesAt: (index) => (index < 0 ? [] : branches.filter((b) => originOf(b.id) === index && branchAvailable(b.id))),

    start(index, branchId) {
      const branch = branchById(branchId ?? null);
      if (branchId !== undefined && (!branch || !branchAvailable(branch.id))) return Promise.resolve();
      const s0 = state.peek();
      // A branch continued where the visitor left it keeps the main stop it came from.
      const origin = branch ? (s0.resumeBranch === branch.id && s0.origin >= 0 ? s0.origin : originOf(branch.id)) : -1;
      const order = useTrack(branch, origin);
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

    resume() {
      const s = state.peek();
      if (s.resumeAt < 0) return api.start();
      if (s.resumeBranch !== null) return api.start(s.resumeAt, s.resumeBranch);
      return api.start(s.resumeAt);
    },

    enterBranch(id) {
      const s = state.peek();
      if (s.branch !== null || (s.phase !== 'running' && s.phase !== 'ended') || !branchAvailable(id)) return;
      const branch = branchById(id)!;
      // Entered from the stop shown, or from the main tour's end card at the stop it is offered at.
      const origin = s.phase === 'running' ? s.index : originOf(id);
      const order = useTrack(branch, origin);
      if (order.length > 0) enter(order[0]!);
    },

    backToMain() {
      const s = state.peek();
      if (s.branch === null || (s.phase !== 'running' && s.phase !== 'ended')) return;
      toMain();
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
      // Back from a branch's first stop is back to the main stop it was entered from.
      else if (s.branch !== null) toMain();
    },

    goTo(index) {
      if (!state.peek().order.includes(index)) return;
      enter(index);
    },

    leave() {
      stopRunning();
      const s = state.peek();
      if (s.branch !== null && s.phase === 'ended') {
        // The branch is done (the visitor went to play its mission): continue with the main tour.
        trackStops = stops;
        set({ phase: 'idle', index: -1, tried: false, branch: null, resumeAt: s.origin, resumeBranch: null, origin: -1 });
        return;
      }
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
      trackStops = stops;
      set({ phase: 'idle', index: -1, tried: false, canReturn: false, resumeAt: -1, branch: null, origin: -1, resumeBranch: null });
    },

    dispose() {
      stopRunning();
    },
  };
  return api;
}

