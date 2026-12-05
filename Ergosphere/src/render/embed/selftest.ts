// The GPU check of the embedding diagram (plan T36; architecture.md section 10): the shader's
// `zetaAt` and `wellDepth` (chunk `embedzeta`) against their TypeScript twins in
// src/physics/embed/embedding.ts, on the same Float32 table. The dev page dev/embed.html runs it.
//
// The one thing to know before changing anything: the comparison is relative (the depths run
// from 0 to millions of masses), and both sides read the same Float32 copy of the table, so what
// is compared is the arithmetic of the look-up, not the table's precision.
import { type Gfx } from '../../gfx/index';
import { EMBED_TABLE_LENGTH, zetaAt, type EmbedTable } from '../../physics/embed/embedding';
import { EMBED_HOLES, tableFor } from './frame';
import { EMBED_SELF_TEST_FRAG, EMBED_ZETA_CHUNK } from './embed.glsl';

/** Largest relative difference allowed between GPU and CPU (single precision through log2). */
export const EMBED_SELF_TEST_TOLERANCE = 2e-4;

export interface EmbedSelfTestReport {
  readonly cases: number;
  readonly worst: number;
  readonly worstWhat: string;
  readonly pass: boolean;
}

/** The holes of the test: no spin and the build's largest, with their masses and rims in render units. */
const HOLES = [
  { chi: 0, mass: 1, rim: 60 },
  { chi: 0.998, mass: 3.5, rim: 4e4 },
] as const;

/** A table as the GPU sees it: rounded to Float32. */
function asFloat32(t: EmbedTable): EmbedTable {
  return { chi: t.chi, zeta: Float64Array.from(Float32Array.from(t.zeta)) };
}

export function embedSelfTestInputs(): Float32Array {
  const xs = [0.5, 2, 2.0001, 2.05, 2.7, 3, 6, 9.3, 17, 60, 333, 1e4, 7.7e6, 3e12, 4e13, 1e15];
  const out: number[] = [];
  HOLES.forEach((h, row) => {
    for (const x of xs) out.push(row, x, x * h.mass, 0);
  });
  return new Float32Array(out);
}

export async function runEmbedSelfTest(gfx: Gfx): Promise<EmbedSelfTestReport> {
  if (!gfx.hasChunk('embedzeta')) gfx.registerChunk('embedzeta', EMBED_ZETA_CHUNK);
  const tables = HOLES.map((h) => asFloat32(tableFor(h.chi)));
  const data = new Float32Array(EMBED_TABLE_LENGTH * EMBED_HOLES);
  tables.forEach((t, k) => data.set(t.zeta, k * EMBED_TABLE_LENGTH));
  const tex = gfx.dataTexture({ width: EMBED_TABLE_LENGTH, height: EMBED_HOLES, format: 'r32f', data, filter: 'nearest' });
  try {
    const inputs = embedSelfTestInputs();
    const mass = new Float32Array(EMBED_HOLES);
    const rim = new Float32Array(EMBED_HOLES);
    const rimZeta = new Float32Array(EMBED_HOLES);
    HOLES.forEach((h, k) => {
      mass[k] = h.mass;
      rim[k] = h.rim;
      rimZeta[k] = zetaAt(tables[k]!, h.rim / h.mass);
    });
    const got = await gfx.runSelfTest('embedding depth', EMBED_SELF_TEST_FRAG, inputs, {
      uniforms: { u_embedTable: tex.texture, u_mass: mass, u_rim: rim, u_rimZeta: rimZeta, u_count: HOLES.length, u_centre: new Float32Array(3 * EMBED_HOLES) },
    });
    let worst = 0;
    let worstWhat = '';
    const cases = inputs.length / 4;
    for (let i = 0; i < cases; i++) {
      const row = inputs[4 * i]!;
      const x = inputs[4 * i + 1]!;
      const R = inputs[4 * i + 2]!;
      const t = tables[row]!;
      const h = HOLES[row]!;
      // The rim's Z/M as the GPU has it (Float32), so only the look-up is compared.
      const want = [zetaAt(t, x), h.mass * Math.max(0, rimZeta[row]! - zetaAt(t, R / h.mass)) * (R < h.rim ? 1 : 0)];
      for (let c = 0; c < 2; c++) {
        const g = got[4 * i + c]!;
        const d = Math.abs(g - want[c]!) / Math.max(1, Math.abs(want[c]!));
        if (!(d <= worst)) {
          worst = Number.isFinite(d) ? d : Infinity;
          worstWhat = `${c === 0 ? 'zetaAt' : 'wellDepth'} at row ${row}, x = ${x}`;
        }
      }
    }
    return { cases, worst, worstWhat, pass: worst <= EMBED_SELF_TEST_TOLERANCE };
  } finally {
    tex.dispose();
  }
}
