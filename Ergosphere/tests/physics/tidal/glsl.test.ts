// What can be checked about the GLSL port without a GPU: that it obeys the shader rules, that
// every function has the name of its TypeScript twin, that its arithmetic, read as JavaScript,
// gives the reference's numbers, and that the self-test's table and comparison behave. The
// shader's single-precision arithmetic is compared on the GPU through `runSphSelfTest`.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { GLSL_CHUNKS } from '../../../src/contracts/render';
import { type SelfTestRunner } from '../../../src/physics/kerr/selftest';
import * as tidal from '../../../src/physics/tidal/index';
import { SPH_SELF_TEST_CASES, SPH_SELF_TEST_TOLERANCE, checkSphSelfTest, runSphSelfTest, sphSelfTestExpected, sphSelfTestInputs } from '../../../src/physics/tidal/selftest';
import { SPH_KERNEL_CHUNK, SPH_SELF_TEST, SPH_SELF_TEST_INPUT_WIDTH, SPH_SELF_TEST_OUTPUT_WIDTH } from '../../../src/physics/tidal/sph.glsl';

const NAMES = ['sphKernel', 'sphKernelDeriv', 'sphKernelDh', 'sphGravForce', 'sphGravPotential', 'sphGravDh'] as const;
type Name = (typeof NAMES)[number];

/** The repository's own shader gate (a plain .mjs script), loaded at run time so that it needs no type declaration. */
async function shaderGate(paths: string[]): Promise<{ files: number; findings: string[] }> {
  const url = pathToFileURL(join(process.cwd(), 'scripts', 'check-glsl.mjs')).href;
  const mod = (await import(/* @vite-ignore */ url)) as { checkGlsl(root: string, paths: string[]): { files: number; findings: string[] } };
  return mod.checkGlsl(process.cwd(), paths);
}

/**
 * The chunk read as JavaScript. Its functions use only floats, arithmetic, comparisons, the
 * conditional operator, abs and max, so a handful of word swaps turn the text into JavaScript
 * that computes the same expressions in double precision.
 */
