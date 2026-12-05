// The notes of the merger physics: complete enough for the notes panel to show, and with their
// numbers held against the code. Each number in a note is asserted in the test named beside it.
import { describe, expect, it } from 'vitest';
import { C_M_S } from '../../../src/contracts/units';
import { HANDOVER_SPEED, mergerWaveform, qnm, radiatedFraction, recoil, remnant, ringdownModeRatios } from '../../../src/physics/merger';
import { notes } from '../../../src/physics/merger/notes';

describe('notes of src/physics/merger', () => {
  it('are complete: text, at least one approximation, sources that can be found', () => {
    expect(notes.length).toBe(7);
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const note of notes) {
      expect(['merger', 'waves']).toContain(note.feature);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      expect(note.body).not.toMatch(/[<>]|\*\*/);
      for (const a of note.approximations) expect(a).not.toMatch(/[<>]|\*\*/);
    }
  });

  it('quote numbers the code gives', () => {
    const text = notes.map((n) => [n.body, ...n.approximations].join('\n')).join('\n');
    const kmS = C_M_S / 1000;
    // "twelve gravitational radii ... 29 percent of light speed" (handover.test.ts).
    expect(text).toContain('29 percent');
    expect(text).toContain('twelve gravitational radii');
    expect(HANDOVER_SPEED).toBeCloseTo(0.29, 2);
    expect(1 / HANDOVER_SPEED ** 2).toBeCloseTo(12, 10);
    // "about 4.8 percent" and "about 10 percent at most" (remnant.test.ts).
    expect(text).toContain('about 4.8 percent');
    expect(100 * radiatedFraction(1, 1, [0, 0, 0], [0, 0, 0], [0, 0, 1])).toBeCloseTo(4.8, 1);
    expect(text).toContain('about 10 percent at most');
    expect(100 * radiatedFraction(1, 1, [0, 0, 1], [0, 0, 1], [0, 0, 1])).toBeCloseTo(10, 0);
    // "0.69 of the largest spin a hole can have" (remnant.test.ts).
    expect(text).toContain('0.69 of the largest spin');
    const equal = remnant(1, 1, [0, 0, 0], [0, 0, 0], { pos: [20, 0, 0], vel: [0, 0.3, 0] });
    expect(equal.spin).toBeCloseTo(0.69, 2);
    // "about 175 km/s, for a mass ratio near 0.36" (remnant.test.ts).
    expect(text).toContain('about 175 km/s');
    expect(recoil(1, 0.36, [0, 0, 0], [0, 0, 0], [0, 0, 1], [1, 0, 0]).speed * kmS).toBeCloseTo(175, 0);
    // "up to about 3,700 km/s" (remnant.test.ts).
    expect(text).toContain('about 3,700 km/s');
    expect(recoil(1, 1, [1, 0, 0], [-1, 0, 0], [0, 0, 1], [1, 0, 0]).speed * kmS).toBeCloseTo(3678, 0);
    // The other numbers: GW150914's remnant and its 250 Hz (remnant.test.ts, qnm.test.ts), the
    // cycles per decay time (qnm.test.ts), the strain (waveform.test.ts), the model's timing
    // and energy scale (waveform.test.ts, inspiral.slow.test.ts).
    for (const phrase of ['about 63 solar masses spinning at 0.68', 'about 250 Hz', 'two thirds of a cycle', 'hour and a half']) expect(text).toContain(phrase);
    // Rev 4, the note on harmonics (modes.test.ts, qnm.test.ts): "1.5 times the main pitch" in
    // the inspiral, "about 1.6 times" the (2,2) ringing for spin 0.67, "about a quarter" of its
    // strength for GW190412's masses, "about 12 percent" of the model's energy.
    for (const phrase of ['1.5 times the main pitch', 'about 1.6 times the main one', 'about a quarter of the main tone', 'about 12 percent of the model']) expect(text).toContain(phrase);
    expect(qnm(1, 0.67, 3, 3, 0).omega / qnm(1, 0.67).omega).toBeCloseTo(1.6, 1);
    expect(ringdownModeRatios(30.1, 8.3).r33).toBeCloseTo(0.25, 2);
    const total = 30.1 + 8.3;
    const r = 12 * total;
    const wave = mergerWaveform({ m1: 30.1, m2: 8.3, pos: [r, 0, 0], vel: [0, Math.sqrt(total / r), 0] });
    expect(Math.round((100 * wave.energy.higher) / wave.energy.model)).toBe(12);
  });
});
