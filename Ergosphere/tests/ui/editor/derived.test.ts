// The editor's read-outs (plan T15): a hole's radii must be exactly plan T02's functions, a
// disk's numbers exactly plan T03's, and the two formulas that live in the editor (the Hawking
// temperature and the tidal radius) must give their published values.
//
// The one thing to know before changing anything: "equal to T02's functions" is meant
// literally (`toBe`, not "close to"). A read-out that recomputed a radius its own way could
// drift from the overlay drawn at the same radius, and nobody would see why.
import { describe, expect, it } from 'vitest';
import { type Vec3 } from '../../../src/contracts/math';
import { type DiskSpec } from '../../../src/contracts/physics';
import { AU_M, L_SUN_W, PARSEC_M, SIM_LENGTH_M, SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { inSimUnits } from '../../../src/data/types';
import { SIM_POWER_W, diskLuminosity, eddingtonLuminosity, peakTemperature } from '../../../src/physics/disk/flux';
import { kerrHole } from '../../../src/physics/kerr/field';
import { fate, hillsMass, tidalRadius } from '../../../src/physics/tidal/tidal';
import { ergosphereRadius, horizonRadius, iscoRadius, photonOrbitRadius } from '../../../src/physics/kerr/radii';
import {
  SHADOW_MIN_DISTANCE_RG,
  angleParts,
  diskReadouts,
  hawkingTemperatureKelvin,
  holeReadouts,
  shadowAngle,
  spinSize,
  tidalReadout,
} from '../../../src/ui/editor/derived';
import { R_SUN, rel } from './fixtures';

describe('a hole’s read-outs', () => {
  it('are plan T02’s functions, for any mass and any spin direction', () => {
    const cases: readonly (readonly [number, Vec3])[] = [
      [1, [0, 0, 0]],
      [4.3e6, [0, 0, 0.5]],
      [10, [0.3, -0.4, 0.5]],
      [6.5e9, [0, 0.998, 0]],
      [1e-10, [0.2, 0.2, 0.2]],
    ];
    for (const [mass, chi] of cases) {
      const k = kerrHole(mass, Math.hypot(chi[0], chi[1], chi[2]));
      const r = holeReadouts(mass, chi);
      expect(r.rg).toBe(mass);
      expect(r.horizon).toBe(horizonRadius(k));
      expect(r.ergosphere).toBe(ergosphereRadius(k, 0));
      expect(r.photonPrograde).toBe(photonOrbitRadius(k, 1));
      expect(r.photonRetrograde).toBe(photonOrbitRadius(k, -1));
      expect(r.iscoPrograde).toBe(iscoRadius(k, 1));
      expect(r.iscoRetrograde).toBe(iscoRadius(k, -1));
      expect(r.lightCrossing).toBe(2 * horizonRadius(k));
      expect(r.hawkingKelvin).toBe(hawkingTemperatureKelvin(mass, spinSize(chi)));
    }
  });

  it('give the textbook radii of a hole without spin', () => {
    // Bardeen, Press and Teukolsky 1972 (ApJ 178, 347): horizon 2M (eq 2.6), photon orbit 3M
    // (eq 2.18), innermost stable orbit 6M (eq 2.21); the ergosphere's equator is always 2M (eq 2.7).
    const r = holeReadouts(1, [0, 0, 0]);
    expect(r.horizon).toBe(2);
    expect(r.ergosphere).toBe(2);
    expect(r.photonPrograde).toBeCloseTo(3, 12);
    expect(r.photonRetrograde).toBeCloseTo(3, 12);
    expect(r.iscoPrograde).toBeCloseTo(6, 12);
    expect(r.iscoRetrograde).toBeCloseTo(6, 12);
    // Light crosses the Sun-mass hole's width, 4 G M / c^3, in 19.7 microseconds.
    expect(r.lightCrossing * SIM_TIME_S * 1e6).toBeCloseTo(19.7, 1);
  });

  it('move the right way as spin is added: what the visitor sees while dragging', () => {
    let last = holeReadouts(1, [0, 0, 0]);
    for (const spin of [0.2, 0.5, 0.8, 0.95, 0.998]) {
      const r = holeReadouts(1, [0, 0, spin]);
      expect(r.horizon).toBeLessThan(last.horizon);
      expect(r.iscoPrograde).toBeLessThan(last.iscoPrograde);
      expect(r.iscoRetrograde).toBeGreaterThan(last.iscoRetrograde);
      expect(r.photonPrograde).toBeLessThan(last.photonPrograde);
      expect(r.hawkingKelvin).toBeLessThan(last.hawkingKelvin);
      expect(r.ergosphere).toBe(2);
      last = r;
    }
    // Thorne 1974 (ApJ 191, 507): at the spin limit 0.998 the innermost stable orbit is at 1.24 M.
    expect(last.iscoPrograde).toBeCloseTo(1.24, 2);
  });
});

describe('Hawking temperature', () => {
  it('is 6.17e-8 K for one solar mass', () => {
    // T = hbar c^3 / (8 pi G M k) (Hawking 1975, Commun. Math. Phys. 43, 199). The value for one
    // solar mass, 6.17e-8 K, is Wolfram|Alpha's "black hole temperature" result, read 2026-12-04.
    expect(rel(hawkingTemperatureKelvin(1), 6.17e-8)).toBeLessThan(2e-3);
  });

  it('falls as one over the mass, and to nothing at the fastest spin', () => {
    expect(rel(hawkingTemperatureKelvin(4.3e6), hawkingTemperatureKelvin(1) / 4.3e6)).toBeLessThan(1e-12);
    // A hole of the Moon's mass, 7.35e22 kg = 3.69e-8 solar masses, is at about 1.7 K: colder
    // than the 2.725 K sky; one of half that mass is hotter (the same formula, by hand).
    expect(hawkingTemperatureKelvin(3.69e-8)).toBeCloseTo(1.67, 1);
    expect(hawkingTemperatureKelvin(1.85e-8)).toBeGreaterThan(2.725);
    // An extremal hole has zero surface gravity (Bardeen, Carter and Hawking 1973).
    expect(hawkingTemperatureKelvin(1, 1)).toBe(0);
    expect(hawkingTemperatureKelvin(1, 0.5)).toBeLessThan(hawkingTemperatureKelvin(1, 0));
    // kappa = sqrt(1 - chi^2) / (2 (1 + sqrt(1 - chi^2))) per unit mass: at chi = 0.6 the root is
    // 0.8 and the ratio to the spinless value is (0.8 / 3.6) / (1 / 4) = 8/9.
    expect(hawkingTemperatureKelvin(1, 0.6) / hawkingTemperatureKelvin(1, 0)).toBeCloseTo(8 / 9, 12);
  });

  it('never gives a NaN', () => {
    for (const m of [0, -1, Number.NaN, Infinity]) expect(hawkingTemperatureKelvin(m)).toBe(0);
    expect(Number.isFinite(hawkingTemperatureKelvin(1, Number.NaN))).toBe(true);
    expect(Number.isFinite(hawkingTemperatureKelvin(1, 7))).toBe(true);
  });
});

describe('tidal radius', () => {
  const sgr = KNOWN_HOLES.find((h) => h.id === 'sgr-a-star');
  const sgrMass = sgr ? inSimUnits(sgr.mass) : 4.3e6;

  it('of the Sun at Sagittarius A* is about three quarters of an astronomical unit', () => {
    // r_t = R (M / m)^(1/3) (Hills 1975, Nature 254, 295; plan T21's `tidalRadius`). By hand
    // with R = 6.957e8 m and M = 4.297e6 solar masses: 6.957e8 * 162.6 = 1.131e11 m = 0.756 au.
    const rt = tidalRadius(sgrMass, 1, R_SUN);
    expect((rt * SIM_LENGTH_M) / AU_M).toBeCloseTo(0.756, 2);
    const out = tidalReadout({ mass: sgrMass, chi: [0, 0, 0] }, { mass: 1, radius: R_SUN });
    expect(out.radius).toBe(rt);
    expect(out.inRg).toBeCloseTo(rt / sgrMass, 12);
    expect(out.swallowedWhole).toBe(false);
  });

  it('falls inside the horizon above about 1e8 solar masses: the Sun is swallowed whole', () => {
    // Hills 1975 gives about 1e8 solar masses for a Sun-like star. With this formula and a
    // horizon of 2 G M / c^2 the crossing is at (R c^2 / 2 G M_sun)^(3/2) = 1.14e8 solar masses.
    const sun = { mass: 1, radius: R_SUN };
    expect(tidalReadout({ mass: 1.0e8, chi: [0, 0, 0] }, sun).swallowedWhole).toBe(false);
    expect(tidalReadout({ mass: 1.2e8, chi: [0, 0, 0] }, sun).swallowedWhole).toBe(true);
    expect(rel((R_SUN / 2) ** 1.5, 1.14e8)).toBeLessThan(5e-3);
    // A spinning hole's horizon is smaller, so the same star survives to a heavier hole.
    expect(tidalReadout({ mass: 1.2e8, chi: [0, 0, 0.998] }, sun).swallowedWhole).toBe(false);
    // A red giant, 25 times wider, is torn apart even by M87*'s 6.5e9 solar masses.
    expect(tidalReadout({ mass: 6.5e9, chi: [0, 0, 0] }, { mass: 1.08, radius: 25.4 * R_SUN }).swallowedWhole).toBe(false);
  });

  it('is plan T21’s tidal radius, and "swallowed whole" is T21’s own verdict for a star that plunges', () => {
    for (const [M, m, R, chi] of [[4.3e6, 1, R_SUN, 0], [10, 0.6, 0.012 * R_SUN, 0.5], [6.5e9, 17.75, 764 * R_SUN, 0.9], [1.2e8, 1, R_SUN, 0], [1.2e8, 1, R_SUN, 0.998], [3e8, 1, R_SUN, 0.9]] as const) {
      const out = tidalReadout({ mass: M, chi: [0, 0, chi] }, { mass: m, radius: R });
      expect(out.radius).toBe(tidalRadius(M, m, R));
      // A periapsis of zero is an orbit that plunges: T21 then says disrupted or swallowed whole.
      expect(out.swallowedWhole).toBe(fate({ mass: m, radius: R, polytrope: 3 }, kerrHole(M, chi), 0) === 'swallowed-whole');
      expect(out.swallowedWhole).toBe(M >= hillsMass(m, R, chi));
    }
  });

  it('is zero, not NaN, for a star or a hole with nothing to it', () => {
    expect(tidalReadout({ mass: 1e6, chi: [0, 0, 0] }, { mass: 0, radius: R_SUN })).toEqual({ radius: 0, inRg: 0, swallowedWhole: false });
    expect(tidalReadout({ mass: 1e6, chi: [0, 0, 0] }, { mass: 1, radius: 0 })).toEqual({ radius: 0, inRg: 0, swallowedWhole: false });
    expect(tidalReadout({ mass: 0, chi: [0, 0, 0] }, { mass: 1, radius: R_SUN })).toEqual({ radius: 0, inRg: 0, swallowedWhole: false });
  });
});

describe('the shadow’s size from the camera', () => {
  it('is 2 sqrt(27) M over the distance for a hole without spin', () => {
    // The shadow of a Schwarzschild hole has radius sqrt(27) M for a far observer (the critical
    // impact parameter of the photon orbit; Bardeen, Press and Teukolsky 1972, section III).
    const angle = shadowAngle({ mass: 1, chi: [0, 0, 0], pos: [5, 5, 5], vel: [0, 0, 0] }, [5, 5, 5 + 1e6]);
    expect(rel(angle ?? 0, (2 * Math.sqrt(27)) / 1e6)).toBeLessThan(1e-9);
  });

  it('is about 40 microarcseconds for M87* from here', () => {
    // 6.5e9 solar masses at 16.8 Mpc (Event Horizon Telescope Collaboration 2019, ApJ 875, L1:
    // an angular gravitational radius of 3.8 microarcseconds, so a shadow 2 sqrt(27) times
    // that, about 39.5, beside the 42 +- 3 measured for the bright ring). The paper's numbers
    // are quoted here from memory, not re-read, hence the loose tolerance.
    const distance = (16.8e6 * PARSEC_M) / SIM_LENGTH_M;
    const angle = shadowAngle({ mass: 6.5e9, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, [distance, 0, 0]);
    const parts = angleParts(angle ?? 0);
    expect(parts.unit).toBe('microarcseconds');
    expect(parts.value).toBeGreaterThan(36);
    expect(parts.value).toBeLessThan(43);
  });

  it('shrinks a little with spin seen from the side, and is not given close in', () => {
    const far: Vec3 = [1e6, 0, 0];
    const still = shadowAngle({ mass: 1, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, far) ?? 0;
    const spun = shadowAngle({ mass: 1, chi: [0, 0, 0.998], pos: [0, 0, 0], vel: [0, 0, 0] }, far) ?? 0;
    const pole = shadowAngle({ mass: 1, chi: [0, 0, 0.998], pos: [0, 0, 0], vel: [0, 0, 0] }, [0, 0, 1e6]) ?? 0;
    expect(spun).toBeLessThan(still);
    expect(spun).toBeGreaterThan(0.85 * still);
    expect(pole).toBeGreaterThan(0.85 * still);
    expect(pole).toBeLessThan(1.01 * still);
    expect(shadowAngle({ mass: 1, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, [SHADOW_MIN_DISTANCE_RG - 1, 0, 0])).toBeNull();
    expect(shadowAngle({ mass: 0, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, far)).toBeNull();
    expect(shadowAngle({ mass: 1, chi: [0, 0, 0], pos: [0, 0, 0], vel: [0, 0, 0] }, [Number.NaN, 0, 0])).toBeNull();
  });

  it('names an angle in the unit that suits it', () => {
    const arcsec = Math.PI / (180 * 3600);
    expect(angleParts(0.5)).toMatchObject({ unit: 'degrees' });
    expect(angleParts(0.5).value).toBeCloseTo(28.648, 3);
    expect(angleParts(5 * 60 * arcsec).unit).toBe('arcminutes');
    expect(angleParts(5 * arcsec).value).toBeCloseTo(5, 9);
    expect(angleParts(5 * arcsec).unit).toBe('arcseconds');
    expect(angleParts(5e-3 * arcsec).unit).toBe('milliarcseconds');
    expect(angleParts(42e-6 * arcsec).value).toBeCloseTo(42, 9);
  });
});

describe('a disk’s read-outs', () => {
  it('are plan T03’s functions', () => {
    const spec: DiskSpec = { mdot: 0.1, outer: 30, displayKelvin: 6500 };
    for (const [mass, chi] of [[10, [0, 0, 0]], [4.3e6, [0, 0.5, 0.5]], [6.5e9, [0, 0, 0.9]]] as [number, Vec3][]) {
      const hole = { mass, chi, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
      const out = diskReadouts(spec, hole);
      expect(out.luminosityWatts).toBe(diskLuminosity(spec, hole) * SIM_POWER_W);
      expect(out.luminositySolar).toBe(out.luminosityWatts / L_SUN_W);
      expect(out.eddingtonFraction).toBe(diskLuminosity(spec, hole) / eddingtonLuminosity(mass));
      expect(out.peakKelvin).toBe(peakTemperature(spec, hole));
      expect(out.inner).toBe(iscoRadius(kerrHole(mass, spinSize(chi)), 1));
      expect(out.eddingtonFraction).toBeGreaterThan(0);
      expect(out.eddingtonFraction).toBeLessThan(spec.mdot);
    }
  });

  it('shine brighter and hotter as the rate rises, cooler as the hole grows', () => {
    const hole = { mass: 10, chi: [0, 0, 0] as Vec3, pos: [0, 0, 0] as Vec3, vel: [0, 0, 0] as Vec3 };
    const low = diskReadouts({ mdot: 0.01, outer: 100, displayKelvin: null }, hole);
    const high = diskReadouts({ mdot: 1, outer: 100, displayKelvin: null }, hole);
    expect(high.luminosityWatts / low.luminosityWatts).toBeCloseTo(100, 6);
    expect(high.peakKelvin / low.peakKelvin).toBeCloseTo(100 ** 0.25, 6);
    const big = diskReadouts({ mdot: 1, outer: 100, displayKelvin: null }, { ...hole, mass: 1e8 });
    expect(big.peakKelvin).toBeLessThan(high.peakKelvin);
  });
});
