// The lens pass's side of the gas volume (plan T04 Rev 7): the atlas layout the deposit and the
// march share, the occupancy blocks, the per-tier grid, the hand-over of the gathered light (one
// take per publication), and that the shader declares what the layer sets and writes the light
// at the fourth location. The light itself is compared with the splats in tests/render/gas/volume.test.ts.
import { describe, expect, it } from 'vitest';
import { QUALITY_TIERS } from '../../../src/contracts/render';
import { LENS_FRAG, LENS_GAS_COARSE_FRAG, LENS_SCENE_UNIFORMS } from '../../../src/render/lens/lens.glsl';
import {
  LENS_GAS_BLOCK,
  LENS_GAS_CELLS,
  lensGasBlocks,
  lensGasCellOf,
  lensGasMarch,
  lensGasTile,
  lensGasTiles,
  publishLensGas,
  resetLensGas,
  takeLensGas,
} from '../../../src/render/lens/volume';

describe('the gas volume layout', () => {
  it('has no volume on the phone tier and a cell near 1 M on the others', () => {
    expect(LENS_GAS_CELLS.phone).toBe(0);
    // Cell = 2 far limit / cells, the far limits of contracts/render.ts TIER_BUDGET.
    const far = { laptop: 25, desktop: 30, ultra: 40 } as const;
    for (const tier of ['laptop', 'desktop', 'ultra'] as const) {
      const cell = (2 * far[tier]) / LENS_GAS_CELLS[tier];
      expect(cell).toBeGreaterThan(0.9);
      expect(cell).toBeLessThan(1.3);
    }
    for (const tier of QUALITY_TIERS) expect(LENS_GAS_CELLS[tier] % LENS_GAS_BLOCK === 0 || LENS_GAS_CELLS[tier] === 0).toBe(true);
  });

  it('lays every slice on its own tile of a square atlas', () => {
    for (const cells of [40, 64, 80]) {
      const tiles = lensGasTiles(cells);
      expect(tiles * tiles).toBeGreaterThanOrEqual(cells);
      expect((tiles - 1) * (tiles - 1)).toBeLessThan(cells);
      const seen = new Set<string>();
      for (let z = 0; z < cells; z++) {
        const [x, y] = lensGasTile(z, tiles, cells);
        expect(x + cells).toBeLessThanOrEqual(tiles * cells);
        expect(y + cells).toBeLessThanOrEqual(tiles * cells);
        seen.add(`${x},${y}`);
      }
      expect(seen.size).toBe(cells);
      expect(lensGasBlocks(cells)).toBe(cells / LENS_GAS_BLOCK);
    }
  });

  it('puts the grid centre at cells / 2 and its faces at 0 and cells', () => {
    const grid = { centre: [1, -2, 3] as [number, number, number], halfSize: 30, cells: 64 };
    expect(lensGasCellOf([1, -2, 3], grid)).toEqual([32, 32, 32]);
    expect(lensGasCellOf([31, -32, 3], grid)).toEqual([64, 0, 32]);
  });

  it('hands one publication over once', () => {
    resetLensGas();
    expect(takeLensGas()).toBeNull();
    const tex = {} as WebGLTexture;
    publishLensGas(tex, 8, 4);
    const got = takeLensGas();
    expect(got?.texture).toBe(tex);
    expect(got?.width).toBe(8);
    expect(takeLensGas()).toBeNull();
    publishLensGas(tex, 8, 4);
    expect(takeLensGas()).not.toBeNull();
    resetLensGas();
    expect(takeLensGas()).toBeNull();
  });
});

