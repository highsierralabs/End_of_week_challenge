/** Exercises editor commits through the public state API. A refused gesture must preserve the original snapshot. */
import { expect, it } from 'vitest';
import { MAX_TRACKS, type Note } from '../../src/contracts';
import {
  MAX_CLIP_NOTES, addClip, addNote, addSection, addTrack, assignClip, createStorage, createStore,
  duplicateClip, duplicateTrack, emptySong, findClip, moveNotes, resizeNotes, roomForNotes,
  setArp, setClipBars, setClipNotes, setMix, setNoteVelocity, setTrackParams, toggleStep,
} from '../../src/state';
import { assertSong, freeze } from './invariants';

function denseNotes(count: number): Note[] {
  return Array.from({ length: count }, (_, i) => ({ t: 1 + Math.floor(i / 128), p: i % 128, d: 1, v: 100 }));
}

it('adding at the cap preserves every existing note', () => {
  const song = emptySong();
  const track = song.tracks[1]!;
  const id = track.clips[0]!.id;
  const full = denseNotes(2048);
  const before = freeze(setClipNotes(song, track.id, id, full));
  const first = { t: 0, p: 60, d: 6, v: 100 };
  const after = setClipNotes(before, track.id, id, [first, ...full]);
  const saved = findClip(after, track.id, id)!.notes;
  expect(after).toBe(before);
  expect(saved).toHaveLength(2048);
  expect(saved.some(n => n.t === 0 && n.p === 60)).toBe(false);
  expect(saved.filter(n => n.t === 16 && n.p === 127)).toEqual([full[2047]]);
  expect(saved).toStrictEqual(full);
  expect(addNote(before, track.id, id, first)).toBe(before);
});

it('accepts edits that fit and refuses overflow for the whole gesture', () => {
  const song = emptySong();
  const track = song.tracks[1]!;
  const id = track.clips[0]!.id;
  const half = denseNotes(MAX_CLIP_NOTES / 2);
  const base = setClipNotes(song, track.id, id, half);
  const doubled = setClipBars(base, track.id, id, 2);
  const full = findClip(doubled, track.id, id)!;
  expect(MAX_CLIP_NOTES).toBe(2048);
  expect(full.bars).toBe(2);
  expect(full.notes).toStrictEqual([...half, ...half.map(n => ({ ...n, t: n.t + 96 }))]);
  expect(roomForNotes(full, 0)).toBe(true);
  expect(roomForNotes(full, 1)).toBe(false);
  expect(roomForNotes(track.clips[0]!, MAX_CLIP_NOTES)).toBe(true);
  for (const count of [-1, 0.5, NaN, Infinity]) expect(roomForNotes(track.clips[0]!, count)).toBe(false);
  expect(setClipBars(base, track.id, id, 4)).toBe(base);
  expect(setClipNotes(base, track.id, id, denseNotes(MAX_CLIP_NOTES + 1))).toBe(base);

  // Normalizing an exact duplicate still leaves space for every distinct note.
  const replacement = { ...full.notes[0]!, v: 55 };
  const fit = setClipNotes(doubled, track.id, id, [replacement, replacement, ...full.notes.slice(1)]);
  expect(findClip(fit, track.id, id)!.notes).toStrictEqual([replacement, ...full.notes.slice(1)]);
  const copied = duplicateClip(doubled, track.id, id);
  expect(copied.tracks[1]!.clips[1]!.notes).toStrictEqual(full.notes);

  const drum = song.tracks[0]!;
  const dc = drum.clips[0]!.id;
  const hits = Array.from({ length: MAX_CLIP_NOTES }, (_, i) => ({
    t: Math.floor(i / 127), p: 0, d: 1, v: 1 + i % 127,
  }));
  const drums = setClipNotes(song, drum.id, dc, hits);
  expect(toggleStep(drums, drum.id, dc, 1, 0)).toBe(drums);
  const cleared = toggleStep(drums, drum.id, dc, 0, 0);
  expect(findClip(cleared, drum.id, dc)!.notes).toStrictEqual(hits.filter(n => n.t >= 6));
});

