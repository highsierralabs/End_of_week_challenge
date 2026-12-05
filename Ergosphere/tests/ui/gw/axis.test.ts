// Axes of the wave panel (plan T27): strain axes from 1e-25 to 1e-15, time axes from
// milliseconds to years, logarithmic frequency ticks, and the formats the read-out uses.
import { describe, expect, it } from 'vitest';
import { YEAR_S } from '../../../src/contracts/units';
import { formatDuration, formatHertz, formatStrain, logTicks, niceStep, powerOfTen, strainAxis, timeAxis } from '../../../src/ui/gw/axis';

describe('the strain axis', () => {
  it('holds the peak with round ticks, for strains from 1e-25 to 1e-15', () => {
    for (let e = -25; e <= -15; e++) {
      for (const m of [1, 1.3, 2.7, 4.9, 9.6]) {
        const peak = m * 10 ** e;
        const a = strainAxis(peak);
        expect(a.limit).toBeGreaterThanOrEqual(peak);
        // Not more than about two and a half times the peak: the trace fills the plot.
        expect(a.limit / peak).toBeLessThan(2.5);
        // Symmetric, through zero, two to four ticks a side.
        const side = (a.ticks.length - 1) / 2;
        expect(side).toBeGreaterThanOrEqual(1);
        expect(side).toBeLessThanOrEqual(4);
        expect(a.ticks[side]).toBe(0);
        expect(a.ticks[0]).toBeCloseTo(-a.limit, 30);
        // Labels are short numbers in the named power of ten.
        expect(a.unitLabel).toBe(powerOfTen(a.exponent));
        for (const label of a.labels) expect(label).toMatch(/^−?\d+(\.\d{1,2})?$/);
        expect(10 ** a.exponent).toBeLessThanOrEqual(a.limit * (1 + 1e-9));
        expect(10 ** (a.exponent + 1)).toBeGreaterThan(a.limit);
      }
    }
  });

  it('labels GW150914-sized strain in units of 10^-21', () => {
    const a = strainAxis(1.87e-21);
    expect(a.unitLabel).toBe('10⁻²¹');
    expect(a.labels).toContain('0');
    expect(a.labels).toContain('2');
  });

  it('stays finite for a silent trace and for nonsense', () => {
    for (const peak of [0, Number.NaN, -1e-22, Number.POSITIVE_INFINITY]) {
      const a = strainAxis(peak);
      expect(Number.isFinite(a.limit) && a.limit > 0).toBe(true);
    }
  });

  it('picks steps of 1, 2, 2.5 and 5', () => {
    expect(niceStep(10, 5)).toBe(2);
    expect(niceStep(1, 4)).toBe(0.25);
    expect(niceStep(7, 3)).toBe(2.5);
    expect(niceStep(0.03, 3)).toBeCloseTo(0.01, 15);
  });
});

describe('the time axis', () => {
  const cases: readonly (readonly [number, string])[] = [
    [0.0004, 'µs'],
    [0.003, 'ms'],
    [0.6, 'ms'],
    [2.5, 's'],
    [400, 'min'],
    [5 * 3600, 'h'],
    [9 * 86_400, 'days'],
    [3 * YEAR_S, 'years'],
    [200 * YEAR_S, 'years'],
  ];
  it('chooses a unit that keeps the numbers readable, from milliseconds to years', () => {
    for (const [span, unit] of cases) {
      const a = timeAxis(span);
      expect(a.unit).toBe(unit);
      expect(a.ticks.length).toBeGreaterThanOrEqual(3);
      expect(a.ticks.length).toBeLessThanOrEqual(11);
      // Ends at now, never older than the span, oldest first.
      expect(Math.abs(a.ticks[a.ticks.length - 1]!)).toBe(0);
      expect(a.labels[a.labels.length - 1]).toBe('0');
      expect(a.ticks[0]!).toBeGreaterThanOrEqual(-span * (1 + 1e-9));
      for (let i = 1; i < a.ticks.length; i++) expect(a.ticks[i]!).toBeGreaterThan(a.ticks[i - 1]!);
      for (const l of a.labels) expect(l).toMatch(/^(−?\d+(\.\d+)?)$/);
    }
  });

  it('reads half a second as milliseconds before now', () => {
    const a = timeAxis(0.5);
    expect(a.unit).toBe('ms');
    expect(a.labels[0]).toBe('−500');
  });
});

describe('frequencies and the read-out', () => {
  it('writes hertz with prefixes', () => {
    expect(formatHertz(250)).toBe('250 Hz');
    expect(formatHertz(1500)).toBe('1.5 kHz');
    expect(formatHertz(3.2e-3)).toBe('3.2 mHz');
    expect(formatHertz(3.17e-8)).toBe('31.7 nHz');
    expect(formatHertz(0)).toBe('—');
  });

  it('ticks a log axis at decades, and at 2 and 5 when it is short', () => {
    const wide = logTicks(1e-9, 1e4);
    expect(wide.every((t) => t.major)).toBe(true);
    expect(wide.map((t) => t.label)).toContain('1 Hz');
    expect(wide).toHaveLength(14);
    const short = logTicks(20, 2000).map((t) => t.label);
    expect(short).toEqual(['20 Hz', '50 Hz', '100 Hz', '200 Hz', '500 Hz', '1 kHz', '2 kHz']);
    expect(logTicks(0, 1)).toEqual([]);
  });

  it('writes durations and strains as a visitor reads them', () => {
    expect(formatDuration(0.16)).toBe('160 ms');
    expect(formatDuration(1)).toBe('1 s');
    expect(formatDuration(3 * 3600)).toBe('3 hours');
    expect(formatDuration(3e8 * YEAR_S)).toBe('300 million years');
    expect(formatDuration(1.4e9 * YEAR_S)).toBe('1.4 billion years');
    expect(formatStrain(1.87e-21)).toBe('1.9 × 10⁻²¹');
    expect(formatStrain(Number.NaN)).toBe('—');
  });
});
