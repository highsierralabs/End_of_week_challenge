// Slow sweeps for the disk and the colour table: the same identities as the ordinary tests,
// over the whole range of spin and temperature at fine steps, and how long the table takes to
// build. Timings are printed; the only assertion on time has a margin of two hundred.
import { describe, expect, it } from 'vitest';
import { BLACKBODY_TABLE, BLACKBODY_TABLE_SIZE, blackbodyEntry, blackbodyLookup, blackbodyTableKelvin } from '../../../src/physics/disk/blackbody';
import { efficiency, fluxPeak, pageThorneShape, radiatedOutside } from '../../../src/physics/disk/flux';
import { diskShaderParams, pageThorneFluxNorm } from '../../../src/physics/disk/params';
import { circularOrbit, iscoRadius, kerrHole } from '../../../src/physics/kerr/index';

function integrateLog(f: (x: number) => number, a: number, b: number, n: number): number {
  const h = Math.log(b / a) / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const x = a * Math.exp(i * h);
    sum += f(x) * x * (i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2);
  }
  return (sum * h) / 3;
}

describe('the flux over every spin', () => {
  it('integrates to the binding energy for 200 spins from -0.998 to 0.998', () => {
    // Thorne 1974 eq. A2 and A3, as in flux.test.ts, at every spin a visitor can set.
    let worst = 0;
    let worstSpin = 0;
    for (let i = 0; i < 200; i++) {
      const spin = -0.998 + (1.996 * i) / 199;
      const h = kerrHole(1, spin);
      const total = integrateLog((r) => 1.5 * circularOrbit(r, h, 1).energy * pageThorneShape(r, spin) * r, iscoRadius(h, 1), 1e7, 20_000) + 1.5e-7;
      const error = Math.abs(total / efficiency(spin) - 1);
      if (error > worst) { worst = error; worstSpin = spin; }
      expect(radiatedOutside(iscoRadius(h, 1), spin)).toBeCloseTo(efficiency(spin), 11);
    }
    console.log(`luminosity integral against the binding energy, 200 spins: worst relative error ${worst.toExponential(2)} at spin ${worstSpin.toFixed(3)}`);
    expect(worst).toBeLessThan(1e-3);
  });

  it('has one maximum, found to nine digits, and a shader form that never leaves [0, 1]', () => {
    let previous = Infinity;
    for (let i = 0; i <= 400; i++) {
      const spin = (0.998 * i) / 400;
      const peak = fluxPeak(spin);
      // The peak moves inward as the spin rises, without a jump.
      expect(peak.radius).toBeLessThanOrEqual(previous + 1e-9);
      previous = peak.radius;
      // Rising before the peak, falling after it: a single maximum.
      let last = 0;
      let falling = false;
      const inner = iscoRadius(kerrHole(1, spin), 1);
      for (let k = 1; k <= 300; k++) {
        const r = inner * Math.exp((k / 300) * Math.log(500 / inner));
        const f = pageThorneShape(r, spin);
        if (f < last) falling = true;
        else if (falling) expect(f).toBeLessThanOrEqual(last * (1 + 1e-12));
        expect(f).toBeLessThanOrEqual(peak.shape * (1 + 1e-9));
        last = f;
      }
      const p = diskShaderParams({ mdot: 1, outer: 500, displayKelvin: 6500 }, { mass: 1, chi: [0, 0, spin], pos: [0, 0, 0], vel: [0, 0, 0] });
      for (const r of [inner * 0.9, inner, inner * 1.001, peak.radius, 50, 499]) {
        const n = pageThorneFluxNorm(r, p.spin, p.roots, p.coef);
        expect(n).toBeGreaterThanOrEqual(0);
        expect(n).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('the blackbody table', () => {
  it('matches the direct computation at 20 points inside every interval', () => {
    let worstColour = 0;
    let worstColourKelvin = 0;
    let worstLog = 0;
    for (let i = 0; i < BLACKBODY_TABLE_SIZE - 1; i++) {
      const lo = blackbodyTableKelvin(i);
      const hi = blackbodyTableKelvin(i + 1);
      for (let k = 1; k < 20; k++) {
        const kelvin = lo * (hi / lo) ** (k / 20);
        const want = blackbodyEntry(kelvin);
        const got = blackbodyLookup(kelvin);
        const colour = Math.max(Math.abs(got[0] - want[0]), Math.abs(got[1] - want[1]), Math.abs(got[2] - want[2]));
        if (colour > worstColour) { worstColour = colour; worstColourKelvin = kelvin; }
        worstLog = Math.max(worstLog, Math.abs(got[3] - want[3]));
      }
    }
    console.log(`table against direct computation, 9,709 temperatures: worst colour component error ${worstColour.toExponential(2)} at ${worstColourKelvin.toFixed(0)} K, worst log-luminance error ${worstLog.toExponential(2)}`);
    // The worst is at the cold end (552 K when this was written), where the colour is a deep
    // red whose red component is about 4 and changes fastest: about a tenth of a percent of it.
    expect(worstColour).toBeLessThan(6e-3);
    expect(worstLog).toBeLessThan(4e-3);
  });

  it('is cheap to build', () => {
    const start = performance.now();
    const rounds = 5;
    for (let n = 0; n < rounds; n++) for (let i = 0; i < BLACKBODY_TABLE_SIZE; i++) blackbodyEntry(blackbodyTableKelvin(i));
    const ms = (performance.now() - start) / rounds;
    console.log(`building the ${BLACKBODY_TABLE_SIZE}-entry table: ${ms.toFixed(1)} ms (${BLACKBODY_TABLE.data.byteLength} bytes as Float32)`);
    // It is built once at start-up; two seconds would be a defect, a few milliseconds is expected.
    expect(ms).toBeLessThan(2000);
  });
});
