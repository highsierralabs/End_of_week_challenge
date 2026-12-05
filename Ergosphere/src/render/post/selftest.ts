// The GPU self-test of the `tonemap` chunk (architecture.md section 10): the tone curve, the
// sRGB transfer function and the dither in GLSL against their TypeScript twins in tonemap.ts,
// and the bloom's display ceiling (`bloomLimit`, Rev 9) against its twin in bloom.ts.
//
// The one thing to know before changing anything: the layout of a case (two input texels,
// four output texels) is written twice, here and in POST_SELF_TEST in post.glsl.ts. They move
// together.
import { type SelfTestResult } from '../../contracts/hook';
import { createRng } from '../../contracts/math';
import { type Gfx } from '../../gfx/index';
import { bloomLimit } from './bloom';
import { BLOOM_LIMIT_CHUNK, POST_SELF_TEST, TONEMAP_CHUNK } from './post.glsl';
import { CURVES, ditherAmplitude, ditherTriangle, hash32, linearToSrgb, tonemap, tonemapCurve, type CurveId } from './tonemap';

/** Float32 arithmetic against Float64: a few parts in a million of a value between 0 and 1. */
export const TONE_TOLERANCE = 2e-5;

/** Run the comparison on this GPU. Rejects where 32-bit float targets cannot be drawn into. */
export async function runPostSelfTest(gfx: Gfx, cases = 512, seed = 20261204): Promise<SelfTestResult[]> {
  if (!gfx.hasChunk('tonemap')) gfx.registerChunk('tonemap', TONEMAP_CHUNK);
  if (!gfx.hasChunk('bloomlimit')) gfx.registerChunk('bloomlimit', BLOOM_LIMIT_CHUNK);
  const rng = createRng(seed);
  const inputs = new Float32Array(cases * 8);
  for (let c = 0; c < cases; c++) {
    // Colours from far below black's first code value to far past white, of every saturation,
    // and a share of exact zeros and of single-channel colours.
    const level = 2 ** (rng.next() * 30 - 12);
    const kind = c % 8;
    const r = kind === 0 ? 0 : level * (kind === 1 ? 1 : rng.next());
    const g = kind === 0 || kind === 1 ? 0 : level * rng.next();
    const b = kind === 0 || kind === 1 ? 0 : level * rng.next();
    inputs.set([r, g, b, c % 2 === 0 ? CURVES.neutral : CURVES.filmic], c * 8);
    inputs.set([Math.floor(rng.next() * 4096), Math.floor(rng.next() * 4096), Math.floor(rng.next() * 65536), rng.next() * 255], c * 8 + 4);
  }
  const got = await gfx.runSelfTest('post', POST_SELF_TEST, inputs, { texelsIn: 2, outputs: 4 });

  let worstTone = 0;
  let worstSrgb = 0;
  let worstNoise = 0;
  let worstLimit = 0;
  const near = (value: number, want: number): number => (Number.isFinite(value) ? Math.abs(value - want) : Infinity);
  for (let c = 0; c < cases; c++) {
    const a = inputs.subarray(c * 8, c * 8 + 4);
    const b = inputs.subarray(c * 8 + 4, c * 8 + 8);
    const out = got.subarray(c * 16, c * 16 + 16);
    const curve = a[3]! as CurveId;
    const mapped = tonemap([a[0]!, a[1]!, a[2]!], curve);
    for (let k = 0; k < 3; k++) worstTone = Math.max(worstTone, near(out[k]!, mapped[k]!));
    worstTone = Math.max(worstTone, near(out[3]!, tonemapCurve(Math.max(a[0]!, a[1]!, a[2]!), curve)));
    for (let k = 0; k < 3; k++) worstSrgb = Math.max(worstSrgb, near(out[4 + k]!, linearToSrgb(a[k]!)));
    worstSrgb = Math.max(worstSrgb, near(out[7]!, ditherAmplitude(b[3]!)));
    // Integer arithmetic: the hash and the noise made from it must agree exactly.
    const h = hash32(b[0]!);
    worstNoise = Math.max(worstNoise, near(out[8]!, ditherTriangle(b[0]!, b[1]!, b[2]!, curve)), near(out[9]!, h & 0xffff), near(out[10]!, h >>> 16));
    // The limit, relative to the larger of the colour's peak and 1: Float32 against Float64.
    const limited = bloomLimit([a[0]!, a[1]!, a[2]!], b[3]!);
    const scale = Math.max(1, a[0]!, a[1]!, a[2]!);
    for (let k = 0; k < 3; k++) worstLimit = Math.max(worstLimit, near(out[12 + k]!, limited[k]!) / scale);
  }
  return [
    { name: 'tonemap and tonemapCurve (GLSL against TypeScript)', cases, worstError: worstTone, tolerance: TONE_TOLERANCE, pass: worstTone <= TONE_TOLERANCE },
    { name: 'linearToSrgb and ditherAmplitude (GLSL against TypeScript)', cases, worstError: worstSrgb, tolerance: TONE_TOLERANCE, pass: worstSrgb <= TONE_TOLERANCE },
    { name: 'hash32 and ditherTriangle (GLSL against TypeScript, exact)', cases, worstError: worstNoise, tolerance: 0, pass: worstNoise === 0 },
    { name: 'bloomLimit (GLSL against TypeScript, relative)', cases, worstError: worstLimit, tolerance: TONE_TOLERANCE, pass: worstLimit <= TONE_TOLERANCE },
  ];
}
