// Display units: the automatic choice over a table of magnitudes, the visitor's preferences,
// and number text that reads back to the same number.
import { describe, expect, it } from 'vitest';
import { type UnitPrefs } from '../../src/contracts/ui';
import { toSim, type Dimension } from '../../src/contracts/units';
import { DEFAULT_UNITS, autoUnitId, formatNumber, formatValue, mergeUnitPrefs, parseNumber, parseValue, resolveUnit } from '../../src/state/units';

/** Sagittarius A*-like: a mass in solar masses is also its gravitational radius in sim lengths. */
const HEAVY = 4.3e6;

describe('the automatic unit', () => {
  // value, the unit it is given in, the unit "auto" must pick.
  const table: readonly (readonly [number, string, Dimension, string])[] = [
    [0.5, 'm', 'length', 'm'],
    [500, 'm', 'length', 'm'],
    [2, 'km', 'length', 'km'],
    [384400, 'km', 'length', 'km'],
    [695700, 'km', 'length', 'km'],
    [0.02, 'au', 'length', 'au'],
    [1, 'au', 'length', 'au'],
    [39.5, 'au', 'length', 'au'],
    [5000, 'au', 'length', 'au'],
    [0.5, 'ly', 'length', 'ly'],
    [26000, 'ly', 'length', 'ly'],
    [8000, 'pc', 'length', 'ly'],
    [0.2, 'ms', 'time', 'ms'],
    [4.9e-6, 's', 'time', 'ms'],
    [30, 's', 'time', 's'],
    [90, 's', 'time', 'min'],
    [5, 'h', 'time', 'h'],
    [3, 'd', 'time', 'd'],
    [400, 'd', 'time', 'yr'],
    [16, 'yr', 'time', 'yr'],
    [1e9, 'yr', 'time', 'yr'],
    [1000, 'kg', 'mass', 'kg'],
    [0.0123, 'mearth', 'mass', 'mearth'],
    [1, 'mearth', 'mass', 'mearth'],
    [95, 'mearth', 'mass', 'mearth'],
    [1, 'mjup', 'mass', 'mjup'],
    [5, 'mjup', 'mass', 'mjup'],
    [0.08, 'msun', 'mass', 'msun'],
    [4.3e6, 'msun', 'mass', 'msun'],
    [10, 'm/s', 'speed', 'm/s'],
    [29.8, 'km/s', 'speed', 'km/s'],
    [2000, 'km/s', 'speed', 'km/s'],
    [0.05, 'c', 'speed', 'c'],
    [0.999, 'c', 'speed', 'c'],
  ];

  it.each(table)('%f %s of %s reads in %s', (value, given, dimension, expected) => {
    expect(autoUnitId(toSim(value, given), dimension)).toBe(expected);
    // The sign of a value never changes its unit.
    expect(autoUnitId(-toSim(value, given), dimension)).toBe(expected);
  });

  it('reads a length in gravitational radii near a hole, and in ordinary units far from it', () => {
    expect(autoUnitId(6 * HEAVY, 'length', HEAVY)).toBe('rg');
    expect(autoUnitId(1000 * HEAVY, 'length', HEAVY)).toBe('rg');
    // 1,001 radii of this hole is about 42 au; a thousandth of a radius is about 6,000 km.
    expect(autoUnitId(1001 * HEAVY, 'length', HEAVY)).toBe('au');
    expect(autoUnitId(0.001 * HEAVY, 'length', HEAVY)).toBe('km');
    // Earth's orbit round a 10 solar mass intruder is ten million radii out: au.
    expect(autoUnitId(toSim(1, 'au'), 'length', 10)).toBe('au');
    // Only lengths have gravitational radii.
    expect(autoUnitId(6 * HEAVY, 'time', HEAVY)).not.toBe('rg');
  });

  it('gives zero and unusable values a plain unit and never throws', () => {
    expect(autoUnitId(0, 'length')).toBe('m');
    expect(autoUnitId(0, 'time')).toBe('s');
    expect(autoUnitId(0, 'mass')).toBe('kg');
    expect(autoUnitId(0, 'speed')).toBe('m/s');
    expect(autoUnitId(NaN, 'length', HEAVY)).toBe('m');
    expect(autoUnitId(Infinity, 'mass')).toBe('kg');
    expect(autoUnitId(5, 'length', NaN)).toBe('km');
    expect(autoUnitId(5, 'length', 0)).toBe('km');
  });
});

