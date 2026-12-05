// What a particle of gas looks like (src/render/gas/physics.ts): temperature from internal
// energy, the limits of the Doppler and gravitational factors, the display temperature, the
// splat's shape against the fluid's kernel, the stretch, and the light of a star turned into
// particles against the sphere it was.
import { describe, expect, it } from 'vitest';
import { STAR_DISC_MEAN } from '../../../src/render/bodies/appearance';
import { R_SUN_M, SIM_LENGTH_M, T_EFF_SUN_K } from '../../../src/contracts/units';
import { fluidUnits, internalEnergyFromKelvin, sampleStar, sphKernel } from '../../../src/physics/tidal/index';
import {
  EMISSIVITY, GAS_DECADES, GAS_TOP, gasDisplayKelvin, gasTone, gasDoppler, gasEmissivity, gasGravityShift, gasKelvin, gasStretch,
  particleFlux, poolReference, sphereFlux, splatProfile, SPLAT_AREA, SPLAT_SUPPORT_H, starSurfaceLuminance,
} from '../../../src/render/gas/physics';

const SUN_RADIUS = R_SUN_M / SIM_LENGTH_M;

describe('gas temperature', () => {
  it('turns specific internal energy into kelvin for an ideal monatomic gas of mean mass 0.6 m_p', () => {
    // By hand: T = (gamma - 1) u c^2 mu m_p / k with gamma = 5/3, u = 1e-6 c^2, mu = 0.6,
    // c = 299792458 m/s, m_p = 1.67262192e-27 kg, k = 1.380649e-23 J/K (CODATA 2018):
    // (2/3)(8.98755e10)(0.6)(1.67262e-27)/(1.380649e-23) = 4.3553e6 K.
    expect(gasKelvin(1e-6)).toBeCloseTo(4.3553e6, -2);
    expect(gasKelvin(internalEnergyFromKelvin(12345, 0.6))).toBeCloseTo(12345, 6);
    expect(gasKelvin(0)).toBe(0);
    expect(gasKelvin(Number.NaN)).toBe(0);
  });
});

describe('shift factors', () => {
  it('Doppler factor has its special-relativistic limits', () => {
    // 1 / (gamma (1 - beta cos theta)) (Rybicki and Lightman 1979, eq. 4.12):
    // towards at 0.6 c: sqrt(1.6 / 0.4) = 2; away: 0.5; across: 1 / gamma = 0.8.
    expect(gasDoppler(0, 0, 0, 0, 0, 1)).toBe(1);
    expect(gasDoppler(0, 0, 0.6, 0, 0, 1)).toBeCloseTo(2, 12);
    expect(gasDoppler(0, 0, -0.6, 0, 0, 1)).toBeCloseTo(0.5, 12);
    expect(gasDoppler(0.6, 0, 0, 0, 0, 1)).toBeCloseTo(0.8, 12);
    expect(Number.isFinite(gasDoppler(0, 0, 5, 0, 0, 1))).toBe(true);
  });
  it('gravitational factor is sqrt(1 - 2M/r), floored near the horizon', () => {
    expect(gasGravityShift(10, 1)).toBeCloseTo(Math.sqrt(0.8), 14);
    expect(gasGravityShift(1.5, 1)).toBeCloseTo(0.05, 14);
    expect(gasGravityShift(10, 0)).toBe(1);
  });
});

describe('display temperature', () => {
  it('shows the temperature a star\'s light came from as its surface temperature, others by the fourth root', () => {
    const ref = poolReference({ mass: 1, radius: SUN_RADIUS, kelvin: T_EFF_SUN_K, polytrope: 1.5 }, SUN_RADIUS, 1, EMISSIVITY);
    // The temperature the light comes from: uRef times the polytrope's emissivity-weighted factor.
    const light = (T_EFF_SUN_K / ref.displayScale) ** 4;
    expect(gasDisplayKelvin(light, ref.displayScale)).toBeCloseTo(T_EFF_SUN_K, 6);
    expect(gasDisplayKelvin(16 * light, ref.displayScale)).toBeCloseTo(2 * T_EFF_SUN_K, 6);
    console.log(`light of a Sun-like n = 1.5 star comes from about ${light.toExponential(2)} K`);
    expect(light).toBeGreaterThan(1e6);
    expect(light).toBeLessThan(1e7);
    // A cloud is shown at its own temperature.
    const cloud = poolReference({ mass: 1, radius: 100, kelvin: 8000, polytrope: null }, 100, 1, EMISSIVITY);
    expect(gasDisplayKelvin(8000, cloud.displayScale)).toBeCloseTo(8000, 6);
  });
});

