// The game's state and rules: the GameStore contract (src/contracts/store.ts).
//
// Engine calls go through one queue, so fast clicks cannot interleave. Every level or lab session
// has an epoch; work queued or finishing for an older epoch is dropped.
import { batch, effect, signal, type ReadonlySignal, type Signal } from '@preact/signals';
import type {
  Body, Claim, ClaimDraft, DetectorSize, Engine, ExposureState, GameActions, GameStore, HypothesisResult,
  LabState, LevelDef, LevelResult, Placement, Progress, ReconResult, Screen, SiteDef, SiteId,
  StoreDeps, Vec3, ViewOptions,
} from '../contracts';
import {
  buildChallenge, challengeHashOf, challengeLevel, decodeChallenge, encodeChallenge, isChallengeLevel,
  judgeChallenge,
} from '../challenge';
import { judge, judgeLab, midpoint } from './judge';
import { labLevel, LAB_MAX_SECRETS, sanitizeSecrets, surpriseRoom } from './lab';
import {
  claimRadiusRange, clamp, clampToAnalysis, labToleranceM, MAX_RUN_DAYS, positionBounds, SIZE_ORDER,
} from './limits';
import { loadSave, mergeSaves, readSave, SAVE_KEY, writeSave, type SaveData } from './save';
import {
  clearRun, createCoalescer, MAX_RESUME_DAYS, MAX_RESUME_SPENT, pickedUpText, readRun, runKey, SAVE_DELAY_MS,
  writeRun, type Coalescer, type RunRecord, type SessionLike, type Timers,
} from './resume';
import { createTimeline, keepsDay, placementKey, type Timeline } from './timeline';
import { decodeShare, encodeShare, shareIdOf } from './share';

export interface Toast { id: number; kind: 'info' | 'error'; text: string }

/** The contract's store, plus what the app and the UI need that the contract does not name.
 *  `exposure.detectorDays` is the detector-days SPENT in this attempt: it keeps the days of
 *  removed or moved telescopes and of cleared counts. */
export interface MuonStore extends GameStore {
  /** a short message for the visitor (an engine error, "place a telescope first") */
  toast: ReadonlySignal<Toast | null>;
  dismissToast(): void;
  /** restore a lab from a `#lab=...` hash; false, changing nothing, when it is not a valid link */
  openShareLink(hash: string): boolean;
  /** play a `#challenge=...` link as a level; false, changing nothing, when it is not a valid link.
   *  A challenge never writes stars or the daily's progress. */
  openChallenge(hash: string): boolean;
  /** the link to a challenge made of what the lab holds, with this title; '' when there is nothing to hide */
  challengeLink(title: string): string;
  /** the radiographs as they looked after earlier days of counting: the time machine's memory */
  timeline: Timeline;
  /** the plate width the next telescope will have, as the visitor chose it in the tray (null: the level's
   *  default). Kept here, not in the tray, so it survives the tray being closed and a reload (resume). */
  newSize: Signal<DetectorSize | null>;
  /** the date of today's daily hunt, YYYY-MM-DD */
  today(): string;
  /** While the guided tour has the screen, nothing it does is written to the resume slot: its telescopes and
   *  counts are the tour's, not the visitor's, and must not come back with a Forward or a reload. */
  holdSaves(on: boolean): void;
  /** resolves when every queued engine call has finished (tests, smoke checks) */
  idle(): Promise<void>;
  /** Run `open` (a call of `startLevel`, `startDaily`, `openLab`, `openShareLink` or `openChallenge`) as
   *  the answer to an ADDRESS: a reload, a restored tab, Back or Forward. A run saved in this tab for
   *  the same screen is then picked up where it was left (src/game/resume.ts). Every other way in (a
   *  click on a level, the tour, Try again, Next) starts fresh, as it always did. */
  fromAddress<T>(open: () => T): T;
}

/** What `createStore` takes beyond the contract's `StoreDeps`. */
export interface StoreOptions extends StoreDeps {
  /** `sessionStorage` or a stand-in, for resuming a run after a reload; every call may throw.
   *  Left out or null, nothing is saved or resumed. */
  session?: SessionLike | null;
  /** timers for the coalesced save (tests); setTimeout by default */
  timers?: Timers;
}

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

/** FNV-1a (32 bit): a level's seed comes from its id (the lab's from "lab:" and the site id), so
 *  it plays the same way twice. Levels are tuned against this rule. */
export function seedFrom(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** About how long a run of `days` takes on screen, ms. */
export function durationFor(days: number): number {
  return days >= 90 ? days * 100 : Math.round(400 + 560 * Math.sqrt(days));
}

const copyPlacement = (p: Placement): Placement => ({ ...p, position: [...p.position] });
/** a telescope as the engine and the screen hold it: only the fields of a `Placement` */
const bare = (p: Placement): Placement => ({
  id: p.id, padId: p.padId, position: [...p.position], azimuthDeg: p.azimuthDeg, tiltDeg: p.tiltDeg, size: p.size,
});
const isPoint = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(n));

/** said when a saved run could not be rebuilt and the level starts again */
export const RESUME_FAILED_TEXT = 'Your earlier counts could not be rebuilt, so this hunt starts again.';

/** Which engine the answers are about: the app's resilient engine counts its replacements (a worker that
 *  died, taken over by the same-thread engine, which begins every telescope at its own day 0). An engine
 *  that does not say is one engine for ever. */
const generationOf = (engine: Engine): number => (engine as Partial<{ generation: number }>).generation ?? 0;

