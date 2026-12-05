// The missions on the main thread (plan T30): which mission is chosen, its levers, the attempt in
// play and the marks kept between visits. It loads a mission's scene through the app's services,
// feeds every snapshot to the attempt's engine, and refuses scene edits made by hand while a
// mission is played.
//
// The one thing to know before changing anything: the controller outlives its panel. It is made
// once per app (`controllerFor`) and listens from then on, so closing the panel does not stop an
// attempt. Two things it reads are not in the contract: the store's `history` (to see an edit
// by hand and undo it) and `onLoad` (Rev 2: to see that another scene was opened, by its load and
// not its name; `loaded` and the name stand in where `onLoad` is missing). Each is read only if
// present, and without them a mission still plays; it just cannot refuse an edit. Asking for them
// in the contract is in the plan's report.
//
// Rev 4 (third review): an attempt starts only from its own load's answer. The worker answers a
// load with a snapshot at exactly the scene's start time, and its revision (`SimSnapshot.rev`) is
// higher than that of every snapshot it computed before, because a load replaces every body's
// meta and the core counts a revision for that. Snapshots of the previous scene still on their way
// (at most the one advance in flight when the load was sent) are therefore told apart by time or
// by revision, and are never shown to a goal. The start is also held back for one snapshot, so a
// later load answer (a newer revision at the start time) replaces it before anything is judged.
import { signal, type ReadonlySignal } from '@preact/signals';
import { type Scene } from '../contracts/scene';
import { type SimSnapshot } from '../contracts/sim';
import { type AppServices, type Readable } from '../contracts/ui';
import { browserStorage, type StorageLike } from '../state/persist';
import { available, leversFor, startRun, type MissionRun, type RunStatus } from './engine';
import { DAILY_ID, dailyFor, localDateKey, readBests, withScore, writeBests, type Daily, type DailyBests } from './daily';
import { MISSIONS } from './list';
import { NO_PROGRESS, readProgress, withWin, writeProgress, type Progress } from './progress';
import { type LeverValue, type Levers, type MissionDef } from './types';

export type MissionView = 'list' | 'brief' | 'play' | 'result';

/** What a refused edit is told. */
export const EDIT_REFUSED = 'Missions are played with their own controls, so that change to the scene was undone. Leave the mission to build freely.';

export interface MissionController {
  /** The missions this build can offer, in list order. */
  readonly missions: readonly MissionDef[];
  readonly view: ReadonlySignal<MissionView>;
  readonly mission: ReadonlySignal<MissionDef | null>;
  readonly levers: ReadonlySignal<Levers>;
  readonly status: ReadonlySignal<RunStatus | null>;
  /** How many hints of the chosen mission are showing. */
  readonly hints: ReadonlySignal<number>;
  readonly progress: ReadonlySignal<Progress>;
  /** A line for the visitor about something the controller did: an edit undone, an attempt restarted. */
  readonly notice: ReadonlySignal<string | null>;
  /** Rev 4: today's challenge (null when this build lacks what it needs), and the best scores by day. */
  readonly daily: ReadonlySignal<Daily | null>;
  readonly dailyBests: ReadonlySignal<DailyBests>;
  choose(id: string): void;
  setLever(id: string, value: LeverValue): void;
  launch(): void;
  /** Back to the set-up of the chosen mission, ending any attempt. */
  setUp(): void;
  /** Back to the list, ending any attempt. */
  leave(): void;
  hint(): void;
  /** The next mission in the list after the chosen one, or null. */
  next(): MissionDef | null;
  dispose(): void;
}

/** The parts of the store that are not in the contract, read only when present. */
interface StoreExtras {
  readonly history?: Readable<{ readonly undoCount: number }>;
  readonly loaded?: Readable<Scene>;
  /** Every load with its reason (the store's `onLoad`): 'reset', 'undo', 'file', 'scenario', ... */
  onLoad?(fn: (scene: Scene, reason: string) => void): () => void;
}

const isReadable = (x: unknown): x is Readable<unknown> => typeof x === 'object' && x !== null && 'peek' in x && 'subscribe' in x && typeof (x as Readable<unknown>).subscribe === 'function';

const sameIds = (s: SimSnapshot, ids: readonly string[]): boolean => s.meta.length === ids.length && ids.every((id, i) => s.meta[i]?.id === id);

export interface ControllerOptions {
  /** Today's date key (`localDateKey`); the page's local date unless a test gives one. */
  readonly today?: () => string;
}

