// The GPU self-test of the `kerr` and `lensmap` chunks (architecture.md section 10): a fixed
// table of cases, what the Float64 reference gives for each, the run through the graphics kit's
// harness, and the comparison. The smoke test (plan T17) calls `runKerrSelfTest(gfx)`.
//
// The one thing to know before changing anything: the inputs, and the holes of the superposed
// part, are rounded to Float32 *before* the reference is evaluated, so both sides start from
// the very same numbers and any difference is the shader's arithmetic alone. The layout (which
// output holds what) is written three times: in `kerrSelfTestInputs`, in `kerrSelfTestExpected`
// and in the shader's `main` (kerr.glsl.ts). Change all three together. This file may not
// import the graphics kit (physics is a pure layer), so the kit is described by the small
// `SelfTestRunner` interface, which the kit's `Gfx` satisfies.
import { createRng, type Mat3, type Vec3, type Vec4 } from '../../contracts/math';
import { type HoleParams } from '../../contracts/physics';
import { KERR_R_FLOOR, createKerrField, kerrField, ksRadius, type HoleFrame, type KerrHole } from './field';
import { carterConstant, geodesicAccel, geodesicRhs, geodesicRhsInto, hamiltonianFrames, properTimeRate, radialPotential } from './geodesic';
import { KERR_CHUNK, KERR_SELF_TEST, KERR_SELF_TEST_INPUT_WIDTH, KERR_SELF_TEST_OUTPUT_WIDTH, KERR_SELF_TEST_PARTS, LENSMAP_CHUNK } from './kerr.glsl';
import { lensmapApparent, lensmapEmissionAngle, lensmapImpact, lensmapValid } from './lensmap';
import { circularOmega, ergosphereRadius, horizonRadius, iscoRadius, photonOrbitRadius, weakDeflection } from './radii';
import { kerrUniformValues, packKerrUniforms, type KerrUniformData } from './uniforms';

/** Rows of the self-test: one case each. */
export const KERR_SELF_TEST_CASES = 64;

/**
 * The input texture: `KERR_SELF_TEST_CASES` rows of `KERR_SELF_TEST_INPUT_WIDTH` RGBA texels.
 * Per row: (x, y, z, mass), (p_t, p_x, p_y, p_z), (v_x, v_y, v_z, a), (cam_x, cam_y, cam_z, psi).
 * The cases cover spins from 0 to 0.998 of both signs, three masses, points from inside the
 * horizon to sixty radii out, on the axis and in the equatorial plane.
 */
export function kerrSelfTestInputs(): Float32Array {
  const rng = createRng(0x4b455252);
  const out = new Float32Array(KERR_SELF_TEST_CASES * KERR_SELF_TEST_INPUT_WIDTH * 4);
  const spins = [0, 0.5, 0.9, 0.998, -0.7];
  const masses = [1, 0.25, 7];
  for (let n = 0; n < KERR_SELF_TEST_CASES; n++) {
    const mass = masses[n % masses.length]!;
    const chi = spins[n % spins.length]!;
    const rPlus = 1 + Math.sqrt(1 - chi * chi);
    // In units of the mass: a quarter of the cases inside the horizon, the rest out to 60.
    const r = n % 4 === 3 ? rPlus * (0.45 + 0.5 * rng.next()) : rPlus * 1.05 + 58 * rng.next() ** 2;
    let ct = 2 * rng.next() - 1;
    if (n % 8 === 5) ct = 1;
    if (n % 8 === 6) ct = 0;
    const st = Math.sqrt(Math.max(0, 1 - ct * ct));
    const ph = 2 * Math.PI * rng.next();
    const pd = 2 * Math.PI * rng.next();
    const pc = 2 * rng.next() - 1;
    const ps = Math.sqrt(1 - pc * pc);
    const pm = 0.6 + 0.8 * rng.next();
    const vm = 0.6 * rng.next();
    const vd = 2 * Math.PI * rng.next();
    const vc = 2 * rng.next() - 1;
    const vs = Math.sqrt(1 - vc * vc);
    const cr = mass * (4 + 400 * rng.next() ** 3);
    const cd = 2 * Math.PI * rng.next();
    const cc = 2 * rng.next() - 1;
    const cs = Math.sqrt(1 - cc * cc);
    const row = [
      mass * r * st * Math.cos(ph), mass * r * st * Math.sin(ph), mass * r * ct, mass,
      -1, pm * ps * Math.cos(pd), pm * ps * Math.sin(pd), pm * pc,
      vm * vs * Math.cos(vd), vm * vs * Math.sin(vd), vm * vc, chi * mass,
      cr * cs * Math.cos(cd), cr * cs * Math.sin(cd), cr * cc, Math.PI * rng.next(),
    ];
    out.set(row, n * KERR_SELF_TEST_INPUT_WIDTH * 4);
  }
  return out;
}

