// The notes of the orbit formulas: complete enough for the notes panel to show.
import { describe, expect, it } from 'vitest';
import { notes } from '../../../src/physics/orbits/notes';

describe('notes of src/physics/orbits', () => {
  it('are complete: text, at least one approximation, sources that can be found', () => {
    expect(notes.length).toBe(2);
    for (const note of notes) {
      expect(['motion', 'merger']).toContain(note.feature);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      expect(note.body).not.toMatch(/[<>]|\*\*/);
    }
  });
});
