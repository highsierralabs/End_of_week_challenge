// The GPU self-test of the pipeline's chunks (architecture.md section 10): `sceneDepth` and
// `hdrSafe` in GLSL against their TypeScript twins in depth.ts, including what each does with a
// NaN and with infinities, which is the whole point of `hdrSafe`; and since rev 6 `skyResolve`
// and `catmullRomWeights` against resolve.ts.
//
// The one thing to know before changing anything: the case list holds NaN and both infinities
// on purpose. They reach the shader through a 32-bit float texture unchanged, so this is the
// check that a bad texel is really taken out on this GPU and driver, not merely in theory.
import { type SelfTestResult } from '../../contracts/hook';
import { type Gfx } from '../../gfx/index';
import { HDR_MAX, LENS_SKY_DISTANCE, SCENE_DEPTH_NEAR, hdrSafe, lensDistanceSafe, sceneDepth } from './depth';
import { STAR_POINT_TEXTURE_WIDTH, buildStarPoints, starPoints } from '../sky/points';
import { SKY_POINTS_CHUNK, SKY_STAR_CHUNK } from '../sky/sky.glsl';
import { type StarAttributes } from '../sky/splat';
import { HDR_SAFE_CHUNK, PIPELINE_SELF_TEST, SCENE_DEPTH_CHUNK, SKY_RESOLVE_CHUNK, SKY_RESOLVE_SELF_TEST, STAR_POINTS_SELF_TEST } from './pipeline.glsl';
import { catmullRomWeights, skyPointBlend, skyPointSigma, skyResolve, type SkyTexel } from './resolve';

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
    ...(await skyResolveSelfTest(gfx)),
    ...(await starPointsSelfTest(gfx)),
  ];
}

/** Tolerance on a direction, a factor and a Catmull-Rom weight: a few Float32 roundings. */
export const SKY_RESOLVE_TOLERANCE = 1e-5;
/** Tolerance on a mip level: log2 of a Float32 footprint. */
export const SKY_LOD_TOLERANCE = 1e-4;

/**
 * The cases of the `skyresolve` comparison: a patch of sky seen through a lens that turns and
 * stretches it (an affine map of the pixel grid onto the sphere, as a lens is to first order
 * over one texel), at spreads either side of the threshold, with factors either side of the
 * ratio, with a texel that is not sky, with a NaN, and at the picture's edge (fractions outside
 * 0 to 1). Deterministic.
 */
export function skyResolveCases(): Float32Array {
  const rows: number[] = [];
  const unit = (x: number, y: number, z: number): [number, number, number] => {
    const n = Math.hypot(x, y, z);
    return [x / n, y / n, z / n];
  };
  let seed = 12345;
  const rnd = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const spreads = [1e-4, 1e-3, 4e-3, 0.019, 0.021, 0.2];
  const maxSpread = 0.02;
  for (let k = 0; k < 96; k++) {
    const step = spreads[k % spreads.length]!;
    const centre = unit(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5);
    // Two tangent directions at the centre, turned and stretched.
    const t1 = unit(centre[1], -centre[0], 0.3);
    const t2 = unit(centre[1] * t1[2] - centre[2] * t1[1], centre[2] * t1[0] - centre[0] * t1[2], centre[0] * t1[1] - centre[1] * t1[0]);
    const sx = step * (0.6 + rnd());
    const sy = step * (0.6 + rnd());
    const tex = (i: number, j: number, w: number): number[] => [...unit(centre[0] + i * sx * t1[0] + j * sy * t2[0], centre[1] + i * sx * t1[1] + j * sy * t2[1], centre[2] + i * sx * t1[2] + j * sy * t2[2]), w];
    const w = 1 + 3 * rnd();
    const odd = k % 8;
    const wb = odd === 1 ? w * 2.5 : odd === 2 ? 0 : odd === 3 ? Number.NaN : w * (1 + 0.5 * rnd());
    const fx = odd === 4 ? -0.4 : odd === 5 ? 1.3 : rnd();
    const fy = rnd();
    const base = rows.length;
    rows.push(...tex(0, 0, w), ...tex(1, 0, wb), ...tex(0, 1, w), ...tex(1, 1, w));
    if (odd === 6) rows[base + 4] = Number.NaN;
    rows.push(fx, fy, 0.25 + rnd(), 0.25 + rnd());
    rows.push([512, 1024, 2048][k % 3]!, maxSpread, rnd(), 2.5e-3 * rnd());
  }
  return new Float32Array(rows);
}

