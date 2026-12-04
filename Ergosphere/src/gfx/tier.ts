// Picking a quality tier (architecture.md section 7) from what the GPU can do, the size of the
// screen and the kind of pointer. Pure: the Node tests run it over a table of devices.
//
// The one thing to know before changing anything: a tier changes cost, never physics, and the
// pick is only a starting point. The visitor's own choice always wins, `ultra` is never picked
// for them, and the adaptive controller (T06) moves resolution inside whatever tier this gives.
// When the GPU's name says nothing, the middle tier is the honest guess.
import { type GfxCaps, type QualityTier } from '../contracts/render';

/** The screen in CSS pixels (not the window: a small window on a large screen is still a large machine). */
export interface ScreenInfo {
  readonly width: number;
  readonly height: number;
}

/** The primary pointer, as the `(pointer: coarse)` media query reports it. */
export type PointerKind = 'fine' | 'coarse';

export type GpuClass = 'discrete' | 'integrated' | 'mobile' | 'software' | 'unknown';

/** Below this many CSS pixels on its shorter side a screen is a phone's. */
export const SMALL_SCREEN_PX = 600;

const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render|\bwarp\b/i;
const MOBILE = /adreno|mali|powervr|immortalis|xclipse|videocore|tegra|apple a\d/i;
// Names that only discrete cards carry. "Radeon" alone is not one: integrated Radeons exist.
const DISCRETE = /nvidia|geforce|quadro|\brtx\b|\bgtx\b|radeon\s*(?:\(tm\)\s*)?(?:rx|pro|hd|r[5-9]\b)|firepro|\barc(?:\(tm\))?\s*[ab]\d{3}/i;
// Integrated chips whose names look like a discrete card's (an RX Vega or an R7 built into a processor).
const INTEGRATED_FIRST = /vega\s*\d+\s*graphics|radeon\s*(?:\(tm\)\s*)?r[5-9]\s*graphics/i;
const INTEGRATED = /intel|iris|\buhd\b|hd graphics|radeon|\bamd\b|apple m\d|apple gpu/i;

/** What kind of GPU a renderer string names. The order of the tests matters: the specific names come first. */
export function classifyRenderer(renderer: string | null): GpuClass {
  if (renderer === null || renderer.trim() === '') return 'unknown';
  if (SOFTWARE.test(renderer)) return 'software';
  if (MOBILE.test(renderer)) return 'mobile';
  if (INTEGRATED_FIRST.test(renderer)) return 'integrated';
  if (DISCRETE.test(renderer)) return 'discrete';
  if (INTEGRATED.test(renderer)) return 'integrated';
  return 'unknown';
}

export interface TierPick {
  /** The tier to use: the visitor's choice when there is one, else `auto`. */
  readonly tier: QualityTier;
  /** What the kit would pick with no choice made. Never `ultra`. */
  readonly auto: QualityTier;
  /** Why `auto` is what it is, in a visitor's words. */
  readonly reason: string;
}

/** The pick with its reason, for the settings panel. */
export function explainTier(caps: GfxCaps, screen: ScreenInfo, pointer: PointerKind, choice: QualityTier | null = null): TierPick {
  const gpu = classifyRenderer(caps.renderer);
  let auto: QualityTier;
  let reason: string;
  if (gpu === 'software') {
    auto = 'phone';
    reason = 'The browser is drawing without a GPU.';
  } else if (pointer === 'coarse') {
    auto = 'phone';
    reason = 'This is a touch device.';
  } else if (Math.min(screen.width, screen.height) < SMALL_SCREEN_PX) {
    auto = 'phone';
    reason = 'The screen is small.';
  } else if (!caps.colorFloat16) {
    auto = 'phone';
    reason = 'This GPU cannot draw into float textures.';
  } else if (gpu === 'mobile') {
    auto = 'phone';
    reason = 'This is a mobile GPU.';
  } else if (gpu === 'discrete' && caps.colorFloat32) {
    auto = 'desktop';
    reason = 'This is a discrete GPU with float targets.';
  } else if (gpu === 'discrete') {
    auto = 'laptop';
    reason = 'This GPU cannot draw into 32-bit float textures.';
  } else if (gpu === 'integrated') {
    auto = 'laptop';
    reason = 'This is an integrated GPU.';
  } else {
    auto = 'laptop';
    reason = 'The browser does not say which GPU this is.';
  }
  return { tier: choice ?? auto, auto, reason };
}

/** The quality tier for this device. `choice` is the visitor's own setting and overrides the pick. */
export function pickTier(caps: GfxCaps, screen: ScreenInfo, pointer: PointerKind, choice: QualityTier | null = null): QualityTier {
  return explainTier(caps, screen, pointer, choice).tier;
}
