// A torn planet's debris (plan T33 Rev 2): laid out through the planet with its density profile
// and its velocity, so that its spread of orbital energies is the frozen-in one of Stone, Sari
// and Loeb (2013) and about half of it is bound to the hole after a parabolic pass.
import { describe, expect, it } from 'vitest';
import { energySpread, tidalRadius } from '../../src/physics/tidal/index';
import { DEBRIS_COUNTS, debrisColour, debrisRadiusOfMass, debrisSeed, sampleDebris, type DebrisSource } from '../../src/swarm/debris';

const M = 10;
const R = 5e4;
const m = 1e-3;

function source(d: number, rigidity: 'fluid' | 'rigid', speed = Math.sqrt((2 * M) / d)): DebrisSource {
  // The hole moves too: the sample is relative to it.
  return { mass: m, radius: R, rigidity, pos: [d + 7, 3, -2], vel: [0.01, speed + 0.002, 0], primaryPos: [7, 3, -2], primaryVel: [0.01, 0.002, 0] };
}

/** Specific orbital energy of each particle about the hole (Newtonian). */
function energies(s: ReturnType<typeof sampleDebris>): Float64Array {
  const e = new Float64Array(s.count);
  for (let k = 0; k < s.count; k++) {
    const x = s.pos.subarray(3 * k, 3 * k + 3);
    const v = s.vel.subarray(3 * k, 3 * k + 3);
    e[k] = 0.5 * (v[0]! ** 2 + v[1]! ** 2 + v[2]! ** 2) - M / Math.hypot(x[0]!, x[1]!, x[2]!);
  }
  return e;
}

describe('debris of a torn planet', () => {
  it('fills the planet about its centre, each piece with the planet\'s velocity', () => {
    const d = 100 * R;
    const s = sampleDebris(source(d, 'rigid'), 8192, 1);
    let cx = 0;
    let cy = 0;
    let cz = 0;
    let rMax = 0;
    for (let k = 0; k < s.count; k++) {
      const x = s.pos[3 * k]! - d;
      const y = s.pos[3 * k + 1]!;
      const z = s.pos[3 * k + 2]!;
      cx += x;
      cy += y;
      cz += z;
      rMax = Math.max(rMax, Math.hypot(x, y, z));
      expect(s.vel[3 * k]).toBe(0);
      expect(s.vel[3 * k + 1]).toBeCloseTo(Math.sqrt((2 * M) / d), 15);
      expect(s.population[k]).toBe(0);
    }
    // The mean of 8,192 uniform points in a ball: within a few times R / sqrt(5 N) of the centre.
    expect(Math.hypot(cx, cy, cz) / s.count).toBeLessThan(0.03 * R);
    expect(rMax).toBeLessThanOrEqual(R);
    expect(rMax).toBeGreaterThan(0.99 * R);
  });

  it('follows the density of an n = 1 polytrope for a giant and an even density for a rocky body', () => {
    // n = 1 in closed form (Chandrasekhar 1939, chapter IV): theta = sin(xi) / xi, xi1 = pi, so the
    // mass inside xi is (sin xi - xi cos xi) / pi. Solve for half the mass by bisection here.
    let lo = 0;
    let hi = Math.PI;
    for (let i = 0; i < 60; i++) {
      const mid = 0.5 * (lo + hi);
      if ((Math.sin(mid) - mid * Math.cos(mid)) / Math.PI < 0.5) lo = mid;
      else hi = mid;
    }
    expect(debrisRadiusOfMass('fluid', 0.5)).toBeCloseTo(lo / Math.PI, 3);
    // Even density: the mass inside r is r^3.
    expect(debrisRadiusOfMass('rigid', 0.5)).toBeCloseTo(Math.cbrt(0.5), 6);
    expect(debrisRadiusOfMass('fluid', 0)).toBeCloseTo(0, 12);
    expect(debrisRadiusOfMass('fluid', 1)).toBeCloseTo(1, 6);
  });

  it('spreads in orbital energy by G M R / d^2 across the planet (Stone, Sari and Loeb 2013, eq. 3)', () => {
    for (const rigidity of ['rigid', 'fluid'] as const) {
      const d = 100 * R;
      const e = energies(sampleDebris(source(d, rigidity), 8192, 2));
      let lo = Infinity;
      let hi = -Infinity;
      for (const x of e) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
      const half = 0.5 * (hi - lo);
      const want = (M * R) / (d * d);
      // The extremes are pieces near the planet's edge on the line to the hole; a giant has fewer
      // pieces near its edge, so its extremes fall a little further inside.
      expect(half / want, rigidity).toBeGreaterThan(rigidity === 'rigid' ? 0.95 : 0.8);
      expect(half / want, rigidity).toBeLessThan(1.02);
    }
    // At the tidal radius this is T21's energySpread, the same formula.
    const rt = tidalRadius(M, m, R);
    const e = energies(sampleDebris(source(rt, 'rigid'), 8192, 3));
    let lo = Infinity;
    let hi = -Infinity;
    for (const x of e) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    expect((0.5 * (hi - lo)) / energySpread(M, m, R)).toBeGreaterThan(0.95);
    expect((0.5 * (hi - lo)) / energySpread(M, m, R)).toBeLessThan(1.05);
  });

  it('is about half bound to the hole after a parabolic pass', () => {
    const e = energies(sampleDebris(source(tidalRadius(M, m, R), 'fluid'), 8192, 4));
    let bound = 0;
    for (const x of e) if (x < 0) bound++;
    expect(bound / e.length).toBeGreaterThan(0.47);
    expect(bound / e.length).toBeLessThan(0.53);
  });

  it('is seeded: the same disruption gives the same pieces, another a different set', () => {
    const a = sampleDebris(source(100 * R, 'fluid'), 256, debrisSeed(3, 1));
    const b = sampleDebris(source(100 * R, 'fluid'), 256, debrisSeed(3, 1));
    const c = sampleDebris(source(100 * R, 'fluid'), 256, debrisSeed(3, 2));
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(Array.from(a.pos)).not.toEqual(Array.from(c.pos));
  });

  it('takes the planet\'s colour, and counts that are whole rows of the swarm\'s texture', () => {
    expect(debrisColour('#ffffff', 0.5)).toEqual([0.5, 0.5, 0.5]);
    expect(debrisColour(null, 0.5)).toEqual([0.5, 0.5, 0.5]);
    const c = debrisColour('#d8b48a', 1);
    expect(c[0]).toBe(1);
    expect(c[2]).toBeLessThan(c[1]);
    expect(Math.min(...debrisColour('#ff0000', 1))).toBeCloseTo(0.1, 10);
    for (const n of Object.values(DEBRIS_COUNTS)) expect(n % 256).toBe(0);
  });
});
