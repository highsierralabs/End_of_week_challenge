// Tests for the piano roll's refit decision (src/ui/editors/refit.ts): when the same clip's notes
// are replaced from outside the roll the view fits them again; the roll's own edits never move it.
//
// Before changing it: "a hand edit never scrolls the view" is the promise these pin, together with
// "a fill from outside is never left out of sight".

import { describe, expect, it } from 'vitest';
import { type Note, type SongKey } from '../../../src/contracts';
import { shouldRefit, visiblePitches } from '../../../src/ui/editors/refit';
import { buildRows } from '../../../src/ui/editors/rows';

const aMinor: SongKey = { root: 9, scale: 'minor' };
const n = (t: number, p: number, d = 6, v = 100): Note => ({ t, p, d, v });

// Rows E2 (40) to G2 (43) in view, as on the phone where the report was made.
const phone = { lo: 40, hi: 43 };

describe('refit decision', () => {
  it('a fill of an empty clip from outside fits the view, even when a note is in view', () => {
    expect(shouldRefit({ before: [], after: [n(0, 33), n(24, 36)], own: null, visible: phone })).toBe(true);
    expect(shouldRefit({ before: [], after: [n(0, 41)], own: null, visible: phone })).toBe(true);
  });

  it('a replacement with no note in view fits the view (bass notes below E2)', () => {
    const before = [n(0, 41), n(24, 43)];
    const after = [n(0, 33), n(12, 28), n(24, 36)];
    expect(shouldRefit({ before, after, own: before, visible: phone })).toBe(true);
  });

  it('a replacement with a note in view leaves the view alone', () => {
    const before = [n(0, 41)];
    const after = [n(0, 33), n(24, 42)];
    expect(shouldRefit({ before, after, own: null, visible: phone })).toBe(false);
  });

  it('the roll never moves the view for its own edits', () => {
    // The first note drawn by hand in an empty clip.
    const first = [n(0, 60)];
    expect(shouldRefit({ before: [], after: first, own: first, visible: phone })).toBe(false);
    // A note dragged out of view by hand.
    const moved = [n(0, 20)];
    expect(shouldRefit({ before: [n(0, 41)], after: moved, own: moved, visible: phone })).toBe(false);
    // A note deleted by hand, leaving only notes out of view.
    const left = [n(24, 70)];
    expect(shouldRefit({ before: [n(0, 41), n(24, 70)], after: left, own: left, visible: phone })).toBe(false);
  });

  it('own edits are matched by value, not by reference', () => {
    const own = [n(0, 20)];
    expect(shouldRefit({ before: [n(0, 41)], after: [n(0, 20)], own, visible: phone })).toBe(false);
  });

  it('an emptied clip or an unchanged one leaves the view alone', () => {
    expect(shouldRefit({ before: [n(0, 41)], after: [], own: null, visible: phone })).toBe(false);
    const same = [n(0, 20)];
    expect(shouldRefit({ before: same, after: [n(0, 20)], own: null, visible: phone })).toBe(false);
  });

  it('a change from outside after an own edit is still seen as from outside', () => {
    const own = [n(0, 41)];
    expect(shouldRefit({ before: own, after: [n(0, 28)], own, visible: phone })).toBe(true);
  });
});

describe('visible pitches', () => {
  it('counts rows partly in view, highest row first', () => {
    const rows = buildRows(aMinor, false);
    // Row 0 is pitch 127; four and a half rows from row 84 (pitch 43) reach row 88 (pitch 39).
    expect(visiblePitches(rows, { row0: 84, rowH: 20 }, 90)).toEqual({ lo: 39, hi: 43 });
    expect(visiblePitches(rows, { row0: 84.5, rowH: 20 }, 80)).toEqual({ lo: 39, hi: 43 });
    expect(visiblePitches(rows, { row0: 84, rowH: 20 }, 80)).toEqual({ lo: 40, hi: 43 });
  });

  it('under key lock the range runs over key rows only', () => {
    const rows = buildRows(aMinor, true);
    // A minor below G2 (43): F2 (41), E2 (40), D2 (38); no F#2 or D#2 rows.
    const top = rows.indexOf(43);
    expect(visiblePitches(rows, { row0: top, rowH: 40 }, 120)).toEqual({ lo: 40, hi: 43 });
    expect(visiblePitches(rows, { row0: top, rowH: 40 }, 130)).toEqual({ lo: 38, hi: 43 });
  });
});
