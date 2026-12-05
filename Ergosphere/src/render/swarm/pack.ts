// The swarm's uniforms (plan T33): a frame's field (src/swarm/field.ts, Float64) as the Float32
// arrays the step shader reads, and the holes and the camera as the point shader reads them.
//
// The one thing to know before changing anything: every subtraction happens here, in Float64,
// before a number becomes Float32: the difference of a body's two positions, the velocities
// multiplied by the span, the camera relative to the anchor. The shader only adds small numbers
// to them. Allocates nothing per call.
import { type Vec3 } from '../../contracts/math';
import { horizonRadius } from '../../physics/kerr/radii';
import { SWARM_MAX_BODIES, SWARM_MAX_HOLES, type SwarmField } from '../../swarm/integrate';

export interface StepUniforms {
  u_shift: Float32Array;
  u_span: number;
  u_invSpan: number;
  u_maxSub: number;
  u_eta: number;
  u_holeCount: number;
  u_hP0: Float32Array;
  u_hD: Float32Array;
  u_hV0: Float32Array;
  u_hV1: Float32Array;
  u_hMass: Float32Array;
  u_hRot: Float32Array;
  u_bodyCount: number;
  u_bP0: Float32Array;
  u_bD: Float32Array;
  u_bV0: Float32Array;
  u_bV1: Float32Array;
  u_bMass: Float32Array;
}

export function createStepUniforms(): StepUniforms {
  const h = SWARM_MAX_HOLES;
  const b = SWARM_MAX_BODIES;
  return {
    u_shift: new Float32Array(3), u_span: 0, u_invSpan: 0, u_maxSub: 1, u_eta: 0.03,
    u_holeCount: 0, u_hP0: new Float32Array(3 * h), u_hD: new Float32Array(3 * h), u_hV0: new Float32Array(3 * h), u_hV1: new Float32Array(3 * h), u_hMass: new Float32Array(3 * h), u_hRot: new Float32Array(9 * h),
    u_bodyCount: 0, u_bP0: new Float32Array(3 * b), u_bD: new Float32Array(3 * b), u_bV0: new Float32Array(3 * b), u_bV1: new Float32Array(3 * b), u_bMass: new Float32Array(2 * b),
  };
}

/** Fill `u` from a frame's field, the anchor's shift (L), the substep cap and the step factor. */
export function packStep(u: StepUniforms, field: SwarmField, shift: Vec3, maxSub: number, eta: number): StepUniforms {
  const span = field.span;
  u.u_shift[0] = shift[0];
  u.u_shift[1] = shift[1];
  u.u_shift[2] = shift[2];
  u.u_span = span;
  u.u_invSpan = span > 0 ? 1 / span : 0;
  u.u_maxSub = maxSub;
  u.u_eta = eta;
  u.u_hRot.fill(0);
  u.u_hMass.fill(0);
  const nh = Math.min(field.holes.length, SWARM_MAX_HOLES);
  u.u_holeCount = nh;
  for (let k = 0; k < SWARM_MAX_HOLES; k++) {
    const h = k < nh ? field.holes[k]! : null;
    for (let c = 0; c < 3; c++) {
      u.u_hP0[3 * k + c] = h ? h.p0[c]! : 0;
      u.u_hD[3 * k + c] = h ? h.p1[c]! - h.p0[c]! : 0;
      u.u_hV0[3 * k + c] = h ? h.v0[c]! * span : 0;
      u.u_hV1[3 * k + c] = h ? h.v1[c]! * span : 0;
    }
    if (h) {
      u.u_hMass[3 * k] = h.mass;
      u.u_hMass[3 * k + 1] = h.a;
      u.u_hMass[3 * k + 2] = horizonRadius(h);
      // Row-major, as the kit takes matrices: in the shader R * x is the vector in the hole's frame.
      for (let i = 0; i < 9; i++) u.u_hRot[9 * k + i] = h.rot[i]!;
    } else {
      u.u_hRot[9 * k] = 1;
      u.u_hRot[9 * k + 4] = 1;
      u.u_hRot[9 * k + 8] = 1;
    }
  }
  const nb = Math.min(field.bodies.length, SWARM_MAX_BODIES);
  u.u_bodyCount = nb;
  for (let k = 0; k < SWARM_MAX_BODIES; k++) {
    const b = k < nb ? field.bodies[k]! : null;
    for (let c = 0; c < 3; c++) {
      u.u_bP0[3 * k + c] = b ? b.p0[c]! : 0;
      u.u_bD[3 * k + c] = b ? b.p1[c]! - b.p0[c]! : 0;
      u.u_bV0[3 * k + c] = b ? b.v0[c]! * span : 0;
      u.u_bV1[3 * k + c] = b ? b.v1[c]! * span : 0;
    }
    u.u_bMass[2 * k] = b ? b.mass : 0;
    u.u_bMass[2 * k + 1] = b ? b.radius : 0;
  }
  return u;
}

/** The holes as the point shader's lens needs them: position at the frame's end and mass, L. */
export function packLensHoles(field: SwarmField, out: Float32Array): number {
  out.fill(0);
  const n = Math.min(field.holes.length, 4);
  for (let k = 0; k < n; k++) {
    const h = field.holes[k]!;
    out[4 * k] = h.p1[0];
    out[4 * k + 1] = h.p1[1];
    out[4 * k + 2] = h.p1[2];
    out[4 * k + 3] = h.mass;
  }
  return n;
}
