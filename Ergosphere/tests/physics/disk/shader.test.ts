// What the lens pass uploads for a disk, the Float64 twins of the shader functions, the text
// of the GLSL chunks, and the self-test's cases. The GLSL itself runs only on a GPU: plan T17
// runs DISK_SELF_TEST there (plans/T03-disk-and-colour.md records the run made while building).
import { describe, expect, it } from 'vitest';
import { type DiskSpec, type HoleParams } from '../../../src/contracts/physics';
import { GLSL_CHUNKS } from '../../../src/contracts/render';
import { ChunkRegistry, expandShader } from '../../../src/gfx/chunks';
import { SELFTEST_CHUNK } from '../../../src/gfx/kit.glsl';
import { BLACKBODY_TABLE } from '../../../src/physics/disk/blackbody';
import { BLACKBODY_CHUNK, DISK_CHUNK, DISK_SELF_TEST } from '../../../src/physics/disk/disk.glsl';
import { fluxPeak, pageThorneShape, peakTemperature } from '../../../src/physics/disk/flux';
import * as disk from '../../../src/physics/disk/index';
import { DISK_PARAM_FLOATS, diskParamsInto, diskShaderParams, diskTemperatureShown, pageThorneFluxNorm } from '../../../src/physics/disk/params';
import { diskSelfTest } from '../../../src/physics/disk/selftest';
import { iscoRadius, kerrHole } from '../../../src/physics/kerr/index';

const hole = (mass: number, spin: number): HoleParams => ({ mass, chi: [0, spin, 0], pos: [3, 4, 5], vel: [0, 0, 0] });
const spec = (mdot: number, outer: number, displayKelvin: number | null): DiskSpec => ({ mdot, outer, displayKelvin });

