// The GPU self-test of the pipeline's two chunks (architecture.md section 10): `sceneDepth`
// and `hdrSafe` in GLSL against their TypeScript twins in depth.ts, including what each does
// with a NaN and with infinities, which is the whole point of `hdrSafe`.
//
// The one thing to know before changing anything: the case list holds NaN and both infinities
// on purpose. They reach the shader through a 32-bit float texture unchanged, so this is the
// check that a bad texel is really taken out on this GPU and driver, not merely in theory.
import { type SelfTestResult } from '../../contracts/hook';
import { type Gfx } from '../../gfx/index';
import { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, hdrSafe, lensDistanceSafe, sceneDepth } from './depth';
import { HDR_SAFE_CHUNK, PIPELINE_SELF_TEST, SCENE_DEPTH_CHUNK } from './pipeline.glsl';

/** Distances and radiances that matter: the ends of each range, ordinary values, and the values that are not numbers. */
const DISTANCES = [Number.NaN, Infinity, -Infinity, 0, -1, SCENE_DEPTH_NEAR / 10, SCENE_DEPTH_NEAR, 1e-6, 0.001, 0.5, 1, 3, 30, 1000, 1e6, 1e12, 1e20, 1.2e21, 1e25, LENS_SKY_DISTANCE, 3e38];
const RADIANCES = [Number.NaN, Infinity, -Infinity, 0, -1, -1e-20, 1e-30, 1e-6, 0.18, 1, 100, HDR_MAX - 1, HDR_MAX, HDR_MAX * 2, 3e38];

/**
 * Tolerance on a depth value: a 24-bit depth buffer has steps of 6e-8, and Float32 `log2` on
 * the GPU is good to a few of those.
 */
export const DEPTH_TOLERANCE = 5e-7;

/** Run the comparison on this GPU. Rejects where 32-bit float targets cannot be drawn into. */
export async function runPipelineSelfTest(gfx: Gfx): Promise<SelfTestResult[]> {
  if (!gfx.hasChunk('scenedepth')) gfx.registerChunk('scenedepth', SCENE_DEPTH_CHUNK);
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
  const cases = DISTANCES.length * RADIANCES.length;
  const inputs = new Float32Array(cases * 4);
  let at = 0;
  for (const d of DISTANCES) {
    for (const r of RADIANCES) {
      inputs[at++] = d;
      inputs[at++] = r;
      inputs[at++] = 0;
      inputs[at++] = 0;
    }
  }
  const got = await gfx.runSelfTest('pipeline', PIPELINE_SELF_TEST, inputs);

  let worstDepth = 0;
  let worstSafe = 0;
  for (let c = 0; c < cases; c++) {
    // The reference is given the Float32 the shader was given.
    const d = inputs[c * 4]!;
    const r = inputs[c * 4 + 1]!;
    const depth = got[c * 4]!;
    const safe = got[c * 4 + 1]!;
    const dist = got[c * 4 + 2]!;
    const mixed = got[c * 4 + 3]!;
    const depthError = Number.isFinite(depth) ? Math.abs(depth - sceneDepth(lensDistanceSafe(d))) : Infinity;
    worstDepth = Math.max(worstDepth, depthError);
    const wantDist = lensDistanceSafe(d);
    const distError = Number.isFinite(dist) ? Math.abs(dist - wantDist) / wantDist : Infinity;
    worstDepth = Math.max(worstDepth, distError > 1e-6 ? distError : 0);
    for (const [value, want] of [[safe, hdrSafe(r)], [mixed, hdrSafe(Math.fround(Math.fround(r * 0.5) + 0.5))]] as const) {
      const error = Number.isFinite(value) ? Math.abs(value - want) / Math.max(1, want) : Infinity;
      worstSafe = Math.max(worstSafe, error);
    }
  }
  return [
    { name: 'sceneDepth and lensDistanceSafe (GLSL against TypeScript)', cases, worstError: worstDepth, tolerance: DEPTH_TOLERANCE, pass: worstDepth <= DEPTH_TOLERANCE },
    { name: 'hdrSafe with NaN and infinities (GLSL against TypeScript)', cases, worstError: worstSafe, tolerance: 1e-6, pass: worstSafe <= 1e-6 },
  ];
}
