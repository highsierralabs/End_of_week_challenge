// The promise of the data folder: every value names a source that exists, every source can be
// found again, and nothing is a NaN or in a unit nobody listed. These tests check the form of
// the data, not the values: the values are the papers' business (plan T09).
import { describe, expect, it } from 'vitest';
import { everyMeasured, unverifiedValues } from '../../src/data/audit';
import { notes } from '../../src/data/notes';
import { SOURCES, SOURCE_KINDS, asNoteSource, parseBibliography, source } from '../../src/data/sources';
import { ALL_DATA_UNITS, DATA_UNITS, MEASURED_STATUSES, inSimUnits, type Measured, type PlanetMeasured } from '../../src/data/types';
import * as data from '../../src/data/index';

describe('the bibliography', () => {
  const all = Object.values(SOURCES);

  it('parses from data-src/SOURCES.md and is not empty', () => {
    expect(all.length).toBeGreaterThan(20);
    for (const s of all) expect(SOURCES[s.key]).toBe(s);
  });

  it('gives every source authors, a year, a title and a way to find it', () => {
    for (const s of all) {
      expect(s.authors.length, s.key).toBeGreaterThan(3);
      expect(s.title.length, s.key).toBeGreaterThan(10);
      expect(s.year, s.key).toBeGreaterThanOrEqual(1990);
      expect(s.year, s.key).toBeLessThanOrEqual(2026);
      expect(SOURCE_KINDS, s.key).toContain(s.kind);
      expect(s.read, s.key).toMatch(/^\d{4}-\d{2}-\d{2}, /);
      expect(s.terms.length, s.key).toBeGreaterThan(5);
      // A paper has a DOI or an arXiv id (plan T09). A web table or a data portal has neither,
      // so it must have its address.
      if (s.kind === 'paper') expect(Boolean(s.doi) || Boolean(s.arxiv), s.key).toBe(true);
      else expect(Boolean(s.doi) || Boolean(s.arxiv) || Boolean(s.url), s.key).toBe(true);
    }
  });

  it('has well-formed identifiers and no private address', () => {
    for (const s of all) {
      if (s.doi) expect(s.doi, s.key).toMatch(/^10\.\d{4,5}\/\S+$/);
      if (s.arxiv) expect(s.arxiv, s.key).toMatch(/^(\d{4}\.\d{4,5}|[a-z-]+\/\d{7})$/);
      if (s.url) expect(s.url, s.key).toMatch(/^https:\/\/[a-z0-9.-]+\.[a-z]+\//);
    }
  });

  it('is cited: every source is named by a value or by a note', () => {
    const used = new Set<string>(everyMeasured().map((m) => m.measured.source));
    for (const p of data.PLANETS) used.add(p.elementsSource);
    for (const m of data.MOONS) used.add(m.stateSource);
    for (const s of data.PLANETARY_SYSTEMS) used.add(s.epochSource);
    for (const n of notes) for (const s of n.sources) for (const src of all) if (asNoteSource(src.key).where === s.where) used.add(src.key);
    for (const s of all) expect(used.has(s.key), `${s.key} is in the bibliography but nothing cites it`).toBe(true);
  });

  it('throws on an unknown key, a missing field and a repeated entry', () => {
    expect(() => source('no-such-paper')).toThrow(/unknown source/);
    const entry = '### a\n- kind: paper\n- authors: A. Author\n- year: 2020\n- title: A title\n- where: A journal\n- doi: 10.1000/x\n- read: 2026-12-04, all\n- terms: none\n';
    expect(Object.keys(parseBibliography(`## Bibliography\n${entry}## Ledger\n### not-a-source\n`))).toEqual(['a']);
    expect(() => parseBibliography(`## Bibliography\n${entry.replace('- year: 2020\n', '')}`)).toThrow(/"a" has no year/);
    expect(() => parseBibliography(`## Bibliography\n${entry}${entry}`)).toThrow(/appears twice/);
    expect(() => parseBibliography(`## Bibliography\n${entry.replace('kind: paper', 'kind: rumour')}`)).toThrow(/unknown kind/);
    expect(() => parseBibliography('# nothing here')).toThrow(/no "## Bibliography"/);
    // Windows line endings must not change the result.
    expect(parseBibliography(`## Bibliography\r\n${entry.replace(/\n/g, '\r\n')}`).a?.year).toBe(2020);
  });
});

describe('every measured value', () => {
  const all = everyMeasured();

  it('is found by the audit: well over a hundred values across five tables', () => {
    expect(all.length).toBeGreaterThan(150);
    for (const table of ['KNOWN_HOLES', 'S_STARS', 'PLANETS', 'PLANET_TYPES', 'STAR_TYPES', 'MOONS', 'PLANETARY_SYSTEMS']) {
      expect(all.some((m) => m.path.startsWith(table)), table).toBe(true);
    }
  });

  it('names a source that exists in SOURCES', () => {
    for (const { path, measured } of all) expect(SOURCES[measured.source], `${path} cites "${measured.source}"`).toBeDefined();
  });

  it('is a finite number in a unit from the closed list, with a known status', () => {
    for (const { path, measured } of all) {
      expect(Number.isFinite(measured.value), path).toBe(true);
      // The known holes keep to DATA_UNITS, whose words the catalog (T18) has; the planetary
      // systems may also use the planets' units (T09 Rev 4).
      expect(path.startsWith('PLANETARY_SYSTEMS') ? ALL_DATA_UNITS : DATA_UNITS, path).toContain(measured.unit);
      expect(MEASURED_STATUSES, path).toContain(measured.status);
    }
  });

  it('has uncertainties that are positive, finite and given on both sides or on neither', () => {
    for (const { path, measured } of all) {
      expect(measured.plus === undefined, path).toBe(measured.minus === undefined);
      for (const u of [measured.plus, measured.minus]) {
        if (u === undefined) continue;
        expect(Number.isFinite(u), path).toBe(true);
        expect(u, path).toBeGreaterThan(0);
      }
    }
  });

  it('explains itself when it is not a plain measurement', () => {
    for (const { path, measured } of all) {
      if (measured.status !== 'measured') expect(measured.note?.length ?? 0, `${path} is ${measured.status} and has no note`).toBeGreaterThan(10);
    }
  });

  it('prints how many values are unverified', () => {
    const unverified = unverifiedValues();
    const byStatus = new Map<string, number>();
    for (const { measured } of all) byStatus.set(measured.status, (byStatus.get(measured.status) ?? 0) + 1);
    console.log(`data: ${all.length} measured values; ${[...byStatus].map(([k, n]) => `${n} ${k}`).join(', ')}; unverified: ${unverified.length}`);
    for (const u of unverified) console.log(`  unverified: ${u.path}`);
    // The first version may ship with some; the release may not (plan T09). The count is
    // bounded here so that a jump is noticed.
    expect(unverified.length).toBeLessThanOrEqual(5);
  });
});

describe('inSimUnits', () => {
  const m = (value: number, unit: Measured['unit']): Measured => ({ value, unit, source: 'iau2015-b3', status: 'measured' });

  it('converts masses, lengths and times', () => {
    expect(inSimUnits(m(4.297e6, 'msun'))).toBe(4.297e6);
    // One parsec is 648000/pi au (IAU 2015 Resolution B2), and one au is 1.495978707e11 m.
    expect(inSimUnits(m(1, 'kpc')) / inSimUnits(m(1, 'au'))).toBeCloseTo((1000 * 648000) / Math.PI, 3);
    expect(inSimUnits(m(1, 'Gpc')) / inSimUnits(m(1, 'Mpc'))).toBeCloseTo(1000, 9);
    expect(inSimUnits(m(1, 'Mpc')) / inSimUnits(m(1, 'pc'))).toBeCloseTo(1e6, 3);
    expect(inSimUnits(m(365.25, 'd')) / inSimUnits(m(1, 'yr'))).toBeCloseTo(1, 12);
    // The Sun's nominal radius is 6.957e8 m = 695700 km (IAU 2015 Resolution B3).
    expect(inSimUnits(m(1, 'rsun')) / inSimUnits(m(1, 'km'))).toBeCloseTo(695700, 6);
  });

  it('refuses a unit with no sim equivalent instead of passing the number through', () => {
    for (const unit of ['1', 'deg', 'K', 'arcsec', 'epoch-yr', 'erg/s'] as const) expect(() => inSimUnits(m(1, unit))).toThrow(/no sim unit/);
    expect(() => inSimUnits({ value: 2457000, unit: 'bjd', source: 'agol2021', status: 'measured' })).toThrow(/no sim unit/);
  });

  it('converts the planets\' units with the IAU 2015 nominal values (Resolution B3)', () => {
    const pm = (value: number, unit: PlanetMeasured['unit']): PlanetMeasured => ({ value, unit, source: 'iau2015-b3', status: 'measured' });
    // Nominal G M: Sun 1.3271244e20, Earth 3.986004e14, Jupiter 1.2668653e17 m^3/s^2.
    expect(inSimUnits(pm(1, 'mearth'))).toBeCloseTo(3.986004e14 / 1.3271244e20, 15);
    expect(inSimUnits(pm(1, 'mjup'))).toBeCloseTo(1.2668653e17 / 1.3271244e20, 12);
    // Nominal equatorial radii: Earth 6.3781e6 m, Jupiter 7.1492e7 m; the Sun 6.957e8 m.
    expect(inSimUnits(pm(1, 'rearth')) / inSimUnits(pm(1, 'km'))).toBeCloseTo(6378.1, 6);
    expect(inSimUnits(pm(1, 'rjup')) / inSimUnits(m(1, 'rsun'))).toBeCloseTo(7.1492e7 / 6.957e8, 12);
  });
});

describe('the index', () => {
  it('exports the tables and functions the plan names', () => {
    expect(data.KNOWN_HOLES.length).toBeGreaterThan(0);
    expect(data.PLANETS.length).toBe(9);
    expect(data.S_STARS.length).toBeGreaterThan(0);
    expect(data.STAR_TYPES.length).toBeGreaterThan(0);
    expect(data.PLANET_TYPES.length).toBe(3);
    expect(data.SOURCES).toBe(SOURCES);
    expect(typeof data.planetState).toBe('function');
  });
});

describe('the notes', () => {
  it('have unique ids, the feature "data", text, and sources that resolve', () => {
    expect(new Set(notes.map((n) => n.id)).size).toBe(notes.length);
    for (const n of notes) {
      expect(n.feature).toBe('data');
      expect(n.id).toMatch(/^data-/);
      expect(n.body.length, n.id).toBeGreaterThan(100);
      expect(n.approximations.length, n.id).toBeGreaterThan(0);
      for (const s of n.sources) expect(Boolean(s.doi) || Boolean(s.arxiv) || Boolean(s.url), `${n.id}: ${s.cite}`).toBe(true);
    }
    expect([...notes].sort((a, b) => a.order - b.order)).toEqual(notes);
  });

  it('cover the four ways of measuring and the reason spin is unknown', () => {
    const ids = notes.map((n) => n.id);
    for (const id of ['data-stellar-orbits', 'data-shadow', 'data-companion', 'data-waveform', 'data-spin']) expect(ids).toContain(id);
  });

  it('contain no markup beyond emphasis and list lines, and no HTML', () => {
    for (const n of notes) {
      expect(n.body, n.id).not.toMatch(/[<>]|\[.*\]\(|^#/m);
      for (const a of n.approximations) expect(a, n.id).not.toMatch(/[<>]/);
    }
  });
});