/**
 * The holes of the superposed part of the test, already packed as the chunk's uniforms: three
 * of them, with different masses and spin axes, in render units about the origin.
 */
export function kerrSelfTestHoles(): KerrUniformData {
  const holes: HoleParams[] = [
    { mass: 1, chi: [0, 0, 0.7], pos: [-9, 2, 1], vel: [0, 0, 0] },
    { mass: 0.5, chi: [0.3, -0.5, 0.2], pos: [11, -3, 0], vel: [0, 0, 0] },
    { mass: 2, chi: [0, 0.9, 0], pos: [0, 25, -6], vel: [0, 0, 0] },
  ];
  return packKerrUniforms(holes, { origin: [0, 0, 0], unit: 1, holeId: null });
}

/** The frames of the packed holes, read back from the Float32 arrays the shader gets. */
function framesOf(u: KerrUniformData): HoleFrame[] {
  const frames: HoleFrame[] = [];
  for (let k = 0; k < u.count; k++) {
    const r = u.rot;
    const rot: Mat3 = [r[9 * k]!, r[9 * k + 1]!, r[9 * k + 2]!, r[9 * k + 3]!, r[9 * k + 4]!, r[9 * k + 5]!, r[9 * k + 6]!, r[9 * k + 7]!, r[9 * k + 8]!];
    frames.push({ hole: { mass: u.massSpin[2 * k]!, a: u.massSpin[2 * k + 1]! }, pos: [u.pos[3 * k]!, u.pos[3 * k + 1]!, u.pos[3 * k + 2]!], vel: [0, 0, 0], rot });
  }
  return frames;
}

/**
 * What the shader must write: per case `KERR_SELF_TEST_OUTPUT_WIDTH` RGBA values, from the
 * Float64 reference. Part 0 writes outputs 0 to 3, part 1 outputs 4 to 7, part 2 outputs 8 to 11:
 *   0  dt, dx, dy, dz per unit affine parameter (geodesicRhs)
 *   1  dp_x, dp_y, dp_z (geodesicRhs), H (kerrField)
 *   2  geodesicAccel (3), properTimeRate
 *   3  ksRadius, horizonRadius, ergosphereRadius at the point's polar angle, weakDeflection(|cam|)
 *   4  photonOrbitRadius (+1, -1), iscoRadius (+1, -1)
 *   5  circularOmega(|cam|) (+1, -1), lensmapEmissionAngle and lensmapImpact at (|cam|, psi)
 *   6  lensmapApparent(point, cam) (3), lensmapValid(|point|) as 1 or 0
 *   7  photonMomentum with the identity as the frame: (1, -direction of v)
 *   8  dt, dx, dy, dz for the three superposed holes of `kerrSelfTestHoles` (geodesicRhsHoles)
 *   9  dp_x, dp_y, dp_z for them, and hamiltonianHoles
 *  10  carterConstant of the case's hole for mu2 = 0.5 and 0, L_z, E (Rev 2)
 *  11  radialPotential at the point's radius with those constants, mu2 = 0.5 and 0; 0, 0 (Rev 2)
 */