it('clears every onset in one drum cell and preserves adjacent hits', () => {
  const song = emptySong();
  const drum = song.tracks[0]!;
  const id = drum.clips[0]!.id;
  const hit = (t: number, p: number): Note => ({ t, p, d: 6, v: 100 });
  const kept = [hit(5, 1), hit(7, 2), hit(12, 1)];
  const before = freeze(setClipNotes(song, drum.id, id, [...kept, hit(7, 1), hit(11, 1)]));
  const cleared = toggleStep(before, drum.id, id, 1, 1);
  expect(findClip(cleared, drum.id, id)!.notes).toStrictEqual(kept);
  const restored = toggleStep(cleared, drum.id, id, 1, 1);
  expect(findClip(restored, drum.id, id)!.notes).toStrictEqual([kept[0], hit(6, 1), kept[1], kept[2]]);
});

it('matches all four note fields after a re-sort', () => {
  const song = emptySong();
  const track = song.tracks[1]!;
  const id = track.clips[0]!.id;
  const target = { t: 12, p: 60, d: 4, v: 70 };
  const longer = { ...target, d: 5 };
  const louder = { ...target, v: 71 };
  const early = { ...target, t: 0 };
  const before = setClipNotes(song, track.id, id, [early, longer, louder, target]);
  const later = { ...early, t: 24 };
  const sorted = moveNotes(before, track.id, id, [0], 24, 0);
  const moved = moveNotes(sorted, track.id, id, [{ ...target }], 6, 0);
  const resized = resizeNotes(moved, track.id, id, new Set([{ ...target, t: 18 }]), 2);
  const current = { ...target, t: 18, d: 6 };
  const edited = setNoteVelocity(resized, track.id, id, [current], 99);
  expect(findClip(edited, track.id, id)!.notes).toStrictEqual([longer, louder, { ...current, v: 99 }, later]);
  expect(moveNotes(edited, track.id, id, [target], 6, 0)).toBe(edited);
  expect(resizeNotes(edited, track.id, id, [target], 1)).toBe(edited);
  expect(setNoteVelocity(edited, track.id, id, [target], 30)).toBe(edited);
});

it('duplicates the track and its section assignments in one undo step', () => {
  let song = emptySong();
  const track = song.tracks[0]!;
  const first = track.clips[0]!;
  song = toggleStep(song, track.id, first.id, 3, 1);
  song = addClip(song, track.id, 2);
  const second = song.tracks[0]!.clips[1]!;
  song = toggleStep(song, track.id, second.id, 5, 22);
  song = addSection(addSection(song));
  song = assignClip(song, song.sections[1]!.id, track.id, second.id);
  song = setTrackParams(song, track.id, { tone: 75 }, 'Bright');
  song = setMix(song, track.id, { pan: 0.5, solo: true });
  song = freeze(setArp(song, track.id, { on: true, gate: 0.75 }));
  const store = createStore({ initial: song, storage: createStorage() });
  try {
    store.edit('Duplicate track', s => duplicateTrack(s, track.id));
    const result = store.song.peek();
    assertSong(result);
    const [original, copy, bass] = result.tracks;
    expect(original).toBe(song.tracks[0]);
    expect(bass).toBe(song.tracks[1]);
    expect(result.tracks).toHaveLength(3);
    const copiedClips = copy!.clips;
    expect(copy).toStrictEqual({
      ...original, id: copy!.id, name: 'Drums copy', mix: { ...original!.mix, solo: false },
      clips: original!.clips.map((clip, i) => ({ ...clip, id: copiedClips[i]!.id })),
    });
    expect(result.sections.map(s => s.clips)).toStrictEqual([
      { ...song.sections[0]!.clips, [copy!.id]: copiedClips[0]!.id },
      { ...song.sections[1]!.clips, [copy!.id]: copiedClips[1]!.id },
      song.sections[2]!.clips,
    ]);
    store.undo();
    expect(store.song.peek()).toBe(song);
    expect(store.canUndo.peek()).toBe(false);
  } finally { store.dispose(); }
  expect(duplicateTrack(song, 'missing')).toBe(song);
  while (song.tracks.length < MAX_TRACKS) song = addTrack(song, 'bass');
  expect(duplicateTrack(song, track.id)).toBe(song);
});
