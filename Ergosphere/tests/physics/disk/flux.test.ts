// The Page-Thorne flux, the efficiency, the Eddington scaling and the disk's temperature,
// against the numbers printed by Page and Thorne (1974, ApJ 191, 499; "PT74"), Thorne (1974,
// ApJ 191, 507; "T74") and Bardeen, Press and Teukolsky (1972, ApJ 178, 347; "BPT72").
import { describe, expect, it } from 'vitest';
import { type DiskSpec, type HoleParams } from '../../../src/contracts/physics';
import { SIGMA_SB_W_M2_K4, SIM_LENGTH_M } from '../../../src/contracts/units';
import {
  SIM_POWER_W,
  diskAccretionRate,
  diskLuminosity,
  diskTemperature,
  DISPLAY_REFERENCE_MDOT,
  displayBrightness,
  displayPeakKelvin,
  displayTemperature,
  eddingtonAccretionRate,
  eddingtonLuminosity,
  eddingtonLuminosityWatts,
  efficiency,
  fluxPeak,
  pageThorneFlux,
  pageThorneRoots,
  pageThorneShape,
  peakTemperature,
  radiatedOutside,
} from '../../../src/physics/disk/flux';
import { circularOrbit, iscoRadius, kerrHole } from '../../../src/physics/kerr/index';

const hole = (mass: number, spin: number): HoleParams => ({ mass, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] });
const disk = (mdot: number, outer = 1e9, displayKelvin: number | null = null): DiskSpec => ({ mdot, outer, displayKelvin });

/** Simpson's rule on a grid even in ln(x). */
function integrateLog(f: (x: number) => number, a: number, b: number, n: number): number {
  const h = Math.log(b / a) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = a * Math.exp(i * h);
    sum += f(x) * x * (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2);
  }
  return (sum * h) / 3;
}

describe('efficiency', () => {
  it('is 0.0572 without spin and 0.4226 at spin 1', () => {
    // T74 Table 1, column "efficiency ignoring capture of radiation by hole" (1 - E_ms):
    // 0.0572 for a* = 0 and 0.423 for a* = 1. BPT72 eq. 2.23 gives E -> 1/sqrt(3) at the
    // innermost stable orbit as a -> M, which is 1 - 0.57735 = 0.42265.
    expect(efficiency(0)).toBeCloseTo(0.0572, 4);
    expect(efficiency(0)).toBeCloseTo(1 - Math.sqrt(8 / 9), 14);
    expect(efficiency(1)).toBeCloseTo(0.4226, 4);
    expect(efficiency(1)).toBeCloseTo(1 - 1 / Math.sqrt(3), 12);
  });

  it('is about 0.32 at the limiting spin', () => {
    // T74 Table 1: 0.318 at a* = 0.9978 and 0.324 at a* = 0.9982, the two "canonical" holes.
    expect(efficiency(0.9978)).toBeCloseTo(0.318, 3);
    expect(efficiency(0.9982)).toBeCloseTo(0.324, 3);
    const limit = efficiency(0.998);
    console.log(`efficiency at spin 0.998: ${limit.toFixed(4)}; retrograde at spin 1: ${efficiency(-1).toFixed(4)}`);
    expect(limit).toBeGreaterThan(0.318);
    expect(limit).toBeLessThan(0.324);
    // A disk turning against an extreme hole has its inner edge at 9 M (BPT72, after eq. 2.21):
    // E^2 = 1 - 2/27.
    expect(efficiency(-1)).toBeCloseTo(1 - Math.sqrt(25 / 27), 12);
  });

  it('equals the binding energy of the innermost stable orbit from the general formula', () => {
    // 1 - E(r_ms) with E from BPT72 eq. 2.12 (plan T02's circularOrbit), wherever that is not 0/0.
    for (const spin of [-0.99, -0.5, 0, 0.3, 0.9, 0.998, 0.9999]) {
      const h = kerrHole(1, spin);
      expect(efficiency(spin)).toBeCloseTo(1 - circularOrbit(iscoRadius(h, 1), h, 1).energy, 9);
    }
    for (const bad of [NaN, Infinity, -Infinity, 7]) expect(Number.isFinite(efficiency(bad))).toBe(true);
  });
});

