// The Lane-Emden solver against the published table and the closed forms, and the scaled
// polytrope against the equations it is supposed to solve.
import { describe, expect, it } from 'vitest';
import {
  GAMMA,
  dynamicalTime,
  laneEmdenAt,
  polytrope,
  polytropeDensity,
  polytropeEnclosedMass,
  polytropeInternalEnergy,
  polytropePressure,
  polytropeRadiusOfMass,
  solveLaneEmden,
} from '../../../src/physics/tidal/index';

describe('the Lane-Emden equation', () => {
  it('has the first zeros, masses and central condensations of Chandrasekhar\'s table', () => {
    // Chandrasekhar 1939, An Introduction to the Study of Stellar Structure, chapter IV,
    // table 4, as reproduced in J. E. Tohline's course notes
    // (https://www.phys.lsu.edu/faculty/tohline/courses/ASTR7741.03/Polytropes.html):
    //   n = 1.5: xi1 = 3.65375, -xi1^2 theta' = 2.71406, rho_c / mean = 5.99071
    //   n = 3:   xi1 = 6.89685, -xi1^2 theta' = 2.01824, rho_c / mean = 54.1825
    const a = solveLaneEmden(1.5);
    expect(a.xi1).toBeCloseTo(3.65375, 5);
    expect(a.massIntegral).toBeCloseTo(2.71406, 5);
    expect(a.centralToMean).toBeCloseTo(5.99071, 4);
    const b = solveLaneEmden(3);
    expect(b.xi1).toBeCloseTo(6.89685, 5);
    expect(b.massIntegral).toBeCloseTo(2.01824, 5);
    expect(b.centralToMean).toBeCloseTo(54.1825, 3);
  });

  it('reproduces the closed forms for n = 0 and n = 1', () => {
    // n = 0: theta = 1 - xi^2 / 6, zero at sqrt(6), uniform density. n = 1: theta = sin(xi) / xi,
    // zero at pi, rho_c / mean = pi^2 / 3 (the same table's first and third rows).
    const zero = solveLaneEmden(0);
    expect(zero.xi1).toBeCloseTo(Math.sqrt(6), 10);
    expect(zero.centralToMean).toBeCloseTo(1, 10);
    expect(zero.massIntegral).toBeCloseTo(2 * Math.sqrt(6), 9);
    const one = solveLaneEmden(1);
    expect(one.xi1).toBeCloseTo(Math.PI, 10);
    expect(one.centralToMean).toBeCloseTo((Math.PI * Math.PI) / 3, 9);
    expect(one.massIntegral).toBeCloseTo(Math.PI, 9);
    const out = new Float64Array(2);
    for (const x of [0.01, 0.3, 1, 1.7, 2.4]) {
      laneEmdenAt(zero, x, out);
      expect(out[0]).toBeCloseTo(1 - (x * x) / 6, 10);
      expect(out[1]).toBeCloseTo(-x / 3, 9);
    }
    for (const x of [0.01, 0.5, 1.3, 2.2, 3.1]) {
      laneEmdenAt(one, x, out);
      expect(out[0]).toBeCloseTo(Math.sin(x) / x, 10);
      expect(out[1]).toBeCloseTo((x * Math.cos(x) - Math.sin(x)) / (x * x), 9);
    }
  });

  it('gives a grid from the centre to the surface and keeps to its range of indices', () => {
    const s = solveLaneEmden(3, 501);
    expect(s.xi.length).toBe(501);
    expect(s.theta[0]).toBe(1);
    expect(s.theta[500]).toBe(0);
    expect(s.xi[500]).toBe(s.xi1);
    for (let i = 1; i <= 500; i++) expect(s.theta[i]!).toBeLessThan(s.theta[i - 1]!);
    // A coarser grid finds the same surface.
    expect(s.xi1).toBeCloseTo(solveLaneEmden(3).xi1, 9);
    // Outside the range, and for a value that is no number, the nearest allowed index is used.
    expect(solveLaneEmden(7).n).toBe(4.5);
    expect(solveLaneEmden(-1).n).toBe(0);
    expect(solveLaneEmden(Number.NaN).n).toBe(1.5);
    expect(Number.isFinite(solveLaneEmden(4.5).xi1)).toBe(true);
    const out = new Float64Array(2);
    laneEmdenAt(s, 1e9, out);
    expect(out[0]).toBe(0);
    laneEmdenAt(s, Number.NaN, out);
    expect(out[0]).toBe(1);
  });
});

