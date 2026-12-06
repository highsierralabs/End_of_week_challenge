// The game's state and rules: the GameStore contract (src/contracts/store.ts).
//
// Engine calls go through one queue, so fast clicks cannot interleave. Every level or lab session
// has an epoch; work queued or finishing for an older epoch is dropped.
import { batch, signal, type ReadonlySignal } from '@preact/signals';
import type {
  Body, Claim, ClaimDraft, DetectorSize, ExposureState, GameActions, GameStore, HypothesisResult,
  LabState, LevelDef, LevelResult, Placement, Progress, ReconResult, Screen, SiteDef, SiteId,
  StoreDeps, Vec3, ViewOptions,
} from '../contracts';
import { judge, judgeLab, midpoint } from './judge';
import { labLevel, LAB_MAX_SECRETS, sanitizeSecrets, surpriseRoom } from './lab';
import {
  claimRadiusRange, clamp, clampToAnalysis, labToleranceM, MAX_RUN_DAYS, positionBounds, SIZE_ORDER,
} from './limits';
import { loadSave, writeSave } from './save';
import { decodeShare, encodeShare } from './share';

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
  /** the date of today's daily hunt, YYYY-MM-DD */
  today(): string;
  /** resolves when every queued engine call has finished (tests, smoke checks) */
  idle(): Promise<void>;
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
const isPoint = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every((n) => Number.isFinite(n));

