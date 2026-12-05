// The GPU check of the wave field (plan T26; architecture.md section 10): the `gwfield` chunk
// evaluated by the GPU at a grid of points round a synthetic circular binary, against its
// TypeScript twin in field.ts. The dev page runs it; the app's self-test may too.
//
// The one thing to know before changing anything: both sides read the same Float32 texture
// data, so what is compared is the arithmetic of the two implementations, not the packing. The
// tolerance is for single precision on numbers of order one.
import { type Gfx } from '../../gfx/index';
import { createGwTexture, gwField, gwFlux, gwPolarisations, packHistory, type GwTexture } from './field';
import { GW_SELF_TEST_FRAG } from './gw.glsl';
import { registerWaveChunks } from './layer';
import { circularBinaryHistory, orbitalOmega, type CircularBinary } from './synthetic';

/** Largest difference allowed between GPU and CPU, on values of order one. */
export const GW_SELF_TEST_TOLERANCE = 2e-4;

export interface GwSelfTestReport {
  readonly cases: number;
  readonly worst: number;
  /** Which output was worst, for the report. */
  readonly worstWhat: string;
  readonly pass: boolean;
}

/** The binary used: two equal masses 20 apart, 64 samples an orbit, 1,500 samples. */
export const SELF_TEST_BINARY: CircularBinary = { m1: 1, m2: 1, a: 20, dt: (2 * Math.PI) / Math.sqrt(2 / 8000) / 64, count: 1500 };

/** The points: a grid of directions and radii out to about two wavelengths, render unit = 1 sim length. */
export function selfTestPoints(): Float32Array {
  const pts: number[] = [];
  const lambda = Math.PI / orbitalOmega(SELF_TEST_BINARY);
  for (let i = 0; i < 9; i++) {
    for (let j = 0; j < 12; j++) {
      for (const f of [0.3, 0.9, 1.7]) {
        const th = (Math.PI * (i + 0.5)) / 9;
        const ph = (2 * Math.PI * j) / 12;
        const r = f * lambda;
        pts.push(r * Math.sin(th) * Math.cos(ph), r * Math.sin(th) * Math.sin(ph), r * Math.cos(th), 0);
      }
    }
  }
  // The axis itself, where the polarisation axes fall back to another choice.
  pts.push(0, 0, 0.8 * lambda, 0, 0, 0, -1.1 * lambda, 0);
  return new Float32Array(pts);
}

/** The CPU side: twelve numbers per case in the shader's output order. */
export function selfTestExpected(tex: GwTexture, now: number, perUnit: number, inputs: Float32Array): Float64Array {
  const cases = inputs.length / 4;
  const out = new Float64Array(cases * 12);
  const h: number[] = [0, 0, 0, 0, 0, 0];
  const pol: number[] = [0, 0];
  for (let i = 0; i < cases; i++) {
    const x = inputs[i * 4]!;
    const y = inputs[i * 4 + 1]!;
    const z = inputs[i * 4 + 2]!;
    const w = gwField(tex, now, perUnit, x, y, z, h);
    const r = Math.hypot(x, y, z);
    gwPolarisations(h, x / r, y / r, z / r, 0, 0, 1, pol);
    const o = i * 12;
    out.set([h[0]!, h[1]!, h[2]!, h[3]!, h[4]!, h[5]!, w, 0, pol[0]!, pol[1]!, gwFlux(tex, now, perUnit, x, y, z), 0], o);
  }
  return out;
}

const NAMES = ['h xx', 'h xy', 'h xz', 'h yy', 'h yz', 'h zz', 'weight', '-', 'plus', 'cross', 'flux', '-'];

export async function runGwSelfTest(gfx: Gfx): Promise<GwSelfTestReport> {
  registerWaveChunks(gfx);
  const history = circularBinaryHistory(SELF_TEST_BINARY);
  const tex = packHistory(createGwTexture(), history);
  const data = gfx.dataTexture({ width: tex.cols, height: tex.rows, format: 'rgba32f', data: tex.data, filter: 'nearest' });
  // "Now" a little past the newest sample, as in the app; one render unit is one sim length.
  const now = tex.count - 1 + 0.37;
  const perUnit = 1 / SELF_TEST_BINARY.dt;
  try {
    const inputs = selfTestPoints();
    const got = await gfx.runSelfTest('gw field', GW_SELF_TEST_FRAG, inputs, {
      outputs: 3,
      uniforms: { u_gwHistory: data.texture, u_gwCount: tex.count, u_gwNow: now, u_gwPerUnit: perUnit },
    });
    const want = selfTestExpected(tex, now, perUnit, inputs);
    let worst = 0;
    let worstWhat = '';
    for (let i = 0; i < want.length; i++) {
      const d = Math.abs(got[i]! - want[i]!);
      if (!(d <= worst)) {
        worst = Number.isFinite(d) ? d : Infinity;
        worstWhat = `${NAMES[i % 12]!} at case ${Math.floor(i / 12)}`;
      }
    }
    return { cases: inputs.length / 4, worst, worstWhat, pass: worst <= GW_SELF_TEST_TOLERANCE };
  } finally {
    data.dispose();
  }
}
