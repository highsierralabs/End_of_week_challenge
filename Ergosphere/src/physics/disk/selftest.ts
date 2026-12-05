// The cases of the disk and blackbody shader self-test and the comparison of what the GPU
// returns with the Float64 reference (architecture.md section 10). Pure: it builds numbers
// and judges numbers. The smoke test (plan T17) owns the GPU side:
//
//   const t = diskSelfTest();
//   gfx.registerChunk('disk', DISK_CHUNK); gfx.registerChunk('blackbody', BLACKBODY_CHUNK);
//   const table = gfx.dataTexture({ width: t.table.width, height: 1, format: 'rgba32f', data: t.table.data });
//   const got = await gfx.runSelfTest('disk', DISK_SELF_TEST, t.inputs,
//     { texelsIn: t.texelsIn, outputs: t.outputs, uniforms: { u_blackbodyTable: table.texture } });
//   const verdict = t.compare(got);          // verdict.ok, verdict.worst, verdict.failures
//
// The one thing to know before changing anything: the layout of a case (nine input texels,
// four output texels) is written three times, here in `inputs`, here in `expected`, and in
// DISK_SELF_TEST in disk.glsl.ts. They move together.
import { createRng } from '../../contracts/math';
import { BLACKBODY_TABLE, blackbodyLookup, blackbodyRadiance } from './blackbody';
import { DISK_MODULATION_AMOUNT, DISK_PATTERN_PHASE_FLOATS, diskModulation, diskModulationPhase } from './modulation';
import { diskTemperatureShown, pageThorneFluxNorm } from './params';
import { fluxPeak, pageThorneRoots } from './flux';
import { orbitIscoRadius } from './orbit';
import { diskFourVelocity, diskRedshift, diskUt } from './redshift';

export const DISK_SELF_TEST_TEXELS_IN = 9;
export const DISK_SELF_TEST_OUTPUTS = 4;

export interface SelfTestVerdict {
  readonly ok: boolean;
  /** The largest error found, as a multiple of its tolerance (below 1 is a pass). */
  readonly worst: number;
  /** One line per value out of tolerance, at most twenty. */
  readonly failures: readonly string[];
}

export interface DiskSelfTest {
  readonly texelsIn: number;
  readonly outputs: number;
  readonly cases: number;
  /** `4 * texelsIn` floats per case. */
  readonly inputs: Float32Array;
  /** `4 * outputs` numbers per case: what the Float64 twins give for the Float32 inputs. */
  readonly expected: Float64Array;
  /** The blackbody table to upload as the uniform `u_blackbodyTable` (RGBA32F, one texel high). */
  readonly table: { readonly width: number; readonly data: Float32Array };
  compare(result: ArrayLike<number>): SelfTestVerdict;
}

const NAMES = [
  'pageThorneFluxNorm', 'diskRedshift', 'diskModulation', 'diskTemperatureShown',
  'blackbodyLookup.r', 'blackbodyLookup.g', 'blackbodyLookup.b', 'blackbodyLookup.logY',
  'diskFourVelocity.t', 'diskFourVelocity.x', 'diskFourVelocity.y', 'diskFourVelocity.z',
  'blackbodyRadiance.r', 'blackbodyRadiance.g', 'blackbodyRadiance.b', 'diskUt',
] as const;

// Allowed difference per output, absolute plus relative. Float32 carries about seven digits;
// the flux bracket cancels to a few digits just outside the inner edge (an absolute error near
// 1e-6 of a quantity that is itself below 1e-3 there), and the pattern (Rev 2) sums waves whose
// phases reach thousands of radians, where a Float32 keeps about 1e-3 rad. Run on 2026-12-04
// through the kit's harness on ANGLE over Direct3D 11 and on SwiftShader: all 256 cases passed,
// the worst output at 0.10 and 0.12 of its allowance (relative differences up to 4e-4 in the
// flux, 1e-4 in the temperature, 5e-5 in the radiance).
const ABS = [2e-4, 2e-5, 1e-2, 0, 2e-5, 2e-5, 2e-5, 2e-4, 2e-5, 2e-5, 2e-5, 1e-9, 0, 0, 0, 2e-5];
const REL = [2e-3, 2e-4, 5e-3, 2e-3, 2e-5, 2e-5, 2e-5, 2e-5, 2e-4, 2e-4, 2e-4, 0, 5e-4, 5e-4, 5e-4, 2e-4];
// The outputs that depend on the orbit of the gas. Inside the inner edge there is no disk, and
// near the photon orbit u^t is a ratio of numbers that cancel, where Float32 keeps few digits:
// for the cases placed there these outputs are only required to be finite.
const ORBIT_OUTPUTS = new Set([1, 8, 9, 10, 15]);

/**
 * The self-test: `cases` random but repeatable cases (seeded) across spin 0 to 0.998, radii
 * from inside the inner edge to 200 M, both senses of the photon's angular momentum, temperatures from
 * 300 K to 1e9 K.
 */
