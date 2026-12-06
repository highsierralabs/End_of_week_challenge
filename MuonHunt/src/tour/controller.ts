// The tour's player. It runs the real game on level 1 (store actions, scene.flyTo and scene.reveal)
// through the stops of src/tour/steps.ts, and leaves the game exactly as a fresh level 1.
//
// What it never does: save anything. The dig is shown by opening the stone in the scene, the same
// call the real dig ends in, but it does not call `store.actions.submit`, which would write stars
// into the visitor's progress.
import { effect, signal, type ReadonlySignal } from '@preact/signals';
import type { GameStore, SceneApi, SiteId, Sound, Vec3 } from '../contracts';
import type { MuonStore } from '../game/store';
import { alignDrift, frameOf, nearest, poseOf, sample, sane, velocityOf, ZERO, type Frame, type Leg } from './camera';
import {
  finalWant, isLast, nextIndex, patchPoint, plan, prevIndex, stepClock, wantAt, type Action, type Snapshot,
} from './logic';
import {
  STEPS, TOUR_LEVEL, TOUR_MARKER_RADIUS_M, TOUR_PAD, TOUR_ROOM_HEIGHT_M, type TourPose, type TourStep, type Want,
} from './steps';

/** What the tour needs from the app, besides the store. Every part is optional. */
export interface TourEnv {
  scene?: Pick<SceneApi, 'flyTo' | 'reveal'> | null;
  play?: ((sound: Sound) => void) | null;
}

export type ExitReason = 'finished' | 'skipped' | 'aborted';
export type TourPhase = 'idle' | 'starting' | 'running' | 'leaving' | 'closed';

export interface TourOptions {
  store: GameStore;
  env?: TourEnv;
  steps?: readonly TourStep[];
  levelId?: string;
  padId?: string;
  heightM?: number;
  markerRadiusM?: number;
  /** step by hand: no autoplay, no camera animation (reduced motion) */
  manual?: boolean;
  /** is the window narrow and tall? read each time a stop begins */
  compact?: () => boolean;
  /** milliseconds of the fade before the level opens and after (0 for none) */
  fadeMs?: number;
  /** run the frame loop (default). Tests turn it off and call `tick` themselves. */
  loop?: boolean;
  /** the longest the game is given to get level 1 ready before the tour gives up and puts the
   *  visitor back where they were, ms (default 15 000) */
  prepareMs?: number;
  onExit?: (reason: ExitReason) => void;
}

export interface TourController {
  readonly steps: readonly TourStep[];
  readonly manual: boolean;
  readonly index: ReadonlySignal<number>;
  readonly phase: ReadonlySignal<TourPhase>;
  readonly paused: ReadonlySignal<boolean>;
  /** the dark cover over the scene while the level opens */
  readonly curtain: ReadonlySignal<boolean>;
  /** 0..1 through the stop's hold */
  readonly progress: ReadonlySignal<number>;
  /** the stone is open on the hidden room */
  readonly opened: ReadonlySignal<boolean>;
  /** the game has caught up with what the stop wants */
  readonly settled: ReadonlySignal<boolean>;
  start(): Promise<void>;
  next(): void;
  back(): void;
  goTo(index: number): void;
  restart(): void;
  togglePause(): void;
  /** leave now; the game is left as a fresh level 1 */
  skip(): void;
  /** leave from the last stop: the same, but "finished" */
  finish(): void;
  /** advance by `dtS` seconds (the frame loop calls this) */
  tick(dtS: number): void;
  dispose(): void;
  /** the last error caught inside an action, for tests */
  lastError(): string | null;
}

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const MARKER_GLIDE_S = 1.1;
const FIND_AFTER_MS = 1500;
const PREPARE_MS = 15_000;

