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
