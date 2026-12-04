// What can be checked about the GLSL port without a GPU: that it obeys the shader rules, that
// every function it shares with the TypeScript reference has the same name, that the uniform
// packing is right, and that the self-test's table and comparison behave. The shader's
// arithmetic itself is compared on the GPU by the smoke test (plan T17) through `checkKerrSelfTest`.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAX_HOLES, type HoleParams } from '../../../src/contracts/physics';
import { GLSL_CHUNKS } from '../../../src/contracts/render';
import * as kerr from '../../../src/physics/kerr/index';
import { KERR_CHUNK, KERR_SELF_TEST, KERR_SELF_TEST_INPUT_WIDTH, KERR_SELF_TEST_OUTPUT_WIDTH, KERR_SELF_TEST_PARTS, KERR_UNIFORMS, LENSMAP_CHUNK } from '../../../src/physics/kerr/kerr.glsl';
import {
  KERR_SELF_TEST_CASES,
  checkKerrSelfTest,
  kerrSelfTestExpected,
  kerrSelfTestHoles,
  kerrSelfTestInputs,
  mergeKerrSelfTestParts,
  runKerrSelfTest,
  type SelfTestRunner,
} from '../../../src/physics/kerr/selftest';
import { createKerrUniformData, kerrUniformValues, packKerrUniforms, packTetradLower } from '../../../src/physics/kerr/uniforms';

/** The repository's own shader gate (a plain .mjs script), loaded at run time so that it needs no type declaration. */
async function shaderGate(paths: string[]): Promise<{ files: number; findings: string[] }> {
  const url = pathToFileURL(join(process.cwd(), 'scripts', 'check-glsl.mjs')).href;
  const mod = (await import(/* @vite-ignore */ url)) as { checkGlsl(root: string, paths: string[]): { files: number; findings: string[] } };
  return mod.checkGlsl(process.cwd(), paths);
}