describe('the closed form of the flux', () => {
  it('uses the three roots of x^3 - 3x + 2a = 0 and the paper\'s weights', () => {
    for (const a of [-0.7, 0, 1e-9, 0.2, 0.9, 0.998]) {
      const k = pageThorneRoots(a);
      for (const x of [k.x1, k.x2, k.x3]) expect(x ** 3 - 3 * x + 2 * a).toBeCloseTo(0, 12);
      // PT74, the list after eq. 13, orders them x1 > x2 > x3, and the inner edge is outside all.
      expect(k.x0).toBeGreaterThan(k.x1);
      expect(k.x1).toBeGreaterThan(k.x2);
      expect(k.x2).toBeGreaterThan(k.x3);
      if (Math.abs(a) > 1e-3) {
        // The weights exactly as eq. 15n prints them: 3 (xi - a)^2 / (xi (xi - xj)(xi - xk)).
        expect(k.c1).toBeCloseTo((3 * (k.x1 - a) ** 2) / (k.x1 * (k.x1 - k.x2) * (k.x1 - k.x3)), 11);
        expect(k.c2).toBeCloseTo((3 * (k.x2 - a) ** 2) / (k.x2 * (k.x2 - k.x1) * (k.x2 - k.x3)), 11);
        expect(k.c3).toBeCloseTo((3 * (k.x3 - a) ** 2) / (k.x3 * (k.x3 - k.x1) * (k.x3 - k.x2)), 11);
      }
    }
    // Without spin the roots are sqrt(3), 0, -sqrt(3) and the inner edge is at 6 M.
    const k0 = pageThorneRoots(0);
    expect(k0.x0).toBeCloseTo(Math.sqrt(6), 14);
    expect(k0.x1).toBeCloseTo(Math.sqrt(3), 14);
    expect(k0.c2).toBeCloseTo(0, 14);
  });

  it('equals the integral it was derived from', () => {
    // PT74 eq. 12: f = -Omega_,r (E - Omega L)^-2 * integral from r_ms to r of (E - Omega L) L_,r dr,
    // and eq. 11b with 15d: F = Mdot f / (4 pi r). With F = (3 Mdot / 8 pi M^2) * shape this is
    // shape = 2 f / (3 r) in units of M. E, L and Omega are plan T02's (BPT72 eq. 2.12, 2.13,
    // 2.16), so this ties the closed form to an independent route, including the factor 3/2M
    // and the 3/2 a* ln(x/x0) term that the scan of eq. 15n renders badly.
    let worst = 0;
    for (const spin of [-0.6, 0, 0.5, 0.9, 0.998]) {
      const h = kerrHole(1, spin);
      const rms = iscoRadius(h, 1);
      const orbit = (r: number) => circularOrbit(r, h, 1);
      const dL = (r: number): number => (orbit(r * (1 + 1e-6)).lz - orbit(r * (1 - 1e-6)).lz) / (2e-6 * r);
      const dOmega = (r: number): number => (orbit(r * (1 + 1e-6)).omega - orbit(r * (1 - 1e-6)).omega) / (2e-6 * r);
      for (const factor of [1.02, 1.3, 2, 5, 20, 80]) {
        const r = rms * factor;
        const integral = integrateLog((s) => { const o = orbit(s); return (o.energy - o.omega * o.lz) * dL(s); }, rms, r, 4000);
        const o = orbit(r);
        const f = (-dOmega(r) * integral) / (o.energy - o.omega * o.lz) ** 2;
        const expected = (2 * f) / (3 * r);
        const got = pageThorneShape(r, spin);
        worst = Math.max(worst, Math.abs(got / expected - 1));
      }
    }
    console.log(`closed form against the integral of PT74 eq. 12: worst relative difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
  });

  it('is zero at and inside the innermost stable orbit and falls as r^-3 far out', () => {
    for (const spin of [0, 0.7, 0.998]) {
      const rms = iscoRadius(kerrHole(1, spin), 1);
      expect(pageThorneShape(rms, spin)).toBe(0);
      expect(pageThorneShape(rms * 0.5, spin)).toBe(0);
      expect(pageThorneShape(rms * 1.0001, spin)).toBeGreaterThan(0);
      // Far out F -> 3 M Mdot / (8 pi r^3), the Newtonian value (T74 eq. 8): shape * r^3 -> 1.
      expect(pageThorneShape(1e8, spin) * 1e24).toBeCloseTo(1, 3);
      expect(pageThorneShape(2e8, spin) / pageThorneShape(1e8, spin)).toBeCloseTo(1 / 8, 4);
    }
    // In sim units, with the mass and rate put back.
    expect(pageThorneFlux(1e8 * 7, 7, 0, 3)).toBeCloseTo(((3 * 3) / (8 * Math.PI * 49)) * pageThorneShape(1e8, 0), 30);
    expect(pageThorneFlux(42, 7, 0, 3)).toBe(0);
  });

  it('peaks near 9.55 M without spin, at the height Thorne printed', () => {
    const peak0 = fluxPeak(0);
    const fmax0 = (3 / (8 * Math.PI)) * peak0.shape;
    console.log(`spin 0: flux peaks at r = ${peak0.radius.toFixed(4)} M, F_max = ${fmax0.toExponential(4)} Mdot/M^2`);
    // T74, caption of Fig. 4: F_max = 1.37e-5 Mdot/M^2 for a Schwarzschild hole.
    expect(fmax0 / 1.37e-5).toBeCloseTo(1, 2);
    // T74 eq. 9: F_max is 0.10 of the Newtonian (3/8pi) Mdot M / r^3 at the same radius. With
    // the caption's F_max that puts the peak at (0.10 * 3 / (8 pi * 1.37e-5))^(1/3) = 9.55 M,
    // the figure architecture.md section 10 quotes.
    expect(peak0.shape * peak0.radius ** 3).toBeCloseTo(0.1, 2);
    expect(peak0.radius).toBeCloseTo(9.55, 1);
    // It is a maximum: lower on both sides.
    expect(pageThorneShape(peak0.radius * 0.99, 0)).toBeLessThan(peak0.shape);
    expect(pageThorneShape(peak0.radius * 1.01, 0)).toBeLessThan(peak0.shape);

    // T74, caption of Fig. 3: F_max = 0.00498 Mdot/M^2 for a* = 0.9982, and eq. 9: 0.16 of Newtonian.
    const peak1 = fluxPeak(0.9982);
    const fmax1 = (3 / (8 * Math.PI)) * peak1.shape;
    console.log(`spin 0.9982: flux peaks at r = ${peak1.radius.toFixed(4)} M, F_max = ${fmax1.toExponential(4)} Mdot/M^2`);
    expect(fmax1 / 0.00498).toBeCloseTo(1, 2);
    expect(peak1.shape * peak1.radius ** 3).toBeCloseTo(0.16, 2);
  });

  it('radiates the binding energy in total', () => {
    // T74 eq. A2 and A3: the energy at infinity leaving both faces per unit time is
    // 2 * integral of E F 2 pi r dr = Mdot (1 - E_ms). With F = (3 Mdot / 8 pi) shape (M = 1)
    // the integrand is (3/2) E shape r.
    for (const spin of [0, 0.5, 0.998]) {
      const h = kerrHole(1, spin);
      const rms = iscoRadius(h, 1);
      const far = 1e7;
      const total = integrateLog((r) => 1.5 * circularOrbit(r, h, 1).energy * pageThorneShape(r, spin) * r, rms, far, 40_000);
      // Beyond `far` the disk is Newtonian and radiates 3 M Mdot / (2 r): 1.5e-7 here.
      const withTail = total + 1.5 / far;
      console.log(`spin ${spin}: integral of the flux ${withTail.toFixed(6)} Mdot, binding energy ${efficiency(spin).toFixed(6)} Mdot`);
      expect(Math.abs(withTail / efficiency(spin) - 1)).toBeLessThan(1e-3);
      // The closed form for the part outside a radius (T74 eq. A2'), against the same integral.
      for (const r of [rms * 1.5, 20, 300]) {
        const outside = integrateLog((s) => 1.5 * circularOrbit(s, h, 1).energy * pageThorneShape(s, spin) * s, r, far, 20_000) + 1.5 / far;
        expect(radiatedOutside(r, spin) / outside).toBeCloseTo(1, 5);
      }
      expect(radiatedOutside(rms, spin)).toBeCloseTo(efficiency(spin), 12);
    }
  });
});

describe('the accretion rate in Eddington units', () => {
  it('has the Eddington luminosity of the textbooks', () => {
    // T74 section V: "3 L_ED ~ (4e38 ergs/s)(M / M_sun)", so L_Edd is about 1.3e31 W per solar
    // mass. From the CODATA constants in contracts/units.ts the formula gives 1.257e31 W.
    const watts = eddingtonLuminosityWatts(1);
    console.log(`Eddington luminosity of one solar mass: ${watts.toExponential(4)} W`);
    expect(3 * watts).toBeGreaterThan(3.7e31);
    expect(3 * watts).toBeLessThan(4.1e31);
    expect(eddingtonLuminosityWatts(10) / watts).toBeCloseTo(10, 12);
    expect(eddingtonLuminosity(4) * SIM_POWER_W).toBeCloseTo(eddingtonLuminosityWatts(4), -20);
    expect(eddingtonLuminosityWatts(-1)).toBe(0);
  });

  it('gives a whole disk at rate 1 exactly the Eddington luminosity', () => {
    for (const spin of [0, 0.6, 0.998]) {
      const h = hole(10, spin);
      expect(eddingtonAccretionRate(10, spin) * efficiency(spin)).toBeCloseTo(eddingtonLuminosity(10), 20);
      expect(diskAccretionRate(disk(0.3), h)).toBeCloseTo(0.3 * eddingtonAccretionRate(10, spin), 20);
      expect(diskLuminosity(disk(1, Infinity), h) / eddingtonLuminosity(10)).toBeCloseTo(1, 12);
      expect(diskLuminosity(disk(0.25, Infinity), h) / eddingtonLuminosity(10)).toBeCloseTo(0.25, 12);
    }
    // A disk cut off at 20 M sends out a good deal less: much of a disk's light comes from far out.
    const cut = diskLuminosity(disk(1, 20), hole(10, 0)) / eddingtonLuminosity(10);
    console.log(`a spin-0 disk cut off at 20 M radiates ${(100 * cut).toFixed(1)} percent of the full disk's light`);
    expect(cut).toBeGreaterThan(0.2);
    expect(cut).toBeLessThan(0.7);
    expect(diskLuminosity(disk(1, 2), hole(10, 0))).toBe(0);
    expect(diskLuminosity(disk(-3, 50), hole(10, 0))).toBe(0);
  });
});

describe('the temperature of the disk', () => {
  it('is of order ten million kelvin for ten solar masses at the Eddington rate', () => {
    const t = peakTemperature(disk(1), hole(10, 0));
    console.log(`peak temperature, 10 solar masses, Eddington rate, spin 0: ${t.toExponential(3)} K; spin 0.998: ${peakTemperature(disk(1), hole(10, 0.998)).toExponential(3)} K; 4e6 solar masses, spin 0: ${peakTemperature(disk(1), hole(4e6, 0)).toExponential(3)} K`);
    // architecture.md section 5.3: "a real disk around a stellar-mass hole peaks near ten
    // million kelvin". An order-of-magnitude statement; the exact value follows from F_max.
    expect(t).toBeGreaterThan(3e6);
    expect(t).toBeLessThan(3e7);
    // The same number by hand: T = (F_max / sigma)^(1/4) with F_max = 1.37e-5 Mdot c^2 / r_g^2
    // (T74 Fig. 4) and Mdot c^2 = L_Edd / 0.0572.
    const rg = 10 * SIM_LENGTH_M;
    const byHand = ((1.37e-5 * eddingtonLuminosityWatts(10)) / 0.0572 / (rg * rg) / SIGMA_SB_W_M2_K4) ** 0.25;
    expect(t / byHand).toBeCloseTo(1, 2);
  });

  it('scales as M^(-1/4) and mdot^(1/4)', () => {
    for (const spin of [0, 0.9]) {
      const t = peakTemperature(disk(1), hole(10, spin));
      expect(t / peakTemperature(disk(1), hole(10 * 1e4, spin))).toBeCloseTo(10, 9);
      expect(peakTemperature(disk(16), hole(10, spin)) / t).toBeCloseTo(2, 9);
    }
  });

  it('follows the flux, is zero where the disk is not, and is hottest at the peak', () => {
    const h = hole(10, 0);
    const spec = disk(1, 40);
    const peak = fluxPeak(0).radius * 10;
    expect(diskTemperature(peak, spec, h)).toBeCloseTo(peakTemperature(spec, h), 6);
    expect(diskTemperature(59, spec, h)).toBe(0);
    expect(diskTemperature(401, spec, h)).toBe(0);
    expect(diskTemperature(300, spec, h)).toBeLessThan(diskTemperature(peak, spec, h));
    // T^4 is the flux: the ratio of two temperatures is the fourth root of the ratio of shapes.
    expect(diskTemperature(300, spec, h) / diskTemperature(150, spec, h)).toBeCloseTo((pageThorneShape(30, 0) / pageThorneShape(15, 0)) ** 0.25, 12);
    // A disk cut off inside its natural peak is hottest at its outer edge.
    expect(peakTemperature(disk(1, 7), h)).toBeCloseTo(diskTemperature(70, disk(1, 7), h), 9);
  });

  it('maps the hottest ring to the display temperature and keeps every ratio', () => {
    const h = hole(4e6, 0.5);
    const shown = disk(0.1, 100, 6500);
    const peak = peakTemperature(shown, h);
    expect(displayTemperature(peak, shown, h)).toBeCloseTo(6500, 9);
    expect(displayTemperature(0.61 * peak, shown, h)).toBeCloseTo(0.61 * 6500, 9);
    const trueColour = disk(0.1, 100, null);
    expect(displayTemperature(12345, trueColour, h)).toBe(12345);
    expect(displayTemperature(1000, disk(0, 100, 6500), h)).toBe(0);
  });

  it('follows the accretion rate in the display view: brightness in proportion, temperature as its fourth root (Rev 3)', () => {
    const h = hole(4e6, 0.5);
    expect(DISPLAY_REFERENCE_MDOT).toBe(0.1);
    // At the reference rate nothing changes: the default scenes look as before.
    expect(displayPeakKelvin(disk(0.1, 100, 6500), h)).toBeCloseTo(6500, 9);
    expect(displayBrightness(disk(0.1, 100, 6500))).toBe(1);
    // A flare a hundred times the rate: flux linear in mdot (Page and Thorne 1974, eq. 15n), so a
    // hundred times brighter, and T = (F / sigma)^(1/4), so 100^(1/4) = 3.16 times hotter, exactly
    // as the true peak temperature moves.
    const flare = disk(10, 100, 6500);
    expect(displayBrightness(flare)).toBeCloseTo(100, 12);
    expect(displayPeakKelvin(flare, h) / 6500).toBeCloseTo(100 ** 0.25, 12);
    expect(peakTemperature(flare, h) / peakTemperature(disk(0.1, 100, 6500), h)).toBeCloseTo(100 ** 0.25, 9);
    expect(displayTemperature(peakTemperature(flare, h), flare, h)).toBeCloseTo(6500 * 100 ** 0.25, 6);
    // True colour does not use the reference; a rate of 0 shows nothing.
    expect(displayPeakKelvin(disk(10, 100, null), h)).toBe(peakTemperature(disk(10, 100, null), h));
    expect(displayPeakKelvin(disk(0, 100, 6500), h)).toBe(0);
    expect(displayBrightness(disk(Number.NaN, 100, 6500))).toBe(0);
  });

  it('never returns NaN', () => {
    const bad = [NaN, Infinity, -Infinity, 0, -1, 1e-300, 1e300];
    for (const r of bad) {
      for (const spin of bad) {
        expect(Number.isNaN(pageThorneShape(r, spin))).toBe(false);
        expect(Number.isNaN(pageThorneFlux(r, 10, spin, 1))).toBe(false);
        expect(Number.isNaN(radiatedOutside(r, spin))).toBe(false);
      }
      expect(Number.isNaN(diskTemperature(r, disk(1), hole(10, 0.5)))).toBe(false);
      expect(Number.isNaN(peakTemperature(disk(r), hole(10, 0.5)))).toBe(false);
      expect(Number.isNaN(peakTemperature(disk(1), hole(r, 0.5)))).toBe(false);
      expect(Number.isNaN(displayTemperature(r, disk(1, 50, 6500), hole(10, 0.5)))).toBe(false);
    }
  });
});
