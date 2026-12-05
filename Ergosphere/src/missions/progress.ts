// Which missions this visitor has completed, kept in the browser's local storage (plan T30).
//
// The one thing to know before changing anything: storage is untrusted (another build, an
// extension or the visitor may have written anything there) and may be missing or forbidden.
// Reading never throws and keeps only entries that name a known mission with a boolean; writing
// never throws and says whether it worked. Nothing here records a time: completion is a mark,
// not a log.
import { type StorageLike } from '../state/persist';

/** Its own key, apart from the store's, so a reset of preferences does not wipe the marks. */
export const PROGRESS_KEY = 'ergosphere.missions.v1';

export interface MissionMark {
  /** Every bonus goal was met too, on some winning attempt. */
  readonly bonus: boolean;
}

export interface Progress {
  readonly done: Readonly<Record<string, MissionMark>>;
}

export const NO_PROGRESS: Progress = { done: {} };

/** The marks in `storage`, keeping only well-formed entries for the given mission ids. */
export function readProgress(storage: StorageLike | null, known: readonly string[]): Progress {
  if (!storage) return NO_PROGRESS;
  let raw: unknown;
  try {
    const text = storage.getItem(PROGRESS_KEY);
    if (text === null) return NO_PROGRESS;
    raw = JSON.parse(text);
  } catch {
    return NO_PROGRESS;
  }
  if (typeof raw !== 'object' || raw === null) return NO_PROGRESS;
  const done = (raw as { done?: unknown }).done;
  if (typeof done !== 'object' || done === null || Array.isArray(done)) return NO_PROGRESS;
  const out: Record<string, MissionMark> = {};
  for (const id of known) {
    if (!Object.prototype.hasOwnProperty.call(done, id)) continue;
    const mark = (done as Record<string, unknown>)[id];
    if (typeof mark === 'object' && mark !== null && typeof (mark as { bonus?: unknown }).bonus === 'boolean') out[id] = { bonus: (mark as { bonus: boolean }).bonus };
  }
  return { done: out };
}

/** Progress with a won attempt recorded. A bonus once earned stays earned. */
export function withWin(progress: Progress, id: string, bonus: boolean): Progress {
  const before = progress.done[id];
  return { done: { ...progress.done, [id]: { bonus: bonus || (before?.bonus ?? false) } } };
}

/** Write the marks; false when storage refused or is not there. */
export function writeProgress(storage: StorageLike | null, progress: Progress): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PROGRESS_KEY, JSON.stringify({ v: 1, done: progress.done }));
    return true;
  } catch {
    return false;
  }
}
