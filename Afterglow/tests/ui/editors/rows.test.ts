// Tests for the piano roll's row model (src/ui/editors/rows.ts): key lock rows, pitch to row
// and back, moving by scale degrees, group clamping and the first visible range.
//
// Before changing it: "with key lock every row is a right note" is the promise these pin; a row
// model that lets an out-of-key pitch in (other than one a clip already holds) breaks it.

import { describe, expect, it } from 'vitest';
import { SCALES, inScale, type SongKey } from '../../../src/contracts';
import { buildRows, centrePitch, chordClasses, clampShift, pitchSteps, rowsPerOctave, shiftPitch, topRowFor } from '../../../src/ui/editors/rows';

const aMinor: SongKey = { root: 9, scale: 'minor' };

describe('row model', () => {
  it('with key lock in A minor the rows are exactly the scale notes, highest first', () => {
    const m = buildRows(aMinor, true);
    const expected: number[] = [];
    for (let p = 127; p >= 0; p--) if ([9, 11, 0, 2, 4, 5, 7].includes(p % 12)) expected.push(p);
    expect(m.rows.map((r) => r.pitch)).toEqual(expected);
    expect(m.rows.every((r) => r.inKey)).toBe(true);
    expect(rowsPerOctave(m)).toBe(7);
  });

  it('row and pitch round-trip in both modes', () => {
    for (const lock of [true, false]) {
      const m = buildRows(aMinor, lock);
      m.rows.forEach((r, i) => {
        expect(m.indexOf(r.pitch)).toBe(i);
        expect(m.pitchAt(i)).toBe(r.pitch);
      });
    }
  });

  it('without key lock all 128 pitches are rows, out-of-key ones marked', () => {
    const m = buildRows(aMinor, false);
    expect(m.rows).toHaveLength(128);
    expect(m.rows.find((r) => r.pitch === 70)?.inKey).toBe(false); // A#
    expect(m.rows.find((r) => r.pitch === 69)?.tonic).toBe(true); // A4
    expect(m.rows.find((r) => r.pitch === 61)?.black).toBe(true); // C#
  });

  it('keeps a row for an out-of-key note the clip already holds', () => {
    const m = buildRows(aMinor, true, [70]);
    expect(m.indexOf(70)).toBeGreaterThanOrEqual(0);
    expect(m.rows[m.indexOf(70)]!.inKey).toBe(false);
    expect(m.indexOf(61)).toBe(-1);
  });

  it('nearest finds a row for any pitch, a tie going down', () => {
    const m = buildRows(aMinor, true);
    expect(m.pitchAt(m.nearest(70))).toBe(69); // A# between A and B: down
    expect(m.pitchAt(m.nearest(68))).toBe(67); // G# between G and A: down
    expect(m.pitchAt(m.nearest(69))).toBe(69);
  });
});

describe('moving pitches', () => {
  it('moves by scale degrees when locked and stays in key', () => {
    expect(shiftPitch(69, 1, aMinor, true)).toBe(71);
    expect(shiftPitch(71, 1, aMinor, true)).toBe(72);
    expect(shiftPitch(69, 7, aMinor, true)).toBe(81);
    expect(shiftPitch(69, -1, aMinor, true)).toBe(67);
    for (let p = 30; p < 90; p++) {
      if (!inScale(p, 9, 'minor')) continue;
      for (const s of [-8, -3, -1, 1, 2, 9]) expect(inScale(shiftPitch(p, s, aMinor, true), 9, 'minor')).toBe(true);
    }
  });

  it('moves by semitones when unlocked', () => {
    expect(shiftPitch(69, 1, aMinor, false)).toBe(70);
    expect(pitchSteps(60, 67, aMinor, false)).toBe(7);
  });

  it('an out-of-key pitch moves first onto the key note in the direction of travel', () => {
    expect(shiftPitch(70, 1, aMinor, true)).toBe(71);
    expect(shiftPitch(70, -1, aMinor, true)).toBe(69);
    // No steps is no change (review A11, 2026-12-03): a move only in time keeps an accidental.
    expect(shiftPitch(70, 0, aMinor, true)).toBe(70);
  });

  it('pitchSteps inverts shiftPitch in key', () => {
    for (const s of [-9, -2, 0, 3, 12]) expect(pitchSteps(64, shiftPitch(64, s, aMinor, true), aMinor, true)).toBe(s);
  });

  it('works for every scale size', () => {
    for (const scale of Object.keys(SCALES) as SongKey['scale'][]) {
      const key = { root: 2, scale };
      const n = (SCALES[scale] as readonly number[]).length;
      expect(shiftPitch(62, n, key, true)).toBe(74);
    }
  });

  it('clamps a group move so every pitch stays in 0..127 and the shape holds', () => {
    expect(clampShift([120, 60], 12, aMinor, false)).toBe(7);
    expect(clampShift([2, 60], -5, aMinor, false)).toBe(-2);
    expect(clampShift([127], 1, aMinor, false)).toBe(0);
    const s = clampShift([124, 60], 5, aMinor, true);
    expect(shiftPitch(124, s, aMinor, true)).toBeLessThanOrEqual(127);
    expect(s).toBeGreaterThan(0);
  });
});

describe('visible range', () => {
  it('centres on the notes, or on the role register when empty', () => {
    expect(centrePitch([{ p: 60 }, { p: 72 }], 'lead')).toBe(66);
    expect(centrePitch([], 'bass')).toBeLessThan(centrePitch([], 'lead'));
  });

  it('puts the centre pitch in the middle and stays inside the rows', () => {
    const m = buildRows(aMinor, false);
    const top = topRowFor(m, 60, 20);
    expect(top + 10).toBeCloseTo(m.indexOf(60) + 0.5, 5);
    expect(topRowFor(m, 127, 20)).toBe(0);
    expect(topRowFor(m, 0, 20)).toBe(m.rows.length - 20);
  });

  it('chord classes', () => {
    expect([...chordClasses({ root: 9, quality: 'min' })].sort((a, b) => a - b)).toEqual([0, 4, 9]);
  });
});
