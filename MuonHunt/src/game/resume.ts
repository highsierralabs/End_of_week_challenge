// A run that survives a reload (plan T05, "Resume").
//
// A reload, an accidental Back and Forward, a tab restore or the Android back button used to drop the
// run: the telescopes, the counts and the detector-days all went back to nothing. The engine is
// deterministic (a level's seed comes from its id; the counts come only from the telescopes, the
// day each began counting and the days counted), so a run is saved as its INPUTS and rebuilt on
// return in a few tens of milliseconds. Nothing that is not an input is saved: no counts, no
// pictures, no hidden bodies (the level's own data supplies those; the lab's are the visitor's
// own and are an input). What the screen was showing (the picture mode, the telescope whose
// radiograph it was, the plate width chosen for the next telescope) rides along as `ui`.
//
// It lives in `sessionStorage`: per tab, kept across a reload, Back and Forward and a restored tab,
// not shared with a new tab. One slot holds the run of the screen the visitor is on (a campaign
// level, today's hunt, a challenge or the lab). Every storage call may throw, or the storage may
// be missing: the game plays on without saving.
//
// What is read back is text the visitor's browser holds, and is checked like a link from a
// stranger: every field, against the level it claims to be for; anything wrong and the whole record
// is ignored (`parseRun` returns null), never mended.
import type { Body, ClaimDraft, DetectorSize, ImageMode, LevelDef, Placement, SiteDef, Vec3 } from '../contracts';
import { isChallengeId } from '../challenge';
import { LAB_MAX_SECRETS, sanitizeSecrets, secretsAreExact } from './lab';
import { claimRadiusRange, positionBounds } from './limits';

export const RESUME_KEY = 'muon-hunt:run';
export const RESUME_VERSION = 1;

/** The most days of counting that are rebuilt in one go: the engine does 100 days in 50 to 125 ms, so this is
 *  one to three seconds at the worst, with the screen already showing the run meanwhile. A run past it is
 *  not dropped: it is saved as a CHECKPOINT that keeps everything but the counts (see `lapsed`). */
export const MAX_RESUME_DAYS = 2000;
/** The most detector-days a record may claim: a bound on a hostile record, far beyond any real run. */
export const MAX_RESUME_SPENT = 1_000_000_000;
/** The most telescopes a record may hold, whatever a level allows. */
const MAX_TELESCOPES = 8;
const MAX_KEY = 2200;
const MAX_TEXT = 24_000;
const TOLERANCE = 1e-6;

/** The part of `sessionStorage` the game uses. */
export type SessionLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** A telescope, with the day of the run on which it began counting. A telescope put down after day 3
 *  draws its muons from day 3 on (the engine's days are the run's days), so to give it the same
 *  counts again it has to be put down at the same day. */
export interface SavedPlacement extends Placement { since: number }

/** The lab's own inputs: what the visitor hid, and the weather. */
export interface SavedLab { secrets: Body[]; weather: boolean; revealed: boolean }

/** The choices the visitor made about what the screen shows (plan T05, "Polish 2"): which picture the
 *  radiograph panel shows, which telescope's it is, and the plate width a new telescope will have.
 *  They change nothing about the counts, and a record without them (an older one) is still good. The
 *  phone sheet's tab is not kept: a reload opens the sheet on its first tab. */
export interface SavedUi {
  mode: ImageMode;
  /** the telescope whose radiograph is shown (a letter of the record's telescopes), or null */
  scope: string | null;
  /** the plate width chosen for the next telescope, or null for the level's default */
  size: DetectorSize | null;
}

export const IMAGE_MODES: readonly ImageMode[] = ['sigma', 'counts', 'expected', 'thickness'];