export function createStore(deps: StoreDeps): MuonStore {
  const { engine, levels, sites, daily, storage, today } = deps;
  const save = loadSave(storage);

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

  let disposed = false;
  let epoch = 0;
  let chain: Promise<void> = Promise.resolve();
  let jobSeq = 0;
  let toastSeq = 0;
  const waiting = new Set<number>();
  let labSite: SiteId | null = null;

  // the state of one attempt
  let spent = 0;
  let engineDay = 0;
  let dataVersion = 0;
  let finished = false;
  let submitting = false;
  let run: { cancelled: boolean } | null = null;
  const queued = { placements: false, configure: false, hypothesis: false, recon: false };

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
    dataVersion++;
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

  function secretsNow(): Body[] {
    return screen.peek() === 'lab' ? lab.peek().secrets : (level.peek()?.secrets ?? []);
  }

  function configure(): void {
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
      const state = await engine.setPlacements(snapshot());
      if (alive()) setExposure(state);
    }, true);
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
      const h = await engine.hypothesis({ center: [...c.center], radiusM: c.radiusM, sign: c.sign });
      if (alive() && claim.peek() && !finished) hypothesis.value = h;
    });
  }

  function buildRecon(): void {
    if (queued.recon) return;
    queued.recon = true;
    enqueue(async (alive) => {
      queued.recon = false;
      if (!hasData()) return;
      const version = dataVersion;
      const picture = await engine.reconstruct();
      if (alive() && version === dataVersion) recon.value = picture;
    }, true);
  }

  /** the counts behind any picture or confidence are about to change */
  function invalidate(): void {
    dataVersion++;
    batch(() => {
      recon.value = null;
      hypothesis.value = null;
    });
  }

  function placementsChanged(): void {
    stopRun();
    invalidate();
    if (queued.placements) return;
    queued.placements = true;
    enqueue(async (alive) => {
      queued.placements = false;
      const state = await engine.setPlacements(snapshot());
      if (!alive()) return;
      setExposure(state);
      refreshHypothesis();
    }, true);
  }

  function begin(def: LevelDef, mode: 'level' | 'lab', labState?: LabState): void {
    const st = sites[def.siteId];
    if (!st) return;
    newEpoch();
    batch(() => {
      if (labState) lab.value = labState;
      screen.value = mode;
      level.value = def;
      site.value = st;
      placements.value = [];
      selected.value = null;
      exposure.value = null;
      recon.value = null;
      claim.value = null;
      hypothesis.value = null;
      result.value = null;
      hintsShown.value = 0;
      revealed.value = mode === 'lab' && lab.peek().revealed ? lab.peek().secrets : null;
      view.value = {
        ...view.peek(), imageMode: 'sigma', imageDetector: null, showRecon: false,
        reconSlice: null, showBeams: true, barometer: !def.barometer.offByDefault,
      };
    });
    configure();
  }

  function leave(to: 'title' | 'campaign'): void {
    newEpoch();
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

  function record(id: string, outcome: LevelResult): void {
    if (!outcome.correct) save.wrong[id] = (save.wrong[id] ?? 0) + 1;
    if (outcome.stars > (save.stars[id] ?? 0)) save.stars[id] = outcome.stars;
    progress.value = { stars: { ...save.stars } };
    writeSave(storage, save);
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

  const actions: GameActions = {
    openTitle: () => leave('title'),
    openCampaign: () => leave('campaign'),

    startLevel(id) {
      const def = levels.find((l) => l.id === id);
      if (def) begin(def, 'level');
      else if (id.startsWith('daily-')) actions.startDaily();
    },

    startDaily() {
      begin(daily(today()), 'level');
    },

    openLab(siteId) {
      const st = sites[siteId];
      if (!st) return;
      const fresh: LabState = labSite === siteId ? lab.peek() : { secrets: [], revealed: true, weather: false };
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
      enqueue(async (alive) => {
        try {
          if (mine.cancelled) return;
          const startDay = engineDay;
          const startSpent = spent;
          const telescopes = placements.peek().length;
          const account = (state: ExposureState): void => {
            spent = startSpent + Math.max(0, state.day - startDay) * telescopes;
            setExposure(state);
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
          if (wanted >= MAX_RUN_DAYS && !mine.cancelled && state.day - startDay >= wanted) {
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
      enqueue(async (alive) => {
        const state = await engine.reset();
        if (alive()) setExposure(state);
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
      if (next.muted !== current.muted) {
        save.muted = next.muted;
        writeSave(storage, save);
      }
      if (next.barometer !== current.barometer) {
        stopRun();
        invalidate();
        enqueue(async (alive) => {
          const state = await engine.setBarometer(view.peek().barometer);
          if (!alive()) return;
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
      claim.value = next;
      refreshHypothesis();
    },

    cancelClaim() {
      if (!open()) return;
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
          } else {
            outcome = judge({
              level: lv, claim: answer, detectorDays: spent, claimSigma: sigma,
              ceiling: save.wrong[lv.id] ? 2 : 3,
            });
            record(lv.id, outcome);
          }
          finished = true;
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
        actions.dismissResult();
        spent = 0;
        actions.resetCounts();
      } else {
        begin(lv, 'level');
      }
    },

    nextLevel() {
      const lv = level.peek();
      const next = lv && lv.order > 0 ? levels.find((l) => l.order === lv.order + 1) : undefined;
      if (next) begin(next, 'level');
      else leave('campaign');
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
          revealed.value = lab.peek().revealed ? lab.peek().secrets : null;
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
        // the sky now rains on a different structure: every count starts again
        stopRun();
        spent = 0;
        finished = false;
        submitting = false;
        invalidate();
        result.value = null;
        configure();
      }
      revealed.value = next.revealed || result.peek() ? next.secrets : null;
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
    hypothesis, result, revealed, hintsShown, progress, lab, levels, sites, actions, toast,

    dismissToast() {
      toast.value = null;
    },

    openShareLink(hash) {
      const shared = decodeShare(hash, sites);
      const st = shared ? sites[shared.siteId] : undefined;
      if (!shared || !st) return false;
      labSite = shared.siteId;
      begin(labLevel(st), 'lab', {
        secrets: shared.secrets,
        // a friend's rooms arrive hidden, to be hunted
        revealed: shared.secrets.length === 0,
        weather: shared.weather,
      });
      // the queued configure reads this list when it runs
      placements.value = shared.placements;
      select(shared.placements[0]?.id ?? null);
      return true;
    },

    today,

    async idle() {
      let seen: Promise<void>;
      do {
        seen = chain;
        await seen;
      } while (seen !== chain);
    },

    dispose() {
      stopRun();
      disposed = true;
      epoch++;
    },
  };
}