describe('a star as particles', () => {
  it('sends the light of the sphere it was, within 20 percent (the cross-fade does not flash)', () => {
    for (const n of [1.5, 3] as const) {
      const set = sampleStar(n, 4096, 7);
      const own = fluidUnits(1, SUN_RADIUS);
      // Textures in the star's own units: unit = its radius, mass unit = its mass.
      const ref = poolReference({ mass: 1, radius: SUN_RADIUS, kelvin: T_EFF_SUN_K, polytrope: n }, SUN_RADIUS, 1, EMISSIVITY);
      const d = 1000;
      let sum = 0;
      for (let i = 0; i < set.count; i++) {
        const eps = gasEmissivity(set.rho[i]!, set.u[i]! * own.energy, ref.rhoRef, ref.uRef, EMISSIVITY);
        sum += particleFlux(ref, 1, set.mass[i]!, eps, 1, d);
      }
      const sphere = (sphereFlux(T_EFF_SUN_K) * 1) / (d * d);
      console.log(`n = ${n}: particles ${sum.toExponential(4)}, sphere ${sphere.toExponential(4)}, ratio ${(sum / sphere).toFixed(4)}`);
      expect(Math.abs(sum / sphere - 1)).toBeLessThan(0.2);
    }
    // The sphere's flux factor: centre radiance times the limb-darkened mean times pi.
    expect(sphereFlux(T_EFF_SUN_K)).toBeCloseTo(starSurfaceLuminance(T_EFF_SUN_K) * STAR_DISC_MEAN * Math.PI, 12);
  });
});

describe('the splat', () => {
  it('has the area its normalisation assumes and a half width near the projected kernel\'s', () => {
    // Integral of 2 pi x profile(x) over 0..1, numerically.
    let area = 0;
    const N = 20000;
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / N;
      area += 2 * Math.PI * x * splatProfile(x) / N;
    }
    expect(area).toBeCloseTo(SPLAT_AREA, 6);
    // Projected cubic spline (T21's sphKernel) column at R: integral over z.
    const column = (R: number): number => {
      let s = 0;
      for (let i = 0; i < 4000; i++) {
        const z = ((i + 0.5) / 4000) * 2;
        s += 2 * sphKernel(Math.hypot(R, z), 1) * (2 / 4000);
      }
      return s;
    };
    const c0 = column(0);
    let kernelHalf = 0;
    for (let R = 0; R < 2; R += 1e-3) if (column(R) >= 0.5 * c0) kernelHalf = R;
    let splatHalf = 0;
    for (let x = 0; x < 1; x += 1e-4) if (splatProfile(x) >= 0.5) splatHalf = x * SPLAT_SUPPORT_H;
    console.log(`half-maximum half-width: projected kernel ${kernelHalf.toFixed(3)} h, splat ${splatHalf.toFixed(3)} h`);
    expect(Math.abs(splatHalf / kernelHalf - 1)).toBeLessThan(0.3);
  });
});

describe('the display stretch', () => {
  it('keeps the light of stars still whole and shows debris as optically thin light under the key', () => {
    expect(gasStretch(8, 8, 1e-3)).toBeCloseTo(8, 12);
    expect(gasStretch(0, 0, 1)).toBe(0);
    // At the key the curve is near its top but below it: dense knots saturate, they do not clip.
    const atKey = gasStretch(1e-4, 0, 1e-4);
    expect(atKey).toBeGreaterThan(0.6 * GAS_TOP);
    expect(atKey).toBeLessThan(GAS_TOP);
    // A hundredth of the key (thin gas round the stream) adds well under a third of the top:
    // the stars and the hole's shadow show through it (visitor QA, 2026-12-05).
    expect(gasStretch(1e-6, 0, 1e-4)).toBeLessThan(0.33 * GAS_TOP);
    // GAS_DECADES under the key nothing is added; brighter than the curve, the radiance itself.
    expect(gasTone(10 ** -GAS_DECADES)).toBeCloseTo(0, 12);
    // Half the column (the gas in front of the hole; the rest is hidden behind it) shows clearly
    // darker than the whole column round it, so the shadow reads through the gas.
    expect(gasTone(0.5) / gasTone(1)).toBeLessThan(0.8);
    expect(gasStretch(1e-4 * 10 ** -(GAS_DECADES + 0.1), 0, 1e-4)).toBeCloseTo(1e-4 * 10 ** -(GAS_DECADES + 0.1), 12);
    expect(gasStretch(5, 0, 1e-4)).toBe(5);
    let last = 0;
    for (let e = -12; e <= 1; e += 0.25) {
      const v = gasStretch(10 ** e, 0, 1e-4);
      expect(v).toBeGreaterThanOrEqual(last);
      last = v;
    }
  });

  it('keeps a lone splat soft: no flat top and no rim', () => {
    // Under the logarithmic stretch used until Rev 4 a splat whose peak sat at the key was
    // shown above half its peak out to 0.85 of its reach (a flat disc with a rim). Now the
    // half-brightness radius stays inside 0.7 of the reach (the kernel's own is 0.4).
    const peak = gasTone(1);
    let half = 0;
    for (let x = 0; x < 1; x += 1e-3) if (gasTone(splatProfile(x)) >= 0.5 * peak) half = x;
    console.log(`lone splat at the key: half brightness at ${half.toFixed(3)} of its reach`);
    expect(half).toBeLessThan(0.7);
  });
});