export function createTour(options: TourOptions): TourController {
  const { store } = options;
  const env = options.env ?? {};
  const steps = options.steps ?? STEPS;
  const levelId = options.levelId ?? TOUR_LEVEL;
  const padId = options.padId ?? TOUR_PAD;
  const heightM = options.heightM ?? TOUR_ROOM_HEIGHT_M;
  const radiusM = options.markerRadiusM ?? TOUR_MARKER_RADIUS_M;
  const manual = options.manual ?? false;
  const fadeMs = options.fadeMs ?? (manual ? 0 : 480);
  const compactNow = options.compact ?? (() => false);
  const extras = store as Partial<MuonStore>;

  const index = signal(0);
  const phase = signal<TourPhase>('idle');
  const paused = signal(false);
  const curtain = signal(false);
  const progress = signal(0);
  const opened = signal(false);
  const settledSignal = signal(true);

  let token = 0;
  let elapsed = 0;
  let fired = new Set<number>();
  let pending = 0;
  let queue: Promise<void> = Promise.resolve();
  let leg: Leg | null = null;
  let legT = 0;
  let lastFrame: Frame = { ...ZERO };
  let lastVelocity: Frame = { ...ZERO };
  let usedFallback = false;
  let stoneOpen = false;
  let marker: { t: number; from: Vec3; to: Vec3; token: number; done: () => void } | null = null;
  let error: string | null = null;
  let silent = false;
  /** where the visitor was when the tour began: a skip takes them back there */
  let origin: { screen: string; levelId: string | null; siteId: string | null } | null = null;
  let rafId = 0;
  let lastNow = 0;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let stopWatch: (() => void) | null = null;
  const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;

  const closing = (): boolean => phase.peek() === 'leaving' || phase.peek() === 'closed';
  const stale = (mine: number): boolean => mine !== token || closing();

  // a sleep ends early when the tour leaves, so whatever awaits it can see the tour is over and stop
  const sleepers = new Set<() => void>();
  const sleep = (ms: number): Promise<void> =>
    ms <= 0
      ? Promise.resolve()
      : new Promise((resolve) => {
        const wake = (): void => {
          clearTimeout(id);
          timers.delete(id);
          sleepers.delete(wake);
          resolve();
        };
        const id = setTimeout(wake, ms);
        timers.add(id);
        sleepers.add(wake);
      });

  const idle = (): Promise<void> => extras.idle?.() ?? Promise.resolve();

  // ---- reading the game ------------------------------------------------------------------------

  function snapshot(): Snapshot {
    const first = store.placements.peek()[0];
    const image = first ? store.exposure.peek()?.images.find((i) => i.detectorId === first.id) : undefined;
    const view = store.view.peek();
    return {
      telescope: first !== undefined,
      days: image?.days ?? 0,
      imageMode: view.imageMode,
      beams: view.showBeams,
      marker: store.claim.peek() !== null,
      open: stoneOpen,
    };
  }

  /** where the strongest line of sight meets the height of the old drawings (or the middle of the
   *  search box at that height, when the counts show no line yet) */
  function patch(): { point: Vec3; real: boolean } {
    const found = patchPoint(store.exposure.peek()?.peaks ?? [], heightM);
    if (found) return { point: found, real: true };
    const box = store.site.peek()?.analysis;
    const mid: Vec3 = box ? [(box.min[0] + box.max[0]) / 2, heightM, (box.min[2] + box.max[2]) / 2] : [0, heightM, 0];
    return { point: mid, real: false };
  }

  /** halfway between the telescope and a point on its line of sight */
  function middleOfBeam(point: Vec3): Vec3 {
    const at = store.placements.peek()[0]?.position ?? store.site.peek()?.pads.find((p) => p.id === padId)?.position ?? [0, 0, 0];
    return [(at[0] + point[0]) / 2, (at[1] + point[1]) / 2, (at[2] + point[2]) / 2];
  }

  function frameFor(pose: Partial<TourPose> & Pick<TourPose, 'distance' | 'azimuthDeg' | 'elevationDeg' | 'target'>): Frame {
    let target = pose.target;
    if (target === 'patch' || target === 'beam') {
      const where = patch();
      usedFallback = usedFallback || !where.real;
      target = target === 'patch' ? where.point : middleOfBeam(where.point);
    }
    return frameOf({ target, distance: pose.distance, azimuthDeg: pose.azimuthDeg, elevationDeg: pose.elevationDeg });
  }

  function resolve(step: TourStep, intro = false): Frame {
    const shot = step.shot;
    const base = { ...shot.pose, ...(compactNow() ? shot.compact : {}), ...(intro ? shot.from : {}) };
    usedFallback = false;
    return frameFor(base);
  }

  // ---- the camera ------------------------------------------------------------------------------

  function fly(frame: Frame): void {
    if (!env.scene) return;
    // no time given: the tour has worked out where the camera is this frame
    void env.scene.flyTo(poseOf(sane(frame)), manual ? 1400 : 0)?.catch?.(() => {});
  }

  function startLeg(step: TourStep): void {
    const to = nearest(lastFrame, resolve(step));
    if (manual) {
      lastFrame = to;
      lastVelocity = { ...ZERO };
      leg = null;
      fly(to);
      return;
    }
    leg = {
      from: lastFrame, v0: lastVelocity, to, v1: velocityOf(alignDrift(step.shot.drift, lastFrame, to)), seconds: step.shot.travelS,
    };
    legT = 0;
  }

  // ---- changing the game -----------------------------------------------------------------------

  function waitUntil(pred: () => boolean, maxMs: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      let off: (() => void) | null = null;
      let timer: ReturnType<typeof setTimeout> | null = null;
      const finish = (): void => {
        if (done) return;
        done = true;
        off?.();
        if (timer) {
          clearTimeout(timer);
          timers.delete(timer);
        }
        resolve();
      };
      // the first run happens before `off` is known, so finish on a microtask
      off = effect(() => {
        if (pred()) queueMicrotask(finish);
      });
      timer = setTimeout(finish, maxMs);
      timers.add(timer);
    });
  }

  const untilNotCounting = (): Promise<void> => waitUntil(() => !store.running.value, 90_000);

  // the chime that follows a dig by a moment; at most one is pending, and closing the stone drops it
  // (else stepping back and into the dig again would play the first dig's chime during the second)
  let findTimer: ReturnType<typeof setTimeout> | null = null;
  function cancelFind(): void {
    if (!findTimer) return;
    clearTimeout(findTimer);
    timers.delete(findTimer);
    findTimer = null;
  }

  function openStone(): void {
    cancelFind();
    stoneOpen = true;
    opened.value = true;
    const secrets = store.level.peek()?.secrets ?? [];
    void env.scene?.reveal([...secrets])?.catch?.(() => {});
    env.play?.('dig');
    const id = setTimeout(() => {
      timers.delete(id);
      if (findTimer === id) findTimer = null;
      if (stoneOpen) env.play?.('find');
    }, FIND_AFTER_MS);
    findTimer = id;
    timers.add(id);
  }

  function closeStone(): void {
    cancelFind();
    stoneOpen = false;
    opened.value = false;
    void env.scene?.reveal(null)?.catch?.(() => {});
  }

  function glideMarker(to: Vec3, mine: number): Promise<void> {
    const from = store.claim.peek()?.center ?? to;
    if (manual || options.loop === false) {
      store.actions.updateClaim({ center: to, radiusM });
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      marker = { t: 0, from: [...from], to, token: mine, done: resolve };
    });
  }

  async function run(action: Action, mine: number): Promise<void> {
    const a = store.actions;
    switch (action.kind) {
      case 'placeTelescope':
        a.addDetector(padId);
        await idle();
        break;
      case 'removeTelescope': {
        for (const p of store.placements.peek()) a.removeDetector(p.id);
        await idle();
        break;
      }
      case 'resetCounts':
        a.resetCounts();
        await idle();
        break;
      case 'expose':
        a.expose(action.days);
        await untilNotCounting();
        await idle();
        break;
      case 'imageMode':
        a.setView({ imageMode: action.mode });
        break;
      case 'beams':
        a.setView({ showBeams: action.on });
        break;
      case 'startMarker': {
        a.startClaim();
        await glideMarker(patch().point, mine);
        break;
      }
      case 'cancelMarker':
        a.cancelClaim();
        break;
      case 'open':
        openStone();
        break;
      case 'close':
        closeStone();
        break;
    }
  }

  async function settle(mine: number, want: Want): Promise<void> {
    // a few rounds, in case an action did not take (a count asked for while another ran)
    for (let round = 0; round < 4; round++) {
      const actions = plan(snapshot(), want);
      if (actions.length === 0) return;
      for (const action of actions) {
        if (stale(mine)) return;
        try {
          await run(action, mine);
        } catch (e) {
          error = e instanceof Error ? e.message : String(e);
          return;
        }
      }
    }
  }

  function enqueue(job: () => Promise<void>): void {
    pending++;
    settledSignal.value = false;
    queue = queue
      .then(job)
      .catch((e: unknown) => {
        error = e instanceof Error ? e.message : String(e);
      })
      .finally(() => {
        pending--;
        settledSignal.value = pending === 0;
      });
  }

  // ---- the stops -------------------------------------------------------------------------------

  function enter(i: number): void {
    const n = steps.length;
    const at = Math.max(0, Math.min(n - 1, i));
    const step = steps[at]!;
    token++;
    const mine = token;
    index.value = at;
    elapsed = 0;
    fired = new Set();
    progress.value = 0;
    // a count in progress belongs to the stop that asked for it
    if (store.running.peek()) store.actions.stop();
    startLeg(step);
    enqueue(() => settle(mine, manual ? finalWant(step) : step.want));
    // a camera aimed at the patch before there were counts is aimed again once there are
    enqueue(async () => {
      if (stale(mine) || !usedFallback || (step.shot.pose.target !== 'patch' && step.shot.pose.target !== 'beam')) return;
      if (!patch().real) return;
      const keep = leg ? sample(leg, legT) : null;
      if (keep) {
        lastFrame = keep.frame;
        lastVelocity = keep.velocity;
      }
      startLeg(step);
    });
  }

  function fireBeats(step: TourStep): void {
    const beats = step.beats ?? [];
    for (let b = 0; b < beats.length; b++) {
      if (fired.has(b) || beats[b]!.atS > elapsed) continue;
      fired.add(b);
      const mine = token;
      const want = wantAt(step, elapsed);
      enqueue(() => settle(mine, want));
    }
  }

  function tick(dtS: number): void {
    const ph = phase.peek();
    if (ph !== 'running' && ph !== 'starting') return;
    const dt = Math.min(0.1, Math.max(0, dtS));
    if (leg) {
      legT += dt;
      const s = sample(leg, legT);
      lastFrame = s.frame;
      lastVelocity = s.velocity;
      fly(s.frame);
    }
    if (marker) {
      const m = marker;
      if (m.token !== token || closing()) {
        marker = null;
        m.done();
      } else {
        m.t += dt;
        const k = easeInOut(Math.min(1, m.t / MARKER_GLIDE_S));
        const center: Vec3 = [
          m.from[0] + (m.to[0] - m.from[0]) * k, m.from[1] + (m.to[1] - m.from[1]) * k, m.from[2] + (m.to[2] - m.from[2]) * k,
        ];
        store.actions.updateClaim({ center, radiusM });
        if (m.t >= MARKER_GLIDE_S) {
          marker = null;
          m.done();
        }
      }
    }
    if (ph !== 'running') return;
    const i = index.peek();
    const step = steps[i]!;
    const clock = stepClock({ elapsedS: elapsed, paused: paused.peek() || manual, settled: pending === 0 }, dt, step, i, steps.length);
    elapsed = clock.timeline.elapsedS;
    progress.value = clock.progress;
    if (!paused.peek() && !manual) fireBeats(step);
    if (clock.advance) enter(nextIndex(i, steps.length));
  }

  // ---- starting and leaving --------------------------------------------------------------------

  function startLoop(): void {
    if (options.loop === false || !raf || rafId) return;
    const frame = (now: number): void => {
      rafId = 0;
      if (closing()) return;
      const dt = lastNow ? (now - lastNow) / 1000 : 0;
      lastNow = now;
      tick(dt);
      rafId = raf(frame);
    };
    rafId = raf(frame);
  }

  /** Put the visitor back where the tour found them. False when there is nothing to go back to (they
   *  came from level 1 itself), and then the tour leaves a fresh level 1. */
  function returnHome(): boolean {
    const from = origin;
    if (!from) return false;
    if (from.screen === 'title') store.actions.openTitle();
    else if (from.screen === 'campaign') store.actions.openCampaign();
    else if (from.screen === 'lab' && from.siteId) store.actions.openLab(from.siteId as SiteId);
    else if (from.screen === 'level' && from.levelId && from.levelId !== levelId) store.actions.startLevel(from.levelId);
    else return false;
    return true;
  }

  function leave(reason: ExitReason): void {
    if (closing()) return;
    phase.value = 'leaving';
    token++;
    stopWatch?.();
    stopWatch = null;
    if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
    rafId = 0;
    for (const wake of [...sleepers]) wake();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    if (marker) {
      marker.done();
      marker = null;
    }
    leg = null;
    if (store.running.peek()) store.actions.stop();
    if (stoneOpen || opened.peek()) closeStone();
    if (reason !== 'aborted') {
      // Skipped: back to the title, the list or the level the visitor came from. Finished ("Play level
      // 1"), or nowhere to go back to: a fresh level 1, with nothing placed, counted, marked or
      // opened and nothing saved.
      const returned = reason === 'skipped' && returnHome();
      if (!returned) store.actions.startLevel(levelId);
      const home = store.site.peek()?.view;
      if (!returned && home && env.scene) {
        void env.scene.flyTo(
          { target: home.target, distance: home.distance, azimuthDeg: home.azimuthDeg, elevationDeg: home.elevationDeg },
          reason === 'finished' ? 700 : 1500,
        )?.catch?.(() => {});
      }
    }
    curtain.value = false;
    phase.value = 'closed';
    paused.value = false;
    if (!silent) options.onExit?.(reason);
  }

  /** Wait for the game to settle, but not forever: a request to the engine that never answers must
   *  not strand the visitor behind "Preparing the tour". False when the time ran out. */
  async function settleOrGiveUp(): Promise<boolean> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const gaveUp = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), options.prepareMs ?? PREPARE_MS);
      timers.add(timer);
    });
    try {
      return await Promise.race([idle().then(() => true as const, () => true as const), gaveUp]);
    } finally {
      if (timer) {
        clearTimeout(timer);
        timers.delete(timer);
      }
    }
  }

  async function start(): Promise<void> {
    if (phase.peek() !== 'idle') return;
    phase.value = 'starting';
    origin = { screen: store.screen.peek(), levelId: store.level.peek()?.id ?? null, siteId: store.site.peek()?.id ?? null };
    if (!store.levels.some((l) => l.id === levelId) || steps.length === 0) {
      leave('aborted');
      return;
    }
    // From the first moment the tour watches the game. Until it opens level 1 itself, the screen
    // must stay where the visitor was (Back during the fade is the visitor leaving, and the tour
    // must not open level 1 over that); once it has opened level 1, the screen must stay on it.
    // The tour's own change (the one `startLevel` makes) is told from the visitor's by `ours`.
    let ours = false;
    const from = origin;
    stopWatch = effect(() => {
      const screen = store.screen.value;
      const id = store.level.value?.id ?? null;
      if (phase.peek() !== 'starting' && phase.peek() !== 'running') return;
      const where = ours ? screen === 'level' && id === levelId : screen === from.screen && id === from.levelId;
      if (!where) queueMicrotask(() => leave('aborted'));
    });
    startLoop();
    curtain.value = fadeMs > 0;
    await sleep(fadeMs);
    if (closing()) return;
    ours = true;
    store.actions.startLevel(levelId);
    if (!(await settleOrGiveUp())) {
      // the engine did not answer in time: back to where the visitor was, with a note for tests
      error = 'The game was not ready in time.';
      leave('skipped');
      return;
    }
    if (closing()) return;
    lastFrame = nearest(lastFrame, resolve(steps[0]!, true));
    lastVelocity = { ...ZERO };
    fly(lastFrame);
    await sleep(Math.round(fadeMs * 1.5));
    if (closing()) return;
    // still on level 1? (the watch would have left already; this is the check before the tour runs)
    if (store.screen.peek() !== 'level' || store.level.peek()?.id !== levelId) {
      leave('aborted');
      return;
    }
    phase.value = 'running';
    curtain.value = false;
    enter(0);
  }

  return {
    steps,
    manual,
    index,
    phase,
    paused,
    curtain,
    progress,
    opened,
    settled: settledSignal,
    start,
    next() {
      if (phase.peek() !== 'running') return;
      if (isLast(index.peek(), steps.length)) leave('finished');
      else enter(nextIndex(index.peek(), steps.length));
    },
    back() {
      if (phase.peek() !== 'running') return;
      enter(prevIndex(index.peek()));
    },
    goTo(i) {
      if (phase.peek() === 'running') enter(i);
    },
    restart() {
      if (phase.peek() === 'running') enter(0);
    },
    togglePause() {
      if (manual) return;
      paused.value = !paused.peek();
    },
    skip() {
      leave('skipped');
    },
    finish() {
      leave('finished');
    },
    tick,
    dispose() {
      silent = true;
      leave('skipped');
    },
    lastError: () => error,
  };
}
