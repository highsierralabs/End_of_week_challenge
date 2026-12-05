// What can be checked about the lens shader without a GPU: that it obeys the shader rules, that
// it expands with the chunks it names, that its ray functions share their names with the
// Float64 mirror, that it carries the constants it was tuned with, and that the layer registers
// as the registry expects. Its arithmetic is compared with the mirror on the GPU by the dev page.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAX_SPHERES } from '../../../src/contracts/physics';
import { ChunkRegistry, expandShader } from '../../../src/gfx/chunks';
import { countOutputs } from '../../../src/gfx/warm';
import { BLACKBODY_CHUNK, DISK_CHUNK } from '../../../src/physics/disk/disk.glsl';
import { KERR_CHUNK, KERR_UNIFORMS } from '../../../src/physics/kerr/kerr.glsl';
import { PLANET_SURFACE_CHUNK } from '../../../src/render/bodies/bodies.glsl';
import { LENS, LENS_DEBUG_VIEWS, LENS_OUTCOME } from '../../../src/render/lens/constants';
import { lensDebugIndex, lensDebugView, setLensDebugView } from '../../../src/render/lens/debug';
import { LENS_FRAG, LENS_PACK_CHUNK, LENS_SCENE_UNIFORMS, LENS_UNPACK_FRAG, LENS_UNPACK_TEXTURE } from '../../../src/render/lens/lens.glsl';
import * as mirror from '../../../src/render/lens/march';
import { LENS_UNIFORMS } from '../../../src/render/lens/setup';
import { HDR_SAFE_CHUNK, SCENE_DEPTH_CHUNK } from '../../../src/render/pipeline/index';

async function shaderGate(paths: string[]): Promise<{ files: number; findings: string[] }> {
  const url = pathToFileURL(join(process.cwd(), 'scripts', 'check-glsl.mjs')).href;
  const mod = (await import(/* @vite-ignore */ url)) as { checkGlsl(root: string, paths: string[]): { files: number; findings: string[] } };
  return mod.checkGlsl(process.cwd(), paths);
}

function registry(): ChunkRegistry {
  const chunks = new ChunkRegistry();
  chunks.register('kerr', KERR_CHUNK);
  chunks.register('disk', DISK_CHUNK);
  chunks.register('blackbody', BLACKBODY_CHUNK);
  chunks.register('hdrsafe', HDR_SAFE_CHUNK);
  chunks.register('scenedepth', SCENE_DEPTH_CHUNK);
  chunks.register('planetsurface', PLANET_SURFACE_CHUNK);
  chunks.register('lenspack', LENS_PACK_CHUNK);
  return chunks;
}