export function kerrSelfTestExpected(inputs: Float32Array = kerrSelfTestInputs()): Float64Array {
  const cases = Math.floor(inputs.length / (KERR_SELF_TEST_INPUT_WIDTH * 4));
  const out = new Float64Array(cases * KERR_SELF_TEST_OUTPUT_WIDTH * 4);
  const F = createKerrField();
  const frames = framesOf(kerrSelfTestHoles());
  const state = new Float64Array(7);
  const rhsAll = new Float64Array(7);
  for (let n = 0; n < cases; n++) {
    const i = n * KERR_SELF_TEST_INPUT_WIDTH * 4;
    const x: Vec3 = [inputs[i]!, inputs[i + 1]!, inputs[i + 2]!];
    const hole: KerrHole = { mass: inputs[i + 3]!, a: inputs[i + 11]! };
    const p: Vec4 = [inputs[i + 4]!, inputs[i + 5]!, inputs[i + 6]!, inputs[i + 7]!];
    const v: Vec3 = [inputs[i + 8]!, inputs[i + 9]!, inputs[i + 10]!];
    const cam: Vec3 = [inputs[i + 12]!, inputs[i + 13]!, inputs[i + 14]!];
    const psi = inputs[i + 15]!;
    const R = Math.hypot(cam[0], cam[1], cam[2]);
    const rhs = geodesicRhs(x, p, hole);
    const acc = geodesicAccel(x, v, hole);
    const r = ksRadius(x, hole.a);
    const seen = lensmapApparent(x, cam, hole.mass);
    const vn = Math.hypot(v[0], v[1], v[2]);
    const d: Vec3 = vn > 0 ? [v[0] / vn, v[1] / vn, v[2] / vn] : [0, 0, 1];
    const row: number[] = [
      rhs.dx[0], rhs.dx[1], rhs.dx[2], rhs.dx[3],
      rhs.dp[0], rhs.dp[1], rhs.dp[2], kerrField(F, x[0], x[1], x[2], hole.mass, hole.a).H,
      acc[0], acc[1], acc[2], properTimeRate(x, v, hole),
      r, horizonRadius(hole), ergosphereRadius(hole, x[2] / Math.max(r, 1e-30)), weakDeflection(R, hole.mass),
      photonOrbitRadius(hole, 1), photonOrbitRadius(hole, -1), iscoRadius(hole, 1), iscoRadius(hole, -1),
      circularOmega(R, hole, 1), circularOmega(R, hole, -1), lensmapEmissionAngle(R, psi, hole.mass), lensmapImpact(R, psi, hole.mass),
      seen[0], seen[1], seen[2], lensmapValid(Math.hypot(x[0], x[1], x[2]), hole.mass) ? 1 : 0,
      1, -d[0], -d[1], -d[2],
      0, 0, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 0,
      0, 0, 0, 0,
    ];
    state.set([0, x[0], x[1], x[2], p[1], p[2], p[3]]);
    geodesicRhsInto(rhsAll, state, p[0], frames);
    for (let j = 0; j < 7; j++) row[32 + j] = rhsAll[j]!;
    row[39] = hamiltonianFrames(x, p, frames);
    const lz = x[0] * p[2] - x[1] * p[1];
    const qBody = carterConstant(x, p, 0.5, hole);
    const qLight = carterConstant(x, p, 0, hole);
    const rr = Math.max(r, KERR_R_FLOOR * hole.mass);
    row.splice(40, 8, qBody, qLight, lz, -p[0], radialPotential(rr, -p[0], lz, qBody, 0.5, hole), radialPotential(rr, -p[0], lz, qLight, 0, hole), 0, 0);
    out.set(row, n * KERR_SELF_TEST_OUTPUT_WIDTH * 4);
  }
  return out;
}

/**
 * The largest scaled error `checkKerrSelfTest` accepts by default. Measured on the development
 * GPU (plans/T02-kerr.md, Progress): 3.3e-4 at worst, from the GPU's own arc sine in
 * `lensmapEmissionAngle`; the Kerr functions agree to about 1e-5 or better. A phone GPU may be
 * a little worse, hence the margin.
 */
