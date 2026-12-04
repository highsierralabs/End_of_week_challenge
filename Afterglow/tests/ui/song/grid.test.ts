// The song grid's pure helpers: chord names, keyboard movement, preview geometry, and the
// composite edits (duplicate a track, find what an add made).
import { describe, expect, it } from 'vitest';
import { MAX_TRACKS, TICKS_PER_BAR, TICKS_PER_STEP, type Note } from '../../../src/contracts';
import {
  addClip, addSection, addTrack, assignClip, emptySong, findTrack, repairSong, setClipBars, setClipNotes, setTrackParams,
} from '../../../src/state';
import { PREVIEW_MAX_RECTS, chordLine, chordName, moveCell, newClipBars, previewPath, previewRects, suggestedKind } from '../../../src/ui/song/grid';
import { addedId, duplicateTrack } from '../../../src/ui/song/edits';

describe('chord names', () => {
  it('names root and quality', () => {
    expect(chordName({ root: 9, quality: 'min' })).toBe('Am');
    expect(chordName({ root: 5, quality: 'maj' })).toBe('F');
    expect(chordName({ root: 0, quality: 'maj7' })).toBe('Cmaj7');
    expect(chordName({ root: 3, quality: 'min7' })).toBe('D#m7');
    expect(chordName({ root: 7, quality: 'dom7' })).toBe('G7');
  });
  it('lines up a progression in time order, merging repeats, cut after four', () => {
    const c = (at: number, root: number, quality: 'min' | 'maj') => ({ at, len: 16, root, quality });
    expect(chordLine([c(16, 5, 'maj'), c(0, 9, 'min'), c(32, 0, 'maj'), c(48, 7, 'maj')])).toBe('Am F C G');
    expect(chordLine([c(0, 9, 'min'), c(16, 9, 'min'), c(32, 5, 'maj')])).toBe('Am F');
    expect(chordLine([c(0, 0, 'maj'), c(1, 2, 'min'), c(2, 4, 'min'), c(3, 5, 'maj'), c(4, 7, 'maj')])).toBe('C Dm Em F ...');
    expect(chordLine([])).toBe('');
  });
});

describe('moveCell', () => {
  it('moves by arrows and stops at the edges', () => {
    expect(moveCell({ row: 0, col: 0 }, 'ArrowRight', 3, 4)).toEqual({ row: 0, col: 1 });
    expect(moveCell({ row: 0, col: 0 }, 'ArrowLeft', 3, 4)).toEqual({ row: 0, col: 0 });
    expect(moveCell({ row: 2, col: 3 }, 'ArrowDown', 3, 4)).toEqual({ row: 2, col: 3 });
    expect(moveCell({ row: 2, col: 3 }, 'ArrowUp', 3, 4)).toEqual({ row: 1, col: 3 });
  });
  it('jumps with Home and End, to the corners with Ctrl', () => {
    expect(moveCell({ row: 1, col: 2 }, 'Home', 3, 4)).toEqual({ row: 1, col: 0 });
    expect(moveCell({ row: 1, col: 2 }, 'End', 3, 4)).toEqual({ row: 1, col: 3 });
    expect(moveCell({ row: 1, col: 2 }, 'Home', 3, 4, true)).toEqual({ row: 0, col: 0 });
    expect(moveCell({ row: 1, col: 2 }, 'End', 3, 4, true)).toEqual({ row: 2, col: 3 });
  });
  it('ignores other keys and clamps a stale position', () => {
    expect(moveCell({ row: 0, col: 0 }, 'Enter', 3, 4)).toBeNull();
    expect(moveCell({ row: 9, col: 9 }, 'ArrowLeft', 3, 4)).toEqual({ row: 2, col: 3 });
    expect(moveCell({ row: 0, col: 0 }, 'ArrowLeft', 0, 4)).toBeNull();
  });
});

