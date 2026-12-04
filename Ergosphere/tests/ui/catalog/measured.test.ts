// Tests of how a measured value becomes text (plan T18): the number, its uncertainty, its unit
// in words, its citation. Expected strings are written out by hand from the rules in
// src/ui/catalog/measured.ts; the values are made up for the purpose, except where a test says
// it reads the data.
import { describe, expect, it } from 'vitest';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { SOURCES } from '../../../src/data/sources';
import { type Measured, MEASURED_STATUSES } from '../../../src/data/types';
import { STATUS_LABEL, STATUS_MEANING, formatMeasured, hrefOf, linksOf, shortCite } from '../../../src/ui/catalog/measured';

const m = (value: number, unit: Measured['unit'], plus?: number, minus?: number, status: Measured['status'] = 'measured'): Measured => ({
  value,
  unit,
  source: 'gravity2022',
  status,
  ...(plus !== undefined ? { plus } : {}),
  ...(minus !== undefined ? { minus } : {}),
});

describe('formatMeasured', () => {
  it('writes a symmetric uncertainty with a plus-minus sign', () => {
    expect(formatMeasured(m(21.2, 'msun', 2.2, 2.2))).toBe('21.2 ± 2.2 solar masses');
    expect(formatMeasured(m(8277, 'pc', 9, 9))).toBe('8277 ± 9 parsecs');
  });

  it('writes a two-sided uncertainty upper first, with a real minus sign', () => {
    expect(formatMeasured(m(16.8, 'Mpc', 0.8, 0.7))).toBe('16.8 (+0.8, −0.7) million parsecs');
    expect(formatMeasured(m(440, 'Mpc', 150, 170))).toBe('440 (+150, −170) million parsecs');
  });

  it('pads the value and its uncertainties to the same decimals, as a paper prints them', () => {
    expect(formatMeasured(m(32.7, 'msun', 0.82, 0.82))).toBe('32.70 ± 0.82 solar masses');
    expect(formatMeasured(m(9, 'msun', 0.2, 0.6))).toBe('9.0 (+0.2, −0.6) solar masses');
    expect(formatMeasured(m(12.4, 'msun', 2, 1.8))).toBe('12.4 (+2.0, −1.8) solar masses');
    expect(formatMeasured(m(110.58, 'deg', 0.095, 0.095))).toBe('110.580 ± 0.095 degrees');
  });

  it('counts large masses in millions and billions of Suns without changing a digit', () => {
    expect(formatMeasured(m(4.297e6, 'msun', 0.012e6, 0.012e6))).toBe('4.297 ± 0.012 million solar masses');
    expect(formatMeasured(m(6.5e9, 'msun', 0.7e9, 0.7e9))).toBe('6.5 ± 0.7 billion solar masses');
    expect(formatMeasured(m(6.6e10, 'msun'))).toBe('66 billion solar masses');
  });

  it('writes other very large and very small values with a power of ten', () => {
    expect(formatMeasured(m(3.6e56, 'erg/s', 0.4e56, 0.4e56))).toBe('(3.6 ± 0.4) × 10⁵⁶ erg/s');
    expect(formatMeasured(m(1.0e-21, '1'))).toBe('1 × 10⁻²¹');
  });

  it('says "at least" for a lower limit', () => {
    expect(formatMeasured(m(0.9985, '1', undefined, undefined, 'lower-limit'))).toBe('at least 0.9985');
  });

  it('leaves a pure number bare and keeps a negative one negative', () => {
    expect(formatMeasured(m(0.0189, '1', 0.0028, 0.0026))).toBe('0.0189 (+0.0028, −0.0026)');
    expect(formatMeasured(m(-0.01, '1', 0.12, 0.13))).toBe('−0.01 (+0.12, −0.13)');
    expect(formatMeasured(m(2.219, '1'))).toBe('2.219');
  });

  it('groups whole numbers of five digits or more', () => {
    expect(formatMeasured(m(31138, 'K', 702, 740))).toBe('31,138 (+702, −740) K');
    expect(formatMeasured(m(4253.1, 'd', 98.5, 98.5))).toBe('4253.1 ± 98.5 days');
  });

  it('formats every value of the catalog to finite text with no stray float digits', () => {
    const seen: string[] = [];
    const walk = (x: unknown): void => {
      if (x === null || typeof x !== 'object') return;
      const r = x as Record<string, unknown>;
      if (typeof r.value === 'number' && typeof r.unit === 'string' && typeof r.source === 'string') {
        seen.push(formatMeasured(x as Measured));
        return;
      }
      for (const child of Object.values(r)) walk(child);
    };
    walk(KNOWN_HOLES);
    expect(seen.length).toBeGreaterThan(70);
    for (const text of seen) {
      expect(text).not.toMatch(/NaN|undefined|Infinity/);
      // A run of nines or zeros is the mark of a division that was not tidied (0.30000000000000004).
      expect(text).not.toMatch(/\d{9,}/);
    }
  });
});

describe('status words', () => {
  it('has a label and a meaning for every status of the data', () => {
    for (const status of MEASURED_STATUSES) {
      expect(STATUS_LABEL[status].length).toBeGreaterThan(0);
      expect(STATUS_MEANING[status]).toMatch(/\.$/);
    }
  });
});

describe('citations', () => {
  it('shortens people to a surname and keeps a collaboration whole', () => {
    expect(shortCite(SOURCES['gravity2022']!)).toBe('GRAVITY Collaboration 2022');
    expect(shortCite(SOURCES['miller-jones2021']!)).toBe('Miller-Jones et al. 2021');
    expect(shortCite(SOURCES['khargharia2010']!)).toBe('Khargharia et al. 2010');
    expect(shortCite(SOURCES['el-badry2023a']!)).toBe('El-Badry et al. 2023');
    expect(shortCite({ authors: 'Ramirez, I., Allende Prieto, C.', year: 2011 })).toBe('Ramirez and Allende Prieto 2011');
    expect(shortCite({ authors: 'Standish, E. M.', year: 2018 })).toBe('Standish 2018');
    expect(shortCite({ authors: 'Rix, H.-W., Quataert, E.', year: 2023 })).toBe('Rix and Quataert 2023');
    // A collaboration is cited by name, unless the name is too long to sit beside a value.
    expect(shortCite(SOURCES['eht2019-m87-vi']!)).toBe('Event Horizon Telescope Collaboration 2019');
    expect(shortCite(SOURCES['gaia2024-bh3']!)).toBe('Gaia Collaboration 2024');
    expect(shortCite(SOURCES['gwtc1']!)).toBe('Abbott et al. 2019');
    expect(shortCite(SOURCES['abbott2020-gw190521']!)).toBe('Abbott et al. 2020');
  });

  it('links to the DOI first, then arXiv, then a page', () => {
    expect(linksOf({ doi: '10.1/x', arxiv: '2112.07478', url: 'https://example.org/' })).toEqual([
      { label: 'DOI', href: 'https://doi.org/10.1/x' },
      { label: 'arXiv', href: 'https://arxiv.org/abs/2112.07478' },
      { label: 'Web page', href: 'https://example.org/' },
    ]);
    expect(hrefOf({ arxiv: 'astro-ph/0406559' })).toBe('https://arxiv.org/abs/astro-ph/0406559');
    expect(hrefOf({})).toBeNull();
  });
});