export function createController(app: AppServices, missions: readonly MissionDef[] = MISSIONS, storage: StorageLike | null = browserStorage(), options: ControllerOptions = {}): MissionController {
  const list = available(missions, (f) => app.has(f));
  const today = options.today ?? ((): string => localDateKey(new Date()));
  const dailyNow = (): Daily | null => {
    const d = dailyFor(today());
    return d.mission.needs.every((n) => app.has(n)) ? d : null;
  };
  const daily = signal<Daily | null>(dailyNow());
  const dailyBests = signal<DailyBests>(readBests(storage));
  const known = missions.map((m) => m.id);
  const view = signal<MissionView>('list');
  const mission = signal<MissionDef | null>(null);
  const levers = signal<Levers>({});
  const status = signal<RunStatus | null>(null);
  const hints = signal(0);
  const progress = signal<Progress>(storage ? readProgress(storage, known) : NO_PROGRESS);
  const notice = signal<string | null>(null);

  let run: MissionRun | null = null;
  let scene: Scene | null = null;
  let startIds: readonly string[] = [];
  let started = false;
  let lastT = 0;
  /** Rev 4: the newest revision the page had seen when the attempt was launched; its load's answer is newer. */
  let revAtLaunch = -Infinity;
  /** Rev 4: the attempt's start, held back until the next snapshot shows no newer load answer. */
  let pending: SimSnapshot | null = null;
  /** Rev 4: the revision of the start: a snapshot older than it belongs to an earlier scene. */
  let startRev = -Infinity;
  /** Loads the controller asked for itself (an undo of an edit by hand) whose snapshots are not a reset. */
  let ownLoads = 0;

  const extras = app as unknown as StoreExtras;
  const history = isReadable(extras.history) ? extras.history : null;
  const loaded = isReadable(extras.loaded) ? extras.loaded : null;
  const onLoad = typeof extras.onLoad === 'function' ? extras.onLoad.bind(app) : null;
  /**
   * Loads of the attempt's own still to be announced (Rev 2): its launch, and the undos it asks
   * for. With the store's `onLoad` an attempt is bound to its own load: every other load but the
   * time bar's reset of the same scene ends it, whatever the scene is called.
   */
  let ownAnnounced = 0;

  const stop = (): void => {
    run = null;
    scene = null;
    started = false;
    pending = null;
  };

  const finish = (s: RunStatus, m: MissionDef): void => {
    if (s.state === 'won' && m.id === DAILY_ID) {
      // The daily challenge keeps a best score for its day, not a mark.
      const d = daily.peek();
      if (d && s.score !== null) {
        dailyBests.value = withScore(dailyBests.peek(), d.key, s.score);
        writeBests(storage, dailyBests.peek());
      }
      app.caption(`Daily challenge complete: ${m.title}.`);
    } else if (s.state === 'won') {
      const bonus = s.bonus.length > 0 && s.bonus.every((b) => b.met);
      progress.value = withWin(progress.peek(), m.id, bonus);
      writeProgress(storage, progress.peek());
      app.caption(`Mission complete: ${m.title}.`);
    } else {
      app.caption(`Mission not complete: ${s.reason ?? m.title}`);
    }
    stop();
    view.value = 'result';
  };

  /** The answer to this attempt's load, or a later one: its bodies, exactly its start time, a revision newer than any seen at launch. */
  const isLoadAnswer = (s: SimSnapshot, sc: Scene): boolean => sameIds(s, startIds) && Math.abs(s.t - sc.t) <= 1e-12 * Math.max(1, Math.abs(sc.t)) && s.rev > revAtLaunch;

  const judge = (s: SimSnapshot, m: MissionDef): boolean => {
    lastT = s.t;
    const next = run!.update({ snapshot: s, events: s.events, format: app.format });
    status.value = next;
    if (next.state !== 'running') {
      finish(next, m);
      return true;
    }
    return false;
  };

  const onSnapshot = (s: SimSnapshot | null): void => {
    const m = mission.peek();
    if (!run || !s || !m || !scene || view.peek() !== 'play') return;
    if (!started) {
      // Rev 4: snapshots of the scene before the mission's may still be on their way, and one of
      // them can even have the mission's bodies. Only the load's own answer starts the attempt,
      // and it is held until the next snapshot shows that no newer load answer follows.
      if (pending === null) {
        if (isLoadAnswer(s, scene)) pending = s;
        return;
      }
      if (isLoadAnswer(s, scene) && s.rev > pending.rev) {
        pending = s;
        return;
      }
      if (s.rev < pending.rev) return;
      const first = pending;
      pending = null;
      started = true;
      startRev = first.rev;
      if (judge(first, m)) return;
    }
    // A snapshot computed before this attempt's load (Rev 4).
    if (s.rev < startRev) return;
    if (s.t < lastT) {
      if (ownLoads > 0) ownLoads--;
      else if (sameIds(s, startIds) && s.t <= scene.t) {
        // The time bar's reset: the same start again, so the same attempt starts again.
        run = startRun(m, levers.peek());
        notice.value = 'The scene was reset, so the attempt started again.';
      } else {
        status.value = run.abandon('Another scene was opened, so the attempt stopped.');
        finish(status.peek()!, m);
        return;
      }
    }
    judge(s, m);
  };

  const unsubs: (() => void)[] = [app.snapshot.subscribe(onSnapshot)];
  if (history) {
    unsubs.push(history.subscribe((h) => {
      if (!run || view.peek() !== 'play' || !(h.undoCount > 0)) return;
      ownLoads++;
      ownAnnounced++;
      app.undo();
      notice.value = EDIT_REFUSED;
      app.caption(EDIT_REFUSED);
    }));
  }
  const abandonForeign = (): void => {
    const m = mission.peek();
    if (!run || !scene || !m || view.peek() !== 'play') return;
    status.value = run.abandon('Another scene was opened, so the attempt stopped.');
    finish(status.peek()!, m);
  };
  if (onLoad) {
    unsubs.push(onLoad((_sc, reason) => {
      if (!run || view.peek() !== 'play') return;
      if (ownAnnounced > 0) {
        ownAnnounced--;
        return;
      }
      // The time bar's reset reloads the attempt's own scene: the snapshots restart the attempt.
      if (reason === 'reset') return;
      abandonForeign();
    }));
  } else if (loaded) {
    // Without `onLoad` the scene's name is all there is to go by.
    unsubs.push(loaded.subscribe((sc) => {
      const m = mission.peek();
      if (!run || !scene || !m || view.peek() !== 'play' || sc.name === scene.name) return;
      status.value = run.abandon('Another scene was opened, so the attempt stopped.');
      finish(status.peek()!, m);
    }));
  }

  return {
    missions: list,
    view,
    mission,
    levers,
    status,
    hints,
    progress,
    notice,
    daily,
    dailyBests,
    choose(id) {
      const m = id === DAILY_ID ? daily.peek()?.mission : list.find((x) => x.id === id);
      if (!m) return;
      stop();
      mission.value = m;
      levers.value = leversFor(m);
      hints.value = 0;
      status.value = null;
      notice.value = null;
      view.value = 'brief';
    },
    setLever(id, value) {
      const m = mission.peek();
      if (!m || view.peek() === 'play') return;
      levers.value = leversFor(m, { ...levers.peek(), [id]: value });
    },
    launch() {
      const m = mission.peek();
      if (!m) return;
      const l = leversFor(m, levers.peek());
      let built: Scene;
      try {
        built = m.build(l);
      } catch (e) {
        notice.value = `This set-up could not be built: ${e instanceof Error ? e.message : String(e)}`;
        return;
      }
      scene = built;
      startIds = built.bodies.map((b) => b.id);
      started = false;
      pending = null;
      startRev = -Infinity;
      revAtLaunch = app.snapshot.peek()?.rev ?? -Infinity;
      ownLoads = 0;
      lastT = built.t;
      run = startRun(m, l);
      status.value = run.status;
      notice.value = null;
      view.value = 'play';
      ownAnnounced = onLoad ? 1 : 0;
      app.loadScene(built);
      app.setWarp(m.warp(l));
      app.setPaused(false);
    },
    setUp() {
      stop();
      status.value = null;
      notice.value = null;
      view.value = mission.peek() ? 'brief' : 'list';
    },
    leave() {
      stop();
      // The list may be shown on a new day: draw the day's challenge again.
      const d = dailyNow();
      if (d?.key !== daily.peek()?.key) daily.value = d;
      mission.value = null;
      status.value = null;
      notice.value = null;
      view.value = 'list';
    },
    hint() {
      const m = mission.peek();
      if (m) hints.value = Math.min(m.hints.length, hints.peek() + 1);
    },
    next() {
      const m = mission.peek();
      const i = m ? list.indexOf(m) : -1;
      return i >= 0 && i + 1 < list.length ? list[i + 1]! : null;
    },
    dispose() {
      stop();
      for (const u of unsubs.splice(0)) u();
    },
  };
}

const made = new WeakMap<AppServices, MissionController>();

/** The one controller of this app, made on first use. */
export function controllerFor(app: AppServices): MissionController {
  let c = made.get(app);
  if (!c) {
    c = createController(app);
    made.set(app, c);
  }
  return c;
}