describe('preview geometry', () => {
  const kick = (step: number): Note => ({ t: step * TICKS_PER_STEP, d: TICKS_PER_STEP, p: 0, v: 100 });
  it('spans the section with the clip looped', () => {
    const notes = [kick(0), kick(8)];
    const r = previewRects(notes, 'drums', 1, 4, 100, 24);
    expect(r.length).toBe(8);
    expect(r[0]!.x).toBeCloseTo(0);
    expect(r[2]!.x).toBeCloseTo(25);
    expect(r[1]!.x).toBeCloseTo(12.5);
  });
  it('cuts a clip longer than its section', () => {
    const notes = [kick(0), { ...kick(0), t: TICKS_PER_BAR + 12 }];
    const r = previewRects(notes, 'drums', 2, 1, 100, 24);
    expect(r.length).toBe(1);
  });
  it('puts the kick at the bottom lane and keeps inside the box', () => {
    const [low] = previewRects([kick(0)], 'drums', 1, 1, 100, 24);
    const [high] = previewRects([{ ...kick(0), p: 11 }], 'drums', 1, 1, 100, 24);
    expect(low!.y).toBeGreaterThan(high!.y);
    expect(low!.y + low!.h).toBeLessThanOrEqual(24);
    expect(high!.y).toBeGreaterThanOrEqual(0);
  });
  it('scales melodic clips to their own range, higher pitches higher up', () => {
    const notes: Note[] = [{ t: 0, d: 24, p: 40, v: 90 }, { t: 24, d: 24, p: 76, v: 90 }];
    const r = previewRects(notes, 'sub', 1, 1, 100, 32);
    expect(r[1]!.y).toBeLessThan(r[0]!.y);
    for (const x of r) {
      expect(x.y).toBeGreaterThanOrEqual(0);
      expect(x.y + x.h).toBeLessThanOrEqual(32.0001);
      expect(x.x + x.w).toBeLessThanOrEqual(100.0001);
    }
  });
  // The reviewer's demonstration (shots/review-ui-a/editors.test.ts, finding A21), kept as written.
  it('a dense repeating preview shows that the last bar plays', () => {
    const note = (t: number, p: number): Note => ({ t, d: 1, p, v: 100 });
    const notes = Array.from({ length: 64 }, (_, i) => note(i, 60));
    const rects = previewRects(notes, 'sub', 1, 16, 160, 32);
    expect(rects.some(r => r.x >= 150)).toBe(true);
  });
  it('spreads a capped preview evenly: every bar of a long section is drawn', () => {
    const notes: Note[] = Array.from({ length: 256 }, (_, i) => ({ t: i % TICKS_PER_BAR, d: 1, p: 40 + (i % 30), v: 90 }));
    const rects = previewRects(notes, 'sub', 1, 16, 160, 32);
    expect(rects.length).toBeLessThanOrEqual(PREVIEW_MAX_RECTS);
    for (let bar = 0; bar < 16; bar++) expect(rects.some(r => r.x >= bar * 10 && r.x < (bar + 1) * 10)).toBe(true);
  });
  it('caps the rectangles and draws nothing for no notes', () => {
    const dense: Note[] = Array.from({ length: 64 }, (_, i) => ({ t: (i % 16) * TICKS_PER_STEP, d: 3, p: 36 + (i % 24), v: 90 }));
    // 64 notes over 16 passes is 1,024 starts: every second one is drawn (revision 2, finding A21).
    const capped = previewRects(dense, 'sub', 1, 16, 100, 32);
    expect(capped.length).toBeLessThanOrEqual(PREVIEW_MAX_RECTS);
    expect(capped.length).toBe(512);
    expect(previewPath([], 'sub', 1, 4, 100, 32)).toBe('');
    expect(previewPath([kick(0)], 'drums', 1, 1, 100, 24)).toMatch(/^M0 [\d.]+h[\d.]+v[\d.]+h-[\d.]+z$/);
  });
});

describe('song grid edits', () => {
  it('suggests the instrument src/state uses', () => {
    expect(suggestedKind('drums')).toBe('drums');
    expect(suggestedKind('keys')).toBe('fm');
    expect(suggestedKind('lead')).toBe('sub');
    const s = addTrack(emptySong(), 'keys');
    expect(s.tracks[s.tracks.length - 1]!.kind).toBe(suggestedKind('keys'));
  });
  it('picks a new clip length that fits the section', () => {
    expect(newClipBars(1)).toBe(1);
    expect(newClipBars(3)).toBe(2);
    expect(newClipBars(4)).toBe(4);
    expect(newClipBars(16)).toBe(4);
  });
  it('finds what an add made', () => {
    const a = emptySong();
    const b = addSection(a);
    expect(addedId(a.sections, b.sections)).toBe(b.sections[1]!.id);
    expect(addedId(a.sections, a.sections)).toBeUndefined();
  });
  it('duplicates a track with its clips, sound and assignments, below it', () => {
    let song = emptySong();
    song = addSection(song);
    const bass = song.tracks[1]!;
    const first = bass.clips[0]!;
    song = setClipNotes(song, bass.id, first.id, [{ t: 0, d: 24, p: 45, v: 100 }]);
    song = addClip(song, bass.id, 2);
    const second = findTrack(song, bass.id)!.clips[1]!;
    song = setClipBars(song, bass.id, second.id, 2);
    song = setClipNotes(song, bass.id, second.id, [{ t: 96, d: 12, p: 48, v: 80 }]);
    song = assignClip(song, song.sections[1]!.id, bass.id, second.id);
    song = setTrackParams(song, bass.id, { 'filter.cutoff': 400 }, 'Test bass');

    const out = duplicateTrack(song, bass.id);
    expect(out.tracks.length).toBe(song.tracks.length + 1);
    const copy = out.tracks[2]!;
    expect(out.tracks[1]!.id).toBe(bass.id);
    expect(copy.name).toBe(`${bass.name} copy`);
    expect(copy.preset).toBe('Test bass');
    expect(copy.params).toEqual({ 'filter.cutoff': 400 });
    expect(copy.clips.map((c) => [c.bars, c.notes])).toEqual(findTrack(song, bass.id)!.clips.map((c) => [c.bars, c.notes]));
    expect(copy.clips.every((c) => !findTrack(song, bass.id)!.clips.some((o) => o.id === c.id))).toBe(true);
    expect(out.sections[0]!.clips[copy.id]).toBe(copy.clips[0]!.id);
    expect(out.sections[1]!.clips[copy.id]).toBe(copy.clips[1]!.id);
    expect(repairSong(JSON.parse(JSON.stringify(out)))).toEqual(out);
    // The original is untouched.
    expect(song.tracks.length).toBe(2);
  });
  it('does nothing when the song is full or the track is unknown', () => {
    let song = emptySong();
    while (song.tracks.length < MAX_TRACKS) song = addTrack(song, 'lead');
    expect(duplicateTrack(song, song.tracks[0]!.id)).toBe(song);
    expect(duplicateTrack(emptySong(), 'nope')).toEqual(expect.objectContaining({ v: 1 }));
  });
});
