// Tier picking over a table of devices. The renderer strings are of the shapes browsers report
// (ANGLE on Windows, Metal on macOS, the plain names on Android); the expected tiers follow the
// "Chosen when" column of architecture.md section 7.
import { describe, expect, it } from 'vitest';
import { QUALITY_TIERS, type QualityTier } from '../../src/contracts/render';
import { summarizeCaps, type RawProbe } from '../../src/gfx/caps';
import { classifyRenderer, explainTier, pickTier, type GpuClass, type PointerKind, type ScreenInfo } from '../../src/gfx/tier';

const FULL: RawProbe = {
  extColorBufferFloat: true,
  extColorBufferHalfFloat: true,
  extFloatLinear: true,
  extFloatBlend: true,
  extParallelCompile: true,
  extTimerQuery: true,
  rgba32fComplete: true,
  rgba16fComplete: true,
  maxTextureSize: 16384,
  maxDrawBuffers: 8,
  maxColorAttachments: 8,
  maxTextureUnits: 32,
  renderer: null,
  vendor: null,
};
const caps = (renderer: string | null, over: Partial<RawProbe> = {}) => summarizeCaps({ ...FULL, ...over, renderer });

const BIG: ScreenInfo = { width: 2560, height: 1440 };
const NOTEBOOK: ScreenInfo = { width: 1366, height: 768 };
const PHONE: ScreenInfo = { width: 412, height: 915 };
const TABLET: ScreenInfo = { width: 800, height: 1280 };

const NVIDIA = 'ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)';
const RADEON_RX = 'ANGLE (AMD, AMD Radeon RX 6800 XT Direct3D11 vs_5_0 ps_5_0, D3D11)';
const ARC = 'ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
const INTEL_UHD = 'ANGLE (Intel, Intel(R) UHD Graphics 630 Direct3D11 vs_5_0 ps_5_0, D3D11)';
const IRIS = 'ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
const RADEON_APU = 'ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
const VEGA_APU = 'ANGLE (AMD, AMD Radeon(TM) RX Vega 11 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)';
const APPLE_M = 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)';
const ADRENO = 'Adreno (TM) 740';
const MALI = 'Mali-G715';
const SWIFTSHADER = 'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)';
const BASIC = 'ANGLE (Microsoft, Microsoft Basic Render Driver Direct3D11 vs_5_0 ps_5_0, D3D11)';

describe('classifyRenderer', () => {
  const table: [string | null, GpuClass][] = [
    [NVIDIA, 'discrete'],
    [RADEON_RX, 'discrete'],
    [ARC, 'discrete'],
    ['Quadro P2000/PCIe/SSE2', 'discrete'],
    [INTEL_UHD, 'integrated'],
    [IRIS, 'integrated'],
    [RADEON_APU, 'integrated'],
    [VEGA_APU, 'integrated'],
    ['ANGLE (AMD, AMD Radeon(TM) R7 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated'],
    [APPLE_M, 'integrated'],
    ['Apple GPU', 'integrated'],
    [ADRENO, 'mobile'],
    [MALI, 'mobile'],
    ['PowerVR Rogue GE8320', 'mobile'],
    ['Apple A15 GPU', 'mobile'],
    [SWIFTSHADER, 'software'],
    [BASIC, 'software'],
    ['llvmpipe (LLVM 15.0.7, 256 bits)', 'software'],
    [null, 'unknown'],
    ['', 'unknown'],
    ['Some Future Card 9000', 'unknown'],
  ];
  for (const [renderer, expected] of table) {
    it(`${renderer ?? 'no name'} is ${expected}`, () => {
      expect(classifyRenderer(renderer)).toBe(expected);
    });
  }
});

describe('pickTier', () => {
  const table: [string, ReturnType<typeof caps>, ScreenInfo, PointerKind, QualityTier][] = [
    ['a discrete card with float targets', caps(NVIDIA), BIG, 'fine', 'desktop'],
    ['a discrete Radeon', caps(RADEON_RX), BIG, 'fine', 'desktop'],
    ['a discrete card on a notebook screen', caps(NVIDIA), NOTEBOOK, 'fine', 'desktop'],
    ['a discrete card that cannot draw into 32-bit floats', caps(NVIDIA, { extColorBufferFloat: false }), BIG, 'fine', 'laptop'],
    ['an integrated Intel chip', caps(INTEL_UHD), NOTEBOOK, 'fine', 'laptop'],
    ['an integrated Radeon', caps(RADEON_APU), NOTEBOOK, 'fine', 'laptop'],
    ['an Apple laptop', caps(APPLE_M), { width: 1512, height: 982 }, 'fine', 'laptop'],
    ['a GPU the browser does not name', caps(null), BIG, 'fine', 'laptop'],
    ['a phone', caps(ADRENO), PHONE, 'coarse', 'phone'],
    ['a tablet: large screen, coarse pointer', caps(MALI), TABLET, 'coarse', 'phone'],
    ['a touch-first machine with a discrete card', caps(NVIDIA), BIG, 'coarse', 'phone'],
    ['a small screen with a mouse', caps(INTEL_UHD), { width: 540, height: 960 }, 'fine', 'phone'],
    ['a mobile GPU with a mouse and a big screen', caps(MALI), NOTEBOOK, 'fine', 'phone'],
    ['a machine with no float targets at all', caps(INTEL_UHD, { extColorBufferFloat: false, extColorBufferHalfFloat: false }), BIG, 'fine', 'phone'],
    ['a float extension that is listed but does not work', caps(INTEL_UHD, { rgba16fComplete: false, rgba32fComplete: false }), BIG, 'fine', 'phone'],
    ['the software renderer', caps(SWIFTSHADER), BIG, 'fine', 'phone'],
    ['the Windows fallback driver', caps(BASIC), BIG, 'fine', 'phone'],
  ];
  for (const [what, c, screen, pointer, expected] of table) {
    it(`${what} gets ${expected}`, () => {
      expect(pickTier(c, screen, pointer)).toBe(expected);
    });
  }

  it('never picks ultra by itself', () => {
    for (const [, c, screen, pointer] of table) expect(pickTier(c, screen, pointer)).not.toBe('ultra');
  });

  it('lets the visitor choose any tier on any device', () => {
    for (const choice of QUALITY_TIERS) {
      expect(pickTier(caps(SWIFTSHADER), PHONE, 'coarse', choice)).toBe(choice);
      expect(pickTier(caps(NVIDIA), BIG, 'fine', choice)).toBe(choice);
    }
    expect(pickTier(caps(NVIDIA), BIG, 'fine', null)).toBe('desktop');
  });

  it('explains the pick and keeps the automatic one beside a choice', () => {
    const pick = explainTier(caps(INTEL_UHD), NOTEBOOK, 'fine', 'ultra');
    expect(pick.tier).toBe('ultra');
    expect(pick.auto).toBe('laptop');
    expect(pick.reason).toMatch(/integrated/);
    expect(explainTier(caps(null), BIG, 'fine').reason).toMatch(/does not say/);
  });
});