describe('diskShaderParams', () => {
  it('carries the inner edge, the roots and a flux that is 1 at the hottest ring', () => {
    for (const spin of [0, 0.5, 0.998]) {
      const p = diskShaderParams(spec(0.3, 40, 6500), hole(1e6, spin));
      expect(p.spin).toBeCloseTo(spin, 15);
      expect(p.inner).toBeCloseTo(iscoRadius(kerrHole(1, spin), 1), 12);
      expect(p.outer).toBe(40);
      expect(p.roots[0] ** 2).toBeCloseTo(p.inner, 12);
      const peak = fluxPeak(spin);
      expect(pageThorneFluxNorm(peak.radius, p.spin, p.roots, p.coef)).toBeCloseTo(1, 12);
      for (const r of [p.inner * 1.01, 3 * p.inner, 25, 39]) {
        expect(pageThorneFluxNorm(r, p.spin, p.roots, p.coef)).toBeCloseTo(pageThorneShape(r, spin) / peak.shape, 12);
      }
      expect(pageThorneFluxNorm(p.inner, p.spin, p.roots, p.coef)).toBe(0);
      expect(pageThorneFluxNorm(p.inner * 0.5, p.spin, p.roots, p.coef)).toBe(0);
    }
  });

  it('shows the hottest ring at the display temperature, or at its true one', () => {
    const h = hole(10, 0.7);
    const shown = diskShaderParams(spec(1, 60, 6500), h);
    // At ten times the reference rate (Rev 3): 10^(1/4) times the display temperature.
    expect(shown.shownPeakKelvin).toBeCloseTo(6500 * 10 ** 0.25, 9);
    expect(diskShaderParams(spec(0.1, 60, 6500), h).shownPeakKelvin).toBeCloseTo(6500, 9);
    expect(shown.truePeakKelvin).toBeCloseTo(peakTemperature(spec(1, 60, 6500), h), 6);
    expect(shown.modulation).toBeGreaterThan(0);
    const trueColour = diskShaderParams(spec(1, 60, null), h);
    expect(trueColour.shownPeakKelvin).toBe(trueColour.truePeakKelvin);
    expect(trueColour.modulation).toBe(0);
    // The fourth root of the flux, as for any surface radiating as a blackbody.
    expect(diskTemperatureShown(1, 6500)).toBe(6500);
    expect(diskTemperatureShown(1 / 16, 6500)).toBeCloseTo(3250, 9);
    expect(diskTemperatureShown(-1, 6500)).toBe(0);
    expect(diskTemperatureShown(NaN, 6500)).toBe(0);
  });

  it('normalises a disk cut off inside its natural peak to its outer edge', () => {
    // Without spin the flux peaks at 9.55 M; a disk ending at 8 M is hottest at 8 M.
    const p = diskShaderParams(spec(1, 8, 6500), hole(10, 0));
    expect(pageThorneFluxNorm(8, p.spin, p.roots, p.coef)).toBeCloseTo(1, 12);
    expect(pageThorneFluxNorm(7, p.spin, p.roots, p.coef)).toBeLessThan(1);
    // An outer edge inside the inner edge leaves no disk, and no division by zero.
    const none = diskShaderParams(spec(1, 2, 6500), hole(10, 0));
    expect(none.outer).toBe(none.inner);
    expect(none.coef[3]).toBe(0);
    for (const v of [...none.roots, ...none.coef, none.shownPeakKelvin, none.truePeakKelvin]) expect(Number.isFinite(v)).toBe(true);
  });

  it('packs into DISK_PARAM_FLOATS floats in the order the chunk documents', () => {
    const p = diskShaderParams(spec(0.2, 30, 5000), hole(50, 0.9));
    const out = new Float32Array(2 * DISK_PARAM_FLOATS).fill(-7);
    diskParamsInto(out, DISK_PARAM_FLOATS, p);
    expect(out[0]).toBe(-7);
    expect(out[DISK_PARAM_FLOATS]).toBeCloseTo(0.9, 6);
    expect(out[DISK_PARAM_FLOATS + 1]).toBeCloseTo(p.inner, 5);
    expect(out[DISK_PARAM_FLOATS + 2]).toBe(30);
    expect(out[DISK_PARAM_FLOATS + 3]).toBe(Math.fround(5000 * 2 ** 0.25));
    expect(Array.from(out.subarray(DISK_PARAM_FLOATS + 4, DISK_PARAM_FLOATS + 8))).toEqual(p.roots.map(Math.fround));
    expect(Array.from(out.subarray(DISK_PARAM_FLOATS + 8, DISK_PARAM_FLOATS + 12))).toEqual(p.coef.map(Math.fround));
    expect(out[DISK_PARAM_FLOATS + 12]).toBeCloseTo(p.modulation, 7);
    expect(Array.from(out.subarray(DISK_PARAM_FLOATS + 13))).toEqual([0, 0, 0]);
  });

  it('never returns NaN from the flux twin, whatever the parameters', () => {
    const bad = [NaN, 0, -1, 1e-30, 1e30, Infinity];
    for (const r of bad) {
      for (const v of bad) {
        expect(Number.isNaN(pageThorneFluxNorm(r, 0.5, [v, v, v, v], [v, v, v, v]))).toBe(false);
      }
    }
    // Parameters that were never set (all zero) draw nothing.
    expect(pageThorneFluxNorm(10, 0, [0, 0, 0, 0], [0, 0, 0, 0])).toBe(0);
  });
});

