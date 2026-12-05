// How loud a GW150914-like chirp comes out (plan T28 Rev 3): with the default volume it must be
// clearly audible, and the gain the status reports must be the factor actually applied.
import { describe, expect, it } from 'vitest';
import { volumeGain } from '../../src/audio/controller';
import { SIM_TIME_S } from '../../src/contracts/units';
import { FS, render } from './render';

/** Root-mean-square of `x` from sample `a` to the end. */
function rms(x: Float32Array, a: number): number {
  let s = 0;
  for (let i = a; i < x.length; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, x.length - a));
}

describe('the loudness of a GW150914-like chirp', () => {
  it('is clearly audible at the default volume, and the reported gain is the one applied', () => {
    // GW150914's strain early in the scene: about 5e-22 at a 20 Hz wave (the wave panel reads
    // 4.5e-22 at 19.8 Hz at 440 Mpc face on), played at the scene's warp of 0.02.
    const h0 = 5e-22;
    const f = 20;
    const warp = 0.02;
    const dt = 1 / (64 * f) / SIM_TIME_S;
    const run = render({ strain: (t) => [h0 * Math.cos(2 * Math.PI * f * t * SIM_TIME_S), h0 * Math.sin(2 * Math.PI * f * t * SIM_TIME_S)], dt, tStart: 2000 * dt, prefill: 2000, warp, seconds: 4 });
    const status = run.engine.status();
    const out = rms(run.left, 2 * FS);
    const atSpeaker = out * volumeGain(0.7);
    const dbfs = 20 * Math.log10(atSpeaker);
    console.log(`GW150914-like: output RMS ${out.toFixed(3)}, at the default volume ${atSpeaker.toFixed(4)} (${dbfs.toFixed(1)} dBFS), gain ${status.gain.toExponential(2)} per unit strain, heard at ${status.outHz.toFixed(0)} Hz`);
    // A sine of amplitude A has RMS A / sqrt 2; the chirp plays h0 times the gain.
    expect(out / ((h0 * status.gain) / Math.SQRT2)).toBeCloseTo(1, 1);
    // Clearly audible: louder than -30 dBFS RMS at the default volume (speech in a recording sits
    // near -20; -30 is well above the noise floor of any playback chain). Our threshold.
    expect(dbfs).toBeGreaterThan(-30);
  });
});
