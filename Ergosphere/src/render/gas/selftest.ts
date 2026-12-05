// The GPU self-test of the gas chunk's gasVolumeWeight against its TypeScript twin in volume.ts
// (plan T23 Rev 6, architecture.md section 10): the share of a particle's light that the lens
// pass's volume draws must be the same number in the splat shader, the deposit shader and the tests.
//
// The one thing to know before changing anything: the layout of a case (two input texels, one
// output) is written twice, here and in GAS_VOLUME_SELF_TEST in gas.glsl.ts. They move together.
// The app shell runs the build's self-tests (src/app/boot.ts, plan T14); this one is not wired in
// there yet, and the dev runs so far called it directly.
import { type SelfTestResult } from '../../contracts/hook';
import { createRng } from '../../contracts/math';
import { type Gfx } from '../../gfx/index';
import { GAS_CHUNK, GAS_VOLUME_SELF_TEST } from './gas.glsl';
import { gasVolumeWeight } from './volume';

/** A weight between 0 and 1 from a few smoothsteps in Float32: a few parts in a million. */
export const GAS_VOLUME_TOLERANCE = 1e-5;

export async function runGasSelfTest(gfx: Gfx, cases = 512, seed = 20261205): Promise<SelfTestResult[]> {
  if (!gfx.hasChunk('gas')) gfx.registerChunk('gas', GAS_CHUNK);
  const rng = createRng(seed);
  const inputs = new Float32Array(cases * 8);
  for (let c = 0; c < cases; c++) {
    const half = 20 + 100 * rng.next();
    const cell = (2 * half) / 64;
    // Positions over the whole grid and past its edge, smoothing lengths from a tenth of a cell to three.
    const r = half * 1.1 * rng.next();
    const u = 2 * rng.next() - 1;
    const phi = 2 * Math.PI * rng.next();
    const s = Math.sqrt(1 - u * u);
    const h = cell * (0.1 + 2.9 * rng.next());
    const stretch = c % 5 === 0 ? 1 : rng.next();
    inputs.set([r * s * Math.cos(phi), r * s * Math.sin(phi), r * u, h, stretch, half, cell, c % 17 === 0 ? 0 : 1], c * 8);
  }
  const got = await gfx.runSelfTest('gas', GAS_VOLUME_SELF_TEST, inputs, { texelsIn: 2, outputs: 1 });
  let worst = 0;
  for (let c = 0; c < cases; c++) {
    const a = inputs.subarray(c * 8, c * 8 + 8);
    const want = gasVolumeWeight([a[0]!, a[1]!, a[2]!], a[3]!, a[4]!, a[5]!, a[6]!, a[7]! > 0.5);
    const value = got[c * 4]!;
    worst = Math.max(worst, Number.isFinite(value) ? Math.abs(value - want) : Infinity);
  }
  return [{ name: 'gasVolumeWeight (GLSL against TypeScript)', cases, worstError: worst, tolerance: GAS_VOLUME_TOLERANCE, pass: worst <= GAS_VOLUME_TOLERANCE }];
}