export interface RunRecord {
  v: typeof RESUME_VERSION;
  /** which screen this is the run of (`runKey`) */
  key: string;
  placements: SavedPlacement[];
  /** days counted: the engine's day */
  days: number;
  /** the barometer correction, on or off */
  barometer: boolean;
  /** how many hints are open */
  hints: number;
  /** the detector-days SPENT, as the store tallies them: it keeps the days of removed or moved
   *  telescopes and of cleared counts, so a reload cannot give any of it back */
  spent: number;
  /** the marker being placed, if any */
  claim: ClaimDraft | null;
  /** the lab's inputs; the lab only */
  lab?: SavedLab;
  /** what the screen was showing; absent in a record written before it was kept */
  ui?: SavedUi;
  /** Set only on a checkpoint: this many days had been counted, more than a reload rebuilds
   *  (`MAX_RESUME_DAYS`). The telescopes, the hints, the marker and ALL of the detector-days spent are
   *  kept, and the counts start again from day 0 (`days` is 0 and every `since` is 0), with a line that says
   *  so. Never a free fresh start: the spend stays. */
  lapsed?: number;
  /** The day of the run at the last barometer change. The time machine of the live run dropped the pictures
   *  of the days up to it (they were counted under the other setting), so the rebuilt one shows none either. */
  tlFrom?: number;
}

export type RunMode = 'level' | 'lab';

/** What a record is checked against. */
export interface RunContext {
  key: string;
  level: LevelDef;
  site: SiteDef;
  mode: RunMode;
}

/** The address of a screen's run: a campaign level, today's hunt, a friend's challenge, the lab and each
 *  shared lab (named by `shareIdOf` of its link) have their own, so one is never taken for another. */
