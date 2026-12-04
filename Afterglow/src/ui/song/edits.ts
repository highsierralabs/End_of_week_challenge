// Song edits the grid needs that are made of several src/state operations: duplicating a track
// with its clips and assignments, finding what an add created so it can be selected, and saying
// what changing a track's instrument would do to its notes before the visitor applies it. Each is
// still a pure function of a Song, applied through one `store.edit`, so it is one undo step.
//
// Before changing it: never build a Song here by hand; compose the operations src/state exports,
// which keep ids unique and the data valid.

import { DRUM_LANES, MAX_TRACKS, type InstrumentKind, type Song } from '../../contracts';
import {
  addClip, addTrack, assignClip, findTrack, moveTrack, renameClip, renameTrack, setArp, setClipBars,
  setClipNotes, setMix, setTrackKind, setTrackParams,
} from '../../state';

/** A copy of the track (sound, mix, arpeggiator, every clip and where it plays), placed just below it. */
export function duplicateTrack(song: Song, trackId: string): Song {
  const src = findTrack(song, trackId);
  if (!src || song.tracks.length >= MAX_TRACKS) return song;
  let next = addTrack(song, src.role, src.kind);
  if (next === song) return song;
  const made = next.tracks[next.tracks.length - 1]!;
  const id = made.id;
  const clipIds = new Map<string, string>();
  src.clips.forEach((clip, i) => {
    let clipId: string;
    if (i === 0) {
      clipId = made.clips[0]!.id;
    } else {
      const before = findTrack(next, id)!.clips.length;
      next = addClip(next, id, clip.bars);
      clipId = findTrack(next, id)!.clips[before]!.id;
    }
    next = setClipBars(next, id, clipId, clip.bars);
    next = renameClip(next, id, clipId, clip.name);
    next = setClipNotes(next, id, clipId, clip.notes);
    clipIds.set(clip.id, clipId);
  });
  for (const s of song.sections) {
    const from = s.clips[trackId];
    const to = from === undefined ? undefined : clipIds.get(from);
    if (to !== undefined) next = assignClip(next, s.id, id, to);
  }
  next = renameTrack(next, id, `${src.name.slice(0, 35).trimEnd()} copy`);
  next = setTrackParams(next, id, src.params, src.preset);
  next = setMix(next, id, { ...src.mix, solo: false });
  next = setArp(next, id, src.arp);
  next = moveTrack(next, id, song.tracks.indexOf(src) + 1);
  return next;
}

/** The id in `after` that `before` did not have: what an add or duplicate made. */
export function addedId(before: readonly { id: string }[], after: readonly { id: string }[]): string | undefined {
  const old = new Set(before.map((x) => x.id));
  return after.find((x) => !old.has(x.id))?.id;
}

/** What changing a track's instrument does to its notes. */
export interface KindChangeNotes {
  /** Melody to drum hits, drum hits to melody, or nothing that changes a note. */
  change: 'toDrums' | 'fromDrums' | null;
  /** Notes above the drum lanes, which all land on the last lane. */
  clamped: number;
  /** Notes that disappear because they land on the same hit as another. */
  merged: number;
}

/**
 * What `setTrackKind(song, trackId, kind)` would do to the track's notes, measured by doing it:
 * the same rule the store applies, so the warning cannot disagree with the result.
 */
export function kindChangeNotes(song: Song, trackId: string, kind: InstrumentKind): KindChangeNotes {
  const none: KindChangeNotes = { change: null, clamped: 0, merged: 0 };
  const track = findTrack(song, trackId);
  if (!track || track.kind === kind) return none;
  const count = (clips: readonly { notes: readonly unknown[] }[]) => clips.reduce((n, c) => n + c.notes.length, 0);
  const before = count(track.clips);
  if (before === 0) return none;
  if (track.kind === 'drums') return kind === 'drums' ? none : { change: 'fromDrums', clamped: 0, merged: 0 };
  if (kind !== 'drums') return none;
  const top = DRUM_LANES.length - 1;
  let clamped = 0;
  for (const c of track.clips) for (const n of c.notes) if (n.p > top) clamped++;
  const after = count(findTrack(setTrackKind(song, trackId, kind), trackId)?.clips ?? []);
  return { change: 'toDrums', clamped, merged: Math.max(0, before - after) };
}

/** The warning for a kind change, in a sentence or two; empty when no note changes. */
export function kindChangeWarning(n: KindChangeNotes): string {
  if (n.change === 'fromDrums') return 'Its drum hits become very low notes.';
  if (n.change !== 'toDrums') return '';
  const plural = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;
  const details: string[] = [];
  if (n.clamped > 0) details.push(`${plural(n.clamped, 'note', 'notes')} above the twelve drum lanes all land on the last lane`);
  if (n.merged > 0) details.push(`${plural(n.merged, 'note is', 'notes are')} lost where hits land on the same step`);
  return details.length ? `Its notes become drum hits: ${details.join(', and ')}.` : 'Its notes become drum hits.';
}