export function diskSelfTest(cases = 256, seed = 20261204): DiskSelfTest {
  const rng = createRng(seed);
  const texelsIn = DISK_SELF_TEST_TEXELS_IN;
  const outputs = DISK_SELF_TEST_OUTPUTS;
  const inputs = new Float32Array(cases * texelsIn * 4);
  const expected = new Float64Array(cases * outputs * 4);
  const insideEdge = new Uint8Array(cases);
  for (let c = 0; c < cases; c++) {
    // The first cases pin the corners; the rest are drawn at random.
    const spin = c === 0 ? 0 : c === 1 ? 0.998 : rng.next() * 0.998;
    const k = pageThorneRoots(spin);
    const inner = orbitIscoRadius(spin);
    // Every eighth case is inside the inner edge, where the flux must be exactly zero.
    const r = c < 2 ? fluxPeak(spin).radius : c % 8 === 7 ? inner * (0.5 + 0.5 * rng.next()) : inner * Math.exp(rng.next() * Math.log(200 / inner));
    const b = (rng.next() * 2 - 1) * 12;
    const amount = c % 4 === 0 ? 0 : DISK_MODULATION_AMOUNT;
    const angle = rng.next() * 2 * Math.PI;
    const kelvin = 300 * Math.exp(rng.next() * Math.log(1e9 / 300));
    const phase = diskModulationPhase(rng.next() * 2e5);
    // A pixel's footprint on the disk: a direction in the plane and its two sizes (every fourth case none).
    const turn = rng.next() * 2 * Math.PI;
    const pixel = c % 4 === 1 ? 0 : 0.002 * Math.exp(rng.next() * Math.log(500));
    const view = [Math.cos(turn), Math.sin(turn), pixel, pixel * (1 + 10 * rng.next())];
    const at = c * texelsIn * 4;
    inputs.set([r, spin, b, amount], at);
    inputs.set([k.x0, k.x1, k.x2, k.x3], at + 4);
    inputs.set([k.c1, k.c2, k.c3, 1 / fluxPeak(spin).shape], at + 8);
    // A point of the disk plane at Kerr-Schild radius r: its distance from the axis is sqrt(r^2 + a^2).
    const rho = Math.sqrt(r * r + spin * spin);
    inputs.set([rho * Math.cos(angle), rho * Math.sin(angle), kelvin, Math.log(kelvin) * 2 - 10], at + 12);
    inputs.set(phase, at + 16);
    inputs.set(view, at + 32);

    // The reference is evaluated on the inputs as the GPU receives them: rounded to Float32.
    const f = (i: number): number => inputs[at + i]!;
    const roots = [f(4), f(5), f(6), f(7)] as const;
    const coef = [f(8), f(9), f(10), f(11)] as const;
    const flux = pageThorneFluxNorm(f(0), f(1), roots, coef);
    insideEdge[c] = f(0) < inner ? 1 : 0;
    const phaseIn = Array.from({ length: DISK_PATTERN_PHASE_FLOATS }, (_, i) => f(16 + i));
    const pattern = diskModulation(f(12), f(13), f(0), f(1), phaseIn, f(3), [f(32), f(33), f(34), f(35)]);
    const colour = blackbodyLookup(f(14), BLACKBODY_TABLE.data);
    const u = diskFourVelocity([f(12), f(13), 0], f(1));
    const radiance = blackbodyRadiance(f(14), f(15), BLACKBODY_TABLE.data);
    expected.set(
      [flux, diskRedshift(f(0), f(1), f(2)), pattern, diskTemperatureShown(flux, f(14)), ...colour, ...u, ...radiance, diskUt(f(0), f(1))],
      c * outputs * 4,
    );
  }

  const compare = (result: ArrayLike<number>): SelfTestVerdict => {
    const failures: string[] = [];
    let worst = 0;
    if (result.length !== expected.length) return { ok: false, worst: Infinity, failures: [`expected ${expected.length} floats, got ${result.length}`] };
    for (let i = 0; i < expected.length; i++) {
      const want = expected[i]!;
      const got = result[i]!;
      const k = i % 16;
      const allowed = ABS[k]! + REL[k]! * Math.abs(want);
      const finiteOnly = ORBIT_OUTPUTS.has(k) && insideEdge[Math.floor(i / 16)] === 1;
      const error = !Number.isFinite(got) ? Infinity : finiteOnly ? 0 : Math.abs(got - want) / allowed;
      if (error > worst) worst = error;
      if (error > 1 && failures.length < 20) failures.push(`case ${Math.floor(i / 16)} ${NAMES[k]!}: GPU ${String(got)}, reference ${String(want)}`);
    }
    return { ok: failures.length === 0, worst, failures };
  };

  return { texelsIn, outputs, cases, inputs, expected, table: { width: BLACKBODY_TABLE.size, data: BLACKBODY_TABLE.data }, compare };
}
