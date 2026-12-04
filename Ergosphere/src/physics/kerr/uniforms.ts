// Packing for the `kerr` chunk's uniforms: the scene's holes and an observer's frame as the
// Float32 arrays a shader takes, in render units relative to the frame's origin.
//
// The one thing to know before changing anything: this is where Float64 scene coordinates become
// Float32, so the frame's origin is subtracted here, in Float64, with `toRender`, and nothing
// absolute is ever written to an array (architecture.md section 4). Matrices are written
// ROW-MAJOR, as `Mat3` in the contracts is and as the graphics kit's uniform setters take them
// (the kit asks GL to transpose). Code that sets uniforms with raw GL must pass transpose = true.
import { type Vec4 } from '../../contracts/math';
import { MAX_HOLES, type HoleParams } from '../../contracts/physics';
import { toRender, type RenderFrame } from '../../contracts/render';
import { holeFrame } from './field';
import { KERR_UNIFORMS } from './kerr.glsl';

/** The values of the uniforms named in `KERR_UNIFORMS` (kerr.glsl.ts), sized for MAX_HOLES. */
export interface KerrUniformData {
  /** uKerrHoleCount. */
  count: number;
  /** uKerrHolePos: 3 floats per hole. */
  readonly pos: Float32Array;
  /** uKerrHoleMassSpin: mass and spin length per hole, render units. */
  readonly massSpin: Float32Array;
  /** uKerrHoleRot: 9 floats per hole, row-major. */
  readonly rot: Float32Array;
}

export function createKerrUniformData(): KerrUniformData {
  return { count: 0, pos: new Float32Array(3 * MAX_HOLES), massSpin: new Float32Array(2 * MAX_HOLES), rot: new Float32Array(9 * MAX_HOLES) };
}

/**
 * Fill `out` from the scene's holes for this frame of reference. Only the first MAX_HOLES holes
 * fit; unused entries are flat space (zero mass, identity rotation). The holes' velocities are
 * not used: the picture's metric is frozen at the current time (architecture.md section 5.4).
 */
export function packKerrUniforms(holes: readonly HoleParams[], frame: RenderFrame, out: KerrUniformData = createKerrUniformData()): KerrUniformData {
  const n = Math.min(holes.length, MAX_HOLES);
  const unit = frame.unit > 0 ? frame.unit : 1;
  out.count = n;
  out.pos.fill(0);
  out.massSpin.fill(0);
  out.rot.fill(0);
  for (let k = 0; k < MAX_HOLES; k++) {
    if (k >= n) {
      out.rot[9 * k] = 1;
      out.rot[9 * k + 4] = 1;
      out.rot[9 * k + 8] = 1;
      continue;
    }
    const f = holeFrame(holes[k]!);
    const p = toRender({ origin: frame.origin, unit, holeId: frame.holeId }, f.pos);
    out.pos[3 * k] = p[0];
    out.pos[3 * k + 1] = p[1];
    out.pos[3 * k + 2] = p[2];
    out.massSpin[2 * k] = f.hole.mass / unit;
    out.massSpin[2 * k + 1] = f.hole.a / unit;
    // Rows are the spin frame's axes, so the matrix times a scene vector is that vector in the hole's frame.
    for (let i = 0; i < 9; i++) out.rot[9 * k + i] = f.rot[i]!;
  }
  return out;
}

/** The packed holes as a record from uniform name to value, ready for the kit's `pass` or `uniforms`. */
export function kerrUniformValues(data: KerrUniformData): Record<string, number | Float32Array> {
  return { [KERR_UNIFORMS.count]: data.count, [KERR_UNIFORMS.pos]: data.pos, [KERR_UNIFORMS.massSpin]: data.massSpin, [KERR_UNIFORMS.rot]: data.rot };
}

/**
 * An observer's covector legs as the mat4 the chunk's `photonMomentum` takes. In the shader
 * column a of that matrix is leg a (time leg, right, up, forward), each (t, x, y, z); written
 * row-major, as the kit takes matrices, element (row i, column a) is component i of leg a. The
 * legs are dimensionless, so no unit conversion applies.
 */
export function packTetradLower(lower: readonly [Vec4, Vec4, Vec4, Vec4], out: Float32Array = new Float32Array(16)): Float32Array {
  for (let a = 0; a < 4; a++) for (let i = 0; i < 4; i++) out[4 * i + a] = lower[a]![i]!;
  return out;
}
