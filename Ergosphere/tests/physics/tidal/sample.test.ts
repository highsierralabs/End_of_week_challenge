// The particle sets: a star whose particles follow its polytrope, and a gas cloud.
import { describe, expect, it } from 'vitest';
import { toSim } from '../../../src/contracts/units';
import {
  GAMMA,
  createSphState,
  fluidUnits,
  internalEnergyFromKelvin,
  polytrope,
  polytropeDensity,
  polytropeEnclosedMass,
  sampleCloud,
  sampleStar,
  sphDensity,
  sphKernel,
  type ParticleSet,
} from '../../../src/physics/tidal/index';

const radiusOf = (set: ParticleSet, i: number): number => Math.hypot(set.pos[3 * i]!, set.pos[3 * i + 1]!, set.pos[3 * i + 2]!);

/**
 * The fraction of a particle's mass that lies inside the sphere of radius `R` about the origin,
 * the particle being at distance `a` and its mass spread by the kernel of smoothing length `h`.
 * A thin shell of radius s about the particle has the fraction (R^2 - (a - s)^2) / (4 a s) of
 * its area inside the sphere (a spherical cap), clamped to 0 and 1.
 */
function kernelInside(a: number, h: number, R: number): number {
  const steps = 64;
  let sum = 0;
  for (let k = 0; k < steps; k++) {
    const s = ((k + 0.5) / steps) * 2 * h;
    const part = a > 1e-12 ? Math.min(1, Math.max(0, (R * R - (a - s) * (a - s)) / (4 * a * s))) : s < R ? 1 : 0;
    sum += 4 * Math.PI * s * s * sphKernel(s, h) * part * ((2 * h) / steps);
  }
  return sum;
}