describe('a polytropic star', () => {
  it('in fluid units has unit mass and radius and the tabulated central density', () => {
    const star = polytrope(1.5);
    expect(star.mass).toBe(1);
    expect(star.radius).toBe(1);
    // rho_c = 5.99071 times the mean density 3 / (4 pi).
    expect(star.centralDensity).toBeCloseTo((5.99071 * 3) / (4 * Math.PI), 4);
    expect(polytropeDensity(star, 0)).toBeCloseTo(star.centralDensity, 12);
    expect(polytropeDensity(star, 1)).toBe(0);
    expect(polytropeDensity(star, 1.5)).toBe(0);
    expect(polytropeEnclosedMass(star, 1)).toBe(1);
    expect(polytropeEnclosedMass(star, 0)).toBe(0);
    expect(dynamicalTime(star.mass, star.radius)).toBe(1);
  });

  it('holds its mass, is in hydrostatic balance and obeys P = K rho^(1 + 1/n)', () => {
    for (const n of [1.5, 3]) {
      const star = polytrope(n, 2.5, 0.7);
      // Mass: the integral of 4 pi r^2 rho dr by the midpoint rule.
      let mass = 0;
      const steps = 4000;
      const dr = star.radius / steps;
      for (let i = 0; i < steps; i++) {
        const r = (i + 0.5) * dr;
        mass += 4 * Math.PI * r * r * polytropeDensity(star, r) * dr;
      }
      expect(mass / star.mass).toBeCloseTo(1, 6);
      for (const f of [0.1, 0.3, 0.5, 0.7, 0.9]) {
        const r = f * star.radius;
        // dP/dr = -G m(r) rho / r^2.
        const e = 1e-5 * star.radius;
        const dP = (polytropePressure(star, r + e) - polytropePressure(star, r - e)) / (2 * e);
        const want = (-polytropeEnclosedMass(star, r) * polytropeDensity(star, r)) / (r * r);
        expect(dP / want).toBeCloseTo(1, 5);
        expect(polytropePressure(star, r) / (star.polytropicConstant * Math.pow(polytropeDensity(star, r), 1 + 1 / n))).toBeCloseTo(1, 9);
        // u = P / ((gamma - 1) rho).
        expect(polytropeInternalEnergy(star, r) / (polytropePressure(star, r) / ((GAMMA - 1) * polytropeDensity(star, r)))).toBeCloseTo(1, 9);
        expect(polytropeEnclosedMass(star, polytropeRadiusOfMass(star, f * star.mass)) / (f * star.mass)).toBeCloseTo(1, 9);
      }
    }
  });

  it('has the potential energy -(3 / (5 - n)) G M^2 / R and half as much heat', () => {
    // Chandrasekhar 1939, chapter IV, eq. 90, as usually cited (the book was not opened): here
    // the integral of -G m dm / r over the profile is taken numerically and compared.
    for (const n of [0, 1, 1.5, 3]) {
      const star = polytrope(n);
      let potential = 0;
      let thermal = 0;
      const steps = 20000;
      const dr = 1 / steps;
      for (let i = 0; i < steps; i++) {
        const r = (i + 0.5) * dr;
        const dm = 4 * Math.PI * r * r * polytropeDensity(star, r) * dr;
        potential -= (polytropeEnclosedMass(star, r) * dm) / r;
        thermal += polytropeInternalEnergy(star, r) * dm;
      }
      expect(star.potentialEnergy).toBeCloseTo(-3 / (5 - n), 12);
      expect(potential / star.potentialEnergy).toBeCloseTo(1, 4);
      // Virial theorem for gamma = 5/3: 2 U + W = 0.
      expect(thermal / star.thermalEnergy).toBeCloseTo(1, 4);
    }
  });

  it('falls back to unit mass and radius for values that are not sizes', () => {
    const star = polytrope(3, -1, Number.NaN);
    expect(star.mass).toBe(1);
    expect(star.radius).toBe(1);
    expect(Number.isFinite(polytropeDensity(star, Number.NaN))).toBe(true);
    expect(polytropeRadiusOfMass(star, 5)).toBe(1);
    expect(dynamicalTime(0, 1)).toBe(0);
  });
});
