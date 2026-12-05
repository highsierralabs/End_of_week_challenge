// The band-limited resampler (plan T28's first check): a tone read at twice, half and an
// irrational ratio of its sample rate keeps its frequency to 0.1 percent, with everything that is
// not the tone (aliases, images, ripple) 60 dB below it, at unity gain. Both kernels: the wide
// one for anything, the short one the chirp reads the wave history with (at least 16 samples to
// a cycle there, so its tones are at most 0.0625 cycles a sample).
import { describe, expect, it } from 'vitest';
import { SHORT_SINC, WIDE_SINC, type SincKernel } from '../../../src/audio/dsp/sinc';
import { fitTone } from '../analyse';

function tone(f: number, n: number): Float64Array {
  const x = new Float64Array(n);
  for (let i = 0; i < n; i++) x[i] = Math.cos(2 * Math.PI * f * i + 0.3);
  return x;
}

/** Read `src` every `ratio` samples (its own samples per output sample), away from its ends. */
function resample(kernel: SincKernel, src: Float64Array, ratio: number, n: number): Float64Array {
  const out = new Float64Array(n);
  const scratch = new Float64Array(kernel.maxTaps);
  for (let k = 0; k < n; k++) out[k] = kernel.read(src, 64 + k * ratio, 1 / Math.max(1, ratio), scratch);
  return out;
}

function rms(x: Float64Array): number {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
}

describe('the windowed-sinc resampler', () => {
  it('is a sinc: one at the centre, zero at the other integers, zero past its half width', () => {
    for (const k of [WIDE_SINC, SHORT_SINC]) {
      expect(k.at(0)).toBeCloseTo(1, 12);
      for (let i = 1; i < k.halfWidth; i++) expect(Math.abs(k.at(i))).toBeLessThan(1e-6);
      expect(k.at(k.halfWidth + 0.5)).toBe(0);
    }
  });

  it('weights sum to one and reproduce a sample at an integer position', () => {
    const w = new Float64Array(WIDE_SINC.maxTaps);
    const first = WIDE_SINC.weights(10.25, 1, w);
    let sum = 0;
    for (let j = 0; j < WIDE_SINC.taps(1); j++) sum += w[j]!;
    expect(sum).toBeCloseTo(1, 12);
    expect(first).toBe(3);
    const x = tone(0.07, 64);
    expect(WIDE_SINC.read(x, 20, 1)).toBeCloseTo(x[20]!, 5);
  });

  const cases: [string, SincKernel, number][] = [['wide', WIDE_SINC, 0.06], ['short', SHORT_SINC, 0.0625]];
  for (const [name, kernel, fIn] of cases) {
    for (const ratio of [2, 0.5, Math.SQRT2, 1 / Math.E]) {
      it(`${name} kernel keeps a tone's frequency and level when reading at ${ratio.toFixed(4)} samples a step`, () => {
        const src = tone(fIn, 6000);
        const out = resample(kernel, src, ratio, 2000);
        const expected = fIn * ratio;
        const fit = fitTone(out, expected);
        console.log(`${name} kernel, ratio ${ratio.toFixed(4)}: frequency error ${(fit.f / expected - 1).toExponential(2)}, rest ${(20 * Math.log10(fit.residual / fit.amp)).toFixed(1)} dB, gain ${fit.amp.toFixed(6)}`);
        // Plan T28: frequency to 0.1 percent, the rest below -60 dB, unity gain.
        expect(Math.abs(fit.f / expected - 1)).toBeLessThan(1e-3);
        expect(fit.residual / fit.amp).toBeLessThan(1e-3);
        expect(Math.abs(fit.amp - 1)).toBeLessThan(1e-3);
      });
    }
  }

  it('suppresses a tone above the new Nyquist frequency by more than 60 dB when decimating by 2 (wide kernel)', () => {
    // 0.4 cycles per input sample would fold to 0.2 cycles per output sample.
    const out = resample(WIDE_SINC, tone(0.4, 6000), 2, 2000);
    expect(rms(out) / Math.SQRT1_2).toBeLessThan(1e-3);
  });
});