describe('unit preferences', () => {
  const prefs = (patch: Partial<UnitPrefs>): UnitPrefs => ({ ...DEFAULT_UNITS, ...patch });

  it('honours a chosen unit whatever the magnitude', () => {
    expect(resolveUnit(toSim(1, 'au'), 'length', prefs({ length: 'km' })).id).toBe('km');
    expect(resolveUnit(toSim(1, 'ms'), 'time', prefs({ time: 'yr' })).id).toBe('yr');
    expect(formatValue(toSim(1, 'au'), 'length', prefs({ length: 'km' }))).toBe('1.50e8 km');
  });

  it('shows gravitational radii of the reference hole when asked, at any distance', () => {
    const u = resolveUnit(1e6 * HEAVY, 'length', prefs({ length: 'rg' }), HEAVY);
    expect(u).toEqual({ id: 'rg', label: 'rg', sim: HEAVY });
    expect(formatValue(6 * HEAVY, 'length', prefs({ length: 'rg' }), HEAVY)).toBe('6.00 rg');
  });

  it('falls back to the automatic choice when the preference cannot be used', () => {
    // 'rg' with no hole in the scene, an id from another dimension, an id that does not exist.
    expect(resolveUnit(toSim(1, 'au'), 'length', prefs({ length: 'rg' }), null).id).toBe('au');
    expect(resolveUnit(toSim(1, 'au'), 'length', prefs({ length: 'kg' })).id).toBe('au');
    expect(resolveUnit(toSim(1, 'au'), 'length', prefs({ length: 'furlongs' })).id).toBe('au');
    // A chosen unit that is not "auto" does not turn into gravitational radii near a hole.
    expect(resolveUnit(6 * HEAVY, 'length', prefs({ length: 'furlongs' }), HEAVY).id).not.toBe('rg');
  });

  it('keeps only real choices when preferences are merged', () => {
    const merged = mergeUnitPrefs(DEFAULT_UNITS, { length: 'km', time: 'kg', mass: 7, speed: 'rg', rgHole: 'a' });
    expect(merged).toEqual({ length: 'km', time: 'auto', mass: 'auto', speed: 'auto', rgHole: 'a' });
    expect(mergeUnitPrefs(merged, { rgHole: null }).rgHole).toBeNull();
    expect(mergeUnitPrefs(merged, { rgHole: 5 }).rgHole).toBe('a');
    expect(mergeUnitPrefs(merged, { length: 'rg' }).length).toBe('rg');
    for (const junk of [null, undefined, 'x', 4]) expect(mergeUnitPrefs(merged, junk)).toBe(merged);
  });
});

describe('number text', () => {
  it('shows three significant figures by default, plain in the middle and scientific outside', () => {
    const cases: readonly (readonly [number, string])[] = [
      [0, '0'], [-0, '0'], [1, '1.00'], [-2.5, '-2.50'], [12.345, '12.3'], [999.4, '999'], [999.96, '1000'], [1234.5, '1235'],
      [123456, '123456'], [999999.6, '1.00e6'], [4.3e6, '4.30e6'], [0.001234, '0.00123'], [0.00099996, '0.00100'], [1e-4, '1.00e-4'],
      [6.62607015e-34, '6.63e-34'], [-1.989e30, '-1.99e30'],
    ];
    for (const [value, text] of cases) expect(formatNumber(value)).toBe(text);
  });

  it('takes the number of figures asked for', () => {
    expect(formatNumber(Math.PI, 6)).toBe('3.14159');
    expect(formatNumber(Math.PI, 1)).toBe('3');
    expect(formatNumber(1.5e10, 2)).toBe('1.5e10');
    expect(formatNumber(2, NaN)).toBe('2.00');
  });

  it('never lets a value that is not a number through as one', () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(formatNumber(bad)).toBe('n/a');
      expect(formatValue(bad, 'length', DEFAULT_UNITS)).toBe('n/a');
    }
  });

  it('reads plain and scientific notation', () => {
    expect(parseNumber('4.3e6')).toBe(4.3e6);
    expect(parseNumber('  12 ')).toBe(12);
    expect(parseNumber('.5')).toBe(0.5);
    expect(parseNumber('5.')).toBe(5);
    expect(parseNumber('-3E-2')).toBe(-0.03);
    expect(parseNumber('+7')).toBe(7);
  });

  it('refuses separators, words, an overflow and anything that is not one number', () => {
    for (const bad of ['', ' ', '1,000', '1 000', 'abc', '1e999', '0x10', 'Infinity', 'NaN', '1e', '--1', '1.2.3', '5 km']) expect(parseNumber(bad)).toBeNull();
  });

  it('reads back what it wrote, to twelve figures, from 1e-6 to 1e12', () => {
    for (let e = -6; e <= 12; e++) {
      for (const mantissa of [1, -2.345678901234, 9.87654321098765]) {
        const value = mantissa * Math.pow(10, e);
        const back = parseNumber(formatNumber(value, 12));
        expect(back).not.toBeNull();
        expect(Math.abs(back! - value)).toBeLessThanOrEqual(1e-11 * Math.abs(value));
      }
    }
  });
});