describe('the lens shader', () => {
  it('passes the shader gate', async () => {
    const report = await shaderGate(['src/render/lens']);
    expect(report.files).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it('expands with its chunks, for one hole and for several, packed or not', () => {
    const variants: Record<string, boolean>[] = [{ LENS_SINGLE: true }, {}, { LENS_PACKED: true }];
    for (const defines of variants) {
      const expanded = expandShader(LENS_FRAG, registry(), { name: 'lens', defines });
      expect(expanded.text.startsWith('#version 300 es')).toBe(true);
      expect(expanded.sources.map((s) => s.name)).toEqual(['lens', 'kerr', 'disk', 'blackbody', 'hdrsafe', 'scenedepth', 'planetsurface', 'lenspack']);
      expect(expanded.text).not.toContain('#include');
    }
    expect(expandShader(LENS_FRAG, registry(), { defines: { LENS_SINGLE: true } }).text).toContain('#define LENS_SINGLE');
    const unpack = expandShader(LENS_UNPACK_FRAG, registry(), { name: 'unpack' });
    expect(unpack.sources.map((s) => s.name)).toEqual(['unpack', 'lenspack']);
  });

  it('Rev 9: the packed program has one output, and the unpacking pass writes the three the others write', () => {
    // One output: ANGLE's Direct3D 11 back end builds it for its draw at link time (plan T04 Rev 9).
    const packed = LENS_FRAG.split('#elif defined(LENS_PACKED)')[1]!.split('#else')[0]!;
    expect(packed.match(/layout\(location = \d\) out/g)).toEqual(['layout(location = 0) out']);
    expect(packed).toContain('out highp uvec4 o_packed;');
    for (const [i, name] of ['o_color', 'o_distance', 'o_sky'].entries()) expect(LENS_UNPACK_FRAG).toContain(`layout(location = ${i}) out vec4 ${name};`);
    expect(countOutputs(expandShader(LENS_UNPACK_FRAG, registry(), { name: 'unpack' }).text)).toBe(3);
    expect(LENS_UNPACK_FRAG).toContain(`uniform highp usampler2D ${LENS_UNPACK_TEXTURE};`);
    expect(LENS_FRAG).toContain('o_packed = lensPack(colour, written, sky);');
  });

  it('Rev 11: the outputs of each variant the layer makes, as the kit counts them for a warm-up', () => {
    const outputs = (defines: Record<string, number | boolean>): number => countOutputs(expandShader(LENS_FRAG, registry(), { name: 'lens', defines }).text);
    // Every program the layer draws with writes one output (no first-draw build on Direct3D 11).
    expect(outputs({ LENS_SINGLE: true, LENS_PACKED: true, LENS_RING_BOUND: 1 })).toBe(1);
    expect(outputs({ LENS_SINGLE: true, LENS_PACKED: true })).toBe(1);
    expect(outputs({ LENS_PACKED: true })).toBe(1);
    expect(outputs({ LENS_SINGLE: true, LENS_GAS: true, LENS_GAS_ONLY: true })).toBe(1);
    // The fallbacks where the packed target cannot be made, and the dev page's program with the gas.
    expect(outputs({ LENS_SINGLE: true })).toBe(3);
    expect(outputs({})).toBe(3);
    expect(outputs({ LENS_SINGLE: true, LENS_GAS: true })).toBe(4);
  });

  it('Rev 11: the gas volume is compiled only with LENS_GAS, and the first view takes one ray a pixel', () => {
    const text = (defines: Record<string, number | boolean>): string => expandShader(LENS_FRAG, registry(), { name: 'lens', defines }).text;
    // The gas functions sit inside one #ifdef LENS_GAS (comments between are allowed).
    expect(LENS_FRAG).toMatch(/#ifdef LENS_GAS\n(?:\n|\/\/[^\n]*\n)*float lensGasClock/);
    expect(LENS_FRAG).toMatch(/gas \+= \(ts < tDisk \? transPre : transPost\)[^\n]*\n {2}\}\n\}\n#endif\n/);
    expect(LENS_FRAG).toContain('#ifdef LENS_RING_BOUND\nconst int LENS_RING_SAMPLES = LENS_RING_BOUND;');
    expect(text({ LENS_SINGLE: true, LENS_PACKED: true, LENS_RING_BOUND: 1 })).toContain('#define LENS_RING_BOUND 1');
    expect(LENS_FRAG).toContain('o_gas = vec4(hdrSafe(lensTrace(vec2(0.0), true, dither).gas), 0.0);');
  });

  it('Rev 9: takes extra rays only near the photon ring, from one call site, and writes a lost ray at its shadow sphere', () => {
    expect(LENS_FRAG).toContain(`const int LENS_RING_SAMPLES = ${LENS.ringSamplesBound};`);
    // The definition, the ring loop's one call, and the gas program's one call (Rev 11): no
    // program has two call sites.
    expect(LENS_FRAG.match(/lensTrace\(/g)!.length).toBe(3);
    expect(LENS_FRAG).toContain('s.marched && s.outcome != LENS_CAPTURED && s.sweep > LENS_RING_SWEEP');
    expect(LENS.shadowSphereM).toBeCloseTo(Math.sqrt(27), 12);
    expect(LENS_FRAG).toContain('float front = lensShadowFront(lostTo, closest, along, v);');
  });

  it('writes both outputs, never discards, and samples the sky with an explicit level', () => {
    expect(LENS_FRAG).toContain('layout(location = 0) out vec4 o_color;');
    expect(LENS_FRAG).toContain('layout(location = 1) out vec4 o_distance;');
    expect(LENS_FRAG).not.toMatch(/\bdiscard\b/);
    // A plain texture() inside this much branching has no defined derivatives.
    expect(LENS_FRAG).toContain('textureLod(');
    expect(LENS_FRAG).not.toMatch(/\btexture\(/);
    // The colour is cleaned of NaN by the pipeline's comparison-only helper before it is written.
    expect(LENS_FRAG).toContain('hdrSafe(acc)');
  });

  it('declares every uniform the layer sets, and uses the Kerr chunk\'s own', () => {
    for (const name of [...Object.values(LENS_UNIFORMS), ...Object.values(LENS_SCENE_UNIFORMS)]) {
      expect(LENS_FRAG).toMatch(new RegExp(`uniform [^;]*\\b${name}\\b`));
    }
    for (const name of Object.values(KERR_UNIFORMS)) expect(LENS_FRAG).toContain(name);
    expect(LENS_FRAG).toContain(`#define LENS_MAX_SPHERES ${MAX_SPHERES}`);
  });

  it('draws the display view at the total brightness of the disk and true colour through the blackbody table', () => {
    // g^4 times the flux, the law of Luminet 1979 (A&A 75, 228) for the bolometric picture.
    expect(LENS_FRAG).toContain('displayScale * flux * g2 * g2');
    expect(LENS_FRAG).toContain(`blackbodyRadiance(${LENS_SCENE_UNIFORMS.blackbody}, kelvin, ${LENS_SCENE_UNIFORMS.logExposure})`);
  });

  it('has a loop bound that covers every tier, with the step cap as a uniform', () => {
    expect(LENS_FRAG).toContain(`const int LENS_STEP_BOUND = ${LENS.maxStepsBound};`);
    expect(LENS.maxStepsBound).toBeGreaterThanOrEqual(400);
    expect(LENS_FRAG).toContain(`if (stopped || i >= ${LENS_SCENE_UNIFORMS.maxSteps}) break;`);
  });

  it('shares the names of its ray functions with the Float64 mirror', () => {
    const shared = ['lensSinCos', 'lensFarSky', 'lensMarchWeight', 'lensMomentum', 'lensEntry', 'lensStep', 'lensDoomed', 'lensCrossing', 'lensShadowFront'] as const;
    for (const name of shared) {
      expect(typeof mirror[name]).toBe('function');
      expect(LENS_FRAG).toMatch(new RegExp(`\\b${name}\\s*\\(`));
    }
  });

  it('carries the tuned constants as written in constants.ts', () => {
    expect(LENS.stepK).toBe(0.2);
    expect(LENS_FRAG).toContain('LENS_STEP_K = 2.0e-1;');
    expect(LENS.blendBand).toBe(0.25);
    expect(LENS_FRAG).toContain('LENS_BLEND_BAND = 2.5e-1;');
    expect(LENS_FRAG).toContain(`const int LENS_CAPTURED = ${LENS_OUTCOME.captured};`);
    // The series' third term: 128/3 (Keeton and Petters 2005, arXiv:gr-qc/0511019, eq 25).
    expect(LENS.bendThird).toBeCloseTo(42.6667, 4);
  });
});

describe('the debug setting', () => {
  it('is off unless set, takes the listed views and turns an unknown one off', () => {
    expect(lensDebugView()).toBe('off');
    expect(lensDebugIndex()).toBe(0);
    for (const view of LENS_DEBUG_VIEWS) {
      setLensDebugView(view);
      expect(lensDebugView()).toBe(view);
      expect(lensDebugIndex()).toBe(LENS_DEBUG_VIEWS.indexOf(view));
    }
    setLensDebugView('nonsense' as never);
    expect(lensDebugView()).toBe('off');
  });
});
