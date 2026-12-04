// The GLSL port of the fluid's kernel functions: the chunk `sphkernel` (name fixed in
// src/contracts/render.ts) and the fragment shader of its GPU self-test. A shader pulls the
// chunk in with `#include <sphkernel>`; the graphics kit (plan T01) expands it.
//
// The one thing to know before changing anything: every function here is the port of the
// TypeScript function of the same name in sph.ts, branch for branch and coefficient for
// coefficient, and selftest.ts compares the two on the GPU. Change both or neither. The
// arguments are a distance r and a smoothing length h in the fluid's units; a shader that calls
// these inside an all-pairs loop meets r = 0 (a particle and itself) and dead texels with
// h = 0, so every division is guarded and nothing here can return NaN or infinity for finite
// arguments. The Newtonian branches use max(r, tiny), which is why a caller must still skip
// the self pair when it forms the direction r_ab / r.

/** The reciprocal of pi as a GLSL literal, to more digits than a float holds. */
const INV_PI = '0.3183098861837907';

export const SPH_KERNEL_CHUNK = `
// ---- chunk sphkernel: the cubic-spline kernel and its softened gravity (plan T21) ----
// W, its derivatives, and the force and potential kernels that go with it by Poisson's
// equation. Price 2012 (arXiv:1012.1885) eq. 6; Price and Monaghan 2007
// (arXiv:astro-ph/0610872) eqs. A1 to A3. See sph.ts for the formulas.
const float SPH_INV_PI = ${INV_PI};
const float SPH_TINY = 1.0e-30;

// W(r, h): zero beyond 2h, integral over space 1.
float sphKernel(float r, float h) {
  if (!(h > 0.0)) return 0.0;
  float q = abs(r) / h;
  if (!(q < 2.0)) return 0.0;
  float a = 2.0 - q;
  float b = 1.0 - q;
  float w = q < 1.0 ? 0.25 * a * a * a - b * b * b : 0.25 * a * a * a;
  return SPH_INV_PI * w / (h * h * h);
}

// dW/dr: the gradient with respect to particle a is this times the unit vector from b to a.
float sphKernelDeriv(float r, float h) {
  if (!(h > 0.0)) return 0.0;
  float q = abs(r) / h;
  if (!(q < 2.0)) return 0.0;
  float a = 2.0 - q;
  float dw = q < 1.0 ? q * (2.25 * q - 3.0) : -0.75 * a * a;
  return SPH_INV_PI * dw / (h * h * h * h);
}

// dW/dh at fixed r, for the grad-h factor Omega.
float sphKernelDh(float r, float h) {
  if (!(h > 0.0)) return 0.0;
  float q = abs(r) / h;
  if (!(q < 2.0)) return 0.0;
  float a = 2.0 - q;
  float d = q < 1.0 ? -3.0 + q * q * (7.5 - 4.5 * q) : -1.5 * a * a * (1.0 - q);
  return SPH_INV_PI * d / (h * h * h * h);
}

// phi'(r, h): the pull of a kernel-shaped unit mass at distance r. 1 / r^2 beyond 2h.
float sphGravForce(float r, float h) {
  float d = abs(r);
  if (!(h > 0.0)) return d > 0.0 ? 1.0 / max(d * d, SPH_TINY) : 0.0;
  float q = d / h;
  if (q >= 2.0) return 1.0 / max(d * d, SPH_TINY);
  float q2 = q * q;
  float f = q < 1.0
    ? q * (4.0 / 3.0 + q2 * (-1.2 + 0.5 * q))
    : q * (8.0 / 3.0 + q * (-3.0 + q * (1.2 - q / 6.0))) - 1.0 / (15.0 * q2);
  return f / (h * h);
}

// phi(r, h): the potential of a kernel-shaped unit mass. -1 / r beyond 2h, -7 / (5h) at r = 0.
float sphGravPotential(float r, float h) {
  float d = abs(r);
  if (!(h > 0.0)) return d > 0.0 ? -1.0 / max(d, SPH_TINY) : 0.0;
  float q = d / h;
  if (q >= 2.0) return -1.0 / max(d, SPH_TINY);
  float q2 = q * q;
  float p = q < 1.0
    ? q2 * (2.0 / 3.0 + q2 * (-0.3 + 0.1 * q)) - 1.4
    : q2 * (4.0 / 3.0 + q * (-1.0 + q * (0.3 - q / 30.0))) - 1.6 + 1.0 / (15.0 * q);
  return p / h;
}

// d phi / dh at fixed r, for the softening factor zeta. Zero beyond 2h.
float sphGravDh(float r, float h) {
  if (!(h > 0.0)) return 0.0;
  float q = abs(r) / h;
  if (q >= 2.0) return 0.0;
  float q2 = q * q;
  float p = q < 1.0
    ? q2 * (-2.0 + q2 * (1.5 - 0.6 * q)) + 1.4
    : q2 * (-4.0 + q * (4.0 + q * (-1.5 + 0.2 * q))) + 1.6;
  return p / (h * h);
}
`;

/** RGBA input texels per case of the self-test: (r, h, 0, 0). */
export const SPH_SELF_TEST_INPUT_WIDTH = 1;
/** RGBA outputs per case of the self-test. */
export const SPH_SELF_TEST_OUTPUT_WIDTH = 2;

/**
 * The self-test: for each case (r, h) it writes the six functions made dimensionless with h, so
 * that all six are of order one whatever h is:
 *   output 0: h^3 W, h^4 dW/dr, h^4 dW/dh, 1
 *   output 1: h^2 phi', h phi, h^2 d phi/dh, 1
 * Run through the kit's harness with `runSphSelfTest` (selftest.ts).
 */
export const SPH_SELF_TEST = `#version 300 es
precision highp float;
precision highp int;

#include <selftest>
#include <sphkernel>

layout(location = 0) out vec4 o_0;
layout(location = 1) out vec4 o_1;

void main() {
  vec4 i0 = selfTestInput(0);
  float r = i0.x;
  float h = i0.y;
  float h2 = h * h;
  o_0 = vec4(h2 * h * sphKernel(r, h), h2 * h2 * sphKernelDeriv(r, h), h2 * h2 * sphKernelDh(r, h), 1.0);
  o_1 = vec4(h2 * sphGravForce(r, h), h * sphGravPotential(r, h), h2 * sphGravDh(r, h), 1.0);
}
`;
