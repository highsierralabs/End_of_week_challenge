// The store: everything the interface knows that is not the live world. Which scene was loaded,
// the view and unit preferences, the selection, the time controls, undo history, the last
// session and share links. It is the `StoreServices` half of what panels and tools are handed
// (contracts/ui.ts); the app shell adds the camera, notes and captions.
//
// The one thing to know before changing anything: the store never holds a body. Positions,
// masses and spins live in the worker and are read from the snapshot; the store keeps only
// whole exported scenes (for Reset, undo, saving and sharing). Every scene that goes to the
// worker passes `validateScene` here first, and every load goes through the history's queue so
// that it cannot overtake, or be overtaken by, an undo that is still waiting for its scene.
import { batch, computed, signal, type ReadonlySignal } from '@preact/signals';
import { type GwHistory } from '../contracts/gw';
import { type CameraPose, type GwObserver, type Scene, type ValidatedScene, type ViewSettings, DEFAULT_OBSERVER, DEFAULT_VIEW, emptyScene, validateScene } from '../contracts/scene';
import { type ScenarioDef } from '../contracts/scenario';
import { type ScenarioEntry, type ScenarioSource, eagerScenarioSource } from './scenario-source';
import { type EditCommand, type Limiter, type SimCommand, type SimEvent, type SimSnapshot, OFF_CHI, OFF_MASS, numOf } from '../contracts/sim';
import { type StoreServices, type TimeState, type UnitPrefs, type ViewPatch } from '../contracts/ui';
import { type Dimension } from '../contracts/units';
import { downloadText, readSceneFile, sceneFileName, sceneFileText } from './files';
import { createHistory } from './history';
import { type StorageLike, browserStorage, readSaved, sanitizeSound, sanitizeTier, writeSaved } from './persist';
import { type ShareLink, decodeShare, fragmentOf, makeShareLink, shareDataOf } from './share';
import { clampWarp, createClock, nextWarp } from './time';
import { type WarpAdvice, holeTimeScaleS, rescaleFactor, warpForApproach } from './warp-advice';
import { type HistoryState, type LoadReason, type SceneRead, type SimClientLike, type SoundPrefs, type TierChoice } from './types';
import { type ResolvedUnit, formatNumber, formatValue, mergeUnitPrefs, parseValue, resolveUnit } from './units';

/** What the shell tells the store about the camera, so an exported scene carries where the visitor was looking. */
export interface CameraSource {
  readonly camera: CameraPose | null;
  readonly focus: string | null;
}

export interface StoreOptions {
  /**
   * The scenarios `openScenario` can find: a list in memory, or a source whose definitions load
   * on demand behind a light index (Rev 4, scenario-source.ts).
   */
  readonly scenarios: readonly ScenarioDef[] | ScenarioSource;
  /** Where preferences and the last scene are kept. Undefined means the browser's storage; null means nowhere. */
  readonly storage?: StorageLike | null;
  /** Milliseconds of quiet before a change is written to storage. */
  readonly persistDelayMs?: number;
  /** A clock in milliseconds, for telling a drag from two edits. */
  readonly now?: () => number;
  /** The page's address, for share links and for reading one at boot. */
  readonly href?: () => string;
  /** How a number becomes text. The kit's formatter may be passed so fields and read-outs agree. */
  readonly formatNumber?: (value: number, digits: number) => string;
}

/** The store: the contract's services, plus what the app shell, the time bar and the scene menu need. */
export interface Store extends StoreServices {
  readonly selection: ReadonlySignal<string | null>;
  readonly view: ReadonlySignal<ViewSettings>;
  readonly observer: ReadonlySignal<GwObserver>;
  readonly units: ReadonlySignal<UnitPrefs>;
  readonly time: ReadonlySignal<TimeState>;
  readonly gw: ReadonlySignal<GwHistory | null>;
  /** The scene last loaded: what Reset returns to. An empty scene before the first load. */
  readonly loaded: ReadonlySignal<Scene>;
  /** Id of the scenario the loaded scene came from, or null. */
  readonly scenario: ReadonlySignal<string | null>;
  readonly history: ReadonlySignal<HistoryState>;
  readonly tier: ReadonlySignal<TierChoice>;
  readonly sound: ReadonlySignal<SoundPrefs>;

  setTier(tier: TierChoice): void;
  setSound(patch: Partial<SoundPrefs>): void;
  /** The wave system's main-thread half may hand its history over directly; otherwise `extras.gw` of the snapshot is used. */
  setGw(history: GwHistory | null): void;

