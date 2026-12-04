// Capability probing: which extensions this GPU has, whether float targets really work, its
// limits and its name. Done once when the kit is made and again after a restored context,
// because an extension must be asked for again on the new context before it works.
//
// The one thing to know before changing anything: "the extension is listed" and "a framebuffer
// with that format is complete" are different facts on some phones, so `colorFloat32` and
// `colorFloat16` come from building a small framebuffer and asking, not from the list.
// `summarizeCaps` holds the reasoning and is pure, so the Node tests cover it.
import { resolveFormat } from './formats';
import { type Caps } from './types';

/** The raw facts of one probe, before any conclusion is drawn. */
export interface RawProbe {
  readonly extColorBufferFloat: boolean;
  readonly extColorBufferHalfFloat: boolean;
  readonly extFloatLinear: boolean;
  readonly extFloatBlend: boolean;
  readonly extParallelCompile: boolean;
  readonly extTimerQuery: boolean;
  /** A framebuffer with one RGBA32F attachment was complete. */
  readonly rgba32fComplete: boolean;
  /** A framebuffer with one RGBA16F attachment was complete. */
  readonly rgba16fComplete: boolean;
  readonly maxTextureSize: number;
  readonly maxDrawBuffers: number;
  readonly maxColorAttachments: number;
  readonly maxTextureUnits: number;
  readonly renderer: string | null;
  readonly vendor: string | null;
}

/** The timer-query extension, which the DOM typings do not describe. */
export interface TimerQueryExt {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

export interface KitExtensions {
  readonly parallel: KHR_parallel_shader_compile | null;
  readonly timer: TimerQueryExt | null;
}

/** A browser's placeholder is not a GPU name. */
export function cleanRendererString(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (text === '' || /^(webkit webgl|mozilla|webgl|generic renderer)$/i.test(text)) return null;
  return text;
}

/** Draw the conclusions of a probe: the contract's capabilities, the fallbacks, and the sentences that explain them. */
export function summarizeCaps(raw: RawProbe): Caps {
  const colorFloat32 = raw.extColorBufferFloat && raw.rgba32fComplete;
  const colorFloat16 = (raw.extColorBufferFloat || raw.extColorBufferHalfFloat) && raw.rgba16fComplete;
  const support = { colorFloat32, colorFloat16 };
  const float32Target = resolveFormat('rgba32f', support);
  const float16Target = resolveFormat('rgba16f', support);
  const notes: string[] = [];
  if (!colorFloat16) {
    notes.push('This GPU cannot draw into float textures, so there is no high dynamic range: 8-bit targets are used instead.');
  } else if (!colorFloat32) {
    notes.push('This GPU cannot draw into 32-bit float textures: 16-bit float targets are used instead, and the gas simulation is unavailable.');
  }
  if (!raw.extFloatLinear) notes.push('32-bit float textures cannot be smoothed on this GPU: they are sampled texel by texel.');
  if (colorFloat16 && !raw.extFloatBlend) notes.push('This GPU cannot blend into 32-bit float targets.');
  if (!raw.extParallelCompile) notes.push('Shaders compile one at a time on this browser, so loading may pause briefly.');
  if (!raw.extTimerQuery) notes.push('GPU time per pass cannot be measured here: only the frame time is known.');
  return {
    colorFloat32,
    colorFloat16,
    floatLinear: raw.extFloatLinear,
    floatBlend: raw.extFloatBlend,
    parallelCompile: raw.extParallelCompile,
    timerQuery: raw.extTimerQuery,
    maxTextureSize: raw.maxTextureSize,
    maxDrawBuffers: raw.maxDrawBuffers,
    renderer: raw.renderer,
    extColorBufferFloat: raw.extColorBufferFloat,
    extColorBufferHalfFloat: raw.extColorBufferHalfFloat,
    float32Target,
    float16Target,
    maxColorAttachments: raw.maxColorAttachments,
    maxTextureUnits: raw.maxTextureUnits,
    vendor: raw.vendor,
    notes,
  };
}

function framebufferComplete(gl: WebGL2RenderingContext, internal: number, type: number): boolean {
  const texture = gl.createTexture();
  const framebuffer = gl.createFramebuffer();
  if (!texture || !framebuffer) return false;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, internal, 4, 4, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  gl.deleteFramebuffer(framebuffer);
  gl.deleteTexture(texture);
  return complete;
}

function numberParameter(gl: WebGL2RenderingContext, name: number, fallback: number): number {
  const value: unknown = gl.getParameter(name);
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Ask the context for everything, enabling each extension on the way. Leaves no state behind. */
export function probe(gl: WebGL2RenderingContext): { caps: Caps; ext: KitExtensions } {
  const extColorBufferFloat = gl.getExtension('EXT_color_buffer_float') !== null;
  const extColorBufferHalfFloat = gl.getExtension('EXT_color_buffer_half_float') !== null;
  const extFloatLinear = gl.getExtension('OES_texture_float_linear') !== null;
  const extFloatBlend = gl.getExtension('EXT_float_blend') !== null;
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerQueryExt | null;

  // Firefox gives the unmasked name through the plain RENDERER parameter and warns about the
  // extension, so the extension is asked for only when the plain name says nothing.
  let renderer = cleanRendererString(gl.getParameter(gl.RENDERER));
  let vendor = cleanRendererString(gl.getParameter(gl.VENDOR));
  if (renderer === null || !/angle|nvidia|amd|radeon|intel|apple|adreno|mali|powervr|swiftshader|llvmpipe/i.test(renderer)) {
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    if (info) {
      renderer = cleanRendererString(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) ?? renderer;
      vendor = cleanRendererString(gl.getParameter(info.UNMASKED_VENDOR_WEBGL)) ?? vendor;
    }
  }

  const caps = summarizeCaps({
    extColorBufferFloat,
    extColorBufferHalfFloat,
    extFloatLinear,
    extFloatBlend,
    extParallelCompile: parallel !== null,
    extTimerQuery: timer !== null,
    rgba32fComplete: extColorBufferFloat && framebufferComplete(gl, gl.RGBA32F, gl.FLOAT),
    rgba16fComplete: (extColorBufferFloat || extColorBufferHalfFloat) && framebufferComplete(gl, gl.RGBA16F, gl.HALF_FLOAT),
    maxTextureSize: numberParameter(gl, gl.MAX_TEXTURE_SIZE, 2048),
    maxDrawBuffers: numberParameter(gl, gl.MAX_DRAW_BUFFERS, 4),
    maxColorAttachments: numberParameter(gl, gl.MAX_COLOR_ATTACHMENTS, 4),
    maxTextureUnits: numberParameter(gl, gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS, 32),
    renderer,
    vendor,
  });
  return { caps, ext: { parallel, timer } };
}