export function createStore(deps: StoreOptions): MuonStore {
  const { engine, levels, sites, daily, storage, today } = deps;
  const session = deps.session ?? null;
  // the game's own keys come first if a stored save is ever too long to read whole (see save.ts)
  const known = levels.map((l) => l.id);
  const save = loadSave(storage, known);

  const screen = signal<Screen>('title');
  const level = signal<LevelDef | null>(null);
  const site = signal<SiteDef | null>(null);
  const placements = signal<Placement[]>([]);
  const selected = signal<string | null>(null);
  const exposure = signal<ExposureState | null>(null);
  const running = signal(false);
  const busy = signal(false);
  const recon = signal<ReconResult | null>(null);
  const view = signal<ViewOptions>({
    imageMode: 'sigma', imageDetector: null, showRecon: false, reconThreshold: 0.35,
    reconSlice: null, showBeams: true, barometer: true, muted: save.muted,
  });
  const claim = signal<ClaimDraft | null>(null);
  const hypothesis = signal<HypothesisResult | null>(null);
  const result = signal<LevelResult | null>(null);
  const revealed = signal<Body[] | null>(null);
  const hintsShown = signal(0);
  const progress = signal<Progress>({ stars: { ...save.stars } });
  const lab = signal<LabState>({ secrets: [], revealed: true, weather: false });
  const toast = signal<Toast | null>(null);
  const newSize = signal<DetectorSize | null>(null);
  const timeline = createTimeline();

  let disposed = false;
  let epoch = 0;
  let chain: Promise<void> = Promise.resolve();
  let jobSeq = 0;
  let toastSeq = 0;
  const waiting = new Set<number>();
  let labSite: SiteId | null = null;
  // the telescopes the engine has acknowledged: what it is counting with, whatever the screen shows
  let acknowledged: Placement[] = [];
  // bumped by every change to the draft claim, so an answer about an older draft is dropped
  let claimVersion = 0;

  // the state of one attempt
  let spent = 0;
  let engineDay = 0;
  let dataVersion = 0;
  let finished = false;
  let submitting = false;
  let run: { cancelled: boolean } | null = null;
  const queued = { placements: false, configure: false, hypothesis: false, recon: false };
  // Resuming (src/game/resume.ts). The day of the run on which each telescope the engine holds began
  // counting, by `placementKey`: a telescope put down on day 3 draws its muons from day 3 on, and has
  // to be put down on day 3 again to be rebuilt the same.
  let startedAt = new Map<string, number>();
  // a saved run is being rebuilt: nothing is written until it is done, so a half-built state cannot
  // replace the record it is built from
  let restoring = false;
  // The engine generation the store last saw (see `engineReplaced`).
  let seenGeneration = generationOf(engine);
  // "Clear the counts" commands the engine has not yet answered: the record already says cleared, so a reload
  // in that moment cannot bring the counts back
  let resetsPending = 0;
  // the day of the run at the last barometer change: the time machine shows no day up to it (see resume.ts, `tlFrom`)
  let barometerFrom = 0;
  // the guided tour has the screen: nothing is saved for it
  let held = false;
  // which shared lab is on screen (`shareIdOf` its link), or null: the lab of the page, or no lab
  let labShare: string | null = null;
  // true only inside `fromAddress`: the start in progress answers an address, and may resume
  let answering = false;

  const say = (kind: Toast['kind'], text: string): void => {
    toast.value = { id: ++toastSeq, kind, text };
  };

  /** Run `job` after everything queued before it. `wait` marks the store busy meanwhile. */
  function enqueue(job: (alive: () => boolean) => Promise<void>, wait = false): void {
    const mine = epoch;
    const id = ++jobSeq;
    const alive = (): boolean => !disposed && mine === epoch;
    if (wait) {
      waiting.add(id);
      busy.value = true;
    }
    chain = chain
      .then(async () => {
        if (alive()) await job(alive);
      })
      .catch((error: unknown) => {
        if (alive()) say('error', `Something went wrong while counting: ${error instanceof Error ? error.message : String(error)}`);
      })
      .finally(() => {
        waiting.delete(id);
        busy.value = waiting.size > 0;
      });
  }

  function stopRun(): void {
    if (!run) return;
    run.cancelled = true;
    engine.stop();
  }

  function newEpoch(): void {
    stopRun();
    epoch++;
    run = null;
    waiting.clear();
    queued.placements = queued.configure = queued.hypothesis = queued.recon = false;
    spent = 0;
    engineDay = 0;
    startedAt = new Map();
    restoring = false;
    resetsPending = 0;
    barometerFrom = 0;
    dataVersion++;
    claimVersion++;
    timeline.clear();
    finished = false;
    submitting = false;
    batch(() => {
      busy.value = false;
      running.value = false;
      toast.value = null;
    });
  }

  function setExposure(state: ExposureState): void {
    engineDay = state.day;
    exposure.value = { ...state, detectorDays: spent };
  }

  const hasData = (): boolean => (exposure.peek()?.muons ?? 0) > 0;
  const snapshot = (): Placement[] => placements.peek().map(copyPlacement);

  /** what the lab shows opened up: its hidden things when the visitor asked to see them, and
   *  never an empty list (an empty list reads as "a dig is over", and locks the marker) */
  function labShown(): Body[] | null {
    const { revealed: on, secrets } = lab.peek();
    return on && secrets.length > 0 ? secrets : null;
  }

  function secretsNow(): Body[] {
    return screen.peek() === 'lab' ? lab.peek().secrets : (level.peek()?.secrets ?? []);
  }

  /**
   * Has the engine been REPLACED since the store last looked (a dead worker taken over by the same-thread
   * engine)? The replacement begins every telescope it holds at its own day 0, whatever the old one had
   * reached, so what the store keeps in the old engine's days is wrong from that moment: the day each
   * telescope began counting (all back to 0), the day the engine is on, and the pictures of the days before.
   * The detector-days SPENT are carried forward whole: what was counted and paid for stays paid for, and the
   * new engine's days are charged on top, from zero. A day that goes down is no longer how this is told.
   * Returns true when it was replaced (and the counts the screen shows are from the old one).
   */
  function engineReplaced(): boolean {
    const now = generationOf(engine);
    if (now === seenGeneration) return false;
    seenGeneration = now;
    startedAt = new Map(acknowledged.map((p) => [placementKey(p), 0]));
    engineDay = 0;
    barometerFrom = 0;
    timeline.clear();
    invalidateCounts();
    return true;
  }

  /** the engine changed under a call that brings no state of its own (a confidence, a 3D picture): ask for
   *  the state it stands in now, so the screen shows what it counted (nothing yet) and not what the old one did */
  function resyncEngine(): void {
    enqueue(async (alive) => {
      const sent = acknowledged.map(copyPlacement);
      const state = await engine.setPlacements(sent);
      if (!alive()) return;
      engineReplaced();
      noteStarts(sent, state.day);
      setExposure(state);
    });
  }

  /** remember on which day of the run each of these telescopes began to count (the ones already known keep theirs) */
  function noteStarts(list: readonly Placement[], day: number): void {
    const next = new Map<string, number>();
    for (const p of list) {
      const key = placementKey(p);
      next.set(key, startedAt.get(key) ?? day);
    }
    startedAt = next;
  }

  /**
   * Build a saved run again: the telescopes that were standing on day 0, then the days counted, in the
   * steps the time machine would have kept, each telescope put down on the day it was (`since`). The
   * engine counts day by day from a seed and the telescope's own place, so the result is the counts the
   * run had, to the muon. Resolves false if the store moved on to something else while it ran.
   */
  async function replay(record: RunRecord, alive: () => boolean): Promise<boolean> {
    const standing = (day: number): Placement[] => record.placements.filter((p) => p.since <= day).map(bare);
    // the days worth a picture, the days a telescope was put down, and the last day
    const stops = new Set<number>();
    for (let d = 1; d <= record.days; d++) if (keepsDay(d)) stops.add(d);
    for (const p of record.placements) if (p.since > 0) stops.add(p.since);
    if (record.days > 0) stops.add(record.days);

    // the time machine of the live run dropped the pictures of the days before the last barometer change
    const from = record.tlFrom ?? 0;
    let placed = standing(0);
    let state = await engine.setPlacements(placed);
    if (!alive()) return false;
    let day = 0;
    for (const stop of [...stops].sort((a, b) => a - b)) {
      state = await engine.expose(stop - day);
      if (!alive()) return false;
      // a different day means the engine counted from nothing again (it was swapped): not this run
      if (state.day !== stop) throw new Error(`the engine is at day ${state.day}, not day ${stop}`);
      day = stop;
      if (stop > from) timeline.record(state, placed);
      const next = standing(stop);
      if (next.length !== placed.length) {
        state = await engine.setPlacements(next);
        if (!alive()) return false;
        placed = next;
      }
    }
    acknowledged = placed;
    startedAt = new Map(record.placements.map((p) => [placementKey(p), p.since]));
    barometerFrom = from;
    timeline.sync(placements.peek());
    dataVersion++;
    setExposure(state);
    return true;
  }

  function configure(restore?: RunRecord): void {
    if (queued.configure) return;
    queued.configure = true;
    enqueue(async (alive) => {
      queued.configure = false;
      const lv = level.peek();
      const st = site.peek();
      if (!lv || !st) return;
      await engine.configure({
        site: st,
        secrets: secretsNow(),
        seed: seedFrom(screen.peek() === 'lab' ? `lab:${st.id}` : lv.id),
        weather: screen.peek() === 'lab' ? lab.peek().weather : lv.weather,
        barometer: view.peek().barometer,
      });
      if (!alive()) return;
      // a fresh experiment on whatever engine this is: an earlier replacement is not news
      seenGeneration = generationOf(engine);
      if (restore) {
        let done = false;
        try {
          done = await replay(restore, alive);
        } catch {
          done = false;
        }
        if (!alive()) return;
        restoring = false;
        if (done) {
          say('info', pickedUpText(restore));
          refreshHypothesis();
        } else {
          startAgain();
        }
        return;
      }
      const sent = snapshot();
      const state = await engine.setPlacements(sent);
      if (!alive()) return;
      acknowledged = sent;
      noteStarts(sent, state.day);
      setExposure(state);
    }, true);
  }

  /** a saved run could not be rebuilt: the same level, from nothing, and a line that says so */
  function startAgain(): void {
    const lv = level.peek();
    const mode = screen.peek();
    clearRun(session);
    if (!lv || (mode !== 'level' && mode !== 'lab')) return;
    begin(lv, mode, mode === 'lab' ? lab.peek() : undefined);
    say('info', RESUME_FAILED_TEXT);
  }

  function refreshHypothesis(): void {
    const lv = level.peek();
    if (!lv || !claim.peek() || lv.meter !== 'live' || finished || queued.hypothesis) return;
    queued.hypothesis = true;
    enqueue(async (alive) => {
      queued.hypothesis = false;
      const c = claim.peek();
      if (!c || finished) return;
      if (!hasData()) {
        hypothesis.value = null;
        return;
      }
      // the answer is about this draft and these counts: if either has changed by the time it
      // arrives, it is about something else, and is dropped (the change asked for a fresh one)
      const draft = claimVersion;
      const counts = dataVersion;
      const h = await engine.hypothesis({ center: [...c.center], radiusM: c.radiusM, sign: c.sign });
      if (alive() && engineReplaced()) resyncEngine();
      if (alive() && draft === claimVersion && counts === dataVersion && claim.peek() && !finished) hypothesis.value = h;
    });
  }

  function buildRecon(): void {
    if (queued.recon) return;
    queued.recon = true;
    // the counts this picture is asked for: a picture of older counts is never shown
    const requested = dataVersion;
    enqueue(async (alive) => {
      queued.recon = false;
      if (requested !== dataVersion) {
        // counts changed while this waited its turn (a clear, a moved telescope): ask again, so the
        // picture, if one is wanted, is of what is there now
        if (view.peek().showRecon) buildRecon();
        return;
      }
      if (!hasData()) return;
      const picture = await engine.reconstruct();
      if (!alive()) return;
      if (engineReplaced()) resyncEngine();
      if (requested === dataVersion) recon.value = picture;
      else if (view.peek().showRecon) buildRecon();
    }, true);
  }

  /** the counts behind any picture or confidence are about to change */
  function invalidate(): void {
    timeline.clear();
    invalidateCounts();
  }

  /** the counts behind the picture are about to change, but the pictures of the days gone by are kept
   *  for the telescopes that are not changing (see `timeline.sync`) */
  function invalidateCounts(): void {
    dataVersion++;
    batch(() => {
      recon.value = null;
      hypothesis.value = null;
    });
  }

  function placementsChanged(): void {
    stopRun();
    invalidateCounts();
    timeline.sync(placements.peek());
    if (queued.placements) return;
    queued.placements = true;
    enqueue(async (alive) => {
      queued.placements = false;
      const sent = snapshot();
      try {
        const state = await engine.setPlacements(sent);
        if (!alive()) return;
        acknowledged = sent;
        // a replaced engine has every telescope at its day 0 (and says day 0): rebase before noting the starts
        engineReplaced();
        noteStarts(sent, state.day);
        setExposure(state);
        refreshHypothesis();
      } catch (error) {
        if (!alive()) return;
        // the engine kept its old telescopes: put the screen back to match them, unless the visitor
        // has already changed things again (the next update then carries the whole list)
        if (!queued.placements) rollBackPlacements();
        say('error', `The telescopes could not be updated: ${error instanceof Error ? error.message : String(error)}`);
      }
    }, true);
  }

  function rollBackPlacements(): void {
    const back = acknowledged.map(copyPlacement);
    batch(() => {
      placements.value = back;
      if (selected.peek() !== null && !back.some((p) => p.id === selected.peek())) selected.value = back.at(-1)?.id ?? null;
      const shown = view.peek().imageDetector;
      if (shown !== null && !back.some((p) => p.id === shown)) view.value = { ...view.peek(), imageDetector: back.at(-1)?.id ?? null };
    });
  }

  /** Open a level or the lab. Returns true when it picked up a run saved in this tab (only when the
   *  start answers an address, see `fromAddress`): the saved telescopes, hints, marker and detector-days
   *  are put back at once, and the counts are rebuilt behind them.
   *  `share` names the shared lab being opened (`shareIdOf` its link): the run saved for it is its own, whatever
   *  the lab of the same site holds, and what it saved (the edits, the weather, the counts) comes back
   *  whole, not the link's original rooms. */
  function begin(def: LevelDef, mode: 'level' | 'lab', labState?: LabState, share: string | null = null): boolean {
    const st = sites[def.siteId];
    if (!st) return false;
    const shared = mode === 'lab' ? share : null;
    const key = runKey(def, mode, shared);
    // What is on screen is saved before it is replaced; a run that belongs to another screen is let go
    // below (a new start of any screen, resumed or not, empties the slot first).
    if (answering && screenKey() === key) keeper.flush();
    else keeper.cancel();
    newEpoch();
    acknowledged = [];
    // the lab held in memory is the friend's (this link) or the page's (null) until another lab is opened: a level
    // started in between leaves it as it was, and so does the identity that goes with it
    if (mode === 'lab') labShare = shared;
    let saved: RunRecord | null = null;
    if (session) {
      if (answering) saved = readRun(session, { key, level: def, site: st, mode });
      if (!saved) clearRun(session);
    }
    batch(() => {
      if (saved?.lab) lab.value = { secrets: saved.lab.secrets, weather: saved.lab.weather, revealed: saved.lab.revealed };
      else if (labState) lab.value = labState;
      screen.value = mode;
      level.value = def;
      site.value = st;
      placements.value = saved ? saved.placements.map(bare) : [];
      selected.value = null;
      exposure.value = null;
      recon.value = null;
      claim.value = saved?.claim ? { center: [...saved.claim.center], radiusM: saved.claim.radiusM, sign: saved.claim.sign } : null;
      hypothesis.value = null;
      result.value = null;
      hintsShown.value = saved?.hints ?? 0;
      revealed.value = mode === 'lab' ? labShown() : null;
      // what the radiograph panel showed and the size chosen for the next telescope come back with a run
      newSize.value = saved?.ui?.size ?? null;
      view.value = {
        ...view.peek(), imageMode: saved?.ui?.mode ?? 'sigma', imageDetector: null, showRecon: false,
        reconSlice: null, showBeams: true, barometer: saved ? saved.barometer : !def.barometer.offByDefault,
      };
    });
    if (saved) {
      // the detector-days are the run's own tally, not this page's: a reload gives none of them back
      spent = saved.spent;
      restoring = true;
      select(saved.ui?.scope ?? saved.placements[0]?.id ?? null);
    }
    configure(saved ?? undefined);
    return saved !== null;
  }

  function leave(to: 'title' | 'campaign'): void {
    // what the visitor was doing is kept for a Forward, or a reload, to come back to
    keeper.flush();
    newEpoch();
    acknowledged = [];
    batch(() => {
      screen.value = to;
      level.value = null;
      site.value = null;
      placements.value = [];
      selected.value = null;
      exposure.value = null;
      recon.value = null;
      claim.value = null;
      hypothesis.value = null;
      result.value = null;
      revealed.value = null;
      hintsShown.value = 0;
      view.value = { ...view.peek(), imageDetector: null, showRecon: false, reconSlice: null };
    });
  }

  /** the level when telescopes, counting and claims are open for change, else null */
  function open(): { lv: LevelDef; st: SiteDef } | null {
    const lv = level.peek();
    const st = site.peek();
    return lv && st && !finished && !submitting ? { lv, st } : null;
  }

  const padAllowed = (lv: LevelDef, padId: string): boolean => lv.pads.length === 0 || lv.pads.includes(padId);

  /** Read what is stored (another tab may have saved since this one started), merge it with this
   *  tab's copy, apply `change`, and write the result: no tab's write replaces another's. */
  function commitSave(change: (data: SaveData) => void): void {
    const merged = mergeSaves(save, readSave(storage, known) ?? save);
    save.stars = merged.stars;
    save.wrong = merged.wrong;
    save.muted = merged.muted;
    change(save);
    progress.value = { stars: { ...save.stars } };
    writeSave(storage, save);
  }

  function record(id: string, outcome: LevelResult): void {
    commitSave((data) => {
      if (!outcome.correct) data.wrong[id] = (data.wrong[id] ?? 0) + 1;
      if (outcome.stars > (data.stars[id] ?? 0)) data.stars[id] = outcome.stars;
    });
  }

  /** another tab saved: take its stars, wrong-claim counts and sound setting */
  function onStorage(event: { key?: string | null }): void {
    if (event.key !== undefined && event.key !== null && event.key !== SAVE_KEY) return;
    const fresh = readSave(storage, known);
    if (!fresh) return;
    const merged = mergeSaves(save, fresh);
    save.stars = merged.stars;
    save.wrong = merged.wrong;
    save.muted = merged.muted;
    batch(() => {
      progress.value = { stars: { ...save.stars } };
      if (view.peek().muted !== save.muted) view.value = { ...view.peek(), muted: save.muted };
    });
  }

  const events = globalThis as unknown as {
    addEventListener?: (type: 'storage', listener: (event: { key?: string | null }) => void) => void;
    removeEventListener?: (type: 'storage', listener: (event: { key?: string | null }) => void) => void;
  };
  events.addEventListener?.('storage', onStorage);

  // ---- resuming a run after a reload (src/game/resume.ts) ----------------------------------------

  /** the address (`runKey`) of the screen the visitor is on, or null on the title and the campaign */
  function screenKey(): string | null {
    const lv = level.peek();
    const mode = screen.peek();
    return lv && (mode === 'level' || mode === 'lab') ? runKey(lv, mode, mode === 'lab' ? labShare : null) : null;
  }

  /** the engine is between changes: what the screen holds is what the engine holds */
  const settled = (): boolean => waiting.size === 0 && !queued.placements && !queued.configure;

  /**
   * Write the run on screen: its inputs, and nothing else. Returns false when it was not yet a good
   * moment (the engine was changing), to be tried again; `final` writes whatever there is.
   *
   * What is written is the engine's last ACKNOWLEDGED checkpoint (the day it reported, the detector-days
   * charged for the days up to it, the day each telescope it holds began counting) with the visitor's
   * commands the engine has not answered yet put on top of it EXPLICITLY, as the engine will apply them:
   *   - Clear the counts pending: the counts are cleared (day 0, every telescope from day 0), the spend stays;
   *   - telescopes changed pending: the list the visitor made, each telescope the engine does not hold yet
   *     beginning to count at the checkpoint's day.
   * So a final write at the moment the page goes (when the engine is mid-command) never brings back counts
   * the visitor cleared, and never gives a telescope the engine has not installed a day the engine did not
   * give it. An exposure still running is a checkpoint too: the day and the spend of its last report, which
   * go together (the spend is charged before the day is taken in), never a day the engine has not reported.
   */
  function saveRun(final: boolean): boolean {
    if (!session || disposed || restoring || held) return true;
    const lv = level.peek();
    const mode = screen.peek();
    const key = screenKey();
    // a finished level, or one being dug, is never resumed: its record was dropped when it was dug
    if (!lv || !key || (mode !== 'level' && mode !== 'lab') || finished || submitting || result.peek() !== null) return true;
    if (!final && !settled()) return false;
    const cleared = resetsPending > 0;
    const reported = cleared ? 0 : engineDay;
    const list = placements.peek();
    const labNow = mode === 'lab' ? lab.peek() : null;
    const draft = claim.peek();
    const hints = hintsShown.peek();
    const worth = list.length > 0 || reported > 0 || spent > 0 || hints > 0 || draft !== null
      || (labNow !== null && (labNow.secrets.length > 0 || labNow.weather));
    if (!worth) {
      clearRun(session);
      return true;
    }
    // A run too long to rebuild in a moment is kept as a checkpoint: the telescopes, the hints, the marker and
    // ALL the spend stay, the counts start again at day 0, and the record says so (it is never a free start).
    const lapsed = reported > MAX_RESUME_DAYS;
    const days = lapsed ? 0 : reported;
    const since = (p: Placement): number => (cleared || lapsed ? 0 : Math.min(startedAt.get(placementKey(p)) ?? reported, days));
    const record: RunRecord = {
      v: 1,
      key,
      placements: list.map((p) => ({ ...bare(p), since: since(p) })),
      days,
      barometer: view.peek().barometer,
      hints,
      spent: Math.min(spent, MAX_RESUME_SPENT),
      claim: draft ? { center: [...draft.center], radiusM: draft.radiusM, sign: draft.sign } : null,
    };
    if (lapsed) record.lapsed = reported;
    const from = cleared || lapsed ? 0 : Math.min(barometerFrom, days);
    if (from > 0) record.tlFrom = from;
    if (labNow) record.lab = { secrets: labNow.secrets, weather: labNow.weather, revealed: labNow.revealed };
    // the picture the visitor was looking at: a telescope that is not standing is not kept
    const shown = view.peek().imageDetector ?? selected.peek();
    record.ui = {
      mode: view.peek().imageMode,
      scope: list.some((p) => p.id === shown) ? shown : null,
      size: newSize.peek(),
    };
    writeRun(session, record);
    return true;
  }

  const keeper: Coalescer = createCoalescer(saveRun, SAVE_DELAY_MS, deps.timers);

  /** the page is going away or out of sight: write now, a change a moment old would otherwise be lost */
  const onLeaving = (): void => keeper.flush();
  const doc = (globalThis as {
    document?: {
      visibilityState?: string;
      addEventListener?: (type: 'visibilitychange', listener: () => void) => void;
      removeEventListener?: (type: 'visibilitychange', listener: () => void) => void;
    };
  }).document;
  const onVisibility = (): void => {
    if (doc?.visibilityState === 'hidden') keeper.flush();
  };
  const pageEvents = globalThis as unknown as {
    addEventListener?: (type: 'pagehide', listener: () => void) => void;
    removeEventListener?: (type: 'pagehide', listener: () => void) => void;
  };
  let stopSaving: (() => void) | null = null;
  if (session) {
    // Any change to what a run is made of schedules a write (one per 300 ms at most, however often the
    // counts report). The effect reads these signals only to be told when they change.
    stopSaving = effect(() => {
      void [placements.value, hintsShown.value, claim.value, view.value, exposure.value, lab.value, screen.value, level.value, result.value, newSize.value];
      // A page out of sight may be thrown away at any moment, and its timers are slowed to a crawl (a background tab
      // gets one a minute after a while): what the engine reports while it is hidden is written as it comes, so the
      // answer to a Stop given just before is in the record, not waiting for a timer that may never run.
      if (doc?.visibilityState === 'hidden') keeper.flush();
      else keeper.schedule();
    });
    pageEvents.addEventListener?.('pagehide', onLeaving);
    doc?.addEventListener?.('visibilitychange', onVisibility);
  }

  function select(id: string | null): void {
    if (id !== null && !placements.peek().some((p) => p.id === id)) return;
    batch(() => {
      selected.value = id;
      if (id !== null) view.value = { ...view.peek(), imageDetector: id };
    });
  }

  function moveDetector(id: string, padId: string): void {
    const now = open();
    if (!now) return;
    const current = placements.peek().find((p) => p.id === id);
    const pad = now.st.pads.find((p) => p.id === padId);
    if (!current || !pad || !padAllowed(now.lv, padId) || current.padId === padId) return;
    if (placements.peek().some((p) => p.id !== id && p.padId === padId)) {
      say('info', 'Another telescope already stands there.');
      return;
    }
    placements.value = placements.peek().map((p) => (p.id === id
      ? { id, padId, position: [...pad.position], azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: p.size }
      : p));
    select(id);
    placementsChanged();
  }

  /** a challenge link plays as an ordinary level, built from the link and the site */
  function openChallenge(hash: string): boolean {
    const decoded = decodeChallenge(hash, sites);
    const st = decoded ? sites[decoded.siteId] : undefined;
    if (!decoded || !st) return false;
    begin(challengeLevel(decoded, st), 'level');
    return true;
  }

  function challengeLink(title: string): string {
    const st = site.peek();
    if (screen.peek() !== 'lab' || !st) return '';
    const built = buildChallenge(sites, { siteId: st.id, title, secrets: lab.peek().secrets });
    const hash = built && !built.problem ? encodeChallenge(built.challenge) : null;
    if (!hash) return '';
    return (typeof location === 'undefined' ? '' : location.href.replace(/#.*$/, '')) + hash;
  }

  const actions: GameActions = {
    openTitle: () => leave('title'),
    openCampaign: () => leave('campaign'),

    startLevel(id) {
      const def = levels.find((l) => l.id === id);
      const hash = challengeHashOf(id);
      if (def) begin(def, 'level');
      else if (hash !== null) openChallenge(hash);
      else if (id.startsWith('daily-')) actions.startDaily();
    },

    startDaily() {
      begin(daily(today()), 'level');
    },

    openLab(siteId) {
      const st = sites[siteId];
      if (!st) return;
      // the lab of the page keeps what it hides while the visitor goes about; a friend's lab is not the page's
      // own, and the page's lab opened from it starts empty (it is a different lab, with its own saved run)
      const fresh: LabState = labSite === siteId && labShare === null ? lab.peek() : { secrets: [], revealed: true, weather: false };
      labSite = siteId;
      begin(labLevel(st), 'lab', fresh);
    },

    addDetector(padId, size) {
      const now = open();
      if (!now) return;
      const { lv, st } = now;
      const pad = st.pads.find((p) => p.id === padId);
      if (!pad || !padAllowed(lv, padId)) return;
      const list = placements.peek();
      const there = list.find((p) => p.padId === padId);
      if (there) {
        select(there.id);
        return;
      }
      if (list.length >= lv.maxDetectors) {
        // with only one telescope, asking for another spot can only mean "move it there"
        if (lv.maxDetectors === 1 && list[0]) {
          moveDetector(list[0].id, padId);
          say('info', `Telescope moved to ${pad.label}. Its counts start again.`);
        } else {
          say('info', `All ${lv.maxDetectors} telescopes are in use. Select one and move it, or remove one.`);
        }
        return;
      }
      const largest = [...SIZE_ORDER].reverse().find((s) => lv.sizes.includes(s)) ?? 'standard';
      const chosen: DetectorSize = size && lv.sizes.includes(size) ? size : largest;
      const id = LETTERS.find((l) => !list.some((p) => p.id === l));
      if (!id) return;
      placements.value = [
        ...list,
        { id, padId, position: [...pad.position], azimuthDeg: pad.azimuthDeg, tiltDeg: pad.tiltDeg, size: chosen },
      ];
      select(id);
      placementsChanged();
    },

    removeDetector(id) {
      if (!open()) return;
      const list = placements.peek();
      if (!list.some((p) => p.id === id)) return;
      const rest = list.filter((p) => p.id !== id);
      const fallback = rest.at(-1)?.id ?? null;
      batch(() => {
        placements.value = rest;
        if (selected.peek() === id) selected.value = fallback;
        if (view.peek().imageDetector === id) view.value = { ...view.peek(), imageDetector: fallback };
      });
      placementsChanged();
    },

    moveDetector,

    updateDetector(id, patch) {
      const now = open();
      if (!now) return;
      const current = placements.peek().find((p) => p.id === id);
      if (!current) return;
      const next = copyPlacement(current);
      if (patch.azimuthDeg !== undefined && Number.isFinite(patch.azimuthDeg)) {
        next.azimuthDeg = ((patch.azimuthDeg % 360) + 360) % 360;
      }
      if (patch.tiltDeg !== undefined && Number.isFinite(patch.tiltDeg)) next.tiltDeg = clamp(patch.tiltDeg, 0, 90);
      if (patch.size && now.lv.sizes.includes(patch.size)) next.size = patch.size;
      // only the lab places telescopes freely
      if (patch.position && screen.peek() === 'lab' && isPoint(patch.position)) {
        const bounds = positionBounds(now.st);
        next.position = patch.position.map((n, i) => clamp(n, bounds.min[i]!, bounds.max[i]!)) as Vec3;
        next.padId = null;
      }
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      placements.value = placements.peek().map((p) => (p.id === id ? next : p));
      placementsChanged();
    },

    select,

    expose(days) {
      if (!open() || run) return;
      if (placements.peek().length === 0) {
        say('info', 'Place a telescope first.');
        return;
      }
      const wanted = Math.min(Math.floor(days), MAX_RUN_DAYS);
      if (!(wanted >= 1)) return;
      const mine = { cancelled: false };
      run = mine;
      running.value = true;
      // a new count: the picture is live again
      timeline.show(null);
      enqueue(async (alive) => {
        try {
          if (mine.cancelled) return;
          // detector-days are the store's own tally: the days each report adds, times the telescopes
          // the engine is counting with. When the engine is REPLACED (the engine says so: its generation)
          // its days start from 0 again: they are new days, charged on top of what was spent, never a
          // refund and never skipped because the first report of the new one is not below the old day.
          // (A report whose day went down is still taken for a replacement, for an engine that cannot say.)
          let lastDay = engineDay;
          let ran = 0;
          const telescopes = acknowledged.length;
          const account = (state: ExposureState): void => {
            if (engineReplaced()) lastDay = 0;
            if (state.day < lastDay) lastDay = 0;
            const added = Math.max(0, state.day - lastDay);
            ran += added;
            spent += added * telescopes;
            lastDay = state.day;
            setExposure(state);
            // pictured as the engine counted (its telescopes), then pruned to the telescopes as they stand now:
            // a run that was stopped by moving one reports its old picture last, and it must not be kept
            timeline.record(state, acknowledged);
            timeline.sync(placements.peek());
          };
          const state = await engine.expose(wanted, {
            durationMs: durationFor(wanted),
            onProgress: (progressState) => {
              if (alive()) account(progressState);
            },
          });
          if (!alive()) return;
          dataVersion++;
          account(state);
          // the longest run ends by itself: say so, rather than let it look as if it froze
          if (wanted >= MAX_RUN_DAYS && !mine.cancelled && ran >= wanted) {
            say('info', `The run stopped after ${MAX_RUN_DAYS} days. Press Run to keep counting.`);
          }
        } finally {
          if (run === mine) {
            run = null;
            running.value = false;
            if (alive() && !submitting) {
              refreshHypothesis();
              if (view.peek().showRecon) buildRecon();
            }
          }
        }
      });
    },

    stop: stopRun,

    resetCounts() {
      if (!open()) return;
      stopRun();
      invalidate();
      // The record says "cleared" from this moment, not from the engine's answer: a page that goes away in
      // between must not bring the counts back (see `saveRun`).
      resetsPending++;
      enqueue(async (alive) => {
        try {
          const state = await engine.reset();
          if (!alive()) return;
          engineReplaced();
          // every telescope counts from nothing again, from day 0; the detector-days spent are not given back
          startedAt = new Map(acknowledged.map((p) => [placementKey(p), 0]));
          barometerFrom = 0;
          setExposure(state);
        } finally {
          if (alive()) resetsPending = Math.max(0, resetsPending - 1);
        }
      }, true);
    },

    setView(patch) {
      const current = view.peek();
      const next: ViewOptions = { ...current, ...patch };
      next.reconThreshold = Number.isFinite(next.reconThreshold) ? clamp(next.reconThreshold, 0, 0.95) : current.reconThreshold;
      if (next.reconSlice !== null) next.reconSlice = clamp(next.reconSlice, 0, 1);
      const lv = level.peek();
      if (!lv?.barometer.toggle || finished) next.barometer = current.barometer;
      view.value = next;
      if (next.muted !== current.muted) commitSave((data) => { data.muted = next.muted; });
      if (next.barometer !== current.barometer) {
        stopRun();
        invalidate();
        // pictures of the days up to here were counted under the other setting: the time machine keeps none
        barometerFrom = engineDay;
        enqueue(async (alive) => {
          const state = await engine.setBarometer(view.peek().barometer);
          if (!alive()) return;
          // the run that was stopped may have reported once more, under the old setting, since the clear above
          timeline.clear();
          engineReplaced();
          barometerFrom = state.day;
          setExposure(state);
          refreshHypothesis();
          if (view.peek().showRecon) buildRecon();
        }, true);
      } else if (next.showRecon && !current.showRecon && !recon.peek() && hasData()) {
        buildRecon();
      }
    },

    reconstruct() {
      if (!level.peek()) return;
      if (!hasData()) {
        say('info', 'Count some muons first.');
        return;
      }
      view.value = { ...view.peek(), showRecon: true };
      buildRecon();
    },

    revealHint() {
      const lv = level.peek();
      if (lv) hintsShown.value = Math.min(lv.hints.length, hintsShown.peek() + 1);
    },

    startClaim() {
      const now = open();
      if (!now || now.lv.answer.kind === 'choose' || claim.peek()) return;
      const { st } = now;
      batch(() => {
        claimVersion++;
        claim.value = {
          center: midpoint(st.analysis.min, st.analysis.max),
          radiusM: claimRadiusRange(st).initial,
          sign: 'void',
        };
        hypothesis.value = null;
      });
      refreshHypothesis();
    },

    updateClaim(patch) {
      const now = open();
      const current = claim.peek();
      if (!now || !current) return;
      const range = claimRadiusRange(now.st);
      const next: ClaimDraft = {
        center: patch.center && isPoint(patch.center) ? clampToAnalysis(now.st, patch.center) : current.center,
        radiusM: patch.radiusM !== undefined && Number.isFinite(patch.radiusM)
          ? clamp(patch.radiusM, range.min, range.max)
          : current.radiusM,
        sign: patch.sign ?? current.sign,
      };
      if (JSON.stringify(next) === JSON.stringify(current)) return;
      // a confidence is about one draft: the old one is gone as soon as the draft changes
      claimVersion++;
      batch(() => {
        claim.value = next;
        hypothesis.value = null;
      });
      refreshHypothesis();
    },

    cancelClaim() {
      if (!open()) return;
      claimVersion++;
      batch(() => {
        claim.value = null;
        hypothesis.value = null;
      });
    },

    submit(answer: Claim) {
      const now = open();
      const mode = screen.peek();
      if (!now || (mode !== 'level' && mode !== 'lab')) return;
      const { lv, st } = now;
      if (answer.kind === 'choice' && lv.answer.kind !== 'choose') return;
      if (answer.kind !== 'choice' && lv.answer.kind === 'choose') return;
      if (answer.kind === 'sphere' && !isPoint(answer.center)) return;
      if (spent <= 0) {
        say('info', 'Count some muons before you dig.');
        return;
      }
      stopRun();
      // the lab keeps what it holds as it stands before the dig; a level's record goes with its result
      if (mode === 'lab') keeper.flush();
      submitting = true;
      enqueue(async (alive) => {
        try {
          let confidence: HypothesisResult | null = null;
          if (answer.kind === 'sphere' && hasData()) {
            try {
              confidence = await engine.hypothesis({ center: answer.center, radiusM: answer.radiusM, sign: answer.sign });
            } catch {
              confidence = null; // the claim is still judged; only its confidence is unknown
            }
          }
          if (!alive()) return;
          const secrets = secretsNow();
          const sigma = confidence?.sigma ?? null;
          let outcome: LevelResult;
          if (mode === 'lab') {
            outcome = judgeLab(secrets, answer, labToleranceM(st), spent, sigma);
          } else if (isChallengeLevel(lv)) {
            // a friend's puzzle: judged, never saved (no stars, no wrong-answer count, no daily)
            outcome = judgeChallenge(lv, answer, spent, sigma);
          } else {
            // another tab may have earned this level's cap since this one started
            onStorage({ key: SAVE_KEY });
            outcome = judge({
              level: lv, claim: answer, detectorDays: spent, claimSigma: sigma,
              ceiling: save.wrong[lv.id] ? 2 : 3,
            });
            record(lv.id, outcome);
          }
          finished = true;
          // a dug level is over: it is never resumed, and what was saved for it goes now. The lab stays
          // open for more tries, so its saved inputs stay (the result itself is never saved)
          if (mode === 'level') {
            keeper.cancel();
            clearRun(session);
          }
          batch(() => {
            claim.value = answer.kind === 'sphere'
              ? { center: [...answer.center], radiusM: answer.radiusM, sign: answer.sign }
              : null;
            hypothesis.value = confidence;
            result.value = outcome;
            revealed.value = [...secrets];
          });
        } finally {
          if (alive()) submitting = false;
        }
      }, true);
    },

    retry() {
      const lv = level.peek();
      if (!lv) return;
      if (screen.peek() === 'lab') {
        // a new attempt: whatever is still in flight belongs to the one that ended
        newEpoch();
        keeper.cancel();
        clearRun(session);
        actions.dismissResult();
        actions.resetCounts();
      } else {
        begin(lv, 'level');
      }
    },

    nextLevel() {
      const lv = level.peek();
      const next = lv && lv.order > 0 ? levels.find((l) => l.order === lv.order + 1) : undefined;
      if (next) begin(next, 'level');
      else leave(isChallengeLevel(lv) ? 'title' : 'campaign');
    },

    dismissResult() {
      if (!result.peek()) return;
      if (screen.peek() === 'lab') {
        // the lab stays open for more tries
        finished = false;
        batch(() => {
          result.value = null;
          claim.value = null;
          hypothesis.value = null;
          revealed.value = labShown();
        });
      } else {
        result.value = null;
      }
    },

    labSet(patch) {
      const st = site.peek();
      if (screen.peek() !== 'lab' || !st) return;
      const current = lab.peek();
      const secrets = patch.secrets ? sanitizeSecrets(st, patch.secrets.slice(0, LAB_MAX_SECRETS)) : current.secrets;
      const next: LabState = {
        secrets,
        revealed: patch.revealed ?? current.revealed,
        weather: patch.weather ?? current.weather,
      };
      const changed = next.weather !== current.weather || JSON.stringify(secrets) !== JSON.stringify(current.secrets);
      lab.value = next;
      if (changed) {
        // the sky now rains on a different structure: a new experiment. Everything still in flight
        // (a run, a dig's evidence, a confidence, a picture) belongs to the old one and is dropped
        // when it lands, and the old counts are gone at once.
        newEpoch();
        batch(() => {
          exposure.value = null;
          result.value = null;
        });
        invalidate();
        configure();
      }
      revealed.value = result.peek() ? next.secrets : next.revealed && next.secrets.length > 0 ? next.secrets : null;
    },

    labSurprise() {
      const st = site.peek();
      if (screen.peek() !== 'lab' || !st) return;
      claim.value = null;
      actions.labSet({ secrets: [surpriseRoom(st, Math.random)], revealed: false });
    },

    shareLink() {
      const st = site.peek();
      if (screen.peek() !== 'lab' || !st) return '';
      const hash = encodeShare({
        siteId: st.id, secrets: lab.peek().secrets, weather: lab.peek().weather, placements: placements.peek(),
      });
      const base = typeof location === 'undefined' ? '' : location.href.replace(/#.*$/, '');
      return base + hash;
    },
  };

  return {
    screen, level, site, placements, selected, exposure, running, busy, recon, view, claim,
    hypothesis, result, revealed, hintsShown, progress, lab, levels, sites, actions, toast, newSize,

    dismissToast() {
      toast.value = null;
    },

    openShareLink(hash) {
      const shared = decodeShare(hash, sites);
      const st = shared ? sites[shared.siteId] : undefined;
      if (!shared || !st) return false;
      labSite = shared.siteId;
      // a shared lab is named by the link it came from: its saved run (the edits, the weather, the counts)
      // belongs to that link, and the link itself keeps saying what it said when it was made
      const resumed = begin(labLevel(st), 'lab', {
        secrets: shared.secrets,
        // a friend's rooms arrive hidden, to be hunted
        revealed: shared.secrets.length === 0,
        weather: shared.weather,
      }, shareIdOf(hash));
      // the queued configure reads this list when it runs (a run picked up from this tab has its own)
      if (!resumed) {
        placements.value = shared.placements;
        select(shared.placements[0]?.id ?? null);
      }
      return true;
    },

    holdSaves(on) {
      held = on;
      if (on) keeper.cancel();
    },

    fromAddress<T>(open: () => T): T {
      const before = answering;
      answering = true;
      try {
        return open();
      } finally {
        answering = before;
      }
    },

    openChallenge,
    challengeLink,
    timeline,

    today,

    async idle() {
      let seen: Promise<void>;
      do {
        seen = chain;
        await seen;
      } while (seen !== chain);
    },

    dispose() {
      events.removeEventListener?.('storage', onStorage);
      keeper.cancel();
      if (session) {
        stopSaving?.();
        pageEvents.removeEventListener?.('pagehide', onLeaving);
        doc?.removeEventListener?.('visibilitychange', onVisibility);
      }
      stopRun();
      disposed = true;
      epoch++;
    },
  };
}
