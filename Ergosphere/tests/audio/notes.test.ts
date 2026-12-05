// The sound's notes: complete enough for the notes panel, found by the registry, saying that
// space is silent and the bed is illustration, with their numbers held against the code.
import { describe, expect, it } from 'vitest';
import { BED_GAIN } from '../../src/audio/bed';
import { OVERTONE_SAY } from '../../src/audio/captions';
import { BAND_HIGH, BAND_LOW, RATE_TRIM, STRAIN_FLOOR, TRUE_LOW } from '../../src/audio/chirp';
import { notes } from '../../src/audio/notes';
import { SOUND_NOTE_ID } from '../../src/audio/SoundView';
import { notes as registered } from '../../src/registry/notes';

const text = notes.map((n) => [n.body, ...n.approximations].join('\n')).join('\n');

describe('notes of src/audio', () => {
  it('are complete: text, approximations, sources that can be found, ids no other plan uses', () => {
    expect(notes.length).toBe(2);
    for (const note of notes) {
      expect(note.feature).toBe('sound');
      expect(note.id.startsWith('sound-')).toBe(true);
      expect(note.body.length).toBeGreaterThan(200);
      expect(note.approximations.length).toBeGreaterThan(0);
      for (const s of note.sources) expect(s.doi ?? s.arxiv ?? s.url).toBeTruthy();
      expect(note.body).not.toMatch(/[<>]|\*\*/);
    }
    expect(registered.map((n) => n.id)).toContain(SOUND_NOTE_ID);
    expect(registered.map((n) => n.id)).toContain('sound-ambient');
  });

  it('say that space is silent and that the bed is illustration', () => {
    expect(text).toContain('Space is silent');
    expect(text).toContain('*illustration*');
    expect(BED_GAIN).toBeLessThan(0.2);
  });

  it('quote the numbers the code uses', () => {
    expect(text).toContain('from 15 Hz to 3,000 Hz plays as it is');
    expect(TRUE_LOW).toBe(15);
    expect(BAND_HIGH).toBe(3000);
    expect(text).toContain('band from 60 Hz to 3,000 Hz');
    expect(BAND_LOW).toBe(60);
    expect(text).toContain('32,768 times higher');
    expect(Math.pow(2, 15)).toBe(32768);
    expect(text).toContain('up to 1 percent fast or slow');
    expect(RATE_TRIM).toBe(0.01);
    expect(text).toContain('below about 10^-23');
    expect(STRAIN_FLOOR).toBe(1e-23);
    // Rev 5: the overtone's caption threshold.
    expect(text).toContain('about a tenth as strong as the main wave');
    expect(OVERTONE_SAY).toBe(0.1);
  });
});