describe('a star as particles', () => {
  it('has equal masses that sum to one, sits at its centre of mass and is at rest', () => {
    for (const n of [1.5, 3]) {
      const set = sampleStar(n, 2048, 7);
      expect(set.count).toBe(2048);
      expect(set.pos.length).toBe(3 * 2048);
      let mass = 0;
      const com = [0, 0, 0];
      for (let i = 0; i < set.count; i++) {
        expect(set.mass[i]).toBe(1 / 2048);
        mass += set.mass[i]!;
        for (let c = 0; c < 3; c++) com[c] = com[c]! + set.mass[i]! * set.pos[3 * i + c]!;
        expect(radiusOf(set, i)).toBeLessThan(1);
        expect(set.h[i]!).toBeGreaterThan(0);
        expect(Number.isFinite(set.h[i]!)).toBe(true);
        expect(set.u[i]!).toBeGreaterThan(0);
      }
      expect(mass).toBeCloseTo(1, 12);
      // Centre of mass and net momentum zero to 1e-12 (plan T21, Checks).
      expect(Math.hypot(com[0]!, com[1]!, com[2]!)).toBeLessThan(1e-12);
      expect(Array.from(set.vel).every((v) => v === 0)).toBe(true);
      expect(Array.from(set.shellCounts).reduce((s, k) => s + k, 0)).toBe(2048);
    }
  });

  it('is the same for the same seed and different for another', () => {
    const a = sampleStar(1.5, 1000, 3);
    const b = sampleStar(1.5, 1000, 3);
    const c = sampleStar(1.5, 1000, 4);
    expect(Array.from(a.pos)).toEqual(Array.from(b.pos));
    expect(Array.from(a.pos)).not.toEqual(Array.from(c.pos));
    // The radii do not depend on the seed, only the directions (and with them the small shift
    // that puts the centre of mass at the origin).
    expect(radiusOf(a, 999)).toBeCloseTo(radiusOf(c, 999), 3);
  });

  it('holds exactly the polytrope\'s mass inside every shell boundary', () => {
    for (const n of [1.5, 3]) {
      const count = 4096;
      const set = sampleStar(n, count, 1);
      const star = polytrope(n);
      expect(set.shellEdges.length).toBeGreaterThanOrEqual(10);
      let cumulative = 0;
      for (let s = 0; s < set.shellEdges.length; s++) {
        cumulative += set.shellCounts[s]!;
        const edge = set.shellEdges[s]!;
        let inside = 0;
        for (let i = 0; i < count; i++) if (radiusOf(set, i) < edge) inside++;
        // The count inside a boundary is the count placed so far, and that is the profile's mass.
        expect(inside).toBe(cumulative);
        expect(polytropeEnclosedMass(star, edge)).toBeCloseTo(cumulative / count, 9);
      }
    }
  });

  it('follows the enclosed-mass profile within 2 percent at ten radii', () => {
    // Between shell boundaries a raw count is a staircase, so the mass is taken as the fluid
    // sees it: each particle's mass spread over its kernel. The polytrope's mass inside r is
    // the first integral of the Lane-Emden equation (laneemden.ts).
    for (const n of [1.5, 3]) {
      const count = 4096;
      const set = sampleStar(n, count, 1);
      const star = polytrope(n);
      let worst = 0;
      for (let k = 1; k <= 10; k++) {
        const R = k / 10;
        let mass = 0;
        for (let i = 0; i < count; i++) mass += set.mass[i]! * kernelInside(radiusOf(set, i), set.h[i]!, R);
        worst = Math.max(worst, Math.abs(mass - polytropeEnclosedMass(star, R)));
      }
      // Measured: 0.014 for n = 1.5 and 0.006 for n = 3 (fractions of the star's mass).
      expect(worst).toBeLessThan(0.02);
    }
  });

  it('has a kernel density within 10 percent of the profile wherever the kernel can resolve it', () => {
    // "Resolved" means the density changes by less than a factor e across the kernel's radius:
    // the scale height rho / |d rho / dr| is at least 2h. Outside that, in the outermost layer,
    // no arrangement of particles can follow the profile: the kernel average of a steeply
    // falling density is well above its local value.
    for (const [n, count, seed] of [[1.5, 2048, 1], [3, 2048, 1], [1.5, 2048, 12], [3, 4096, 5]] as const) {
      const set = sampleStar(n, count, seed);
      const star = polytrope(n);
      const state = createSphState(set);
      sphDensity(state);
      let worst = 0;
      let resolved = 0;
      let square = 0;
      for (let i = 0; i < count; i++) {
        const r = radiusOf(set, i);
        const want = polytropeDensity(star, r);
        const e = 1e-4;
        const slope = Math.abs(polytropeDensity(star, r + e) - polytropeDensity(star, Math.max(0, r - e))) / (r > e ? 2 * e : e);
        if (!(want >= 2 * state.h[i]! * slope)) continue;
        const error = state.rho[i]! / want - 1;
        resolved++;
        square += error * error;
        worst = Math.max(worst, Math.abs(error));
      }
      // Measured: worst 6 to 7 percent (at the join of core and shells), about 2 to 3 percent in
      // the root mean square; the resolved particles are about 40 to 60 percent of the star.
      expect(resolved).toBeGreaterThan(0.3 * count);
      expect(worst).toBeLessThan(0.1);
      expect(Math.sqrt(square / resolved)).toBeLessThan(0.05);
    }
  });

  it('carries the heat of the polytrope and smoothing lengths set by its density', () => {
    for (const n of [1.5, 3]) {
      const set = sampleStar(n, 4096, 2);
      const star = polytrope(n);
      let thermal = 0;
      for (let i = 0; i < set.count; i++) {
        thermal += set.mass[i]! * set.u[i]!;
        expect(set.h[i]).toBeCloseTo(1.2 * Math.cbrt(set.mass[i]! / set.rho[i]!), 12);
      }
      // (3 / (2 (5 - n))) G M^2 / R, the virial value for a gamma = 5/3 gas: within one percent.
      expect(thermal / star.thermalEnergy).toBeCloseTo(1, 2);
      // u = P / ((gamma - 1) rho) at the centre particle: (3/2) P_c / rho_c.
      expect(set.u[0]).toBeCloseTo(star.centralPressure / ((GAMMA - 1) * star.centralDensity), 6);
    }
  });

  it('makes a small set without a core and a single particle at the centre', () => {
    const small = sampleStar(1.5, 100, 1);
    expect(small.count).toBe(100);
    expect(Array.from(small.shellCounts).reduce((s, k) => s + k, 0)).toBe(100);
    const one = sampleStar(3, 1, 1);
    expect(one.count).toBe(1);
    expect(one.mass[0]).toBe(1);
    expect(Array.from(one.pos).every((x) => Math.abs(x) < 1e-12)).toBe(true);
    expect(sampleStar(1.5, Number.NaN, 1).count).toBe(1);
  });
});

