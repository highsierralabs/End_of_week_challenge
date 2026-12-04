// Regression tests for the findings of the view-layer review (docs/reviews/ui-review-a-20261203.md)
// that belong to the clip editors: A1, A3, A10, A11, A12, A13, A15 and A16. Where the reviewer
// wrote a demonstration (shots/review-ui-a/editors.test.ts) it is kept here with its assertions;
// the plan's Decision log (plans/T15-clip-editors.md) says where a call had to be adapted and why.
//
// Before changing it: each `describe` names its finding. A test here failing means a defect the
// review found has come back; do not loosen it, fix the code.

import { afterEach, describe, expect, test, vi } from 'vitest';
import { DRUM_LANES, inScale, type Note } from '../../../src/contracts';
import { createStorage, createStore, emptySong, findClip, setClipBars, setClipNotes, type Store } from '../../../src/state';
import { CLIP_NOTE_CAP, REFUSED, commitNotes, currentNotes, roomFor, sameNotes } from '../../../src/ui/editors/commit';
import { applyChanges, endStroke, extendStroke, setCell, startStroke, stepOnPage, visibleLanes } from '../../../src/ui/editors/drum';
import { addAt, addOnRow, clampCursorTick, dragMove, duplicate, moveBy, removeAt } from '../../../src/ui/editors/roll';
import { buildRows, pitchSteps, shiftPitch } from '../../../src/ui/editors/rows';
import { positionLabel } from '../../../src/ui/editors/time';
import { createHoldTimers } from '../../../src/ui/editors/timers';

const key = { root: 0, scale: 'majorPentatonic' } as const;
const note = (t: number, p: number): Note => ({ t, d: 1, p, v: 100 });

const stores: Store[] = [];
function storeWith(song: ReturnType<typeof emptySong>): Store {
  const s = createStore({ storage: createStorage(), initial: song });
  stores.push(s);
  return s;
}
afterEach(() => {
  while (stores.length) stores.pop()!.dispose();
  vi.useRealTimers();
});

describe('A1: a full clip refuses additions instead of losing a note', () => {
  // The reviewer's setup: 2,048 notes on ticks 1..16, then a new note at tick 0.
  const song = emptySong();
  const track = song.tracks[1]!;
  const id = track.clips[0]!.id;
  const full = Array.from({ length: 2048 }, (_, i) => note(1 + Math.floor(i / 128), i % 128));
  const before = setClipNotes(song, track.id, id, full);

  test('adding at the cap preserves every existing note', () => {
    const store = storeWith(before);
    const base = currentNotes(store, track.id, id)!;
    expect(base).toHaveLength(CLIP_NOTE_CAP);
    const edit = addAt(base, 0, 60, 6, 100, 96);
    expect(roomFor(findClip(store.song.peek(), track.id, id)!, edit.notes.length)).toBe(false);
    expect(commitNotes(store, track.id, id, base, edit.notes, 'Add note')).toBe('full');
    const saved = findClip(store.song.peek(), track.id, id)!.notes;
    expect(saved).toHaveLength(2048);
    expect(saved.filter((n) => n.t === 16 && n.p === 127)).toEqual([full[2047]]);
    // The reviewer also asked for the new note to be saved; with 2,048 notes kept that cannot
    // hold together with the line above, and the orchestrator chose to refuse the addition.
    expect(saved.some((n) => n.t === 0 && n.p === 60)).toBe(false);
    expect(saved).toEqual(full);
    expect(store.canUndo.peek()).toBe(false);
    expect(REFUSED.full).toMatch(/full/);
  });

  test('a duplicate that would pass the cap is refused; edits that do not grow the clip go through', () => {
    const store = storeWith(before);
    const base = currentNotes(store, track.id, id)!;
    const copy = duplicate(base, [2045, 2046, 2047], 96)!;
    expect(copy.notes.length).toBe(2051);
    expect(commitNotes(store, track.id, id, base, copy.notes, 'Duplicate notes')).toBe('full');
    expect(currentNotes(store, track.id, id)).toEqual(full);
    const moved = moveBy(base, [0], 30, 0, 96, key, false);
    expect(commitNotes(store, track.id, id, base, moved.notes, 'Move notes')).toBe('done');
    const now = currentNotes(store, track.id, id)!;
    expect(now).toHaveLength(2048);
    expect(commitNotes(store, track.id, id, now, removeAt(now, [5]).notes, 'Delete note')).toBe('done');
    expect(currentNotes(store, track.id, id)).toHaveLength(2047);
  });

  test('a drum stroke that would pass the cap is refused', () => {
    const drums = song.tracks[0]!;
    const did = drums.clips[0]!.id;
    // 2,048 hits on every lane at every tick from the start of an eight-bar clip (several hits can
    // start inside one step), which leaves the last step empty.
    const lanes = DRUM_LANES.length;
    const cells: Note[] = [];
    for (let t = 0; cells.length < 2048; t++) {
      for (let lane = 0; lane < lanes && cells.length < 2048; lane++) cells.push({ t, d: 1, p: lane, v: 100 });
    }
    const big = setClipNotes(setClipBars(song, drums.id, did, 8), drums.id, did, cells);
    const store = storeWith(big);
    const base = currentNotes(store, drums.id, did)!;
    expect(base).toHaveLength(2048);
    const lastStep = 127;
    const empty = DRUM_LANES.length - 1;
    expect(base.some((n) => n.p === empty && n.t === lastStep * 6)).toBe(false);
    const stroke = startStroke(base, empty, lastStep);
    const painted = applyChanges(base, endStroke(stroke, base));
    expect(commitNotes(store, drums.id, did, base, painted, 'Paint steps')).toBe('full');
    expect(commitNotes(store, drums.id, did, base, setCell(base, empty, lastStep, 100), 'Change step')).toBe('full');
    expect(currentNotes(store, drums.id, did)).toEqual(base);
  });
});

