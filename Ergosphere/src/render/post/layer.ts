// The post stage (architecture.md section 7), as three layers the registry finds here: bloom,
// exposure, and the output pass that tone maps, encodes and dithers. The pipeline draws them
// in this order into the finished picture's target.
//
// The one thing to know before changing anything: only the last of the three, `post.output`,
// draws into the target the pipeline bound. The other two prepare what it reads (state.ts) and
// draw into targets of their own or nowhere. So `post.output` must never bind a target, and
// the other two may bind what they like, because the pipeline binds the stage's target again
// before every layer. `post.output` calls `markPresented` once its picture is drawn; a frame in
// which it does not (it threw, or was switched off) gets the pipeline's plain copy instead.
import { type FrameContext, type RenderLayer, type RenderLayerDef } from '../../contracts/render';
import { FORMATS, FULLSCREEN_VERT, type Gfx, type Target } from '../../gfx/index';
import { markPresented } from '../pipeline/pipeline';
import { HDR_SAFE_CHUNK } from '../pipeline/pipeline.glsl';
import { bloomCeiling, bloomLevelCount, bloomSide } from './bloom';
import { autoExposureStops, easeExposure, exposureFactor, meterFrame, meterRangeStops } from './exposure';
import { BLOOM_DOWN_FRAG, BLOOM_LIMIT_CHUNK, BLOOM_UP_FRAG, OUTPUT_FRAG, TONEMAP_CHUNK } from './post.glsl';
import { postState } from './state';

/** The exposure is measured again every this many frames: a readback allocates, and the eye is slower than that anyway. */
const METER_EVERY = 6;

function registerChunks(gfx: Gfx): void {
  if (!gfx.hasChunk('hdrsafe')) gfx.registerChunk('hdrsafe', HDR_SAFE_CHUNK);
  if (!gfx.hasChunk('tonemap')) gfx.registerChunk('tonemap', TONEMAP_CHUNK);
  if (!gfx.hasChunk('bloomlimit')) gfx.registerChunk('bloomlimit', BLOOM_LIMIT_CHUNK);
}

/**
 * Bloom: glare in the camera's optics. Averages the scene down a chain of ever smaller levels
 * (always: the exposure meter reads the smallest), and, when the visitor has bloom on, spreads
 * them back up into level 0, which the output pass mixes into the picture at a small weight.
 */
function createBloom(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const state = postState(gfx);
  const down = gfx.program(FULLSCREEN_VERT, BLOOM_DOWN_FRAG, { name: 'bloom down' });
  const up = gfx.program(FULLSCREEN_VERT, BLOOM_UP_FRAG, { name: 'bloom up' });
  const texel = new Float32Array(2);
  const uDown = { u_source: null as WebGLTexture | null, u_texel: texel };
  const uUp = { u_source: null as WebGLTexture | null, u_texel: texel, u_weight: 0, u_ceiling: 0 };
  const levels = state.levels;

  return {
    draw(ctx: FrameContext): void {
      const scene = ctx.targets.scene;
      const count = bloomLevelCount(scene.width, scene.height);
      while (levels.length > count) levels.pop()!.dispose();
      for (let i = 0; i < count; i++) {
        const w = bloomSide(scene.width, i);
        const h = bloomSide(scene.height, i);
        const level = levels[i];
        if (!level) levels.push(gfx.target({ width: w, height: h, format: 'rgba16f', filter: 'linear' }));
        else level.resize(w, h);
      }

      gfx.state();
      for (let i = 0; i < count; i++) {
        const above = i === 0 ? scene : levels[i - 1]!;
        uDown.u_source = above.textures[0]!;
        texel[0] = 1 / above.width;
        texel[1] = 1 / above.height;
        gfx.pass(down, levels[i]!, uDown);
      }
      state.mipsFresh = true;

      const weight = state.settings.bloomWeight;
      if (!ctx.view.bloom || !(weight > 0) || count < 2) {
        state.bloomFresh = false;
        return;
      }
      // Each level is mixed into the one above it, in place: old * (1 - spread) + this * spread.
      gfx.state({ blend: 'alpha' });
      uUp.u_weight = Math.min(1, Math.max(0, state.settings.bloomSpread));
      // The display view's ceiling on glare, in scene radiance for the exposure in use (the last
      // frame's: the exposure layer runs after this one). The meter reads the smallest level,
      // which the way up never writes, so the ceiling cannot feed back into the exposure.
      uUp.u_ceiling = bloomCeiling(ctx.view.trueColour, exposureFactor(state.lockStops ?? state.exposureStops ?? 0, ctx.view.exposureTrim));
      for (let i = count - 2; i >= 0; i--) {
        const below = levels[i + 1]!;
        uUp.u_source = below.textures[0]!;
        texel[0] = 1 / below.width;
        texel[1] = 1 / below.height;
        gfx.pass(up, levels[i]!, uUp);
      }
      gfx.state();
      state.bloomFresh = true;
    },
    dispose(): void {
      down.dispose();
      up.dispose();
      for (const level of levels) level.dispose();
      levels.length = 0;
      state.mipsFresh = false;
      state.bloomFresh = false;
    },
  };
}

/**
 * Exposure: reads the smallest bloom level back, meters it (exposure.ts), and eases the
 * exposure in use towards what that asks for. Draws nothing.
 */
