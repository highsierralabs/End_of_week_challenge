// The notes of the merger system: complete enough for the notes panel, found by the registry,
// naming every approximation plan T25 knows the system makes, with their numbers held against
// the code (architecture.md section 5.10).
import { describe, expect, it } from 'vitest';
import { LIGHT_RATIO } from '../../../../src/contracts/physics';
import { HANDOVER_RADII, SKIP_ORBITS_MAX, radiatedFraction } from '../../../../src/physics/merger/index';
import { notes as registered } from '../../../../src/registry/notes';
import { notes } from '../../../../src/sim/systems/merger/notes';

describe('notes of src/sim/systems/merger', () => {
  it('are complete: text, approximations, sources that can be found, ids no other plan uses', () => {
    expect(notes.length).toBe(2);
    for (const note of notes) {
      expect(note.feature).toBe('merger');
      expect(note.id.startsWith('merger-')).toBe(true);
      expect(note.title.length).toBeGreaterThan(5);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      expect(note.sources.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      expect(note.body).not.toMatch(/[<>]|\*\*/);
      for (const a of note.approximations) expect(a).not.toMatch(/[<>]|\*\*/);
    }
    // The registry throws on a repeated id, so finding ours there means they are unique build-wide.
    const ids = registered.map((n) => n.id);
    for (const note of notes) expect(ids).toContain(note.id);
  });

  it('name the approximations the system makes', () => {
    const all = notes.flatMap((n) => n.approximations).join(' ');
    // The drawn path and the pull inside a step, the centre of mass, the mass along the model's
    // energy (Rev 3) and the kick at once, the end of the step, the books, no swallowing,
    // plunges, spins held from hand-over (Rev 3), the energy notice, a save in the middle of a
    // merger, and the three of skipping ahead.
    for (const phrase of ['illustrative path', 'spring-like pull', 'one rigid body', 'in step with the energy of the model', 'feels the loss at once', 'all at once at the peak', 'end of the calculation step', 'separate book', 'not booked', 'cannot swallow', 'without orbiting', 'held still', 'loudness is then approximate', 'saved or shared', 'as if it were alone', 'lowest-order formula', 'nearly circular orbit']) {
      expect(all, phrase).toContain(phrase);
    }
  });

  it('quote numbers the code gives', () => {
    const text = notes.map((n) => [n.body, ...n.approximations].join('\n')).join('\n');
    // "within twelve times its combined mass": plan T24's hand-over.
    expect(text).toContain('twelve times its combined mass');
    expect(HANDOVER_RADII).toBe(12);
    // "4.8 percent ... an eccentricity of about 0.05": e' = f / (1 - f) for a sudden loss f
    // (derived in merger.test.ts, where a run shows it).
    expect(text).toContain('4.8 percent');
    const f = radiatedFraction(1, 1, [0, 0, 0], [0, 0, 0], [0, 0, 1]);
    expect(100 * f).toBeCloseTo(4.8, 1);
    expect(text).toContain('eccentricity of about 0.05');
    expect(f / (1 - f)).toBeCloseTo(0.05, 2);
    // "about four fifths of it by the peak": measured in merger.test.ts (0.796 for an equal pair).
    expect(text).toContain('about four fifths of it by the peak');
    // "lighter than a thousandth of its partner".
    expect(text).toContain('a thousandth of its partner');
    expect(LIGHT_RATIO).toBe(1e-3);
    // "Above 2,000 orbits".
    expect(text).toContain('Above 2,000 orbits');
    expect(SKIP_ORBITS_MAX).toBe(2000);
    // "closer than four times their combined mass": the last orbit of a body that is not bound
    // (the marginally bound orbit at 4 M; src/sim/core/absorb.ts, `plungeRadius`).
    expect(text).toContain('closer than four times their combined mass');
    // "about a dozen for two equal holes" is measured in scenarios.slow.test.ts.
    expect(text).toContain('about a dozen for two equal holes');
  });
});
