// The notes of the dynamics: that each is complete enough for the notes panel to show, and that
// each approximation the code makes is told to the visitor (architecture.md section 5.10).
import { describe, expect, it } from 'vitest';
import { notes } from '../../../src/physics/nbody/notes';

describe('notes of src/physics/nbody', () => {
  it('are complete: text, at least one approximation, sources that can be found', () => {
    expect(notes.length).toBeGreaterThanOrEqual(4);
    for (const note of notes) {
      expect(note.feature).toBe('motion');
      expect(note.title.length).toBeGreaterThan(5);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      expect(note.sources.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      // Plain text only: nothing that looks like markup the panel would have to interpret.
      expect(note.body).not.toMatch(/[<>]|\*\*/);
    }
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
  });

  it('name the approximations that plan T07 knows it makes', () => {
    const all = notes.flatMap((n) => n.approximations).join(' ');
    // The join between the laws, pairwise post-Newtonian terms, where the series is cut off, the
    // light body's weight, the moving hole, the softening, the fading close in, the tail.
    for (const word of ['coordinates', 'pair by pair', 'cut off after', 'with the mass of both', 'plain subtraction', 'overlap', 'faded out', 'for a circular orbit']) expect(all).toContain(word);
  });
});
