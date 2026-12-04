// Tests for the piano roll's logic (src/ui/editors/roll.ts) and the editors' time helpers
// (time.ts): snapping at every grid setting, hit-testing, moves clamped to the clip, resizes that
// never go below a tick, marquee selection, duplicate, velocity and the playhead.
//
// Before changing it: the selection is a set of note keys because the store re-sorts notes after
// every edit; the "keys match the store" test pins that the notes returned here are in the
// store's own order.

import { describe, expect, it } from 'vitest';
import { type Note, type Song, type SongKey } from '../../../src/contracts';
import { emptySong, setClipNotes } from '../../../src/state';
import { buildRows } from '../../../src/ui/editors/rows';
import {
  addAt, clampView, dragMove, dragResize, drawLength, duplicate, hitNote, marquee, moveBy, noteKey, normalizeNotes,
  pinchView, removeAt, selectedIndices, transposeAll, velocityBy, velocityTo, zoomTime, type RollView,
} from '../../../src/ui/editors/roll';
import { SNAP_OPTIONS, clipPlayhead, lengthLabel, positionLabel, snapFloor, snapRound } from '../../../src/ui/editors/time';

const key: SongKey = { root: 9, scale: 'minor' };
const CLIP = 96;
const notes: Note[] = [
  { t: 0, d: 12, p: 69, v: 100 },
  { t: 24, d: 6, p: 72, v: 80 },
  { t: 48, d: 24, p: 64, v: 110 },
];

describe('snapping', () => {
  it('floors and rounds at every grid setting', () => {
    const cases: Record<number, [number, number]> = { 12: [12, 24], 6: [18, 18], 3: [18, 18], 8: [16, 16], 4: [16, 20] };
    for (const o of SNAP_OPTIONS) {
      const [floor, round] = cases[o.ticks]!;
      expect(snapFloor(19, o.ticks)).toBe(floor);
      expect(snapRound(19, o.ticks)).toBe(round);
      expect(snapFloor(o.ticks * 5, o.ticks)).toBe(o.ticks * 5);
    }
  });

  it('labels positions and lengths in words', () => {
    expect(positionLabel(0)).toBe('bar 1, beat 1');
    expect(positionLabel(96 + 24 + 6)).toBe('bar 2, beat 2, step 2');
    expect(positionLabel(4)).toBe('bar 1, beat 1, step 1 and 4 ticks');
    expect(lengthLabel(6)).toBe('1 step');
    expect(lengthLabel(48)).toBe('2 beats');
    expect(lengthLabel(4)).toBe('4 ticks');
  });
});

describe('hit-testing', () => {
  const rows = buildRows(key, false);
  const view: RollView = { tick0: 0, pxPerTick: 4, row0: rows.indexOf(80), rowH: 20 };
  const yOf = (p: number) => (rows.indexOf(p) - view.row0) * view.rowH + view.rowH / 2;

  it('finds the body and the end handle', () => {
    expect(hitNote(notes, rows, view, 10, yOf(69), false)).toEqual({ index: 0, part: 'body' });
    expect(hitNote(notes, rows, view, 47, yOf(69), false)).toEqual({ index: 0, part: 'end' });
    expect(hitNote(notes, rows, view, 70, yOf(69), false)).toBeNull();
    expect(hitNote(notes, rows, view, 10, yOf(70), false)).toBeNull();
  });

  it('gives a finger room around short notes', () => {
    // Note 1 spans x 96..120; a touch 8 px short of it still finds it, and past its end grabs the handle.
    expect(hitNote(notes, rows, view, 89, yOf(72), true)?.index).toBe(1);
    expect(hitNote(notes, rows, view, 131, yOf(72), true)).toEqual({ index: 1, part: 'end' });
    expect(hitNote(notes, rows, view, 89, yOf(72), false)).toBeNull();
  });
});

