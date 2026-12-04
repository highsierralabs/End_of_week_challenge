// The GPU self-test of the `sphkernel` chunk (architecture.md section 10): a fixed table of
// (r, h) pairs, what the Float64 reference gives for each, the run through the graphics kit's
// harness, and the comparison. The smoke test (plan T17) or the fluid's dev page (plan T22)
// calls `runSphSelfTest(gfx)`.
//
// The one thing to know before changing anything: the inputs are rounded to Float32 before the
// reference is evaluated, so both sides start from the very same numbers and any difference is
// the shader's arithmetic alone. The layout (which output holds what) is written three times:
// in `sphSelfTestExpected`, in the shader's `main` (sph.glsl.ts) and in the comment above
// `SPH_SELF_TEST`. Change all three together. This file may not import the graphics kit
// (physics is a pure layer); the kit is described by the Kerr module's small `SelfTestRunner`
// interface, which the kit's `Gfx` satisfies.
import { createRng } from '../../contracts/math';
import { type SelfTestRunner } from '../kerr/selftest';
import { sphGravDh, sphGravForce, sphGravPotential, sphKernel, sphKernelDeriv, sphKernelDh } from './sph';
import { SPH_KERNEL_CHUNK, SPH_SELF_TEST, SPH_SELF_TEST_INPUT_WIDTH, SPH_SELF_TEST_OUTPUT_WIDTH } from './sph.glsl';

/** Rows of the self-test: one (r, h) pair each. */
export const SPH_SELF_TEST_CASES = 96;

/**
 * The input texture: one RGBA texel (r, h, 0, 0) per case. Smoothing lengths from 0.01 to 3;
 * distances from zero to beyond the kernel, with the branch points q = 0, 1 and 2 and their
 * neighbourhoods visited on purpose, and a few far pairs for the Newtonian branch.
 */
export function sphSelfTestInputs(): Float32Array {
  const rng = createRng(0x53504831);
  const out = new Float32Array(SPH_SELF_TEST_CASES * SPH_SELF_TEST_INPUT_WIDTH * 4);
  const special = [0, 1e-3, 0.5, 0.999, 1, 1.001, 1.5, 1.999, 2, 2.001, 2.5, 10];
  for (let n = 0; n < SPH_SELF_TEST_CASES; n++) {
    const h = 0.01 * Math.pow(300, rng.next());
    const q = n < special.length ? special[n]! : n % 8 === 7 ? 2 + 40 * rng.next() : 2.2 * rng.next();
    out[4 * n] = q * h;
    out[4 * n + 1] = h;
  }
  return out;
}

/** What the shader must write, from the Float64 reference: the layout of `SPH_SELF_TEST`. */
export function sphSelfTestExpected(inputs: Float32Array = sphSelfTestInputs()): Float64Array {
  const cases = Math.floor(inputs.length / (SPH_SELF_TEST_INPUT_WIDTH * 4));
  const out = new Float64Array(cases * SPH_SELF_TEST_OUTPUT_WIDTH * 4);
  for (let n = 0; n < cases; n++) {
    const r = inputs[4 * n]!;
    const h = inputs[4 * n + 1]!;
    const h2 = h * h;
    out.set(
      [h2 * h * sphKernel(r, h), h2 * h2 * sphKernelDeriv(r, h), h2 * h2 * sphKernelDh(r, h), 1, h2 * sphGravForce(r, h), h * sphGravPotential(r, h), h2 * sphGravDh(r, h), 1],
      n * SPH_SELF_TEST_OUTPUT_WIDTH * 4,
    );
  }
  return out;
}

/**
 * The largest error `checkSphSelfTest` accepts by default, as a fraction of the largest value
 * in the same output. The functions are short polynomials; the largest term of the force
 * kernel near q = 2 is about fifty times the result, so single precision leaves a few parts in
 * a million. See plans/T21-stellar-and-tidal-physics.md for what was measured.
 */
export const SPH_SELF_TEST_TOLERANCE = 1e-4;

export interface SphSelfTestReport {
  readonly pass: boolean;
  /** Values compared. */
  readonly count: number;
  /** Values outside the tolerance. */
  readonly failures: number;
  /** The largest scaled error and where it was: case row, output texel, component. */
  readonly worst: { readonly error: number; readonly row: number; readonly texel: number; readonly component: number; readonly got: number; readonly want: number };
}

/**
 * Compare the shader's output with the reference. The error of a value is its difference from
 * the reference over the size of the largest value in the same output texel (at least 1, since
 * every texel carries a 1). A NaN or an infinity anywhere fails, and so does a short output.
 */
export function checkSphSelfTest(output: ArrayLike<number>, tolerance = SPH_SELF_TEST_TOLERANCE, inputs: Float32Array = sphSelfTestInputs()): SphSelfTestReport {
  const want = sphSelfTestExpected(inputs);
  let failures = 0;
  let worst = { error: 0, row: -1, texel: -1, component: -1, got: 0, want: 0 };
  const texels = want.length / 4;
  for (let t = 0; t < texels; t++) {
    let scale = 1e-6;
    for (let c = 0; c < 4; c++) scale = Math.max(scale, Math.abs(want[4 * t + c]!));
    for (let c = 0; c < 4; c++) {
      const got = Number(output[4 * t + c]);
      const error = Number.isFinite(got) ? Math.abs(got - want[4 * t + c]!) / scale : Infinity;
      if (!(error <= tolerance)) failures++;
      if (!(error <= worst.error)) worst = { error, row: Math.floor(t / SPH_SELF_TEST_OUTPUT_WIDTH), texel: t % SPH_SELF_TEST_OUTPUT_WIDTH, component: c, got, want: want[4 * t + c]! };
    }
  }
  return { pass: failures === 0 && output.length >= want.length, count: want.length, failures, worst };
}

/**
 * Run the self-test on the GPU through the kit and compare it with the reference. Registers the
 * `sphkernel` chunk (registering the same text twice is allowed by the kit).
 */
export async function runSphSelfTest(gfx: SelfTestRunner, tolerance = SPH_SELF_TEST_TOLERANCE): Promise<SphSelfTestReport> {
  gfx.registerChunk('sphkernel', SPH_KERNEL_CHUNK);
  const inputs = sphSelfTestInputs();
  const output = await gfx.runSelfTest('sphkernel', SPH_SELF_TEST, inputs, { texelsIn: SPH_SELF_TEST_INPUT_WIDTH, outputs: SPH_SELF_TEST_OUTPUT_WIDTH });
  return checkSphSelfTest(output, tolerance, inputs);
}
