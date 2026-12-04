// How an editor writes a clip's notes to the store: once per gesture or key, and only when that is
// still right. A gesture computes its result from the notes as they were when it began; if the
// clip changed meanwhile (an Undo by keyboard during a drag, a change from another view), writing
// that result would quietly undo the change, so the write is refused as stale. An edit that would
// take the clip past its note cap is refused as full and the visitor is told; an older store
// dropped a different note to fit, and the current one refuses such an edit without a word.
//
// Before changing it: the cap and the test for it are the state layer's (MAX_CLIP_NOTES and
// roomForNotes in src/state). At the cap the state layer returns the song unchanged rather than
// drop a note, so an editor must ask first, here, and tell the visitor the clip is full.

import { type Clip, type Note } from '../../contracts';
import { MAX_CLIP_NOTES, findClip, roomForNotes, setClipNotes, type Store } from '../../state';

/** The most notes a clip holds: the state layer's cap, re-exported for the editors' messages. */
export const CLIP_NOTE_CAP = MAX_CLIP_NOTES;

/** True when replacing a clip's notes with `after` notes fits: no growth past the cap. */
export function roomFor(clip: Clip, after: number): boolean {
  const extra = after - clip.notes.length;
  return extra <= 0 || roomForNotes(clip, extra);
}

/** Same notes in the same order (the store keeps them sorted), by value. */
export function sameNotes(a: readonly Note[], b: readonly Note[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x.t !== y.t || x.p !== y.p || x.d !== y.d || x.v !== y.v) return false;
  }
  return true;
}

/** The clip's notes in the store right now, or null if the clip is gone. */
export function currentNotes(store: Store, trackId: string, clipId: string): readonly Note[] | null {
  return findClip(store.song.peek(), trackId, clipId)?.notes ?? null;
}

export type CommitResult = 'done' | 'stale' | 'full';

/**
 * Write `notes` to the clip as one undo step, if the clip still holds `base` (the notes the edit
 * was computed from) and the result fits under the cap. Nothing is written otherwise.
 */
export function commitNotes(store: Store, trackId: string, clipId: string, base: readonly Note[], notes: readonly Note[], label: string): CommitResult {
  const clip = findClip(store.song.peek(), trackId, clipId);
  if (!clip || !sameNotes(clip.notes, base)) return 'stale';
  if (!roomFor(clip, notes.length)) return 'full';
  store.edit(label, (s) => setClipNotes(s, trackId, clipId, notes));
  return 'done';
}

/** What the editors say when an edit is refused. */
export const REFUSED: Readonly<Record<Exclude<CommitResult, 'done'>, string>> = {
  stale: 'The clip changed while you were editing, so that edit was not made.',
  full: `This clip is full: it holds ${CLIP_NOTE_CAP.toLocaleString('en')} notes. Remove some to add more.`,
};