describe('A3: a gesture does not overwrite a change made while it was in progress', () => {
  test('releasing a drag after an Undo leaves the Undo and the redo path alone', () => {
    const song = emptySong();
    const drums = song.tracks[0]!;
    const id = drums.clips[0]!.id;
    const store = storeWith(song);
    // Add kick A.
    const empty = currentNotes(store, drums.id, id)!;
    expect(commitNotes(store, drums.id, id, empty, setCell(empty, 0, 0, 100), 'Change step')).toBe('done');
    // Start dragging across two other empty steps (the stroke's base holds A).
    const base = currentNotes(store, drums.id, id)!;
    let s = startStroke(base, 0, 2);
    s = extendStroke(s, base, 0, 3);
    // Ctrl+Z while holding.
    store.undo();
    expect(currentNotes(store, drums.id, id)).toEqual([]);
    expect(store.canRedo.peek()).toBe(true);
    // Release.
    expect(commitNotes(store, drums.id, id, base, applyChanges(base, endStroke(s, base)), 'Paint steps')).toBe('stale');
    expect(currentNotes(store, drums.id, id)).toEqual([]);
    expect(store.canRedo.peek()).toBe(true);
    store.redo();
    expect(currentNotes(store, drums.id, id)).toEqual([{ t: 0, d: 6, p: 0, v: 100 }]);
  });

  test('a piano-roll move computed before an Undo is not committed after it', () => {
    const song = emptySong();
    const bass = song.tracks[1]!;
    const id = bass.clips[0]!.id;
    const store = storeWith(song);
    const empty = currentNotes(store, bass.id, id)!;
    expect(commitNotes(store, bass.id, id, empty, addAt(empty, 0, 45, 6, 100, 96).notes, 'Add note')).toBe('done');
    const base = currentNotes(store, bass.id, id)!;
    const drag = dragMove(base, [0], 0, 24, 48, 6, 96, key, false);
    store.undo();
    expect(commitNotes(store, bass.id, id, base, drag.notes, 'Move notes')).toBe('stale');
    expect(currentNotes(store, bass.id, id)).toEqual([]);
    expect(store.canRedo.peek()).toBe(true);
  });

  test('notes are compared by value, so an unrelated edit elsewhere does not refuse a gesture', () => {
    const a = [note(0, 60), note(6, 62)];
    expect(sameNotes(a, a.map((n) => ({ ...n })))).toBe(true);
    expect(sameNotes(a, [a[0]!])).toBe(false);
    expect(sameNotes(a, [a[0]!, { ...a[1]!, v: 99 }])).toBe(false);
  });
});