/** Names of the functions a chunk defines. */
function functionsOf(source: string): string[] {
  const names: string[] = [];
  for (const m of source.matchAll(/^(?:float|vec3|vec4|void|bool)\s+(\w+)\s*\(/gm)) names.push(m[1]!);
  return names;
}

describe('the GLSL chunks', () => {
  it('pass the shader gate', async () => {
    const report = await shaderGate(['src/physics/kerr']);
    expect(report.files).toBeGreaterThanOrEqual(1);
    expect(report.findings).toEqual([]);
  });

  it('are the two chunks the contract assigns to this plan', () => {
    expect(GLSL_CHUNKS.kerr).toBe('T02');
    expect(GLSL_CHUNKS.lensmap).toBe('T02');
    expect(KERR_CHUNK).toContain(`#define KERR_MAX_HOLES ${MAX_HOLES}`);
    expect(KERR_SELF_TEST).toContain('#include <selftest>');
    expect(KERR_SELF_TEST).toContain('#include <kerr>');
    expect(KERR_SELF_TEST).toContain('#include <lensmap>');
    expect(KERR_SELF_TEST.startsWith('#version 300 es')).toBe(true);
    // A chunk is included into a shader that has its own version and precision lines.
    for (const chunk of [KERR_CHUNK, LENSMAP_CHUNK]) {
      expect(chunk).not.toContain('#version');
      expect(chunk).not.toMatch(/\bprecision\b/);
      expect(chunk).not.toContain('discard');
    }
  });

  it('name every ported function as the TypeScript reference does', () => {
    // Helpers that exist only in the shader, with no TypeScript twin.
    const shaderOnly = new Set(['ksRadiusSquared', 'kerrHoleTerms', 'kerrChi', 'kerrCbrt']);
    const exported = new Set(Object.keys(kerr));
    const ported = [...functionsOf(KERR_CHUNK), ...functionsOf(LENSMAP_CHUNK)].filter((n) => !shaderOnly.has(n));
    expect(ported.length).toBeGreaterThanOrEqual(18);
    for (const name of ported) expect(exported.has(name), `${name} has no TypeScript counterpart`).toBe(true);
    for (const name of ['kerrField', 'geodesicRhs', 'geodesicRhsHoles', 'geodesicAccel', 'properTimeRate', 'weakDeflection', 'photonMomentum', 'lensmapImpact', 'lensmapApparent']) {
      expect(ported).toContain(name);
    }
  });

  it('guard every square root, arc function and power', () => {
    // Each of these calls must have a clamp, a max or an obviously safe argument on its line.
    for (const chunk of [KERR_CHUNK, LENSMAP_CHUNK]) {
      for (const line of chunk.split('\n')) {
        const code = line.replace(/\/\/.*$/, '');
        if (/\b(acos|asin)\(/.test(code)) expect(code, line).toMatch(/clamp\(|kerrChi\(/);
        if (/\bpow\(/.test(code)) expect(code, line).toMatch(/max\(/);
        if (/\bsqrt\(/.test(code)) expect(code, line).toMatch(/max\(|1\.0 \+ q \* q|r2raw|sqrt\(rr\)|3\.0 \* chi \* chi|sqrt\(fD\)/);
      }
    }
  });

  it('use only loops with a constant bound', () => {
    const loops = [...KERR_CHUNK.matchAll(/for \(([^)]*)\)/g), ...LENSMAP_CHUNK.matchAll(/for \(([^)]*)\)/g)].map((m) => m[1]!);
    expect(loops.length).toBeGreaterThanOrEqual(3);
    for (const l of loops) expect(l).toMatch(/< (KERR_MAX_HOLES|\d+);/);
  });
});

describe('uniform packing', () => {
  const holes: HoleParams[] = [
    { mass: 4e6, chi: [0, 0, 0.9], pos: [1e15 + 8e6, 2e15, -3e15], vel: [0, 0, 0] },
    { mass: 2e6, chi: [0.5, 0, 0], pos: [1e15 - 4e7, 2e15, -3e15], vel: [0.1, 0, 0] },
  ];
  const frame = { origin: [1e15, 2e15, -3e15] as const, unit: 4e6, holeId: null };

  it('subtracts the frame origin in Float64 and scales to render units', () => {
    const u = packKerrUniforms(holes, frame);
    expect(u.count).toBe(2);
    // 8e6 from an origin at 1e15 would be lost if the subtraction happened in Float32.
    expect(Array.from(u.pos.slice(0, 6))).toEqual([2, 0, 0, -10, 0, 0]);
    expect(Array.from(u.massSpin.slice(0, 4))).toEqual([1, Math.fround(0.9), 0.5, 0.25]);
    expect(u.pos.length).toBe(3 * MAX_HOLES);
    expect(u.rot.length).toBe(9 * MAX_HOLES);
  });

  it('writes the rotation row by row, as the kit takes matrices, and the identity for unused holes', () => {
    const u = packKerrUniforms(holes, frame);
    // Hole 0 spins along +z: identity.
    expect(Array.from(u.rot.slice(0, 9))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    // Hole 1 spins along +x: the matrix times (1, 0, 0) must be +z, so its last row is (1, 0, 0).
    expect(Array.from(u.rot.slice(15, 18))).toEqual([1, 0, 0]);
    const values = kerrUniformValues(u);
    expect(values[KERR_UNIFORMS.count]).toBe(2);
    expect(values[KERR_UNIFORMS.rot]).toBe(u.rot);
    expect(Array.from(u.rot.slice(18, 27))).toEqual([1, 0, 0, 0, 1, 0, 0, 0, 1]);
    expect(u.massSpin[4]).toBe(0);
    // More holes than fit: the first MAX_HOLES are kept.
    const many = Array.from({ length: MAX_HOLES + 2 }, () => holes[0]!);
    expect(packKerrUniforms(many, frame, createKerrUniformData()).count).toBe(MAX_HOLES);
    expect(KERR_CHUNK).toContain(`uniform mat3 ${KERR_UNIFORMS.rot}[KERR_MAX_HOLES]`);
  });

  it('lays an observer\'s covector legs out as the columns of a mat4, written row by row', () => {
    const m = packTetradLower([[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16]]);
    // Row 0 holds the time components of the four legs.
    expect(Array.from(m)).toEqual([1, 5, 9, 13, 2, 6, 10, 14, 3, 7, 11, 15, 4, 8, 12, 16]);
  });
});

describe('the self-test table', () => {
  it('has finite inputs and expectations of the declared size, the same on every run', () => {
    const inputs = kerrSelfTestInputs();
    const want = kerrSelfTestExpected(inputs);
    expect(inputs.length).toBe(KERR_SELF_TEST_CASES * KERR_SELF_TEST_INPUT_WIDTH * 4);
    expect(want.length).toBe(KERR_SELF_TEST_CASES * KERR_SELF_TEST_OUTPUT_WIDTH * 4);
    expect(inputs.every(Number.isFinite)).toBe(true);
    expect(want.every(Number.isFinite)).toBe(true);
    expect(Array.from(kerrSelfTestInputs())).toEqual(Array.from(inputs));
  });

  it('accepts the reference rounded to Float32 and rejects a wrong or missing value', () => {
    const good = Float32Array.from(kerrSelfTestExpected());
    const report = checkKerrSelfTest(good);
    expect(report.pass).toBe(true);
    expect(report.worst.error).toBeLessThan(1e-6);
    // A sign error in one acceleration component.
    const bad = Float32Array.from(good);
    const at = (5 * KERR_SELF_TEST_OUTPUT_WIDTH + 2) * 4;
    bad[at] = -bad[at]! + 1;
    const failed = checkKerrSelfTest(bad);
    expect(failed.pass).toBe(false);
    expect(failed.worst.row).toBe(5);
    expect(failed.worst.texel).toBe(2);
    const nan = Float32Array.from(good);
    nan[100] = Number.NaN;
    expect(checkKerrSelfTest(nan).pass).toBe(false);
    expect(checkKerrSelfTest(good.slice(0, 64)).pass).toBe(false);
  });

  it('runs through a kit as three programs and puts their outputs back in order', async () => {
    // A stand-in for the graphics kit that answers each part with the reference values, so the
    // plumbing (chunk registration, defines, uniforms, merging) is tested without a GPU.
    const want = kerrSelfTestExpected();
    const registered: string[] = [];
    const calls: Array<{ part: number; outputs: number; hasHoles: boolean }> = [];
    const fake: SelfTestRunner = {
      registerChunk: (name) => { registered.push(name); },
      runSelfTest: (_name, source, inputs, options) => {
        expect(source).toBe(KERR_SELF_TEST);
        expect(inputs.length).toBe(KERR_SELF_TEST_CASES * KERR_SELF_TEST_INPUT_WIDTH * 4);
        expect(options?.texelsIn).toBe(KERR_SELF_TEST_INPUT_WIDTH);
        const part = options!.defines!.KERR_SELF_TEST_PART!;
        const outputs = options!.outputs!;
        calls.push({ part, outputs, hasHoles: options?.uniforms?.[KERR_UNIFORMS.count] === 3 });
        const first = KERR_SELF_TEST_PARTS.slice(0, part).reduce((s, n) => s + n, 0);
        const out = new Float32Array(KERR_SELF_TEST_CASES * outputs * 4);
        for (let n = 0; n < KERR_SELF_TEST_CASES; n++) {
          for (let j = 0; j < outputs * 4; j++) out[n * outputs * 4 + j] = want[(n * KERR_SELF_TEST_OUTPUT_WIDTH + first) * 4 + j]!;
        }
        return Promise.resolve(out);
      },
    };
    const report = await runKerrSelfTest(fake);
    expect(registered).toEqual(['kerr', 'lensmap']);
    expect(calls).toEqual([{ part: 0, outputs: 4, hasHoles: false }, { part: 1, outputs: 4, hasHoles: false }, { part: 2, outputs: 2, hasHoles: true }]);
    expect(report.pass).toBe(true);
    expect(report.count).toBe(KERR_SELF_TEST_CASES * KERR_SELF_TEST_OUTPUT_WIDTH * 4);
    expect(KERR_SELF_TEST_PARTS.reduce((s, n) => s + n, 0)).toBe(KERR_SELF_TEST_OUTPUT_WIDTH);
    expect(kerrSelfTestHoles().count).toBe(3);
    // A missing part is NaN, which fails.
    expect(checkKerrSelfTest(mergeKerrSelfTestParts([new Float32Array(KERR_SELF_TEST_CASES * 16)])).pass).toBe(false);
  });
});