async function skyResolveSelfTest(gfx: Gfx): Promise<SelfTestResult[]> {
  if (!gfx.hasChunk('skyresolve')) gfx.registerChunk('skyresolve', SKY_RESOLVE_CHUNK);
  const inputs = skyResolveCases();
  const cases = inputs.length / 24;
  const got = await gfx.runSelfTest('skyresolve', SKY_RESOLVE_SELF_TEST, inputs, { texelsIn: 6, outputs: 3 });
  let worst = 0;
  let worstLod = 0;
  let mismatched = 0;
  for (let c = 0; c < cases; c++) {
    const at = c * 24;
    const tx = (k: number): SkyTexel => [inputs[at + 4 * k]!, inputs[at + 4 * k + 1]!, inputs[at + 4 * k + 2]!, inputs[at + 4 * k + 3]!];
    const want = skyResolve(tx(0), tx(1), tx(2), tx(3), inputs[at + 16]!, inputs[at + 17]!, inputs[at + 18]!, inputs[at + 19]!, inputs[at + 20]!, inputs[at + 21]!);
    const out = c * 12;
    const ok = got[out + 3]! > 0.5;
    if (ok !== want.ok) mismatched++;
    else if (ok) {
      for (let i = 0; i < 3; i++) worst = Math.max(worst, Math.abs(got[out + i]! - want.dir[i]!));
      worst = Math.max(worst, Math.abs(got[out + 4]! - want.weight) / want.weight);
      worstLod = Math.max(worstLod, Math.abs(got[out + 5]! - want.lod));
      worst = Math.max(worst, Math.abs(got[out + 6]! - want.footprint) / Math.max(want.footprint, 1e-12));
    }
    worst = Math.max(worst, Math.abs(got[out + 7]! - skyPointBlend(skyPointSigma(inputs[at + 23]!), 6e-3)));
    const cubic = catmullRomWeights(inputs[at + 22]!);
    for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(got[out + 8 + i]! - cubic[i]!));
  }
  // A case decided differently on the GPU (resolved against not) counts as an infinite error.
  const error = mismatched > 0 ? Infinity : worst;
  const lodError = mismatched > 0 ? Infinity : worstLod;
  return [
    { name: 'skyResolve direction and factor, catmullRomWeights (GLSL against TypeScript)', cases, worstError: error, tolerance: SKY_RESOLVE_TOLERANCE, pass: error <= SKY_RESOLVE_TOLERANCE },
    { name: 'skyResolve mip level (GLSL against TypeScript)', cases, worstError: lodError, tolerance: SKY_LOD_TOLERANCE, pass: lodError <= SKY_LOD_TOLERANCE },
  ];
}

/** Tolerance on the radiance of the stars drawn as points, relative to the largest of the cases: Float32 directions and exp. */
export const STAR_POINTS_TOLERANCE = 2e-3;

/**
 * Synthetic stars for the `starPoints` comparison: some at random, some on a face's edge and on
 * a cube corner, where the face rule matters. Deterministic.
 */
export function starPointCases(): { stars: StarAttributes; inputs: Float32Array } {
  let seed = 99;
  const rnd = (): number => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const dirs: number[][] = [];
  for (let i = 0; i < 300; i++) dirs.push([rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
  dirs.push([1, 1, 0.2], [1, 1, 1], [-1, 0.999, -1], [0.3, -1, 1.0001]);
  const n = dirs.length;
  const dir = new Float32Array(3 * n);
  const flux = new Float32Array(3 * n);
  dirs.forEach((d, i) => {
    const m = Math.hypot(d[0]!, d[1]!, d[2]!);
    dir.set([d[0]! / m, d[1]! / m, d[2]! / m], 3 * i);
    flux.set([1e-4 * (0.5 + rnd()), 1e-4 * (0.5 + rnd()), 1e-4 * (0.5 + rnd())], 3 * i);
  });
  const rows: number[] = [];
  for (let i = 0; i < n; i++) {
    for (const sigma of [1e-4, 5e-4, 1.4e-3]) {
      for (let k = 0; k < 3; k++) {
        const x = dir[3 * i]! + sigma * 2 * (rnd() - 0.5);
        const y = dir[3 * i + 1]! + sigma * 2 * (rnd() - 0.5);
        const z = dir[3 * i + 2]! + sigma * 2 * (rnd() - 0.5);
        const m = Math.hypot(x, y, z);
        rows.push(x / m, y / m, z / m, sigma);
      }
    }
  }
  return { stars: { count: n, dir, flux, total: [0, 0, 0] }, inputs: new Float32Array(rows) };
}

async function starPointsSelfTest(gfx: Gfx): Promise<SelfTestResult[]> {
  if (!gfx.hasChunk('skystar')) gfx.registerChunk('skystar', SKY_STAR_CHUNK);
  if (!gfx.hasChunk('skypoints')) gfx.registerChunk('skypoints', SKY_POINTS_CHUNK);
  const { stars, inputs } = starPointCases();
  const table = buildStarPoints([stars]);
  const index = gfx.dataTexture({ width: STAR_POINT_TEXTURE_WIDTH, height: table.indexRows, format: 'rgba32f', data: table.index });
  const entries = gfx.dataTexture({ width: STAR_POINT_TEXTURE_WIDTH, height: table.entryRows, format: 'rgba32f', data: table.entries });
  try {
    const got = await gfx.runSelfTest('starpoints', STAR_POINTS_SELF_TEST, inputs, { uniforms: { u_starIndex: index.texture, u_starEntries: entries.texture } });
    const cases = inputs.length / 4;
    const want: number[] = [];
    let largest = 0;
    for (let c = 0; c < cases; c++) {
      const r = starPoints(table, inputs[4 * c]!, inputs[4 * c + 1]!, inputs[4 * c + 2]!, inputs[4 * c + 3]!);
      want.push(...r);
      largest = Math.max(largest, r[0], r[1], r[2]);
    }
    let worst = 0;
    for (let c = 0; c < cases; c++) {
      for (let k = 0; k < 3; k++) {
        const g = got[4 * c + k]!;
        const w = want[3 * c + k]!;
        // Relative to the case where it is bright, to the largest where it is faint.
        const error = Number.isFinite(g) ? Math.abs(g - w) / Math.max(w, 1e-3 * largest) : Infinity;
        worst = Math.max(worst, error);
      }
    }
    return [{ name: 'starPoints, the stars as points (GLSL against TypeScript)', cases, worstError: worst, tolerance: STAR_POINTS_TOLERANCE, pass: worst <= STAR_POINTS_TOLERANCE }];
  } finally {
    index.dispose();
    entries.dispose();
  }
}
