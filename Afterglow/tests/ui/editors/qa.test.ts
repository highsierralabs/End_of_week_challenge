// Regression tests for the visitor-QA findings of 2026-12-04 (plan T15, Revision 4): the drum grid
// follows the playhead page by page, short notes in the roll move instead of resizing, a drop on
// an identical note replaces it, shortening a clip says what it removed, and the unlocked roll
// names every row that has room for it.
//
// Before changing it: each describe pins one finding as the plan's Decision log states it.

import { describe, expect, it } from 'vitest';
import { type Note, type SongKey } from '../../../src/contracts';
import { followPage } from '../../../src/ui/editors/drum';
import { dragMove, gripInside, hitNote, moveBy, type RollView } from '../../../src/ui/editors/roll';
import { buildRows, showRowName } from '../../../src/ui/editors/rows';
import { shortenNotice } from '../../../src/ui/editors/time';

const key: SongKey = { root: 9, scale: 'minor' };

describe('the drum grid follows the playhead', () => {
  // An 8-bar clip on the desk: 32 steps a page, 4 pages.
  const per = 32;
  const pages = 4;

  it('turns to the page the playhead is on', () => {
    expect(followPage({ page: 0, held: false }, 70, per, pages)).toEqual({ page: 2, held: false });
    expect(followPage({ page: 3, held: false }, 0, per, pages)).toEqual({ page: 0, held: false });
    const same = { page: 1, held: false };
    expect(followPage(same, 40, per, pages)).toBe(same);
  });

  it('keeps a page turned by hand until the playhead reaches it', () => {
    const held = { page: 3, held: true };
    expect(followPage(held, 40, per, pages)).toBe(held);
    expect(followPage(held, 96, per, pages)).toEqual({ page: 3, held: false });
    // Following resumes from there.
    expect(followPage({ page: 3, held: false }, 0, per, pages)).toEqual({ page: 0, held: false });
  });

  it('lets go of a held page when playback stops, and never moves while stopped', () => {
    expect(followPage({ page: 2, held: true }, null, per, pages)).toEqual({ page: 2, held: false });
    const free = { page: 2, held: false };
    expect(followPage(free, null, per, pages)).toBe(free);
  });

  it('stays inside the pages', () => {
    expect(followPage({ page: 0, held: false }, 500, per, pages).page).toBe(3);
  });
});

describe('the resize grip of a short note', () => {
  const rows = buildRows(key, false);
  // 1/16 at the desk's zoom: 1.5 px a tick, so a 6-tick note is 9 px wide.
  const view: RollView = { tick0: 0, pxPerTick: 1.5, row0: rows.indexOf(80), rowH: 16 };
  const yOf = (p: number) => (rows.indexOf(p) - view.row0) * view.rowH + view.rowH / 2;
  const short: Note[] = [{ t: 24, d: 6, p: 69, v: 100 }];
  const x0 = 24 * 1.5;
  const x1 = 30 * 1.5;

  it('is never more than the right third, and none on a note under 14 px', () => {
    for (const touch of [false, true]) {
      for (let w = 0; w <= 200; w += 0.5) {
        const g = gripInside(w, touch);
        expect(g).toBeLessThanOrEqual(w / 3 + 1e-9);
        if (w < 14) expect(g).toBe(0);
      }
    }
  });

  it('moves a 9 px note dragged from anywhere inside it', () => {
    for (let x = x0; x <= x1 - 0.01; x += 0.5) {
      expect(hitNote(short, rows, view, x, yOf(69), false)).toEqual({ index: 0, part: 'body' });
    }
    // At its very right edge, and up to 4 px past it, the grip resizes.
    expect(hitNote(short, rows, view, x1, yOf(69), false)).toEqual({ index: 0, part: 'end' });
    expect(hitNote(short, rows, view, x1 + 3.5, yOf(69), false)).toEqual({ index: 0, part: 'end' });
    expect(hitNote(short, rows, view, x1 + 5, yOf(69), false)).toBeNull();
  });

  it('moves a 9 px note under a finger from its middle; resizes past its end', () => {
    expect(hitNote(short, rows, view, (x0 + x1) / 2, yOf(69), true)).toEqual({ index: 0, part: 'body' });
    expect(hitNote(short, rows, view, x1 + 10, yOf(69), true)).toEqual({ index: 0, part: 'end' });
  });

  it('keeps the middle of a long note for moving', () => {
    const long: Note[] = [{ t: 0, d: 24, p: 69, v: 100 }]; // 36 px
    expect(hitNote(long, rows, view, 18, yOf(69), false)).toEqual({ index: 0, part: 'body' });
    expect(hitNote(long, rows, view, 30, yOf(69), false)).toEqual({ index: 0, part: 'end' });
    expect(hitNote(long, rows, view, 28, yOf(69), false)).toEqual({ index: 0, part: 'body' });
  });
});

describe('a drop on an identical place', () => {
  const base: Note[] = [
    { t: 0, d: 6, p: 69, v: 100 },
    { t: 12, d: 12, p: 69, v: 80 },
    { t: 12, d: 6, p: 72, v: 90 },
  ];

  it('replaces the note of the same pitch and start that it lands on', () => {
    const e = dragMove(base, [0], 0, 12, 69, 6, 96, key, false);
    expect(e.notes).toEqual([
      { t: 12, d: 6, p: 69, v: 100 },
      { t: 12, d: 6, p: 72, v: 90 },
    ]);
    expect(e.selection.size).toBe(1);
  });

  it('keeps a note of another pitch or start', () => {
    const e = dragMove(base, [0], 0, 6, 69, 6, 96, key, false);
    expect(e.notes).toHaveLength(3);
  });

  it('lets the arrow keys pass through a note without removing it', () => {
    const e = moveBy(base, [0], 12, 0, 96, key, false);
    expect(e.notes).toHaveLength(3);
  });
});

describe('shortening a clip says what it removed', () => {
  it('counts the notes past the end in plain words', () => {
    expect(shortenNotice(1, 60, false)).toBe('Shortened to 1 bar: 60 notes past the end were removed. Undo brings them back.');
    expect(shortenNotice(2, 1, true)).toBe('Shortened to 2 bars: 1 hit past the end was removed. Undo brings it back.');
    expect(shortenNotice(1, 0, false)).toBeNull();
  });
});

describe('row names on the keyboard strip', () => {
  it('names every row when the label fits, key lock on or off', () => {
    expect(showRowName(16, false, 70)).toBe(true);
    expect(showRowName(12, false, 61)).toBe(true);
  });

  it('keeps only C and the root on rows too short for every name, and none below 10 px', () => {
    expect(showRowName(11, false, 70)).toBe(false);
    expect(showRowName(11, false, 60)).toBe(true);
    expect(showRowName(11, true, 69)).toBe(true);
    expect(showRowName(9, true, 60)).toBe(false);
  });
});