describe('edits', () => {
  it('adds a note cut at the clip end and selects it', () => {
    const e = addAt(notes, 90, 60, 12, 100, CLIP);
    expect(e.notes.find((n) => n.t === 90)).toEqual({ t: 90, d: 6, p: 60, v: 100 });
    expect(e.selection.has(noteKey({ t: 90, d: 6, p: 60, v: 100 }))).toBe(true);
  });

  it('draws a length of at least one grid step', () => {
    expect(drawLength(24, 25, 6, CLIP)).toBe(6);
    expect(drawLength(24, 47, 6, CLIP)).toBe(24);
    expect(drawLength(24, 500, 6, CLIP)).toBe(72);
  });

  it('a move that would leave the clip is clamped, keeping the group together', () => {
    const e = moveBy(notes, [0, 2], 200, 0, CLIP, key, false);
    const moved = e.notes.filter((n) => e.selection.has(noteKey(n)));
    expect(Math.max(...moved.map((n) => n.t + n.d))).toBe(CLIP);
    expect(moved.map((n) => n.t).sort((a, b) => a - b)).toEqual([24, 72]);
    const back = moveBy(notes, [1, 2], -100, 0, CLIP, key, false);
    expect(Math.min(...back.notes.filter((n) => back.selection.has(noteKey(n))).map((n) => n.t))).toBe(0);
  });

  it('a drag snaps the grabbed note and moves pitch in key when locked', () => {
    const e = dragMove(notes, [0, 1], 0, 7, 71, 6, CLIP, key, true);
    const moved = e.notes.filter((n) => e.selection.has(noteKey(n)));
    expect(moved).toContainEqual({ t: 6, d: 12, p: 71, v: 100 });
    expect(moved).toContainEqual({ t: 30, d: 6, p: 74, v: 80 });
    const free = dragMove(notes, [0], 0, 0, 70, 6, CLIP, key, false);
    expect(free.notes).toContainEqual({ t: 0, d: 12, p: 70, v: 100 });
  });

  it('key lock on allows only key notes; off allows all', () => {
    for (const target of [61, 66, 68, 70]) {
      const locked = dragMove(notes, [0], 0, 0, target, 6, CLIP, key, true);
      for (const n of locked.notes) if (locked.selection.has(noteKey(n))) expect([9, 11, 0, 2, 4, 5, 7]).toContain(n.p % 12);
      const free = dragMove(notes, [0], 0, 0, target, 6, CLIP, key, false);
      expect(free.notes.some((n) => n.p === target)).toBe(true);
    }
  });

  it('resize never goes below one tick, nor past the clip', () => {
    const short = [{ t: 10, d: 1, p: 60, v: 100 }];
    expect(dragResize(short, [0], 0, -500, 6, CLIP).notes[0]!.d).toBe(1);
    expect(dragResize(notes, [0], 0, -500, 6, CLIP).notes[0]!.d).toBe(6);
    expect(dragResize(notes, [2], 2, 500, 6, CLIP).notes.find((n) => n.p === 64)!.d).toBe(48);
    expect(dragResize(notes, [0], 0, 13, 6, CLIP).notes[0]!.d).toBe(24);
  });

  it('marquee selection picks what it covers', () => {
    const rows = buildRows(key, false);
    const r = (p: number) => rows.indexOf(p);
    expect(marquee(notes, rows, 0, 30, r(72), r(69) + 1)).toEqual([0, 1]);
    expect(marquee(notes, rows, 13, 23, r(72), r(64) + 1)).toEqual([]);
    expect(marquee(notes, rows, 60, 61, r(64) + 0.5, r(64) + 0.6)).toEqual([2]);
  });

  it('duplicates after the selection and cuts at the clip end', () => {
    const e = duplicate(notes, [0, 1], CLIP)!;
    expect(e.notes).toHaveLength(5);
    expect([...e.selection]).toEqual([noteKey({ t: 30, d: 12, p: 69, v: 100 }), noteKey({ t: 54, d: 6, p: 72, v: 80 })]);
    expect(duplicate([{ t: 48, d: 48, p: 60, v: 1 }], [0], CLIP)).toBeNull();
  });

  it('removes and sets velocities', () => {
    expect(removeAt(notes, [1]).notes).toHaveLength(2);
    expect(velocityTo(notes, [0, 1], 300).notes.slice(0, 2).map((n) => n.v)).toEqual([127, 127]);
    expect(velocityBy(notes, [2], -200).notes[2]!.v).toBe(1);
  });

  it('transposes a clip in key, or refuses when a note would leave the keyboard', () => {
    expect(transposeAll(notes, 1, key, true)!.map((n) => n.p)).toEqual([71, 74, 65]);
    expect(transposeAll([{ t: 0, d: 1, p: 126, v: 1 }], 12, key, false)).toBeNull();
  });

  it('notes come back in the store order, so selection keys survive a commit', () => {
    const song = emptySong();
    const track = song.tracks[1]!;
    const clip = track.clips[0]!;
    const e = moveBy(normalizeNotes(notes), [0], 40, 2, CLIP, key, true);
    const next = setClipNotes(song, track.id, clip.id, e.notes);
    const stored = next.tracks[1]!.clips[0]!.notes;
    expect(stored).toEqual(e.notes);
    expect(selectedIndices(stored, e.selection)).toHaveLength(1);
  });
});

describe('view', () => {
  it('zooms around the pointer and clamps to the clip', () => {
    const v: RollView = { tick0: 0, pxPerTick: 2, row0: 0, rowH: 20 };
    const z = zoomTime(v, 2, 100, 0.5, 20);
    expect(z.pxPerTick).toBe(4);
    expect(z.tick0 + 100 / z.pxPerTick).toBeCloseTo(50);
    const c = clampView({ ...v, tick0: 500, row0: -3 }, 100, 200, 96, 128);
    expect(c.tick0).toBe(46);
    expect(c.row0).toBe(0);
  });

  it('a pinch keeps the point under the fingers', () => {
    const v: RollView = { tick0: 10, pxPerTick: 2, row0: 5, rowH: 20 };
    const a = { mid: { x: 100, y: 100 }, span: { x: 100, y: 10 } };
    const b = { mid: { x: 100, y: 100 }, span: { x: 200, y: 10 } };
    const z = pinchView(v, a, b, { minPx: 0.5, maxPx: 20, minRow: 14, maxRow: 64 });
    expect(z.pxPerTick).toBe(4);
    expect(z.rowH).toBe(20);
    expect(z.tick0 + 100 / 4).toBeCloseTo(10 + 100 / 2);
  });
});

describe('playhead', () => {
  const song: Song = emptySong();
  const track = song.tracks[0]!;
  const clip = track.clips[0]!;
  it('is the section position modulo the clip length, only while this clip plays', () => {
    expect(clipPlayhead({ playing: true, section: 0, tick: 200, songTick: 200 }, song, track.id, clip.id, 96)).toBe(8);
    expect(clipPlayhead({ playing: false, section: 0, tick: 200, songTick: 200 }, song, track.id, clip.id, 96)).toBeNull();
    expect(clipPlayhead({ playing: true, section: 0, tick: 5, songTick: 5 }, song, track.id, 'other', 96)).toBeNull();
    expect(clipPlayhead({ playing: true, section: 3, tick: 5, songTick: 5 }, song, track.id, clip.id, 96)).toBeNull();
  });
});
