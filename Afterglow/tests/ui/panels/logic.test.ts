// Regression tests for review B's findings on the panels' helpers (plan T16, revision 2): B18 (the
// locked key strip starts on the tonic) and B19 (the arpeggiator gate knob reaches 0%).
//
// Before changing it: the first test of each finding is the review's demonstration, moved here
// from shots/review-ui-b/logic.test.ts with its assertion as written.

import { expect, test } from 'vitest';
import { SCALES, inScale, type ScaleId } from '../../../src/contracts';
import { setArp, emptySong } from '../../../src/state';
import { keyValue, sliderAria } from '../../../src/ui/kit/drag';
import { ARP_GATE_SPEC, computerKeyNote, scaleRun } from '../../../src/ui/panels/helpers';

// ---------------------------------------------------------------------------------------------
// B18

test('a locked bass strip starts on the tonic in the requested lowest octave', () => {
  expect(scaleRun(0, { root: 9, scale: 'majorPentatonic' }, 8)[0]).toBe(9);
});

test('a locked strip starts on the highest tonic at or below its base, else the lowest above it', () => {
  for (const scale of Object.keys(SCALES) as ScaleId[]) {
    for (let root = 0; root < 12; root++) {
      for (let base = 0; base <= 127; base++) {
        const run = scaleRun(base, { root, scale }, 8);
        const below = base - ((((base - root) % 12) + 12) % 12);
        const expected = below >= 0 ? below : below + 12;
        expect(run[0]).toBe(expected);
        expect(run[0]! % 12).toBe(root);
        expect(run.every((p, i) => inScale(p, root, scale) && p >= 0 && p <= 127 && (i === 0 || p > run[i - 1]!))).toBe(true);
      }
    }
  }
  // The first version's register: A minor from A1 on a bass (base 36), from A3 elsewhere (base 60).
  expect(scaleRun(36, { root: 9, scale: 'minor' }, 8)[0]).toBe(33);
  expect(scaleRun(60, { root: 9, scale: 'minor' }, 11)[0]).toBe(57);
  // The first computer key plays the tonic too.
  expect(computerKeyNote('a', 0, true, { root: 9, scale: 'majorPentatonic' })).toBe(9);
});

test('an octave shift moves a locked strip by 12, except at the 0 and 127 bounds', () => {
  for (const scale of Object.keys(SCALES) as ScaleId[]) {
    for (let root = 0; root < 12; root++) {
      // Strip bases are Cs.
      for (let base = 12; base <= 120; base += 12) {
        const key = { root, scale };
        const up = scaleRun(base, key, 11);
        const down = scaleRun(base - 12, key, 11);
        if (up[0]! - 12 >= 0) {
          // The usual case: the strip moves down an octave. Near the top the higher strip may have
          // fewer notes, cut at 127; the notes it has are the lower strip's, an octave up.
          expect(down.slice(0, up.length)).toEqual(up.map((p) => p - 12));
          if (up.length < 11) expect(up.at(-1)!).toBeGreaterThan(127 - 12);
        } else {
          // At the bottom: the tonic below would be under 0, so the lower strip starts on the
          // same tonic as the higher one and the shift does not move it.
          expect(down).toEqual(up);
        }
      }
    }
  }
  // A major pentatonic: base 12 and base 0 both start on pitch 9.
  expect(scaleRun(12, { root: 9, scale: 'majorPentatonic' }, 8)[0]).toBe(9);
  expect(scaleRun(0, { root: 9, scale: 'majorPentatonic' }, 8)[0]).toBe(9);
});

test('a locked strip near the top of the range stops at pitch 127', () => {
  const run = scaleRun(120, { root: 0, scale: 'major' }, 11);
  expect(run).toEqual([120, 122, 124, 125, 127]);
});

// ---------------------------------------------------------------------------------------------
// B19

test('the gate knob can represent and restore a valid zero gate', () => {
  const song = emptySong();
  const gate = setArp(song, song.tracks[1]!.id, { gate: 0 }).tracks[1]!.arp.gate * 100;
  expect([sliderAria(ARP_GATE_SPEC, gate)['aria-valuenow'], keyValue(ARP_GATE_SPEC, 50, 'Home', false)]).toEqual([0, 0]);
});

test('the gate knob covers 0 to 100 percent', () => {
  expect([ARP_GATE_SPEC.min, ARP_GATE_SPEC.max]).toEqual([0, 100]);
  expect(keyValue(ARP_GATE_SPEC, 50, 'End', false)).toBe(100);
});
