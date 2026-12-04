// Tests of the general notes this plan owns and of the request that opens a note (plan T18):
// the notes are well formed, cover what the plan lists, and every number in their text is the
// one the build uses, so a change to a constant cannot leave a sentence behind.
import { describe, expect, it } from 'vitest';
import { LIGHT_YEAR_M, PARSEC_M, SIM_LENGTH_M, SIM_TIME_S, UNITS, YEAR_S } from '../../../src/contracts/units';
import { notes as dataNotes } from '../../../src/data/notes';
import { MAX_FRAME_S, WARP_MAX, WARP_MIN } from '../../../src/state/time';
import { CITY_KM } from '../../../src/ui/catalog/sizes';
import { notes } from '../../../src/ui/notes/notes';
import { noteRequest, requestNote, takeNoteRequest } from '../../../src/ui/notes/request';

const byId = (id: string) => notes.find((n) => n.id === id)!;

describe('the general notes', () => {
  it('are the five the plan lists, with ids no other note of the data uses', () => {
    expect(notes.map((n) => n.id)).toEqual(['general-reading-the-picture', 'general-units', 'general-time-warp', 'general-not-modelled', 'catalog-sizes']);
    const others = new Set(dataNotes.map((n) => n.id));
    for (const n of notes) expect(others.has(n.id)).toBe(false);
  });

  it('are complete: a body, at least one stated approximation, sources with an address', () => {
    for (const n of notes) {
      expect(['general', 'data']).toContain(n.feature);
      expect(n.title.length).toBeGreaterThan(5);
      expect(n.body.length).toBeGreaterThan(200);
      expect(n.approximations.length, n.id).toBeGreaterThan(0);
      for (const a of n.approximations) expect(a).toMatch(/\.$/);
      for (const s of n.sources) expect(Boolean(s.doi ?? s.arxiv ?? s.url), `${n.id}: ${s.cite}`).toBe(true);
      // Plain text only: the panel would show a tag literally.
      expect(`${n.body} ${n.approximations.join(' ')}`).not.toMatch(/<[a-z/]/i);
    }
  });

  it('names everything the sandbox leaves out', () => {
    const body = byId('general-not-modelled').body.toLowerCase();
    for (const word of ['magnetic fields', 'jets', 'radiation pressure', 'thick disks', 'neutron stars', 'charge']) expect(body, word).toContain(word);
  });

  it('quotes the units the build really uses', () => {
    const body = byId('general-units').body;
    // One solar mass as a length and as a time (src/contracts/units.ts).
    expect(body).toContain(`${(SIM_LENGTH_M / 1e3).toFixed(2)} km`);
    expect(body).toContain(`${(SIM_TIME_S * 1e6).toFixed(1)} millionths of a second`);
    expect(body).toContain(`${(PARSEC_M / LIGHT_YEAR_M).toFixed(2)} light years`);
    // Every unit a visitor may choose is named, or its family is.
    for (const word of ['metres', 'kilometres', 'solar radii', 'astronomical units', 'light years', 'parsecs', 'gravitational radii', 'milliseconds', 'years', 'kilograms', 'Earth', 'Jupiter', 'Sun']) {
      expect(body, word).toContain(word);
    }
    expect(UNITS.filter((u) => u.dimension === 'length').map((u) => u.id)).toEqual(['m', 'km', 'rsun', 'au', 'ly', 'pc']);
    expect(UNITS.filter((u) => u.dimension === 'speed').map((u) => u.id)).toEqual(['c', 'km/s', 'm/s']);
  });

  it('quotes the warp range and the frame limit the store really uses', () => {
    const n = byId('general-time-warp');
    expect(WARP_MIN).toBe(1e-6);
    expect(n.body).toContain('a millionth');
    expect(WARP_MAX).toBe(1e9);
    expect(n.body).toContain('a billion');
    // A billion seconds each second is about three decades.
    expect(WARP_MAX / YEAR_S).toBeGreaterThan(25);
    expect(WARP_MAX / YEAR_S).toBeLessThan(35);
    expect(n.body).toContain('three decades');
    expect(MAX_FRAME_S).toBe(0.1);
    expect(n.approximations.join(' ')).toContain('a tenth of a second');
  });

  it('describes the size strip as the strip is drawn', () => {
    const n = byId('catalog-sizes');
    expect(n.body).toContain(`${((4 * SIM_LENGTH_M) / 1e3).toFixed(1)} km for each solar mass`);
    expect(n.approximations.join(' ')).toContain(`${CITY_KM} km`);
  });
});

describe('asking for a note', () => {
  it('hands each request to the panel once', () => {
    requestNote('general-units');
    expect(noteRequest.value?.id).toBe('general-units');
    expect(takeNoteRequest()?.id).toBe('general-units');
    expect(takeNoteRequest()).toBeNull();
    // The same note asked for again is a new request.
    requestNote('general-units');
    const again = takeNoteRequest();
    expect(again?.id).toBe('general-units');
    expect(again!.seq).toBe(noteRequest.value!.seq);
    expect(takeNoteRequest()).toBeNull();
  });

  it('keeps only the latest of two requests made before the panel looked', () => {
    requestNote('a');
    requestNote('b');
    expect(takeNoteRequest()?.id).toBe('b');
    expect(takeNoteRequest()).toBeNull();
  });
});