export const KERR_SELF_TEST_TOLERANCE = 2e-3;

export interface KerrSelfTestReport {
  readonly pass: boolean;
  /** Values compared. */
  readonly count: number;
  /** Values outside the tolerance. */
  readonly failures: number;
  /** The largest scaled error and where it was: case row, output texel, component. */
  readonly worst: { readonly error: number; readonly row: number; readonly texel: number; readonly component: number; readonly got: number; readonly want: number };
}

/**
 * Compare the shader's output (all parts, merged per case by `mergeKerrSelfTestParts`) with the
 * reference. The error of a value is its difference from the reference over the size of the
 * largest value in the same output, so a component that happens to be near zero is judged
 * against its neighbours and not against itself. A NaN or an infinity anywhere fails.
 */
export function checkKerrSelfTest(output: ArrayLike<number>, tolerance = KERR_SELF_TEST_TOLERANCE, inputs: Float32Array = kerrSelfTestInputs()): KerrSelfTestReport {
  const want = kerrSelfTestExpected(inputs);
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
      if (!(error <= worst.error)) worst = { error, row: Math.floor(t / KERR_SELF_TEST_OUTPUT_WIDTH), texel: t % KERR_SELF_TEST_OUTPUT_WIDTH, component: c, got, want: want[4 * t + c]! };
    }
  }
  return { pass: failures === 0 && output.length >= want.length, count: want.length, failures, worst };
}

/** The outputs of the self-test's parts, each in case order, joined into one row of outputs per case. */
export function mergeKerrSelfTestParts(parts: readonly ArrayLike<number>[], cases = KERR_SELF_TEST_CASES): Float32Array {
  const out = new Float32Array(cases * KERR_SELF_TEST_OUTPUT_WIDTH * 4);
  let offset = 0;
  for (let k = 0; k < KERR_SELF_TEST_PARTS.length; k++) {
    const width = KERR_SELF_TEST_PARTS[k]! * 4;
    const part = parts[k];
    for (let n = 0; n < cases; n++) for (let j = 0; j < width; j++) out[n * KERR_SELF_TEST_OUTPUT_WIDTH * 4 + offset + j] = part === undefined ? Number.NaN : Number(part[n * width + j]);
    offset += width;
  }
  return out;
}

/** What this file needs of the graphics kit: the two methods of plan T01's `Gfx` it calls. */
export interface SelfTestRunner {
  registerChunk(name: string, source: string): void;
  runSelfTest(
    name: string,
    fragmentSource: string,
    inputs: Float32Array,
    options?: { readonly texelsIn?: number; readonly outputs?: number; readonly defines?: Readonly<Record<string, number>>; readonly uniforms?: Readonly<Record<string, number | Float32Array>> },
  ): Promise<Float32Array>;
}

/**
 * Run the self-test on the GPU through the kit and compare it with the reference. Registers the
 * `kerr` and `lensmap` chunks (registering the same text twice is allowed by the kit).
 */
export async function runKerrSelfTest(gfx: SelfTestRunner, tolerance = KERR_SELF_TEST_TOLERANCE): Promise<KerrSelfTestReport> {
  gfx.registerChunk('kerr', KERR_CHUNK);
  gfx.registerChunk('lensmap', LENSMAP_CHUNK);
  const inputs = kerrSelfTestInputs();
  const uniforms = kerrUniformValues(kerrSelfTestHoles());
  const parts: Float32Array[] = [];
  for (let k = 0; k < KERR_SELF_TEST_PARTS.length; k++) {
    parts.push(
      await gfx.runSelfTest(`kerr part ${k}`, KERR_SELF_TEST, inputs, {
        texelsIn: KERR_SELF_TEST_INPUT_WIDTH,
        outputs: KERR_SELF_TEST_PARTS[k]!,
        defines: { KERR_SELF_TEST_PART: k },
        uniforms: k === 2 ? uniforms : undefined,
      }),
    );
  }
  return checkKerrSelfTest(mergeKerrSelfTestParts(parts), tolerance, inputs);
}