describe('the shader side of the volume', () => {
  it('writes the gas light at location 3 and reads the atlases without implicit derivatives', () => {
    expect(LENS_FRAG).toContain('layout(location = 3) out vec4 o_gas;');
    expect(LENS_FRAG).toContain('o_gas = vec4(hdrSafe(gas), 0.0);');
    for (const name of [LENS_SCENE_UNIFORMS.gasEmission, LENS_SCENE_UNIFORMS.gasColour, LENS_SCENE_UNIFORMS.gasBlocks]) {
      expect(LENS_FRAG).toMatch(new RegExp(`uniform highp sampler2D ${name};`));
    }
    expect(LENS_FRAG).not.toMatch(/\btexture\(/);
    expect(LENS_GAS_COARSE_FRAG).not.toMatch(/\btexture\(/);
    expect(LENS_GAS_COARSE_FRAG).toContain(`const int LENS_GAS_BLOCK = ${LENS_GAS_BLOCK};`);
  });

  it('colours the gas by the blackbody at g T with g^4 on its emission, as the splats do', () => {
    // g = E(camera) / E(gas) with -p.u = u^t (1 - q.v): the arithmetic of lensSphere.
    expect(LENS_FRAG).toContain('float seen = max(1.0 - dot(q, v), 0.05) / max(lensGasClock(xs, v), 0.02);');
    expect(LENS_FRAG).toContain('colour * (e.x * g2 * g2 * ds)');
  });
});

describe('the light gathered along a path does not depend on how the march cuts it into steps (Rev 10)', () => {
  // A path through the volume cut into steps as the march cuts it; each step clips its own piece
  // and calls the sampler with t in [0, 1] of that step. `at(s)` is the light per lens unit at
  // distance s along the whole path.
  const gather = (cuts: readonly number[], cell: number, dither: number, at: (s: number) => number, empty?: (s: number) => number | null): number => {
    let total = 0;
    for (let k = 0; k + 1 < cuts.length; k++) {
      const a = cuts[k]!;
      const len = cuts[k + 1]! - a;
      total += lensGasMarch(0, 1, len, cell, dither, (t) => at(a + t * len), empty ? (t) => { const e = empty(a + t * len); return e === null ? null : e / len; } : undefined);
    }
    return total;
  };

  it('one cell of even gas gives one cell of light in one step or in four quarter steps, at any offset', () => {
    // The review's case: before Rev 10 four quarter steps gave four cells of light at offset 0.125
    // and none at 0.75, because each step started a comb of samples a whole cell apart.
    const cell = 1;
    const even = (s: number): number => (s >= 0 && s <= 1 ? 1 : 0);
    for (const dither of [0, 0.125, 0.5, 0.75, 0.999]) {
      expect(gather([0, 1], cell, dither, even)).toBeCloseTo(1, 12);
      expect(gather([0, 0.25, 0.5, 0.75, 1], cell, dither, even)).toBeCloseTo(1, 12);
      expect(gather([0, 0.1, 0.55, 1], cell, dither, even)).toBeCloseTo(1, 12);
    }
  });

  it('gas that brightens evenly along ten cells is gathered exactly with the sample in the middle of each interval, however the path is cut', () => {
    // The midpoint rule is exact for a linear function: the integral of 2 + s from 0 to 10 is 70.
    const ramp = (s: number): number => 2 + s;
    expect(gather([0, 10], 1, 0.5, ramp)).toBeCloseTo(70, 10);
    expect(gather([0, 0.3, 2.9, 3.05, 7, 10], 1, 0.5, ramp)).toBeCloseTo(70, 10);
    // At another offset, one step and many agree to the sampling error of a cell, not by a factor.
    const one = gather([0, 10], 1, 0.125, ramp);
    const many = gather([0, 0.3, 2.9, 3.05, 7, 10], 1, 0.125, ramp);
    expect(Math.abs(one - 70)).toBeLessThan(4);
    expect(Math.abs(many - 70)).toBeLessThan(4);
  });

  it('skips an empty block without losing the light after it', () => {
    // Cells 0 to 4 are an empty block (it ends at 4); even gas fills the two cells after it.
    const gas = (s: number): number => (s >= 4 ? 1 : 0);
    const empty = (s: number): number | null => (s < 4 ? 4 - s : null);
    for (const dither of [0, 0.3, 0.9]) {
      expect(gather([0, 6], 1, dither, gas, empty)).toBeCloseTo(2, 10);
      expect(gather([0, 1.5, 4.25, 4.5, 6], 1, dither, gas, empty)).toBeCloseTo(2, 10);
    }
  });

  it('the shader cuts the same intervals and weights each by its own length', () => {
    expect(LENS_FRAG).toContain('float ts = t + dither * (tb - t);');
    expect(LENS_FRAG).toContain('float ds = (tb - t) * len;');
  });
});
