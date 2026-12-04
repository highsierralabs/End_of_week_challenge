// The WebGL2 kit's front door (plan T01): `createGfx(canvas)` and every type and helper other
// plans may use. Import from this file, not from the files beside it.
//
// The one thing to know before changing anything: this list is an interface other plans build
// on. Add to it freely; renaming or removing an export breaks folders this plan does not own.
//
// In short, for a layer:
//
//   const gfx = createGfx(canvas);
//   gfx.registerChunk('kerr', KERR_CHUNK);                       // once, before programs that include it
//   const lens = gfx.program(FULLSCREEN_VERT, LENS_FRAG, { name: 'lens', defines: { MAX_STEPS: 300 } });
//   await gfx.compile((done, total) => progress(done / total));  // does not block the page
//   const hdr = gfx.target({ width, height, format: 'rgba16f', filter: 'linear' });
//   gfx.state();                                                 // no blending, no depth
//   gfx.pass(lens, hdr, { u_camPos: [x, y, z], u_sky: skyTexture });
//
// Matrix uniforms are given row-major, as `Mat3` in the contracts is. Positions given to a
// uniform have already been through `toRender` (architecture.md section 4).
export { createGfx, type GfxOptions } from './context';
export { ChunkError, expandShader, formatShaderLog, locateLine, type Expansion, type ExpansionSource, type SourceLocation } from './chunks';
export { FORMATS, resolveFilter, resolveFormat, type FormatInfo } from './formats';
export { COPY_FRAG, FULLSCREEN_VERT, QUAD_CHUNK, SELFTEST_CHUNK } from './kit.glsl';
export { classifyRenderer, explainTier, pickTier, SMALL_SCREEN_PX, type GpuClass, type PointerKind, type ScreenInfo, type TierPick } from './tier';
export { selfTestLayout, tileCount, tileStart, type SelfTestLayout } from './tiles';
export {
  GfxError,
  ShaderError,
  type AttributeSpec,
  type BlendMode,
  type Caps,
  type DataTexture,
  type DataTextureSpec,
  type DefineValue,
  type DoubleTarget,
  type Geometry,
  type GeometryMode,
  type GeometrySpec,
  type Gfx,
  type Program,
  type ProgramOptions,
  type ProgramStatus,
  type Rect,
  type SelfTestOptions,
  type StateSpec,
  type Target,
  type TargetFormat,
  type TargetSpec,
  type TextureFilter,
  type TextureWrap,
  type Timers,
  type UniformValue,
  type UniformValues,
} from './types';

import { type PointerKind, type ScreenInfo } from './tier';

/**
 * The screen and pointer of this device, as `pickTier` wants them. Reads the DOM: call it on the
 * main thread. A window larger than the screen it is said to be on (a headless browser reports
 * one) counts as the screen, so that a wrong screen size cannot make a large machine a phone.
 */
export function readDevice(): { screen: ScreenInfo; pointer: PointerKind } {
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  return {
    screen: { width: Math.max(screen.width, window.innerWidth), height: Math.max(screen.height, window.innerHeight) },
    pointer: coarse ? 'coarse' : 'fine',
  };
}
