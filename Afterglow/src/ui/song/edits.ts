// Song edits the grid needs that are made of several src/state operations: duplicating a track
// with its clips and assignments, and finding what an add created so it can be selected. Each is
// still a pure function of a Song, applied through one `store.edit`, so it is one undo step.
//
// Before changing it: never build a Song here by hand; compose the operations src/state exports,
// which keep ids unique and the data valid.

import { MAX_TRACKS, type Song } from '../../contracts';
import {
  addClip, addTrack, assignClip, findTrack, moveTrack, renameClip, renameTrack, setArp, setClipBars,
  setClipNotes, setMix, setTrackParams,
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
