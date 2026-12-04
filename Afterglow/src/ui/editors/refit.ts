// When the piano roll fits its view to the clip again although the clip itself stayed the same:
// after its notes were replaced wholesale from outside the roll (the composer's "Write this part",
// an Undo or Redo of such a fill, a transpose from the toolbar), so the new notes are not left
// out of sight, for instance a bass line below the rows a phone shows.
//
// Before changing it: an edit the roll made itself (drawing, moving, resizing, deleting a note
// by hand) must never move the view, because it would scroll the roll under the visitor's
// finger. The roll tells this function which notes it last wrote; anything else is from outside.

import { type Note } from '../../contracts';
import { sameNotes } from './commit';
import { type RowModel } from './rows';
import { type RollView } from './roll';

/** The lowest and highest pitch with a row at least partly in view, inclusive. */
export interface PitchRange {
  lo: number;
  hi: number;
}

/** The pitches of the rows at least partly inside a roll area `areaH` px tall (row 0 is the highest pitch). */
export function visiblePitches(rows: RowModel, view: Pick<RollView, 'row0' | 'rowH'>, areaH: number): PitchRange {
  const top = Math.max(0, Math.floor(view.row0));
  const bottom = Math.max(top, Math.ceil(view.row0 + areaH / Math.max(1, view.rowH)) - 1);
  return { lo: rows.pitchAt(bottom), hi: rows.pitchAt(top) };
}

export interface RefitInput {
  /** The clip's notes when the roll last looked (same clip id). */
  before: readonly Note[];
  /** The clip's notes now. */
  after: readonly Note[];
  /** The notes the roll itself last wrote to this clip, or null. */
  own: readonly Note[] | null;
  /** The pitches in view before the change. */
  visible: PitchRange;
}

/**
 * True when the roll should fit its view to the clip's notes again: the notes changed from
 * outside the roll, and either the clip was empty before or none of the new notes is on a row in
 * view. Never for the roll's own edits, never for an emptied clip, never when nothing changed.
 */
export function shouldRefit({ before, after, own, visible }: RefitInput): boolean {
  if (after.length === 0) return false;
  if (sameNotes(before, after)) return false;
  if (own && sameNotes(own, after)) return false;
  if (before.length === 0) return true;
  return !after.some((n) => n.p >= visible.lo && n.p <= visible.hi);
}
