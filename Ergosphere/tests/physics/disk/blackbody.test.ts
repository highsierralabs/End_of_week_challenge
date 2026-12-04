// Planck's law, the colour-matching fit and the temperature-to-colour table, against published
// chromaticities and the Stefan-Boltzmann law (plans/T03-disk-and-colour.md, Checks).
import { describe, expect, it } from 'vitest';
import { C_M_S, SIGMA_SB_W_M2_K4 } from '../../../src/contracts/units';
import {
  BLACKBODY_MAX_KELVIN,
  BLACKBODY_MIN_KELVIN,
  BLACKBODY_TABLE,
  BLACKBODY_TABLE_SIZE,
  PLANCK_C2,
  XYZ_TO_SRGB,
  blackbodyChromaticity,
  blackbodyEntry,
  blackbodyLookup,
  blackbodyRadiance,
  blackbodyTableKelvin,
  blackbodyXYZ,
  desaturateIntoGamut,
  planckRadiance,
  xyzToLinearSrgb,
} from '../../../src/physics/disk/blackbody';
import { cieXBar, cieYBar, cieZBar } from '../../../src/physics/disk/cmf';

/** Simpson's rule for `f` over [a, b] on a grid that is even in the logarithm of the variable. */
function integrateLog(f: (x: number) => number, a: number, b: number, n: number): number {
  const h = Math.log(b / a) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = a * Math.exp(i * h);
    sum += f(x) * x * (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2);
  }
  return (sum * h) / 3;
}

/**
 * The Planckian locus in CIE 1931 (x, y) by the cubic spline of Kim et al.: Kang, Moon, Hong,
 * Lee, Cho and Kim 2002, J. Korean Phys. Soc. 41, 865, and US patent 7,024,034, valid from
 * 1,667 K to 25,000 K. Coefficients as printed in the patent's summary (read 2026-12-04 from
 * the encyclopaedia article "Planckian locus", which reproduces them).
 */
function kimLocus(kelvin: number): [number, number] {
  const t = kelvin;
  const x = t <= 4000
    ? -0.2661239e9 / t ** 3 - 0.2343580e6 / t ** 2 + 0.8776956e3 / t + 0.179910
    : -3.0258469e9 / t ** 3 + 2.1070379e6 / t ** 2 + 0.2226347e3 / t + 0.240390;
  const y = t <= 2222
    ? -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    : t <= 4000
      ? -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
      : 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483;
  return [x, y];
}

