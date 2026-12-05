// The ringdown fits against the exact mode frequencies their own paper tabulates, and against
// the pitch of the first detected merger (plan T24, Checks).
import { describe, expect, it } from 'vitest';
import { SIM_TIME_S } from '../../../src/contracts/units';
import { KNOWN_HOLES } from '../../../src/data/blackholes';
import { hasQnm, qnm, ringdownFrequencyHertz } from '../../../src/physics/merger';

describe('quasinormal modes (Berti, Cardoso and Will 2006)', () => {
  it('gives the fit\'s own value without spin, a few percent from the exact one', () => {
    // Table VIII, row m = 2, n = 0: F = 1.5251 - 1.1568 (1 - j)^0.1292 and
    // Q = 0.7000 + 1.4187 (1 - j)^-0.4990, so at j = 0 the fit gives 0.3683 and 2.1187.
    const mode = qnm(1, 0);
    expect(mode.dimensionless).toBeCloseTo(1.5251 - 1.1568, 12);
    expect(mode.quality).toBeCloseTo(0.7 + 1.4187, 12);
    // The exact fundamental mode without spin, the paper's table II: M omega = 0.3737 - 0.0890 i,
    // so Q = 0.3737 / (2 x 0.0890) = 2.10. The table gives the fit's largest errors as 1.85
    // percent in frequency and 0.88 percent in quality factor.
    expect(Math.abs(mode.dimensionless / 0.3737 - 1)).toBeLessThan(0.0185);
    expect(Math.abs(mode.quality / (0.3737 / (2 * 0.089)) - 1)).toBeLessThan(0.0105);
    expect(mode.quality).toBeCloseTo(2.1, 1);
  });

  it('follows the exact frequencies of the paper\'s tables to the stated accuracy', () => {
    // Table II, l = 2, m = 2: (j, real part, imaginary part) for n = 0 and n = 1; table III,
    // l = 3, m = 3, n = 0. The stated largest errors of the three fits are 1.85, 1.56 and 1.36
    // percent in frequency and 0.88, 1.69 and 0.42 percent in quality factor; the tables are
    // rounded to four digits, so a little is added.
    const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
      // l, m, n, j, real, imaginary, tolerance on Q in percent
      [2, 2, 0, 0.5, 0.4641, 0.0856, 1.0],
      [2, 2, 0, 0.7, 0.5326, 0.0808, 1.0],
      [2, 2, 0, 0.9, 0.6716, 0.0649, 1.0],
      [2, 2, 0, 0.98, 0.8254, 0.0386, 1.0],
      [2, 2, 1, 0.0, 0.3467, 0.2739, 1.8],
      [2, 2, 1, 0.7, 0.5212, 0.2442, 1.8],
      [3, 3, 0, 0.0, 0.5994, 0.0927, 0.6],
      [3, 3, 0, 0.7, 0.8437, 0.0829, 0.6],
      // The wave turning against the spin, l = 2, m = -2, n = 0 (stated errors 0.63 and 0.71 percent).
      [2, -2, 0, 0.0, 0.3737, 0.089, 1.0],
      [2, -2, 0, 0.7, 0.3098, 0.0887, 1.0],
      [2, -2, 0, 0.98, 0.2927, 0.0881, 1.0],
    ];
    for (const [l, m, n, j, re, im, qTol] of rows) {
      const mode = qnm(1, j, l, m, n);
      expect(Math.abs(mode.dimensionless / re - 1)).toBeLessThan(0.02);
      expect(Math.abs(mode.quality / (re / (2 * im)) - 1)).toBeLessThan(qTol / 100);
    }
  });

  it('scales with the mass and relates frequency, quality and damping time', () => {
    // The paper's equation 2.1: Q = pi f tau = omega tau / 2.
    const mode = qnm(40, 0.6);
    expect(mode.omega).toBeCloseTo(qnm(1, 0.6).omega / 40, 15);
    expect(mode.quality).toBeCloseTo(Math.PI * mode.frequency * mode.tau, 12);
    expect(mode.quality).toBeCloseTo((mode.omega * mode.tau) / 2, 12);
    // Its equation 2.3 and the text after it give the damping times of a million solar masses:
    // 65.18 s at j = 0.80 and 127.7 s at j = 0.98 for l = m = 2. The fit is within 2 percent.
    expect(Math.abs((qnm(1e6, 0.8).tau * SIM_TIME_S) / 65.18 - 1)).toBeLessThan(0.02);
    expect(Math.abs((qnm(1e6, 0.98).tau * SIM_TIME_S) / 127.7 - 1)).toBeLessThan(0.025);
    // What the notes say: the wave fades by e in about two thirds of a cycle without spin and
    // in about one cycle at spin 0.7 (cycles per damping time = Q / pi).
    expect(qnm(1, 0).quality / Math.PI).toBeCloseTo(0.67, 1);
    expect(qnm(1, 0.7).quality / Math.PI).toBeCloseTo(1.05, 1);
  });

  it('puts the ringing of GW150914\'s remnant near 250 Hz in the detector', () => {
    // Abbott et al. 2016 (the discovery paper): a remnant of 62 solar masses and spin 0.67 at
    // redshift 0.09 (plan T09's record carries the redshift). The signal's frequency rose "to
    // 250 Hz", where the paper puts the merger; the ringdown fit of the same remnant is there.
    const z = KNOWN_HOLES.find((h) => h.id === 'gw150914')!.merger!.redshift.value;
    expect(z).toBe(0.09);
    const hz = ringdownFrequencyHertz(62, 0.67, z);
    console.log(`GW150914 remnant (62 Msun, 0.67, z = 0.09): rings at ${hz.toFixed(1)} Hz in the detector, ${ringdownFrequencyHertz(62, 0.67).toFixed(1)} Hz at the source`);
    expect(Math.abs(hz - 250)).toBeLessThan(10);
    // What the notes say about a hundred million solar masses with the same spin: once every
    // hour and a half.
    const period = 1 / ringdownFrequencyHertz(1e8, 0.67);
    expect(period / 3600).toBeGreaterThan(1.4);
    expect(period / 3600).toBeLessThan(1.8);
  });

  it('holds odd inputs inside its range and refuses a mode it does not carry', () => {
    expect(qnm(1, 5).dimensionless).toBe(qnm(1, 0.99).dimensionless);
    expect(qnm(1, -0.5).dimensionless).toBe(qnm(1, 0.5).dimensionless);
    expect(qnm(1, NaN).dimensionless).toBe(qnm(1, 0).dimensionless);
    const none = qnm(0, 0.5);
    expect([none.omega, none.tau, none.frequency]).toEqual([0, 0, 0]);
    expect(hasQnm(2, 2, 1)).toBe(true);
    // Rev 4 added (4,4,0); (4,4,1) is still not carried.
    expect(hasQnm(4, 4, 0)).toBe(true);
    expect(hasQnm(4, 4, 1)).toBe(false);
    expect(() => qnm(1, 0.5, 4, 4, 1)).toThrow();
  });

  it('Rev 4: the (2,1,0), (4,4,0) and counter-rotating higher modes follow the paper\'s tables', () => {
    // Table II (l = 2, m = 1 and m = -1, n = 0), table III (l = 3, m = -3, n = 0) and table IV
    // (l = 4, m = 4 and m = -4, n = 0): (j, real, imaginary). The fits' stated largest errors
    // (tables VIII, IX, X): (2,1,0) 2.03 percent in F and 3.65 in Q; (2,-1,0) 0.07 and 2.82;
    // (3,-3,0) 0.61 and 0.79; (4,4,0) 1.83 and 0.37; (4,-4,0) 0.62 and 0.63. A little is added
    // for the tables' four digits.
    const rows: readonly (readonly [number, number, number, number, number, number, number])[] = [
      // l, m, j, real, imaginary, tolerance on F and on Q in percent
      [2, 1, 0.0, 0.3737, 0.089, 2.1, 3.7],
      [2, 1, 0.5, 0.4206, 0.0862, 2.1, 3.7],
      [2, 1, 0.7, 0.4551, 0.0821, 2.1, 3.7],
      [2, 1, 0.9, 0.5163, 0.0698, 2.1, 3.7],
      [2, -1, 0.7, 0.3469, 0.0869, 0.2, 2.9],
      [3, -3, 0.7, 0.4946, 0.0919, 0.7, 0.9],
      [4, 4, 0.0, 0.8092, 0.0942, 1.9, 0.5],
      [4, 4, 0.7, 1.1427, 0.0842, 1.9, 0.5],
      [4, 4, 0.9, 1.4104, 0.0662, 1.9, 0.5],
      [4, -4, 0.7, 0.6637, 0.093, 0.7, 0.7],
    ];
    for (const [l, m, j, re, im, fTol, qTol] of rows) {
      const mode = qnm(1, j, l, m, 0);
      expect(Math.abs(mode.dimensionless / re - 1)).toBeLessThan(fTol / 100);
      expect(Math.abs(mode.quality / (re / (2 * im)) - 1)).toBeLessThan(qTol / 100);
    }
    // The (3,3) tone of GW190412's remnant (37.3 solar masses, spin 0.67, plan T09's record) is
    // about 1.59 times the (2,2) tone: a little sharper than the 3/2 of the inspiral's harmonics.
    const ratio = qnm(1, 0.67, 3, 3, 0).omega / qnm(1, 0.67).omega;
    console.log(`(3,3,0) / (2,2,0) at spin 0.67: ${ratio.toFixed(4)}; (2,1,0) / (2,2,0): ${(qnm(1, 0.67, 2, 1, 0).omega / qnm(1, 0.67).omega).toFixed(4)}; (4,4,0) / (2,2,0): ${(qnm(1, 0.67, 4, 4, 0).omega / qnm(1, 0.67).omega).toFixed(4)}`);
    expect(ratio).toBeGreaterThan(1.55);
    expect(ratio).toBeLessThan(1.62);
  });
});