export function runKey(level: Pick<LevelDef, 'id' | 'siteId'>, mode: RunMode, share: string | null = null): string {
  if (mode === 'lab') return share ? `share:${level.siteId}:${share}` : `lab:${level.siteId}`;
  if (isChallengeId(level.id)) return `challenge:${level.id}`;
  if (level.id.startsWith('daily-')) return `daily:${level.id}`;
  return `level:${level.id}`;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const finite = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
const whole = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi;
const isPoint = (p: unknown): p is Vec3 => Array.isArray(p) && p.length === 3 && p.every(finite);
const near = (a: readonly number[], b: readonly number[]): boolean => a.every((n, i) => Math.abs(n - b[i]!) <= TOLERANCE);
const within = (p: readonly number[], min: readonly number[], max: readonly number[]): boolean =>
  p.every((n, i) => n >= min[i]! - TOLERANCE && n <= max[i]! + TOLERANCE);

function readPlacements(raw: unknown, ctx: RunContext, days: number): SavedPlacement[] | null {
  const { level, site, mode } = ctx;
  if (!Array.isArray(raw) || raw.length > Math.min(level.maxDetectors, MAX_TELESCOPES)) return null;
  const bounds = positionBounds(site);
  const ids = new Set<string>();
  const pads = new Set<string>();
  const out: SavedPlacement[] = [];
  for (const row of raw as unknown[]) {
    if (!isObject(row)) return null;
    const { id, padId, position, azimuthDeg, tiltDeg, size, since } = row;
    if (typeof id !== 'string' || !/^[A-H]$/.test(id) || ids.has(id)) return null;
    if (!finite(azimuthDeg) || azimuthDeg < 0 || azimuthDeg > 360) return null;
    if (!finite(tiltDeg) || tiltDeg < 0 || tiltDeg > 90) return null;
    if (typeof size !== 'string' || !(level.sizes as string[]).includes(size)) return null;
    if (!whole(since, 0, days)) return null;
    let at: Vec3;
    if (padId === null) {
      // a free spot: only the lab places a telescope freely, and only inside what it allows
      if (mode !== 'lab' || !isPoint(position) || !within(position, bounds.min, bounds.max)) return null;
      at = [position[0], position[1], position[2]];
    } else {
      // a pad holds one telescope, and a level offers some of its site's pads
      if (typeof padId !== 'string' || pads.has(padId)) return null;
      const pad = site.pads.find((q) => q.id === padId);
      if (!pad || !(level.pads.length === 0 || level.pads.includes(padId))) return null;
      if (!isPoint(position) || !near(position, pad.position)) return null;
      pads.add(padId);
      at = [pad.position[0], pad.position[1], pad.position[2]];
    }
    ids.add(id);
    out.push({ id, padId, position: at, azimuthDeg, tiltDeg, size: size as Placement['size'], since });
  }
  return out;
}

/** The marker: null for none, false for a bad one. */
function readClaim(raw: unknown, ctx: RunContext): ClaimDraft | null | false {
  if (raw === null) return null;
  // a "choose one" level has no marker
  if (!isObject(raw) || ctx.level.answer.kind === 'choose') return false;
  const { center, radiusM, sign } = raw;
  if (!isPoint(center) || (sign !== 'void' && sign !== 'dense') || !finite(radiusM)) return false;
  const { min, max } = ctx.site.analysis;
  if (!within(center, min, max)) return false;
  const range = claimRadiusRange(ctx.site);
  if (radiusM < range.min - TOLERANCE || radiusM > range.max + TOLERANCE) return false;
  return { center: [center[0], center[1], center[2]], radiusM, sign };
}

/** The picture choices: undefined for none, false for a bad one. The telescope must be one of the record's. */
function readUi(raw: unknown, ctx: RunContext, placements: readonly SavedPlacement[]): SavedUi | undefined | false {
  if (raw === undefined) return undefined;
  if (!isObject(raw)) return false;
  const { mode, scope, size } = raw;
  if (typeof mode !== 'string' || !(IMAGE_MODES as readonly string[]).includes(mode)) return false;
  if (scope !== null && (typeof scope !== 'string' || !placements.some((p) => p.id === scope))) return false;
  if (size !== null && (typeof size !== 'string' || !(ctx.level.sizes as string[]).includes(size))) return false;
  return { mode: mode as ImageMode, scope, size: size as DetectorSize | null };
}

function readLab(raw: unknown, site: SiteDef): SavedLab | null {
  if (!isObject(raw) || typeof raw.weather !== 'boolean' || typeof raw.revealed !== 'boolean') return null;
  const list = raw.secrets;
  if (!Array.isArray(list) || list.length > LAB_MAX_SECRETS) return null;
  // the lab's editor makes boxes and spheres of three numbers: check that shape before it is trusted
  for (const body of list as unknown[]) {
    if (!isObject(body) || !isObject(body.shape)) return null;
    const shape = body.shape;
    const sizes = shape.kind === 'box' ? shape.size : shape.kind === 'ellipsoid' ? shape.radii : null;
    if (!isPoint(shape.center) || !isPoint(sizes)) return null;
  }
  // What was saved is what the editor made, exactly: a material that is not air or this site's dense one, a
  // size or a place outside the limits is refused, never repaired (`sanitizeSecrets` would replay another
  // experiment under the visitor's own name). Only the names are renumbered, as the editor does.
  if (!secretsAreExact(site, list as Body[])) return null;
  const secrets = sanitizeSecrets(site, list as Body[]);
  if (secrets.length !== list.length) return null;
  return { secrets, weather: raw.weather, revealed: raw.revealed };
}

/** A record read from text, checked against the level it is for; null when it is anything but a
 *  good record for exactly this screen. */
export function parseRun(text: unknown, ctx: RunContext): RunRecord | null {
  if (typeof text !== 'string' || text.length === 0 || text.length > MAX_TEXT) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.v !== RESUME_VERSION) return null;
  if (typeof raw.key !== 'string' || raw.key.length > MAX_KEY || raw.key !== ctx.key) return null;
  const { level, site, mode } = ctx;
  const { days, spent, hints, barometer } = raw;
  if (!whole(days, 0, MAX_RESUME_DAYS) || !whole(spent, 0, MAX_RESUME_SPENT) || !whole(hints, 0, level.hints.length)) return null;
  if (typeof barometer !== 'boolean') return null;
  // a level that does not let the visitor switch the correction has one setting
  if (!level.barometer.toggle && barometer !== !level.barometer.offByDefault) return null;
  const placements = readPlacements(raw.placements, ctx, days);
  if (!placements) return null;
  const claim = readClaim(raw.claim, ctx);
  if (claim === false) return null;
  const ui = readUi(raw.ui, ctx, placements);
  if (ui === false) return null;
  // a checkpoint of a run too long to rebuild: nothing counted, every telescope from day 0
  const { lapsed, tlFrom } = raw;
  if (lapsed !== undefined) {
    if (!whole(lapsed, 1, MAX_RESUME_SPENT) || days !== 0 || placements.some((p) => p.since !== 0)) return null;
  }
  if (tlFrom !== undefined && !whole(tlFrom, 0, days)) return null;
  let lab: SavedLab | undefined;
  if (mode === 'lab') {
    lab = readLab(raw.lab, site) ?? undefined;
    if (!lab) return null;
  }
  // the telescopes now standing have counted at least this many detector-days between them, so
  // a record that claims fewer is raised to it: a saved figure cannot be edited down to nothing
  const floor = placements.reduce((sum, p) => sum + (days - p.since), 0);
  const record: RunRecord = {
    v: RESUME_VERSION, key: raw.key, placements, days, barometer, hints, spent: Math.max(spent, floor), claim,
  };
  if (lab) record.lab = lab;
  if (ui) record.ui = ui;
  if (lapsed !== undefined) record.lapsed = lapsed as number;
  if (tlFrom !== undefined && tlFrom > 0) record.tlFrom = tlFrom as number;
  return record;
}