function createExposure(gfx: Gfx): RenderLayer {
  const state = postState(gfx);
  const gl = gfx.gl;
  let floats = new Float32Array(0);
  let bytes = new Uint8Array(0);

  /** Read the level now, blocking until the GPU has drawn it. Only for the very first measurement. */
  const readNow = (level: Target): Float32Array => {
    const n = level.width * level.height * 4;
    if (floats.length !== n) floats = new Float32Array(n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, level.framebuffer);
    if (FORMATS[level.format].float) gl.readPixels(0, 0, level.width, level.height, gl.RGBA, gl.FLOAT, floats);
    else {
      if (bytes.length !== n) bytes = new Uint8Array(n);
      gl.readPixels(0, 0, level.width, level.height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      for (let i = 0; i < n; i++) floats[i] = bytes[i]! / 255;
    }
    // Tell the kit that the binding is no longer what it last set.
    gfx.bind(null);
    return floats;
  };

  // The meter's range follows the view the texels were drawn in: true colour meters for the
  // brightest patch, the display view lets a star's surface clip (exposure.ts, Rev 9).
  const metered = (texels: ArrayLike<number>, bytesIn: boolean, trueColour: boolean): void => {
    const reading = meterFrame(texels, meterRangeStops(trueColour));
    if (reading === null) return;
    const scale = bytesIn ? 1 / 255 : 1;
    // The ceiling opens for a frame of stars alone (exposure.ts, `skyCeilingStops`).
    state.meteredStops = autoExposureStops(reading.luminance * scale, reading.high * scale);
  };

  return {
    draw(ctx: FrameContext): void {
      if (!state.mipsFresh || state.levels.length === 0) return;
      state.mipsFresh = false;
      const smallest = state.levels[state.levels.length - 1]!;

      if (state.exposureStops === null) {
        // The first frame of a scene: measure it now, so that it is not shown at a wrong exposure.
        metered(readNow(smallest), false, ctx.view.trueColour);
        if (state.meteredStops !== null) state.exposureStops = state.lockStops ?? state.meteredStops;
        return;
      }
      // Not from a frame with no time in it: a capture is of another size, and its reading would nudge the exposure on screen.
      if (ctx.dt > 0 && !state.meterPending && --state.meterWait <= 0) {
        state.meterWait = METER_EVERY;
        state.meterPending = true;
        const isBytes = !FORMATS[smallest.format].float;
        const epoch = state.meterEpoch;
        const trueColour = ctx.view.trueColour;
        gfx.readPixelsAsync(smallest).then(
          (texels) => {
            state.meterPending = false;
            // A reading of the picture as it was before the exposure was reset says nothing about this one.
            if (epoch === state.meterEpoch) metered(texels, isBytes, trueColour);
          },
          () => {
            // A lost context: the next frame after the restore asks again.
            state.meterPending = false;
          },
        );
      }
      if (state.lockStops !== null) state.exposureStops = state.lockStops;
      else if (state.meteredStops !== null) state.exposureStops = easeExposure(state.exposureStops, state.meteredStops, ctx.dt);
    },
    dispose(): void {
      state.exposureStops = null;
      state.meteredStops = null;
    },
  };
}

/**
 * Output: scene and bloom mixed, exposed, tone mapped with hue kept, encoded as sRGB and
 * dithered by one code value, into the target the pipeline bound.
 */
function createOutput(gfx: Gfx): RenderLayer {
  registerChunks(gfx);
  const state = postState(gfx);
  const program = gfx.program(FULLSCREEN_VERT, OUTPUT_FRAG, { name: 'post output' });
  const uniforms = {
    u_scene: null as WebGLTexture | null,
    u_bloom: null as WebGLTexture | null,
    u_bloomWeight: 0,
    u_exposure: 1,
    u_curve: 0 as number,
    u_dither: 1,
    u_seed: 0,
  };

  return {
    draw(ctx: FrameContext): void {
      const scene = ctx.targets.scene.textures[0]!;
      const bloom = state.bloomFresh ? state.levels[0] : undefined;
      state.bloomFresh = false;
      uniforms.u_scene = scene;
      uniforms.u_bloom = bloom ? bloom.textures[0]! : scene;
      uniforms.u_bloomWeight = bloom ? Math.min(1, Math.max(0, state.settings.bloomWeight)) : 0;
      uniforms.u_exposure = exposureFactor(state.lockStops ?? state.exposureStops ?? 0, ctx.view.exposureTrim);
      uniforms.u_curve = state.settings.curve;
      uniforms.u_dither = state.settings.dither ? 1 : 0;
      // A frame with no time in it (a capture, a redraw after a resize) gets the same noise every time.
      uniforms.u_seed = ctx.dt > 0 ? state.frame & 0xffff : 0;
      gfx.uniforms(program, uniforms);
      gfx.drawFullscreen();
      // Only now: anything above that throws leaves the frame to the pipeline's copy.
      markPresented(ctx);
      state.frame++;
    },
    dispose(): void {
      program.dispose();
    },
  };
}

/** The post stage's layers. Orders leave room before, between and after for other plans. */
export const layers: RenderLayerDef[] = [
  { id: 'post.bloom', stage: 'post', order: 100, create: (gfx: Gfx) => createBloom(gfx) },
  { id: 'post.exposure', stage: 'post', order: 200, create: (gfx: Gfx) => createExposure(gfx) },
  { id: 'post.output', stage: 'post', order: 900, create: (gfx: Gfx) => createOutput(gfx) },
];