describe('values with units', () => {
  it('writes a sim value in the unit it resolves to', () => {
    expect(formatValue(toSim(1, 'au'), 'length', DEFAULT_UNITS)).toBe('1.00 au');
    expect(formatValue(toSim(29.78, 'km/s'), 'speed', DEFAULT_UNITS)).toBe('29.8 km/s');
    expect(formatValue(4.3e6, 'mass', DEFAULT_UNITS)).toBe('4.30e6 solar masses');
    expect(formatValue(toSim(16.05, 'yr'), 'time', DEFAULT_UNITS, null, 4)).toBe('16.05 years');
    expect(formatValue(6 * HEAVY, 'length', DEFAULT_UNITS, HEAVY)).toBe('6.00 rg');
    expect(formatValue(0, 'length', DEFAULT_UNITS)).toBe('0 m');
  });

  it('uses the number formatter it is given', () => {
    expect(formatValue(toSim(2, 'au'), 'length', DEFAULT_UNITS, null, 5, (v, d) => `<${v.toFixed(1)}|${d}>`)).toBe('<2.0|5> au');
  });

  it('reads a number with a unit, by id or by label', () => {
    expect(parseValue('2 au', 'length', DEFAULT_UNITS)).toBeCloseTo(toSim(2, 'au'), 3);
    expect(parseValue('4.3e6km', 'length', DEFAULT_UNITS)).toBeCloseTo(toSim(4.3e6, 'km'), 3);
    expect(parseValue('3 solar masses', 'mass', DEFAULT_UNITS)).toBe(3);
    expect(parseValue('5 Earth Masses', 'mass', DEFAULT_UNITS)).toBeCloseTo(toSim(5, 'mearth'), 15);
    expect(parseValue('0.5 c', 'speed', DEFAULT_UNITS)).toBe(0.5);
    expect(parseValue('6 rg', 'length', DEFAULT_UNITS, HEAVY)).toBe(6 * HEAVY);
    // Milliseconds and metres are told apart by dimension, not by guessing.
    expect(parseValue('3 ms', 'time', DEFAULT_UNITS)).toBeCloseTo(toSim(3, 'ms'), 6);
    expect(parseValue('3 ms', 'length', DEFAULT_UNITS)).toBeNull();
  });

  it('reads a bare number in the unit the value is shown in', () => {
    const shown = toSim(1.2, 'au');
    expect(parseValue('1.5', 'length', DEFAULT_UNITS, null, shown)).toBeCloseTo(toSim(1.5, 'au'), 3);
    expect(parseValue('1.5', 'length', { ...DEFAULT_UNITS, length: 'km' })).toBeCloseTo(toSim(1.5, 'km'), 9);
    expect(parseValue('8', 'length', { ...DEFAULT_UNITS, length: 'rg' }, HEAVY)).toBe(8 * HEAVY);
  });

  it('gives null rather than guess', () => {
    // "auto" with nothing to decide by, an unknown unit, 'rg' with no hole, not a number.
    expect(parseValue('1.5', 'length', DEFAULT_UNITS)).toBeNull();
    expect(parseValue('3 parsecs', 'length', DEFAULT_UNITS)).toBeNull();
    expect(parseValue('3 rg', 'length', DEFAULT_UNITS, null)).toBeNull();
    expect(parseValue('3', 'length', { ...DEFAULT_UNITS, length: 'rg' }, null)).toBeNull();
    expect(parseValue('fast', 'speed', DEFAULT_UNITS)).toBeNull();
    expect(parseValue('1e999 km', 'length', DEFAULT_UNITS)).toBeNull();
    expect(parseValue('', 'length', DEFAULT_UNITS)).toBeNull();
  });

  it('a value written and read back is the same value', () => {
    for (const [value, dimension] of [[toSim(5.2044, 'au'), 'length'], [toSim(11.86, 'yr'), 'time'], [9.5479e-4, 'mass'], [toSim(13.07, 'km/s'), 'speed']] as const) {
      const back = parseValue(formatValue(value, dimension, DEFAULT_UNITS, null, 12), dimension, DEFAULT_UNITS);
      expect(Math.abs(back! - value)).toBeLessThanOrEqual(1e-11 * value);
    }
  });
});