/** The stored run for this screen, or null (nothing stored, another screen's, unreadable, or bad). */
export function readRun(session: SessionLike | null | undefined, ctx: RunContext): RunRecord | null {
  if (!session) return null;
  try {
    return parseRun(session.getItem(RESUME_KEY), ctx);
  } catch {
    return null;
  }
}

export function writeRun(session: SessionLike | null | undefined, record: RunRecord): boolean {
  if (!session) return false;
  try {
    session.setItem(RESUME_KEY, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function clearRun(session: SessionLike | null | undefined): void {
  if (!session) return;
  try {
    session.removeItem(RESUME_KEY);
  } catch {
    try {
      // a storage that will not remove may still let go of the text
      session.setItem(RESUME_KEY, '');
    } catch {
      // nothing more to try: what is there is checked when it is read
    }
  }
}

/** `sessionStorage`, or null where the browser refuses it (blocked cookies, a sandboxed frame): even
 *  reading `window.sessionStorage` can throw, and so can a write later. */
export function openSession(win: { sessionStorage?: Storage }): SessionLike | null {
  try {
    const storage = win.sessionStorage;
    if (!storage) return null;
    storage.getItem(RESUME_KEY);
    return storage;
  } catch {
    return null;
  }
}

/** The line shown when a run comes back. */
export function pickedUpText(record: { placements: readonly unknown[]; days: number; spent: number; lapsed?: number }): string {
  const plural = (n: number, word: string): string => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;
  if (record.lapsed) {
    // too long to count again in a moment: the telescopes and the spend stay, the counts start over
    const scopes = record.placements.length ? `${plural(record.placements.length, 'telescope')}. ` : '';
    return `Picked up where you left off: ${scopes}Your ${plural(record.lapsed, 'day')} of counts were too many to rebuild, `
      + `so counting starts again at day 0. The ${plural(record.spent, 'detector-day')} you used still count.`;
  }
  const parts: string[] = [];
  if (record.placements.length) parts.push(plural(record.placements.length, 'telescope'));
  if (record.days) parts.push(plural(record.days, 'day'));
  if (!parts.length && record.spent) parts.push(`${plural(record.spent, 'detector-day')} used`);
  return parts.length ? `Picked up where you left off: ${parts.join(', ')}.` : 'Picked up where you left off.';
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const defaultTimers: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/** How long a change waits before it is written, ms. */
export const SAVE_DELAY_MS = 300;

export interface Coalescer {
  /** a change was made: write soon (once, however many changes come before then) */
  schedule(): void;
  /** write now, if a write is waiting or not (the page is going away) */
  flush(): void;
  /** forget a waiting write */
  cancel(): void;
}

/**
 * Writes at most once per `delayMs`, however often `schedule` is called, and so keeps writing, every
 * `delayMs`, through a long run that changes the state many times a second. `work(final)` returns
 * false when it was not yet a good moment to write (the engine was in the middle of a change): it is
 * then tried again after another `delayMs`. `work(true)` is the last chance (a flush) and writes.
 */
export function createCoalescer(work: (final: boolean) => boolean, delayMs: number, timers: Timers = defaultTimers): Coalescer {
  let handle: unknown = null;
  let waiting = false;

  const cancel = (): void => {
    if (waiting) timers.clear(handle);
    waiting = false;
    handle = null;
  };
  const fire = (): void => {
    waiting = false;
    handle = null;
    let done = true;
    try {
      done = work(false);
    } catch {
      done = true;
    }
    if (!done) schedule();
  };
  function schedule(): void {
    if (waiting) return;
    waiting = true;
    handle = timers.set(fire, delayMs);
  }
  return {
    schedule,
    cancel,
    flush() {
      cancel();
      try {
        work(true);
      } catch {
        // saving is a convenience: nothing else depends on it
      }
    },
  };
}
