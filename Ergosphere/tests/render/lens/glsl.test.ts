// What can be checked about the lens shader without a GPU: that it obeys the shader rules, that
// it expands with the chunks it names, that its ray functions share their names with the
// Float64 mirror, that it carries the constants it was tuned with, and that the layer registers
// as the registry expects. Its arithmetic is compared with the mirror on the GPU by the dev page.
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MAX_SPHERES } from '../../../src/contracts/physics';
import { ChunkRegistry, expandShader } from '../../../src/gfx/chunks';
import { BLACKBODY_CHUNK, DISK_CHUNK } from '../../../src/physics/disk/disk.glsl';
import { KERR_CHUNK, KERR_UNIFORMS } from '../../../src/physics/kerr/kerr.glsl';
import { PLANET_SURFACE_CHUNK } from '../../../src/render/bodies/bodies.glsl';
import { LENS, LENS_DEBUG_VIEWS, LENS_OUTCOME } from '../../../src/render/lens/constants';
import { lensDebugIndex, lensDebugView, setLensDebugView } from '../../../src/render/lens/debug';
import { LENS_FRAG, LENS_SCENE_UNIFORMS } from '../../../src/render/lens/lens.glsl';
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
  return chunks;
}

describe('the lens shader', () => {
  it('passes the shader gate', async () => {
    const report = await shaderGate(['src/render/lens']);
    expect(report.files).toBe(1);
    expect(report.findings).toEqual([]);
  });

  it('expands with its chunks, for one hole and for several', () => {
    const variants: Record<string, boolean>[] = [{ LENS_SINGLE: true }, {}];
    for (const defines of variants) {
      const expanded = expandShader(LENS_FRAG, registry(), { name: 'lens', defines });
      expect(expanded.text.startsWith('#version 300 es')).toBe(true);
      expect(expanded.sources.map((s) => s.name)).toEqual(['lens', 'kerr', 'disk', 'blackbody', 'hdrsafe', 'scenedepth', 'planetsurface']);
      expect(expanded.text).not.toContain('#include');
    }
    expect(expandShader(LENS_FRAG, registry(), { defines: { LENS_SINGLE: true } }).text).toContain('#define LENS_SINGLE');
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
    expect(LENS_FRAG).toContain('LENS_PEAK_RADIANCE * flux * g2 * g2');
    expect(LENS_FRAG).toContain(`blackbodyRadiance(${LENS_SCENE_UNIFORMS.blackbody}, kelvin, ${LENS_SCENE_UNIFORMS.logExposure})`);
  });

  it('has a loop bound that covers every tier, with the step cap as a uniform', () => {
    expect(LENS_FRAG).toContain(`const int LENS_STEP_BOUND = ${LENS.maxStepsBound};`);
    expect(LENS.maxStepsBound).toBeGreaterThanOrEqual(400);
    expect(LENS_FRAG).toContain(`if (stopped || i >= ${LENS_SCENE_UNIFORMS.maxSteps}) break;`);
  });

  it('shares the names of its ray functions with the Float64 mirror', () => {
    const shared = ['lensSinCos', 'lensFarSky', 'lensMarchWeight', 'lensMomentum', 'lensEntry', 'lensStep', 'lensDoomed', 'lensCrossing'] as const;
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