describe('Planck\'s law', () => {
  it('integrates over all wavelengths to the Stefan-Boltzmann law', () => {
    // Emitted flux of a blackbody surface is pi times its radiance, and equals sigma T^4
    // (Stefan 1879, Boltzmann 1884); sigma is the CODATA 2018 value in contracts/units.ts.
    for (const kelvin of [300, 5772, 1e7]) {
      const lo = PLANCK_C2 / (kelvin * 80);
      const hi = PLANCK_C2 / (kelvin * 1e-5);
      const flux = Math.PI * integrateLog((l) => planckRadiance(l, kelvin), lo, hi, 20_000);
      expect(flux / (SIGMA_SB_W_M2_K4 * kelvin ** 4)).toBeCloseTo(1, 8);
    }
  });

  it('seen with redshift factor g is Planck\'s law at g T', () => {
    // I_nu / nu^3 is conserved along a ray (Misner, Thorne and Wheeler 1973, section 22.6), so a
    // source at T seen with g = E_observed / E_emitted has, per unit observed wavelength,
    // g^5 B(g lambda, T): light seen at lambda left at g lambda. That must be B(lambda, g T).
    let worst = 0;
    for (const g of [0.2, 0.61, 1, 1.7]) {
      for (const kelvin of [3000, 2e4, 1e7]) {
        for (const nm of [380, 555, 780]) {
          const lambda = nm * 1e-9;
          const shifted = g ** 5 * planckRadiance(g * lambda, kelvin);
          worst = Math.max(worst, Math.abs(shifted / planckRadiance(lambda, g * kelvin) - 1));
        }
      }
    }
    console.log(`redshift invariance: worst relative difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-12);
    // The same statement for the whole visible band, which is what the renderer relies on:
    // tristimulus values of the shifted spectrum are those of a blackbody at g T.
    const g = 0.61;
    const kelvin = 9000;
    let Y = 0;
    for (let nm = 360; nm <= 830; nm++) Y += g ** 5 * planckRadiance(g * nm * 1e-9, kelvin) * cieYBar(nm) * (nm === 360 || nm === 830 ? 0.5 : 1) * 1e-9;
    expect(Y / blackbodyXYZ(g * kelvin)[1]).toBeCloseTo(1, 12);
  });

  it('is zero, not NaN, for inputs outside its domain', () => {
    for (const [l, t] of [[0, 5000], [-1, 5000], [5e-7, 0], [5e-7, -3], [5e-7, NaN], [NaN, 5000], [5e-7, 1e-3]] as const) {
      expect(planckRadiance(l, t)).toBe(0);
    }
    expect(Number.isFinite(planckRadiance(5e-7, 1e12))).toBe(true);
  });
});

describe('colour of a blackbody', () => {
  it('reproduces the published chromaticity of 2856 K, 5772 K and 6504 K to 0.002', () => {
    // CIE standard illuminant A, a Planckian radiator at about 2856 K: x = 0.44758, y = 0.40745
    // (CIE 15:2004, Colorimetry, table of standard illuminants; the values are quoted from the
    // encyclopaedia article "Standard illuminant", read 2026-12-04, not from the CIE's own text).
    const a = blackbodyChromaticity(2856);
    console.log(`2856 K: x ${a[0].toFixed(5)} y ${a[1].toFixed(5)} (published 0.44758, 0.40745)`);
    expect(Math.abs(a[0] - 0.44758)).toBeLessThan(0.002);
    expect(Math.abs(a[1] - 0.40745)).toBeLessThan(0.002);
    // The Sun's effective temperature (IAU 2015 Resolution B3) and the correlated colour
    // temperature of daylight D65, on the Planckian locus of Kim et al. (see kimLocus above).
    for (const kelvin of [5772, 6504]) {
      const got = blackbodyChromaticity(kelvin);
      const want = kimLocus(kelvin);
      console.log(`${kelvin} K: x ${got[0].toFixed(5)} y ${got[1].toFixed(5)} (Kim et al. ${want[0].toFixed(5)}, ${want[1].toFixed(5)})`);
      expect(Math.abs(got[0] - want[0])).toBeLessThan(0.002);
      expect(Math.abs(got[1] - want[1])).toBeLessThan(0.002);
    }
    // The spline itself gives illuminant A to 0.001, which is the evidence that it and the
    // CIE's number describe the same locus.
    const kimA = kimLocus(2856);
    expect(Math.abs(kimA[0] - 0.44758)).toBeLessThan(0.001);
    expect(Math.abs(kimA[1] - 0.40745)).toBeLessThan(0.001);
  });

  it('follows the published locus across the range where a disk is shown', () => {
    let worst = 0;
    for (let kelvin = 1700; kelvin <= 25_000; kelvin *= 1.07) {
      const got = blackbodyChromaticity(kelvin);
      const want = kimLocus(kelvin);
      worst = Math.max(worst, Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1]));
    }
    console.log(`fit against the Kim et al. locus, 1,700 K to 25,000 K: worst difference in x or y ${worst.toFixed(5)}`);
    // The colour-matching functions are an analytic fit (cmf.ts); this is what it costs.
    expect(worst).toBeLessThan(0.004);
  });

  it('uses colour-matching functions that each integrate to the same total', () => {
    // The CIE functions are normalised so that a flat spectrum is white: the three integrals
    // are equal (CIE 15:2004; equal-energy illuminant E is x = y = 1/3). The fit keeps that to
    // a quarter of a percent.
    let x = 0;
    let y = 0;
    let z = 0;
    for (let nm = 360; nm <= 830; nm++) {
      x += cieXBar(nm);
      y += cieYBar(nm);
      z += cieZBar(nm);
    }
    console.log(`colour-matching integrals: ${x.toFixed(3)} ${y.toFixed(3)} ${z.toFixed(3)}`);
    expect(x / (x + y + z)).toBeCloseTo(1 / 3, 2);
    expect(y / (x + y + z)).toBeCloseTo(1 / 3, 2);
    // The peak of y-bar is 1 at 555 nm by definition of the photopic response.
    expect(cieYBar(555)).toBeGreaterThan(0.98);
    expect(cieYBar(555)).toBeLessThan(1.02);
  });

  it('converts to linear sRGB with the standard matrix', () => {
    // D65 white (x 0.3127, y 0.3290) is equal parts of the three primaries.
    const w = xyzToLinearSrgb(0.3127 / 0.329, 1, (1 - 0.3127 - 0.329) / 0.329);
    for (const c of w) expect(c).toBeCloseTo(1, 12);
    // The luminance of the primaries, 0.2126, 0.7152, 0.0722, are the ITU-R BT.709 luma
    // coefficients (written from memory of the recommendation; not re-read for this build).
    const m = XYZ_TO_SRGB;
    const det = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]);
    // Second row of the inverse matrix, by cofactors.
    const yr = -(m[3] * m[8] - m[5] * m[6]) / det;
    const yg = (m[0] * m[8] - m[2] * m[6]) / det;
    const yb = -(m[0] * m[5] - m[2] * m[3]) / det;
    expect(yr).toBeCloseTo(0.2126, 4);
    expect(yg).toBeCloseTo(0.7152, 4);
    expect(yb).toBeCloseTo(0.0722, 4);
  });

  it('desaturates colours outside the gamut along constant luminance', () => {
    const lum = (c: readonly number[]): number => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
    const inside = desaturateIntoGamut([1.2, 0.9, 0.3], lum([1.2, 0.9, 0.3]));
    expect(inside).toEqual([1.2, 0.9, 0.3]);
    const raw: [number, number, number] = [2.5, 0.7, -0.4];
    const out = desaturateIntoGamut(raw, lum(raw));
    expect(Math.min(...out)).toBe(0);
    expect(lum(out)).toBeCloseTo(lum(raw), 12);
    // Below about 1,900 K a blackbody is redder than any sRGB colour: find where that starts.
    let edge = 0;
    for (let kelvin = 1000; kelvin < 4000; kelvin += 5) {
      const [X, Y, Z] = blackbodyXYZ(kelvin);
      if (Math.min(...xyzToLinearSrgb(X, Y, Z)) >= 0) { edge = kelvin; break; }
    }
    console.log(`a blackbody is inside the sRGB gamut from ${edge} K upward`);
    expect(edge).toBeGreaterThan(1500);
    expect(edge).toBeLessThan(2300);
  });
});

describe('the blackbody table', () => {
  it('holds colours of luminance 1 inside the gamut, and a finite log luminance', () => {
    expect(BLACKBODY_TABLE.data.length).toBe(BLACKBODY_TABLE_SIZE * 4);
    expect(BLACKBODY_TABLE.size).toBe(BLACKBODY_TABLE_SIZE);
    for (let i = 0; i < BLACKBODY_TABLE_SIZE; i++) {
      const [r, g, b, lnY] = [BLACKBODY_TABLE.exact[i * 4]!, BLACKBODY_TABLE.exact[i * 4 + 1]!, BLACKBODY_TABLE.exact[i * 4 + 2]!, BLACKBODY_TABLE.exact[i * 4 + 3]!];
      expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(0);
      expect(0.2126 * r + 0.7152 * g + 0.0722 * b).toBeCloseTo(1, 3);
      expect(Number.isFinite(lnY)).toBe(true);
      expect(Number.isFinite(BLACKBODY_TABLE.data[i * 4 + 3]!)).toBe(true);
    }
    expect(blackbodyTableKelvin(0)).toBeCloseTo(BLACKBODY_MIN_KELVIN, 9);
    expect(blackbodyTableKelvin(BLACKBODY_TABLE_SIZE - 1) / BLACKBODY_MAX_KELVIN).toBeCloseTo(1, 12);
  });

  it('interpolates to the directly computed colour and brightness between entries', () => {
    let worstColour = 0;
    let worstLog = 0;
    for (let i = 0; i < BLACKBODY_TABLE_SIZE - 1; i += 3) {
      const kelvin = Math.sqrt(blackbodyTableKelvin(i) * blackbodyTableKelvin(i + 1));
      const want = blackbodyEntry(kelvin);
      const got = blackbodyLookup(kelvin);
      worstColour = Math.max(worstColour, Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1]), Math.abs(got[2] - want[2]));
      worstLog = Math.max(worstLog, Math.abs(got[3] - want[3]));
    }
    console.log(`table interpolation at midpoints: worst colour component error ${worstColour.toExponential(2)}, worst log-luminance error ${worstLog.toExponential(2)}`);
    expect(worstColour).toBeLessThan(2e-3);
    // 4e-3 in the logarithm is 0.4 percent in brightness.
    expect(worstLog).toBeLessThan(4e-3);
    // The Float32 copy the GPU gets gives the same answer to single precision.
    const f32 = blackbodyLookup(6504, BLACKBODY_TABLE.data);
    const f64 = blackbodyLookup(6504);
    for (let k = 0; k < 4; k++) expect(f32[k]! - f64[k]!).toBeCloseTo(0, 5);
  });

  it('grows as T^4 in total but only as T in visible brightness once the peak has left the visible', () => {
    // Rayleigh-Jeans: B is proportional to T at wavelengths far beyond the peak.
    const hot = blackbodyLookup(1e7)[3];
    const hotter = blackbodyLookup(1e8)[3];
    expect(hotter - hot).toBeCloseTo(Math.log(10), 2);
    // Past the end of the table the same slope continues, and the colour stays put.
    const beyond = blackbodyLookup(1e10);
    expect(beyond[3] - hotter).toBeCloseTo(Math.log(100), 2);
    const end = blackbodyLookup(1e8);
    for (let k = 0; k < 3; k++) expect(beyond[k]!).toBeCloseTo(end[k]!, 9);
    // A hotter surface is brighter at every temperature, in every table step.
    for (let i = 1; i < BLACKBODY_TABLE_SIZE; i++) expect(BLACKBODY_TABLE.exact[i * 4 + 3]!).toBeGreaterThan(BLACKBODY_TABLE.exact[(i - 1) * 4 + 3]!);
  });

  it('gives the luminance of a 5772 K surface that Planck\'s law and y-bar give directly', () => {
    const [r, g, b] = blackbodyRadiance(5772);
    const Y = blackbodyXYZ(5772)[1];
    expect((0.2126 * r + 0.7152 * g + 0.0722 * b) / Y).toBeCloseTo(1, 2);
    // Order of magnitude against the Sun: its luminance is about 1.6e9 cd/m^2 at 683 lm/W for
    // a 5772 K blackbody disk (a textbook figure written from memory; an order-of-magnitude check only).
    expect(Y * 683).toBeGreaterThan(1e9);
    expect(Y * 683).toBeLessThan(3e9);
  });

  it('never returns NaN or infinity, whatever the temperature', () => {
    for (const kelvin of [0, -5, NaN, 1e-30, 1, 499, 500, 1e8, 1e12, 1e300, Infinity]) {
      for (const v of blackbodyLookup(kelvin).slice(0, 3)) expect(Number.isFinite(v)).toBe(true);
      for (const v of blackbodyRadiance(kelvin, 20)) expect(Number.isFinite(v)).toBe(true);
    }
    // Colder than the table: darker than anything on screen by hundreds of powers of e.
    expect(Math.max(...blackbodyRadiance(100, -30))).toBeLessThan(1e-20);
  });

  it('agrees with the speed of light and the second radiation constant in use', () => {
    // CODATA 2018: c2 = h c / k = 1.438 776 877e-2 m K.
    expect(PLANCK_C2).toBeCloseTo(1.438776877e-2, 10);
    expect(C_M_S).toBe(299_792_458);
  });
});
