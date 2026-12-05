// The Roche limits of planets and moons (plan T21 Rev 3): the coefficients against their sources,
// the radius-and-mass form against the textbook density form, and which planets are torn as
// fluids.
import { describe, expect, it } from 'vitest';
import { fromSim, toSim } from '../../../src/contracts/units';
import { ROCHE_FLUID, ROCHE_RIGID, meanDensityGcm3, planetRigidity, planetRocheLimit, rocheLimit, tidalRadius } from '../../../src/physics/tidal/index';
import { START_JD, planetBody } from '../../../src/scenarios/helpers';
import { solarSystemWithMoons } from '../../../src/scenarios/moons';

const bodies = solarSystemWithMoons();
const body = (id: string): { mass: number; radius: number } => {
  const b = bodies.find((x) => x.id === id)!;
  return { mass: b.mass, radius: (b as { radius: number }).radius };
};

describe('the Roche limit', () => {
  it('has the published coefficients', () => {
    // Fluid: 2.455, Chandrasekhar (1963), as restated by Sumida et al. (2020, arXiv:2005.06744, eq. 10).
    expect(ROCHE_FLUID).toBe(2.455);
    // Rigid: 2^(1/3) = 1.260, the strengthless rigid sphere (the textbook d = R_M (2 rho_M / rho_m)^(1/3)).
    expect(ROCHE_RIGID).toBeCloseTo(1.26, 3);
  });

  it('is the tidal radius times the coefficient, and zero without a mass', () => {
    expect(rocheLimit(10, 1e-3, 1e-4, 'fluid')).toBeCloseTo(2.455 * tidalRadius(10, 1e-3, 1e-4), 15);
    expect(rocheLimit(10, 1e-3, 1e-4, 'rigid')).toBeCloseTo(ROCHE_RIGID * tidalRadius(10, 1e-3, 1e-4), 15);
    expect(rocheLimit(0, 1e-3, 1e-4, 'fluid')).toBe(0);
    expect(rocheLimit(1, 0, 1e-4, 'fluid')).toBe(0);
  });

  it('of the Moon at the Earth matches the textbook density form', () => {
    // By hand with NASA's fact-sheet densities (Earth 5.513, Moon 3.344 g/cm^3) and the Earth's
    // mean radius 6,371 km: d = 6,371 (2 x 5.513 / 3.344)^(1/3) km = 6,371 x 1.4882 = 9,481 km.
    // The scene's bodies carry the Moon's radius and the two masses instead; the two forms are
    // algebraically the same, so they must agree to the rounding of the densities.
    const earth = body('earth');
    const moon = body('moon');
    const d = fromSim(rocheLimit(earth.mass, moon.mass, moon.radius, 'rigid'), 'km');
    expect(d).toBeGreaterThan(9481 * 0.99);
    expect(d).toBeLessThan(9481 * 1.01);
    expect(meanDensityGcm3(moon.mass, moon.radius)).toBeCloseTo(3.344, 1);
  });

  it('of Jupiter at the Sun is about 2.5 solar radii (fluid)', () => {
    // By hand: 2.455 x 71,492 km x (1047.35)^(1/3) = 2.455 x 71,492 x 10.155 = 1.782e6 km,
    // 2.56 solar radii of 695,700 km: outside the Sun, so a Jupiter that fell in would be torn up
    // before it touched the surface. Jupiter's equatorial radius is the one the scenes carry.
    const jupiter = planetBody('jupiter', START_JD);
    const d = planetRocheLimit(1, jupiter.mass, jupiter.radius);
    expect(fromSim(d, 'km') / 1e6).toBeCloseTo(1.78, 1);
    expect(d / toSim(1, 'rsun')).toBeGreaterThan(2.4);
  });

  it('treats the giants as fluids and the rocky and icy bodies as solids', () => {
    for (const id of ['jupiter', 'saturn', 'uranus', 'neptune']) {
      const p = planetBody(id as 'jupiter', START_JD);
      expect(planetRigidity(p.mass, p.radius), id).toBe('fluid');
    }
    for (const id of ['mercury', 'venus', 'earth', 'mars']) {
      const p = planetBody(id as 'earth', START_JD);
      expect(planetRigidity(p.mass, p.radius), id).toBe('rigid');
    }
    for (const id of ['moon', 'io', 'europa', 'ganymede', 'callisto', 'titan']) {
      const m = body(id);
      expect(planetRigidity(m.mass, m.radius), id).toBe('rigid');
    }
    // Densities, NASA planetary fact sheets: Saturn 0.687, the Earth 5.513 g/cm^3. The scenes'
    // Saturn uses its equatorial radius (60,268 km), whose sphere is about 10 percent larger than
    // the real, flattened planet, so its density reads about 10 percent low.
    const saturn = planetBody('saturn', START_JD);
    expect(meanDensityGcm3(saturn.mass, saturn.radius)).toBeGreaterThan(0.687 * 0.85);
    expect(meanDensityGcm3(saturn.mass, saturn.radius)).toBeLessThan(0.687 * 1.02);
    // The scenes' Earth without its moons carries the Earth's and the Moon's mass together
    // (1.0123 Earth masses), so its density reads that much high.
    const earth = planetBody('earth', START_JD);
    expect(meanDensityGcm3(earth.mass, earth.radius) / 5.513).toBeCloseTo(1.0123, 2);
    const earthAlone = body('earth');
    expect(meanDensityGcm3(earthAlone.mass, earthAlone.radius)).toBeCloseTo(5.51, 1);
  });
});
