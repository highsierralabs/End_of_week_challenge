// The unit system against values anyone can look up: if these fail, every number in the build
// is off by the same factor.
import { describe, expect, it } from 'vitest';
import { AU_M, C_M_S, PARSEC_M, SIM_LENGTH_M, SIM_MASS_KG, SIM_TIME_S, UNITS, YEAR_S, fromSim, toSim, unit } from '../../src/contracts/units';

describe('sim units', () => {
  it('has the gravitational radius of the Sun as its length, near 1476.6 m', () => {
    expect(SIM_LENGTH_M).toBeGreaterThan(1476.62);
    expect(SIM_LENGTH_M).toBeLessThan(1476.63);
  });

  it('has the light-crossing time of that length as its time, near 4.9255 microseconds', () => {
    expect(SIM_TIME_S).toBeCloseTo(4.92549e-6, 10);
    expect(SIM_LENGTH_M / SIM_TIME_S).toBeCloseTo(C_M_S, 3);
  });

  it('has the Sun as its mass, near 1.988e30 kg', () => {
    expect(SIM_MASS_KG / 1e30).toBeCloseTo(1.9884, 3);
  });

  it('puts the Schwarzschild radius of the Sun at 2 sim lengths, about 2.95 km', () => {
    expect(fromSim(2 * toSim(1, 'msun'), 'km')).toBeCloseTo(2.953, 3);
  });

  it('makes the speed of light exactly 1', () => {
    expect(toSim(C_M_S, 'm/s')).toBe(1);
    expect(toSim(1, 'c')).toBe(1);
  });

  it('agrees with the definitions of the au, the parsec and the year', () => {
    expect(toSim(1, 'au') * SIM_LENGTH_M).toBeCloseTo(AU_M, 0);
    expect(PARSEC_M / AU_M).toBeCloseTo(206_264.806, 2);
    expect(toSim(1, 'yr') * SIM_TIME_S).toBeCloseTo(YEAR_S, 3);
    // Light takes 499.005 s to cross one au.
    expect(fromSim(toSim(1, 'au'), 's')).toBeCloseTo(499.005, 2);
  });

  it('converts there and back without loss', () => {
    for (const u of UNITS) expect(fromSim(toSim(3.25, u.id), u.id)).toBeCloseTo(3.25, 12);
  });

  it('has unique unit ids and refuses an unknown one', () => {
    expect(new Set(UNITS.map((u) => u.id)).size).toBe(UNITS.length);
    expect(() => unit('furlong')).toThrow();
  });
});