describe('the GLSL chunks', () => {
  it('are the chunks the contract names, without a version line of their own', () => {
    expect(GLSL_CHUNKS.disk).toBe('T03');
    expect(GLSL_CHUNKS.blackbody).toBe('T03');
    for (const chunk of [DISK_CHUNK, BLACKBODY_CHUNK]) {
      expect(chunk).not.toMatch(/#version/);
      expect(chunk).not.toMatch(/#include/);
      expect(chunk).not.toMatch(/\buniform\b\s+\w/);
      expect(chunk).not.toMatch(/\t/);
      // Template substitutions all resolved to numbers.
      expect(chunk).not.toMatch(/undefined|\$\{/);
    }
  });

  it('define a function for every TypeScript twin, under the same name', () => {
    const twins: Array<[string, unknown]> = [
      ['float pageThorneFluxNorm(', disk.pageThorneFluxNorm],
      ['float diskTemperatureShown(', disk.diskTemperatureShown],
      ['float diskOmega(', disk.diskOmega],
      ['float diskUt(', disk.diskUt],
      ['float diskRedshift(', disk.diskRedshift],
      ['vec4 diskFourVelocity(', disk.diskFourVelocity],
      ['uint diskHash(', disk.diskHash],
      ['float diskFilamentLayer(', disk.diskFilamentLayer],
      ['float diskModulation(', disk.diskModulation],
    ];
    for (const [signature, twin] of twins) {
      expect(DISK_CHUNK).toContain(signature);
      expect(typeof twin).toBe('function');
    }
    expect(BLACKBODY_CHUNK).toContain('vec4 blackbodyLookup(');
    expect(BLACKBODY_CHUNK).toContain('vec3 blackbodyRadiance(');
    expect(typeof disk.blackbodyLookup).toBe('function');
    expect(typeof disk.blackbodyRadiance).toBe('function');
    // The table's size and range reach the shader from the same constants as the table itself.
    expect(BLACKBODY_CHUNK).toContain(`const int BLACKBODY_TABLE_SIZE = ${disk.BLACKBODY_TABLE_SIZE};`);
    expect(BLACKBODY_CHUNK).toContain('const float BLACKBODY_MIN_KELVIN = 500.0;');
    expect(BLACKBODY_CHUNK).toContain('const float BLACKBODY_MAX_KELVIN = 100000000.0;');
  });

  it('expand with the kit into one self-test shader', () => {
    const chunks = new ChunkRegistry();
    chunks.register('selftest', SELFTEST_CHUNK);
    chunks.register('disk', DISK_CHUNK);
    chunks.register('blackbody', BLACKBODY_CHUNK);
    const expanded = expandShader(DISK_SELF_TEST, chunks, { name: 'selftest:disk', defines: { SELFTEST_TEXELS_IN: 9, SELFTEST_COLS: 16 } });
    expect(expanded.text.startsWith('#version 300 es')).toBe(true);
    expect(expanded.text).not.toMatch(/^\s*#include/m);
    expect(expanded.sources.map((s) => s.name)).toEqual(['selftest:disk', 'selftest', 'disk', 'blackbody']);
    // Braces and parentheses balance: a cheap guard against a template string cut short.
    for (const [open, close] of [['{', '}'], ['(', ')']] as const) {
      expect(expanded.text.split(open).length).toBe(expanded.text.split(close).length);
    }
  });
});

describe('diskSelfTest', () => {
  it('builds finite, repeatable cases and accepts its own reference', () => {
    const t = diskSelfTest();
    expect(t.inputs.length).toBe(t.cases * t.texelsIn * 4);
    expect(t.expected.length).toBe(t.cases * t.outputs * 4);
    expect(t.table.data).toBe(BLACKBODY_TABLE.data);
    expect(t.table.width * 4).toBe(t.table.data.length);
    for (const v of t.inputs) expect(Number.isFinite(v)).toBe(true);
    for (const v of t.expected) expect(Number.isFinite(v)).toBe(true);
    expect(Array.from(diskSelfTest().inputs)).toEqual(Array.from(t.inputs));
    // What a perfect Float32 GPU would return passes...
    const perfect = Float32Array.from(t.expected);
    const verdict = t.compare(perfect);
    expect(verdict.failures).toEqual([]);
    expect(verdict.ok).toBe(true);
    expect(verdict.worst).toBeLessThan(0.1);
    // ...and a wrong redshift, a NaN or a short answer does not.
    const wrong = Float32Array.from(perfect);
    wrong[16 * 3 + 1] = wrong[16 * 3 + 1]! * 1.01 + 0.01;
    expect(t.compare(wrong).ok).toBe(false);
    expect(t.compare(wrong).failures[0]).toMatch(/case 3 diskRedshift/);
    wrong[16 * 3 + 1] = NaN;
    expect(t.compare(wrong).ok).toBe(false);
    expect(t.compare(perfect.subarray(4)).ok).toBe(false);
  });

  it('covers the whole disk: inside the edge, the peak, far out, both signs of b, pattern on and off', () => {
    const t = diskSelfTest();
    let inside = 0;
    let bright = 0;
    let dark = 0;
    let approaching = 0;
    let receding = 0;
    let patterned = 0;
    for (let c = 0; c < t.cases; c++) {
      const flux = t.expected[c * 16]!;
      if (flux === 0) inside++;
      if (flux > 0.5) bright++;
      if (flux > 0 && flux < 0.01) dark++;
      if (t.inputs[c * 4 * t.texelsIn + 2]! > 0) approaching++;
      else receding++;
      if (t.expected[c * 16 + 2] !== 1) patterned++;
    }
    for (const n of [inside, bright, dark, approaching, receding, patterned]) expect(n).toBeGreaterThan(8);
  });
});
