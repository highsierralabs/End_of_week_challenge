// The note of the wave system: complete enough for the notes panel, found by the registry,
// naming every approximation plan T25 knows the system makes, with its numbers held against
// the constants of the code (architecture.md section 5.10).
import { describe, expect, it } from 'vitest';
import { notes as registered } from '../../../../src/registry/notes';
import { GW_CAPACITY, GW_POWER_FLOOR, GW_SAMPLES_PER_ORBIT } from '../../../../src/sim/systems/gw/engine';
import { notes } from '../../../../src/sim/systems/gw/notes';

describe('notes of src/sim/systems/gw', () => {
  it('are complete: text, approximations, a source that can be found, an id no other plan uses', () => {
    expect(notes.length).toBe(1);
    for (const note of notes) {
      expect(note.feature).toBe('waves');
      expect(note.id.startsWith('waves-')).toBe(true);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      expect(note.body).not.toMatch(/[<>]|\*\*/);
      for (const a of note.approximations) expect(a).not.toMatch(/[<>]|\*\*/);
    }
    expect(registered.map((n) => n.id)).toContain('waves-history');
  });

  it('names the approximations the system makes', () => {
    const all = notes.flatMap((n) => n.approximations).join(' ');
    for (const phrase of ['lowest order only', 'Gas is left out', 'straight lines', 'ten-thousandth', 'smooth curve through four neighbours', 'single precision', 'last two samples', 'one source at its centre of mass']) {
      expect(all, phrase).toContain(phrase);
    }
  });

  it('quotes numbers the code gives', () => {
    const text = notes.map((n) => [n.body, ...n.approximations].join('\n')).join('\n');
    // "64 samples to each of its orbits, which is 32 to each cycle of its wave".
    expect(text).toContain('64 samples to each of its orbits');
    expect(GW_SAMPLES_PER_ORBIT).toBe(64);
    // "It holds 4,096 samples, so it reaches back about 64 orbits".
    expect(text).toContain('4,096 samples');
    expect(GW_CAPACITY).toBe(4096);
    expect(GW_CAPACITY / GW_SAMPLES_PER_ORBIT).toBe(64);
    // "less than a ten-thousandth of what the strongest pair does".
    expect(GW_POWER_FLOOR).toBe(1e-4);
    // "the coarsest spacing the history is allowed (32 samples to an orbit) lowers a wave by up
    // to two percent": the middle of a straight line between samples 1/16 of a cycle apart
    // reaches cos(pi / 16) of the wave.
    expect(text).toContain('32 samples to an orbit');
    expect(100 * (1 - Math.cos(Math.PI / 16))).toBeCloseTo(1.9, 1);
    // "the wave's power is kept to within one percent" is measured in ring.test.ts.
    expect(text).toContain('within one percent');
  });
});