describe('A10: a folded drum grid paints only the rows on screen', () => {
  test('a folded drum stroke touches only rows on screen', () => {
    const lanes = visibleLanes([{ notes: [] }], false);
    expect(lanes).toEqual([0, 1, 2, 4, 5]);
    // Adapted: the stroke is told which lanes are on screen (the grid passes them).
    const stroke = extendStroke(startStroke([], lanes[2]!, 0, { lanes }), [], lanes[3]!, 0);
    const saved = applyChanges([], endStroke(stroke, []));
    expect(saved.map((n) => n.p)).toEqual([2, 4]);
  });

  test('a fast diagonal drag over folded rows skips none on screen and touches none off it', () => {
    const lanes = visibleLanes([{ notes: [] }], false);
    const stroke = extendStroke(startStroke([], lanes[0]!, 0, { lanes }), [], lanes[4]!, 4);
    const saved = applyChanges([], endStroke(stroke, []));
    expect(saved.map((n) => [n.p, n.t / 6])).toEqual([[0, 0], [1, 1], [2, 2], [4, 3], [5, 4]]);
  });

  test('with every lane on screen a drag still paints every lane it crosses', () => {
    const stroke = extendStroke(startStroke([], 0, 0), [], 3, 0);
    expect(applyChanges([], endStroke(stroke, [])).map((n) => n.p)).toEqual([0, 1, 2, 3]);
  });
});

describe('A11: moving an out-of-key note under key lock', () => {
  test('moving only in time preserves an existing accidental', () => {
    const edit = moveBy([note(0, 61)], [0], 6, 0, 96, key, true);
    expect(edit.notes[0]!.t).toBe(6);
    expect(edit.notes[0]!.p).toBe(61);
  });

  test('dragging an accidental to the marked row lands there', () => {
    const edit = dragMove([note(0, 61)], [0], 0, 0, 57, 6, 96, key, true);
    expect(edit.notes[0]!.p).toBe(57);
  });

  test('a time-only drag keeps the pitch and a drop on any key row lands on that row', () => {
    expect(dragMove([note(0, 61)], [0], 0, 13, 61, 6, 96, key, true).notes[0]).toEqual({ t: 12, d: 1, p: 61, v: 100 });
    for (let to = 40; to <= 80; to++) {
      if (!inScale(to, key.root, key.scale)) continue;
      expect(shiftPitch(61, pitchSteps(61, to, key, true), key, true)).toBe(to);
      expect(dragMove([note(0, 61)], [0], 0, 0, to, 6, 96, key, true).notes[0]!.p).toBe(to);
    }
  });

  test('a vertical move still goes by scale degree', () => {
    expect(moveBy([note(0, 61)], [0], 0, 1, 96, key, true).notes[0]!.p).toBe(62);
    expect(moveBy([note(0, 61)], [0], 0, -1, 96, key, true).notes[0]!.p).toBe(60);
    expect(moveBy([note(0, 62)], [0], 0, 1, 96, key, true).notes[0]!.p).toBe(64);
  });
});