  play(): void;
  pause(): void;
  /** One rung up (1) or down (-1) the warp ladder. */
  nudgeWarp(direction: 1 | -1): void;

  /**
   * Rev 6: the warp the store last suggested (after a throw, or after a hole's mass was edited by
   * orders of magnitude), applied or only offered; null when there is nothing to show. Cleared
   * by a load and by any warp the visitor sets.
   */
  readonly warpAdvice: ReadonlySignal<WarpAdvice | null>;
  /** A body was thrown whose closest approach is `waitS` simulation seconds away: suggest a warp that shows it in about 15 s, if the warp now does not. */
  adviseApproach(waitS: number, name: string): WarpAdvice | null;
  /** Take the warp offered. */
  acceptWarpAdvice(): void;
  /** Put back the warp from before the advice that was applied. */
  undoWarpAdvice(): void;
  /** Forget the advice, leaving the warp as it is. */
  dismissWarpAdvice(): void;
  /** True while a guided panel (a mission, the tour) is on screen: advice is then offered, never applied. */
  setWarpOffersOnly(on: boolean): void;
  /**
   * The simulation time to put in this frame's `advance`. Call once per animation frame with
   * the frame's wall time in seconds; a frame longer than a tenth of a second counts as a tenth.
   */
  targetTime(frameDt: number): number;

  /** The unit `format` shows this value in. */
  unitFor(value: number, dimension: Dimension): ResolvedUnit;
  /** What a visitor typed, as a sim-unit value, or null (see `parseValue` in units.ts). */
  parse(text: string, dimension: Dimension, near?: number): number | null;

  /** Every scenario the store can open, as a light index known before any scenario's code has loaded (Rev 4). Sorted by order, then id. */
  readonly scenarioIndex: readonly ScenarioEntry[];
  /** A scenario's full definition, loading its file the first time (Rev 4). Null for an unknown id; rejects when the file cannot be loaded. */
  loadScenario(id: string): Promise<ScenarioDef | null>;
  /** Open a scenario: build it, load it, start time at its warp, clear undo. False when it could not be built. */
  open(scenario: ScenarioDef): boolean;
  /** Load any scene, repaired if need be. The answer says what was repaired, or `usable: false` when nothing was loaded. */
  load(scene: unknown, reason?: LoadReason): ValidatedScene;
  /** Give the loaded scene a new name (it is the name of saved files and shared links). */
  renameScene(name: string): void;
  /** Hear every scene sent to the worker, to place the camera. Returns the function that stops listening. */
  onLoad(fn: (scene: Scene, reason: LoadReason) => void): () => void;
  setCameraSource(source: (() => CameraSource) | null): void;

  /** A link that opens the live scene. Rejects where the browser cannot compress. */
  shareLink(): Promise<ShareLink>;
  /** Load the scene in the page address, if there is one. Null when the address holds no link. Never rejects. */
  loadFromLocation(): Promise<SceneRead | null>;
  /** Offer the live scene as a file to save. Resolves false where there is no page to download from. */
  saveSceneFile(): Promise<boolean>;
  /** Load a scene file the visitor picked. Never rejects. */
  openSceneFile(file: Blob): Promise<SceneRead>;

  /** The scene of the last session as it was read at boot, or null. */
  lastSession(): Scene | null;
  /** Load it. False when there is none. */
  loadLastSession(): boolean;
  /** Write preferences and the live scene to storage now. False when storage refused. Never rejects. */
  saveSession(): Promise<boolean>;
  /** Resolves when undo and redo have nothing in flight. For tests and the smoke test. */
  settled(): Promise<void>;
  dispose(): void;
}

const DEFAULT_PERSIST_DELAY_MS = 500;
/** The time bar is redrawn only when the achieved warp moves by more than this fraction. */
const ACHIEVED_STEP = 0.02;

function isGwHistory(x: unknown): x is GwHistory {
  if (typeof x !== 'object' || x === null) return false;
  const h = x as Record<string, unknown>;
  return typeof h.dt === 'number' && typeof h.t0 === 'number' && typeof h.count === 'number' && h.q2 instanceof Float32Array && Array.isArray(h.origin);
}

/** `base` with the defined fields of `patch` over it. */
function merged<T extends object>(base: T, patch: Partial<T> | undefined): T {
  if (!patch) return base;
  const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
  for (const [key, value] of Object.entries(patch)) if (value !== undefined && key in base) out[key] = value;
  return out as T;
}