describe('fluid units', () => {
  it('are the body\'s mass, radius and dynamical time', () => {
    // The Sun: sqrt(R^3 / (G M)) = sqrt((6.957e8 m)^3 / 1.3271244e20 m^3 s^-2) = 1592.9 s.
    const sun = fluidUnits(1, toSim(1, 'rsun'));
    expect(sun.time / toSim(1, 's')).toBeCloseTo(1592.9, 0);
    expect(sun.mass).toBe(1);
    expect(sun.length).toBe(toSim(1, 'rsun'));
    // The escape-speed scale sqrt(G M / R) = 437 km/s; the energy unit is its square.
    expect(sun.speed / toSim(1, 'km/s')).toBeCloseTo(436.8, 0);
    expect(sun.energy).toBeCloseTo(sun.speed * sun.speed, 18);
    expect(fluidUnits(Number.NaN, -1)).toEqual({ length: 1, mass: 1, time: 1, speed: 1, energy: 1 });
  });
});

describe('a gas cloud as particles', () => {
  const radius = toSim(100, 'au');
  const mass = toSim(3, 'mearth');

  it('turns a temperature into an internal energy', () => {
    // u = (3/2) k T / (mu m_p) = 1.5 x 1.380649e-23 x 1e4 / (0.6 x 1.67262192e-27) = 2.0636e8 J/kg,
    // over c^2 = 8.98755e16: 2.2961e-9 (Price et al. 2018, arXiv:1702.03930, eq. 28).
    expect(internalEnergyFromKelvin(1e4) / 1e-9).toBeCloseTo(2.2961, 3);
    expect(internalEnergyFromKelvin(1e4, 1.2) / internalEnergyFromKelvin(1e4, 0.6)).toBeCloseTo(0.5, 12);
    expect(internalEnergyFromKelvin(-5)).toBe(0);
    expect(internalEnergyFromKelvin(Number.NaN)).toBe(0);
  });

  it('is uniform, at one temperature, with a small velocity field and no net momentum', () => {
    const set = sampleCloud(radius, mass, 1e4, 2048, 9);
    const units = fluidUnits(mass, radius);
    const u0 = internalEnergyFromKelvin(1e4) / units.energy;
    const p = [0, 0, 0];
    let square = 0;
    for (let i = 0; i < set.count; i++) {
      expect(set.u[i]).toBeCloseTo(u0, 6);
      expect(radiusOf(set, i)).toBeLessThan(1);
      for (let c = 0; c < 3; c++) {
        p[c] = p[c]! + set.mass[i]! * set.vel[3 * i + c]!;
        square += set.vel[3 * i + c]! ** 2;
      }
    }
    expect(Math.hypot(p[0]!, p[1]!, p[2]!)).toBeLessThan(1e-12 * Math.sqrt(u0));
    // Root-mean-square speed a tenth of the sound speed sqrt(gamma (gamma - 1) u).
    expect(Math.sqrt(square / set.count) / Math.sqrt(GAMMA * (GAMMA - 1) * u0)).toBeCloseTo(0.1, 9);
    // Uniform: the mass inside each boundary is its radius cubed.
    let cumulative = 0;
    for (let s = 0; s < set.shellEdges.length; s++) {
      cumulative += set.shellCounts[s]!;
      expect(set.shellEdges[s]! ** 3).toBeCloseTo(cumulative / set.count, 9);
    }
    // And the kernel density in the middle is the mean density 3 / (4 pi).
    const state = createSphState(set);
    sphDensity(state);
    expect(state.rho[0]! / (3 / (4 * Math.PI))).toBeCloseTo(1, 1);
  });

  it('can be gathered towards its centre, still or stirred, and repeats for a seed', () => {
    const set = sampleCloud(radius, mass, 50, 1500, 4, { profile: 'condensed', mach: 0, meanMolecularWeight: 2.4 });
    expect(Array.from(set.vel).every((v) => v === 0)).toBe(true);
    // rho proportional to 1 / r: the mass inside r is r squared (Springel 2005, section 6.2).
    let cumulative = 0;
    for (let s = 0; s < set.shellEdges.length; s++) {
      cumulative += set.shellCounts[s]!;
      expect(set.shellEdges[s]! ** 2).toBeCloseTo(cumulative / set.count, 9);
    }
    expect(Array.from(set.h).every((h) => h > 0 && Number.isFinite(h))).toBe(true);
    const again = sampleCloud(radius, mass, 1e4, 600, 4, { mach: 0.3 });
    expect(Array.from(sampleCloud(radius, mass, 1e4, 600, 4, { mach: 0.3 }).vel)).toEqual(Array.from(again.vel));
    expect(Array.from(sampleCloud(radius, mass, 1e4, 600, 5, { mach: 0.3 }).vel)).not.toEqual(Array.from(again.vel));
  });
});