describe('A12: key lock takes no new note on a row kept for an out-of-key note', () => {
  test('new notes on a retained accidental row obey key lock', () => {
    const base = [note(0, 61)];
    const rows = buildRows(key, true, [61]);
    const kept = rows.indexOf(61);
    // Adapted: the editor asks the row model whether a row takes a new note (addOnRow).
    expect(rows.canWrite(kept)).toBe(false);
    expect(addOnRow(base, rows, 12, kept, 6, 100, 96)).toBeNull();
    const song = { ...emptySong(), key, keyLock: true };
    const track = song.tracks[1]!;
    let written = 0;
    for (let row = 0; row < rows.rows.length; row++) {
      const edit = addOnRow(base, rows, 12, row, 6, 100, 96);
      if (!edit) continue;
      written++;
      const saved = setClipNotes(song, track.id, track.clips[0]!.id, edit.notes);
      const added = saved.tracks[1]!.clips[0]!.notes.find((n) => n.t === 12)!;
      expect(inScale(added.p, key.root, key.scale)).toBe(true);
    }
    expect(written).toBe(rows.rows.length - 1);
  });

  test('the row stays for its note, and without key lock every row takes notes', () => {
    const rows = buildRows(key, true, [61]);
    expect(rows.indexOf(61)).toBeGreaterThanOrEqual(0);
    const open = buildRows(key, false);
    expect(open.rows.every((_, i) => open.canWrite(i))).toBe(true);
  });
});

describe('A13: hold timers die with the gesture, the clip and the editor', () => {
  test('a pending long-press delete never fires after dispose', () => {
    vi.useFakeTimers();
    const holds = createHoldTimers();
    const fired = vi.fn();
    holds.set(fired, 550);
    vi.advanceTimersByTime(300);
    holds.dispose();
    vi.advanceTimersByTime(5000);
    expect(fired).not.toHaveBeenCalled();
    holds.set(fired, 10);
    vi.advanceTimersByTime(100);
    expect(fired).not.toHaveBeenCalled();
    expect(holds.pending).toBe(0);
  });

  test('a repeating hold stops on clear and on dispose', () => {
    vi.useFakeTimers();
    const holds = createHoldTimers();
    let ticks = 0;
    const tick = () => {
      ticks++;
      holds.set(tick, 600);
    };
    holds.set(tick, 480);
    vi.advanceTimersByTime(480 + 600 * 2);
    expect(ticks).toBe(3);
    holds.clear();
    vi.advanceTimersByTime(5000);
    expect(ticks).toBe(3);
    // Clear keeps the set usable (a new gesture on another clip)...
    holds.set(tick, 480);
    vi.advanceTimersByTime(480);
    expect(ticks).toBe(4);
    // ...dispose (the editor unmounted) ends it for good.
    holds.dispose();
    vi.advanceTimersByTime(10000);
    expect(ticks).toBe(4);
  });
});

describe('A15: shortening a clip keeps the keyboard cursor inside it', () => {
  test('the cursor of an empty two-bar clip, at its end, comes back into one bar', () => {
    const twoBars = 192;
    const end = twoBars - 6; // End: the last 16th of bar 2
    expect(positionLabel(end)).toMatch(/^bar 2/);
    const t = clampCursorTick(end, 96, 6);
    expect(t).toBe(90);
    expect(positionLabel(t)).toMatch(/^bar 1/);
    const added = addAt([], t, 60, 6, 100, 96).notes[0]!;
    expect(added).toEqual({ t: 90, d: 6, p: 60, v: 100 });
  });

  test('at every grid the cursor stays on a grid line before the end', () => {
    for (const grid of [12, 6, 3, 8, 4]) {
      for (const len of [96, 192, 384]) {
        const t = clampCursorTick(10_000, len, grid);
        expect(t % grid).toBe(0);
        expect(t + grid).toBeLessThanOrEqual(len);
        expect(clampCursorTick(-5, len, grid)).toBe(0);
      }
    }
  });
});

describe('A16: paging the drum grid takes the keyboard cursor onto the page shown', () => {
  test('the first kick on page 1 goes to the first step of page 2', () => {
    // A narrow four-bar grid: 16 steps a page (two stacked half-bar blocks), 4 pages.
    const perPage = 16;
    const total = 64;
    expect(stepOnPage(0, 1, perPage, total)).toBe(16);
    expect(stepOnPage(5, 3, perPage, total)).toBe(53);
    expect(stepOnPage(21, 1, perPage, total)).toBe(21);
    expect(stepOnPage(63, 0, perPage, total)).toBe(15);
    expect(stepOnPage(40, 2, 32, 48)).toBe(47);
  });
});