export function buildStore(client: SimClientLike, options: StoreOptions): Store {
  const storage = options.storage === undefined ? browserStorage() : options.storage;
  const persistDelay = options.persistDelayMs ?? DEFAULT_PERSIST_DELAY_MS;
  const now = options.now ?? ((): number => performance.now());
  const href = options.href ?? ((): string => (globalThis as { location?: { href?: string } }).location?.href ?? '');
  const number = options.formatNumber ?? formatNumber;
  const saved = readSaved(storage);
  const scenarioSource: ScenarioSource = Array.isArray(options.scenarios) ? eagerScenarioSource(options.scenarios as readonly ScenarioDef[]) : (options.scenarios as ScenarioSource);
  /** Counts loads: a scenario whose file arrives after another scene was loaded does not open (Rev 4). */
  let loads = 0;

  const selection = signal<string | null>(null);
  const view = signal<ViewSettings>(DEFAULT_VIEW);
  const observer = signal<GwObserver>(DEFAULT_OBSERVER);
  const units = signal<UnitPrefs>(saved.units);
  const tier = signal<TierChoice>(saved.tier);
  const sound = signal<SoundPrefs>(saved.sound);
  const loaded = signal<Scene>(emptyScene());
  const scenario = signal<string | null>(null);
  const gw = signal<GwHistory | null>(null);
  const paused = signal(false);
  const warp = signal(saved.warp);
  const reach = signal<{ readonly achieved: number; readonly limiter: Limiter }>({ achieved: 0, limiter: 'none' });
  /** Mass of the hole that gravitational radii refer to; a signal so `format` redraws its readers only when it changes. */
  const rgMass = signal<number | null>(null);
  const historyState = signal<HistoryState>({ undoLabel: null, redoLabel: null, undoCount: 0, redoCount: 0 });

  // --- Rev 6: warp advice ----------------------------------------------------------------------
  const warpAdvice = signal<WarpAdvice | null>(null);
  let adviceCount = 0;
  let offersOnly = false;
  /** Gives advice: applied (with the warp before it kept for Undo) or offered. */
  const advise = (reason: WarpAdvice['reason'], next: number, apply: boolean): WarpAdvice => {
    const previous = warp.peek();
    const advice: WarpAdvice = { id: ++adviceCount, reason, warp: clampWarp(next), previous, applied: apply && !offersOnly };
    batch(() => {
      if (advice.applied) warp.value = advice.warp;
      warpAdvice.value = advice;
    });
    if (advice.applied) persistSoon(false);
    return advice;
  };
  /**
   * The heaviest hole's time scale as last settled (`ref`), and the one being watched for
   * steadiness (`seen`, since `since`). A mass typed in is one jump; a mass dragged on a slider is
   * many small ones, so the warp follows only once the time scale has held for STEADY_MS.
   */
  let scaleRef: { readonly id: string; readonly s: number } | null = null;
  let scaleSeen: { readonly id: string; readonly s: number; readonly name: string; readonly since: number } | null = null;
  const STEADY_MS = 400;
  const watchScale = (snap: SimSnapshot): void => {
    let best = -1;
    for (let i = 0; i < snap.n; i++) {
      if (snap.meta[i]?.kind !== 'blackhole') continue;
      if (best < 0 || numOf(snap, i, OFF_MASS) > numOf(snap, best, OFF_MASS)) best = i;
    }
    if (best < 0) { scaleRef = null; scaleSeen = null; return; }
    const meta = snap.meta[best]!;
    const spin = Math.hypot(numOf(snap, best, OFF_CHI), numOf(snap, best, OFF_CHI + 1), numOf(snap, best, OFF_CHI + 2));
    const s = holeTimeScaleS(numOf(snap, best, OFF_MASS), spin);
    if (s === null) return;
    const t = now();
    const same = scaleSeen !== null && scaleSeen.id === meta.id && Math.abs(scaleSeen.s - s) <= 1e-9 * s;
    if (!same) { scaleSeen = { id: meta.id, s, name: meta.name, since: t }; return; }
    if (t - scaleSeen!.since < STEADY_MS) return;
    if (scaleRef === null || scaleRef.id !== meta.id) { scaleRef = { id: meta.id, s }; return; }
    const factor = rescaleFactor(scaleRef.s, s);
    scaleRef = { id: meta.id, s };
    if (factor !== null) advise({ kind: 'mass', factor, name: meta.name }, warp.peek() * factor, true);
  };

  const time = computed<TimeState>(() => (paused.value
    ? { paused: true, warp: warp.value, achieved: 0, limiter: 'paused' }
    : { paused: false, warp: warp.value, achieved: reach.value.achieved, limiter: reach.value.limiter }));

  const clock = createClock();
  const eventListeners = new Set<(event: SimEvent) => void>();
  const loadListeners = new Set<(scene: Scene, reason: LoadReason) => void>();
  let cameraSource: (() => CameraSource) | null = null;
  let hasScene = false;
  let disposed = false;

  // --- persistence -------------------------------------------------------------------------

  let sessionScene = saved.scene;
  let sessionScenario = saved.scenario;
  let sceneDirty = false;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const write = (): boolean => writeSaved(storage, {
    units: units.peek(), tier: tier.peek(), sound: sound.peek(), warp: warp.peek(), scene: sessionScene, scenario: sessionScenario,
  });

  async function flush(): Promise<boolean> {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    if (sceneDirty && hasScene) {
      sceneDirty = false;
      try {
        const scene = await exportScene();
        sessionScene = scene;
        sessionScenario = scenario.peek();
      } catch {
        // The worker did not answer: keep the scene saved before and still write the preferences.
      }
    }
    return write();
  }

  /** Write after a pause in the changes, so a drag is one write and not hundreds. */
  function persistSoon(sceneToo: boolean): void {
    if (disposed) return;
    if (sceneToo) sceneDirty = true;
    if (!storage) return;
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void flush(); }, persistDelay);
  }

  // --- the world ---------------------------------------------------------------------------

  function referenceMass(snap: SimSnapshot | null, prefs: UnitPrefs): number | null {
    if (!snap) return null;
    let heaviest: number | null = null;
    for (let i = 0; i < snap.n; i++) {
      const meta = snap.meta[i];
      if (!meta || meta.kind !== 'blackhole') continue;
      const mass = numOf(snap, i, OFF_MASS);
      if (meta.id === prefs.rgHole) return mass;
      if (heaviest === null || mass > heaviest) heaviest = mass;
    }
    return heaviest;
  }

  let gwGiven = false;
  let lastRev: number | null = null;
  const stopSnapshots = client.snapshot.subscribe((snap) => {
    if (!snap) return;
    const before = reach.peek();
    const moved = Math.abs(snap.warpAchieved - before.achieved) > ACHIEVED_STEP * Math.max(Math.abs(before.achieved), Number.MIN_VALUE);
    if (snap.limiter !== before.limiter || moved) reach.value = { achieved: Number.isFinite(snap.warpAchieved) ? snap.warpAchieved : 0, limiter: snap.limiter };
    rgMass.value = referenceMass(snap, units.peek());
    watchScale(snap);
    if (!gwGiven) {
      const fromWorker = snap.extras['gw'];
      const next = isGwHistory(fromWorker) ? fromWorker : null;
      if (next !== gw.peek()) gw.value = next;
    }
    if (snap.rev !== lastRev) {
      lastRev = snap.rev;
      const chosen = selection.peek();
      // A body that was swallowed or removed cannot stay selected.
      if (chosen !== null && !snap.meta.some((m) => m.id === chosen)) selection.value = null;
    }
  });

  const stopEvents = client.onEvent((event) => {
    for (const fn of [...eventListeners]) {
      try { fn(event); } catch { /* One listener's error must not silence the others. */ }
    }
  });

  function announce(scene: Scene, reason: LoadReason): void {
    for (const fn of [...loadListeners]) {
      try { fn(scene, reason); } catch { /* As above. */ }
    }
  }

  const history = createHistory({
    exportScene: () => client.exportScene(),
    send: (command) => client.send(command),
    load(stored, reason) {
      // Undo returns the bodies and the time; the view settings and the camera stay as they are.
      const scene: Scene = { ...stored, view: view.peek(), observer: observer.peek() };
      clock.reset(scene.t);
      client.send({ type: 'load', scene });
      announce(scene, reason);
      persistSoon(true);
    },
    now,
    onChange: (state) => { historyState.value = state; },
  });

  function load(input: unknown, reason: LoadReason = 'scene', scenarioId: string | null = null): ValidatedScene {
    const checked = validateScene(input);
    if (!checked.usable || disposed) return checked;
    loads++;
    const scene = checked.scene;
    history.clear(() => {
      batch(() => {
        loaded.value = scene;
        view.value = scene.view;
        observer.value = scene.observer;
        selection.value = null;
        scenario.value = scenarioId;
        // Rev 6: advice belongs to the scene it was given in. Undo and redo (history.load) keep
        // the time scale watched, so undoing a mass edit brings the warp back too.
        warpAdvice.value = null;
      });
      scaleRef = null;
      scaleSeen = null;
      hasScene = true;
      clock.reset(scene.t);
      client.send({ type: 'load', scene });
      announce(scene, reason);
      persistSoon(true);
    });
    return checked;
  }

  function open(def: ScenarioDef): boolean {
    let built: Scene;
    try {
      built = def.build();
    } catch {
      return false;
    }
    if (!load(built, 'scenario', def.id).usable) return false;
    batch(() => {
      warp.value = clampWarp(def.warp);
      paused.value = false;
    });
    return true;
  }

  async function exportScene(): Promise<Scene> {
    // Everything kept here is read at the call, not when the worker answers (Rev 3): a load in
    // between would otherwise put one scene's name, view and camera on another scene's bodies.
    const source = cameraSource?.();
    const name = loaded.peek().name;
    const viewNow = view.peek();
    const observerNow = observer.peek();
    const live = await client.exportScene();
    const ids = new Set(live.bodies.map((b) => b.id));
    const focus = source ? source.focus : live.focus;
    const camera = source ? source.camera : live.camera;
    // The worker knows the bodies and the time and its answer is passed on untouched; the name,
    // the view and the camera are kept here. A focus or a camera on a body that has since been
    // swallowed is dropped, because a scene that points at a missing body is not a valid scene.
    return {
      ...live,
      name,
      view: viewNow,
      observer: observerNow,
      focus: focus !== null && ids.has(focus) ? focus : null,
      camera: camera && (camera.target === null || ids.has(camera.target)) ? camera : null,
    };
  }

  const takeRead = (read: SceneRead, reason: LoadReason): SceneRead => {
    if (read.ok) load(read.scene, reason);
    return read;
  };

  return {
    snapshot: client.snapshot,
    selection,
    view,
    observer,
    units,
    time,
    gw,
    loaded,
    scenario,
    history: historyState,
    tier,
    sound,

    select(id) {
      selection.value = id;
    },
    setView(patch: ViewPatch) {
      const current = view.peek();
      const { overlays, waves, ...top } = patch;
      // Through the validator: a patch is typed, but a panel bug must not put a bad value where every layer reads it.
      const next = validateScene({ ...emptyScene(), view: { ...merged(current, top as Partial<ViewSettings>), overlays: merged(current.overlays, overlays), waves: merged(current.waves, waves) } }).scene.view;
      view.value = next;
      persistSoon(true);
    },
    setObserver(patch) {
      const next = validateScene({ ...emptyScene(), observer: merged(observer.peek(), patch) });
      // An unusable patch (a distance of zero, a NaN) leaves the observer as it was.
      if (next.repairs.length === 0) observer.value = next.scene.observer;
      persistSoon(true);
    },
    setUnits(patch) {
      units.value = mergeUnitPrefs(units.peek(), patch);
      rgMass.value = referenceMass(client.snapshot.peek(), units.peek());
      persistSoon(false);
    },
    setTier(next) {
      tier.value = sanitizeTier(next, tier.peek());
      persistSoon(false);
    },
    setSound(patch) {
      sound.value = sanitizeSound(merged(sound.peek(), patch), sound.peek());
      persistSoon(false);
    },
    setGw(next) {
      gwGiven = next !== null;
      gw.value = next;
    },

    setPaused(next) {
      paused.value = next === true;
    },
    play() {
      paused.value = false;
    },
    pause() {
      paused.value = true;
    },
    setWarp(next) {
      batch(() => {
        warp.value = clampWarp(next);
        warpAdvice.value = null;
      });
      persistSoon(false);
    },
    nudgeWarp(direction) {
      batch(() => {
        warp.value = nextWarp(warp.peek(), direction);
        warpAdvice.value = null;
      });
      persistSoon(false);
    },
    warpAdvice,
    adviseApproach(waitS, name) {
      const s = warpForApproach(waitS, warp.peek());
      if (!s) return null;
      return advise({ kind: 'throw', waitS, name }, s.warp, s.apply);
    },
    acceptWarpAdvice() {
      const a = warpAdvice.peek();
      if (!a || a.applied) return;
      batch(() => {
        warpAdvice.value = { ...a, previous: warp.peek(), applied: true };
        warp.value = a.warp;
      });
      persistSoon(false);
    },
    undoWarpAdvice() {
      const a = warpAdvice.peek();
      if (!a || !a.applied) return;
      batch(() => {
        warp.value = a.previous;
        warpAdvice.value = null;
      });
      persistSoon(false);
    },
    dismissWarpAdvice() {
      warpAdvice.value = null;
    },
    setWarpOffersOnly(on) {
      offersOnly = on;
    },
    stepOnce() {
      paused.value = true;
      clock.requestStep();
    },
    targetTime(frameDt) {
      return clock.target(frameDt, client.snapshot.peek()?.t ?? null, paused.peek(), warp.peek());
    },

    format(value, dimension, digits) {
      // `.value`, not `peek`: a component that shows a formatted number redraws when the unit preference changes.
      return formatValue(value, dimension, units.value, rgMass.value, digits ?? 3, number);
    },
    unitFor(value, dimension) {
      return resolveUnit(value, dimension, units.value, rgMass.value);
    },
    parse(text, dimension, near) {
      return parseValue(text, dimension, units.peek(), rgMass.peek(), near);
    },

    edit(label: string, command: EditCommand) {
      if (disposed) return;
      history.edit(label, command);
      persistSoon(true);
    },
    undo() {
      history.undo();
    },
    redo() {
      history.redo();
    },
    send(command: SimCommand) {
      // A load must not slip past the store's own record of what is loaded.
      if (command.type === 'load') load(command.scene);
      else client.send(command);
    },
    onEvent(fn) {
      eventListeners.add(fn);
      return () => { eventListeners.delete(fn); };
    },

    openScenario(id) {
      // At once when the scenario's file is in; otherwise when it arrives, unless another scene
      // was loaded or another scenario asked for in the meantime (the later wish wins).
      const ready = scenarioSource.loaded(id);
      const ticket = ++loads;
      if (ready) {
        open(ready);
        return;
      }
      scenarioSource.load(id).then(
        (def) => { if (def && ticket === loads && !disposed) open(def); },
        () => undefined,
      );
    },
    scenarioIndex: scenarioSource.index,
    loadScenario: (id) => scenarioSource.load(id),
    open,
    loadScene(scene) {
      load(scene);
    },
    load: (scene, reason) => load(scene, reason),
    exportScene,
    reset() {
      if (hasScene) load(loaded.peek(), 'reset', scenario.peek());
    },
    renameScene(name) {
      const next = validateScene({ ...loaded.peek(), name }).scene;
      loaded.value = next;
      persistSoon(true);
    },
    onLoad(fn) {
      loadListeners.add(fn);
      return () => { loadListeners.delete(fn); };
    },
    setCameraSource(source) {
      cameraSource = source;
    },

    async shareLink() {
      // Rev 9 (visitor QA): the link carries the time bar's warp and pause beside the scene, read
      // when the link is made (the export waits for the worker).
      const time = { warp: warp.peek(), paused: paused.peek() };
      return makeShareLink(await exportScene(), href(), time);
    },
    async loadFromLocation() {
      const data = shareDataOf(fragmentOf(href()));
      if (data === null) return null;
      const read = takeRead(await decodeShare(data), 'link');
      // Rev 9: a link opens at the speed it was shared at (before, at whatever warp this browser
      // last used: real time on a first visit). A link made before Rev 9 carries none.
      if (read.ok && read.time) {
        const time = read.time;
        batch(() => {
          warp.value = clampWarp(time.warp);
          paused.value = time.paused;
          warpAdvice.value = null;
        });
        persistSoon(false);
      }
      return read;
    },
    async saveSceneFile() {
      try {
        const scene = await exportScene();
        return downloadText(sceneFileName(scene), sceneFileText(scene));
      } catch {
        return false;
      }
    },
    async openSceneFile(file) {
      return takeRead(await readSceneFile(file), 'file');
    },

    lastSession: () => saved.scene,
    loadLastSession() {
      if (!saved.scene) return false;
      return load(saved.scene, 'session', saved.scenario).usable;
    },
    saveSession() {
      if (hasScene) sceneDirty = true;
      return flush();
    },
    settled: () => history.settled(),
    dispose() {
      disposed = true;
      if (timer !== null) { clearTimeout(timer); timer = null; }
      stopSnapshots();
      stopEvents();
      eventListeners.clear();
      loadListeners.clear();
    },
  };
}
