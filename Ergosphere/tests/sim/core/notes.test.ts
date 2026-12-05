// The notes of the simulation core: complete enough for the notes panel, and naming every
// approximation plan T08 knows it makes (architecture.md section 5.10).
import { describe, expect, it } from 'vitest';
import { notes } from '../../../src/sim/core/notes';

describe('notes of src/sim/core', () => {
  it('are complete: text, at least one approximation, sources that can be found', () => {
    expect(notes.length).toBeGreaterThanOrEqual(3);
    for (const note of notes) {
      expect(note.feature).toBe('motion');
      expect(note.id.startsWith('motion-')).toBe(true);
      expect(note.title.length).toBeGreaterThan(5);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      // Plain text only: nothing the panel would have to interpret as markup.
      expect(note.body).not.toMatch(/[<>]|\*\*/);
    }
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
  });

  it('name the approximations the core makes', () => {
    const all = notes.flatMap((n) => n.approximations).join(' ');
    // The spin a hole gains, heavy bodies, the momentum at a horizon, where a heavy pair is taken
    // to have merged, the unmodelled merger, instant collisions, the step's end, escape, the
    // limits, the trail's straight segments.
    for (const phrase of ['along the spin', 'Newtonian angular momentum', 'Newtonian sum', 'last stable orbit', 'no energy radiated', 'at once and completely', 'end of the calculation step', 'Newtonian energy', 'at most 64', 'straight lines', 'faster than light']) {
      expect(all).toContain(phrase);
    }
    // Rev 4: a swallowed body of negative energy makes the hole lighter, and the notes say so.
    expect(notes.map((n) => n.body).join(' ')).toContain('Penrose process');
  });
});