function chunkAsJavaScript(): Record<Name, (r: number, h: number) => number> {
  const code = SPH_KERNEL_CHUNK
    .replace(/\/\/.*$/gm, '')
    .replace(/const float (\w+) =/g, 'const $1 =')
    .replace(/float (\w+)\(float r, float h\)/g, 'function $1(r, h)')
    .replace(/\bfloat (\w+) =/g, 'let $1 =')
    .replace(/\babs\(/g, 'Math.abs(')
    .replace(/\bmax\(/g, 'Math.max(');
  expect(code).not.toMatch(/\bfloat\b/);
  // The text evaluated is this repository's own shader source, nothing from outside.
  return new Function(`${code}\nreturn { ${NAMES.join(', ')} };`)() as Record<Name, (r: number, h: number) => number>;
}

describe('the sphkernel chunk', () => {
  it('passes the shader gate', async () => {
    const report = await shaderGate(['src/physics/tidal']);
    expect(report.files).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it('is the chunk the contract assigns to this plan', () => {
    expect(GLSL_CHUNKS.sphkernel).toBe('T21');
    expect(SPH_SELF_TEST).toContain('#include <selftest>');
    expect(SPH_SELF_TEST).toContain('#include <sphkernel>');
    expect(SPH_SELF_TEST.startsWith('#version 300 es')).toBe(true);
    expect(SPH_SELF_TEST).toContain('precision highp float;');
    // A chunk is included into a shader that has its own version and precision lines.
    expect(SPH_KERNEL_CHUNK).not.toContain('#version');
    expect(SPH_KERNEL_CHUNK).not.toMatch(/\bprecision\b/);
    expect(SPH_KERNEL_CHUNK).not.toContain('discard');
    // No loops: nothing here can run long. (Comments aside, which may well say "for".)
    expect(SPH_KERNEL_CHUNK.replace(/\/\/.*$/gm, '')).not.toMatch(/\bfor\b|\bwhile\b/);
  });

  it('names every function as the TypeScript reference does', () => {
    const defined = [...SPH_KERNEL_CHUNK.matchAll(/^float\s+(\w+)\s*\(/gm)].map((m) => m[1]!);
    expect(defined).toEqual([...NAMES]);
    const exported = new Set(Object.keys(tidal));
    for (const name of defined) expect(exported.has(name), `${name} has no TypeScript counterpart`).toBe(true);
  });

  it('guards every division', () => {
    // Each division is by a power of h after the "h > 0" test of its function, by a constant,
    // by 15 q^2 or 15 q in a branch where q is at least 1, or by a max(...).
    for (const line of SPH_KERNEL_CHUNK.split('\n')) {
      const code = line.replace(/\/\/.*$/, '');
      for (const m of code.matchAll(/\/\s*([^;]+)/g)) {
        expect(m[1]!, line).toMatch(/^(\(h \* h( \* h)*\)|h\b|max\(|\(15\.0 \* q2?\)|[0-9.]+)/);
      }
    }
    for (const name of NAMES) {
      const body = SPH_KERNEL_CHUNK.slice(SPH_KERNEL_CHUNK.indexOf(`float ${name}(`));
      expect(body.slice(0, body.indexOf('\n}'))).toContain('if (!(h > 0.0)) return');
    }
  });

  it('computes what the reference computes', () => {
    const glsl = chunkAsJavaScript();
    const reference: Record<Name, (r: number, h: number) => number> = {
      sphKernel: tidal.sphKernel,
      sphKernelDeriv: tidal.sphKernelDeriv,
      sphKernelDh: tidal.sphKernelDh,
      sphGravForce: tidal.sphGravForce,
      sphGravPotential: tidal.sphGravPotential,
      sphGravDh: tidal.sphGravDh,
    };
    const inputs = sphSelfTestInputs();
    for (let n = 0; n < SPH_SELF_TEST_CASES; n++) {
      const r = inputs[4 * n]!;
      const h = inputs[4 * n + 1]!;
      for (const name of NAMES) {
        const want = reference[name](r, h);
        const got = glsl[name](r, h);
        expect(Math.abs(got - want), `${name}(${r}, ${h})`).toBeLessThanOrEqual(1e-12 * Math.max(1, Math.abs(want)));
      }
    }
    // The guards: nothing but finite numbers for a dead texel (h = 0) and for a particle with itself.
    for (const name of NAMES) {
      for (const [r, h] of [[0, 0], [1, 0], [0, 1], [3, -1]] as const) {
        expect(Number.isFinite(glsl[name](r, h)), `${name}(${r}, ${h})`).toBe(true);
        expect(glsl[name](r, h)).toBeCloseTo(reference[name](r, h), 12);
      }
    }
  });
});

describe('the self-test table', () => {
  it('has finite inputs and expectations of the declared size, the same on every run', () => {
    const inputs = sphSelfTestInputs();
    const want = sphSelfTestExpected(inputs);
    expect(inputs.length).toBe(SPH_SELF_TEST_CASES * SPH_SELF_TEST_INPUT_WIDTH * 4);
    expect(want.length).toBe(SPH_SELF_TEST_CASES * SPH_SELF_TEST_OUTPUT_WIDTH * 4);
    expect(inputs.every(Number.isFinite)).toBe(true);
    expect(want.every(Number.isFinite)).toBe(true);
    expect(Array.from(sphSelfTestInputs())).toEqual(Array.from(inputs));
    // The table reaches every branch: inside h, between h and 2h, beyond, and r = 0.
    const q = Array.from({ length: SPH_SELF_TEST_CASES }, (_, n) => inputs[4 * n]! / inputs[4 * n + 1]!);
    expect(q.some((x) => x === 0)).toBe(true);
    expect(q.filter((x) => x > 0 && x < 1).length).toBeGreaterThan(10);
    expect(q.filter((x) => x > 1 && x < 2).length).toBeGreaterThan(10);
    expect(q.filter((x) => x > 2).length).toBeGreaterThan(5);
  });

  it('accepts the reference rounded to Float32 and rejects a wrong or missing value', () => {
    const good = Float32Array.from(sphSelfTestExpected());
    const report = checkSphSelfTest(good);
    expect(report.pass).toBe(true);
    expect(report.count).toBe(SPH_SELF_TEST_CASES * SPH_SELF_TEST_OUTPUT_WIDTH * 4);
    expect(report.worst.error).toBeLessThan(1e-6);
    expect(SPH_SELF_TEST_TOLERANCE).toBeLessThanOrEqual(1e-4);
    // A wrong coefficient in one force value.
    const bad = Float32Array.from(good);
    const at = (20 * SPH_SELF_TEST_OUTPUT_WIDTH + 1) * 4;
    bad[at] = bad[at]! * 1.01 + 0.01;
    const failed = checkSphSelfTest(bad);
    expect(failed.pass).toBe(false);
    expect(failed.worst.row).toBe(20);
    expect(failed.worst.texel).toBe(1);
    const nan = Float32Array.from(good);
    nan[33] = Number.NaN;
    expect(checkSphSelfTest(nan).pass).toBe(false);
    expect(checkSphSelfTest(good.slice(0, 64)).pass).toBe(false);
  });

  it('runs through a kit and reports what it returns', async () => {
    // A stand-in for the graphics kit that answers with the reference values, so the plumbing
    // (chunk registration, widths, comparison) is tested without a GPU.
    const want = sphSelfTestExpected();
    const registered: string[] = [];
    const fake: SelfTestRunner = {
      registerChunk: (name, source) => {
        registered.push(name);
        expect(source).toBe(SPH_KERNEL_CHUNK);
      },
      runSelfTest: (_name, source, inputs, options) => {
        expect(source).toBe(SPH_SELF_TEST);
        expect(inputs.length).toBe(SPH_SELF_TEST_CASES * 4);
        expect(options?.texelsIn).toBe(1);
        expect(options?.outputs).toBe(2);
        return Promise.resolve(Float32Array.from(want));
      },
    };
    const report = await runSphSelfTest(fake);
    expect(registered).toEqual(['sphkernel']);
    expect(report.pass).toBe(true);
    const broken: SelfTestRunner = { registerChunk: () => undefined, runSelfTest: () => Promise.resolve(new Float32Array(want.length)) };
    expect((await runSphSelfTest(broken)).pass).toBe(false);
  });
});
