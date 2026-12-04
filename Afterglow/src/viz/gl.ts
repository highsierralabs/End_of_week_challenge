// Small WebGL2 helpers shared by the stage, the post pass and the scenes: compile and link with
// readable errors, a full-screen triangle, uniform lookup, render targets, the palette upload and
// a texture holding the frame's waveform and spectrum. No library.
//
// Before changing: nothing here may allocate when called once per frame (the helpers used inside
// `render` reuse typed arrays they were handed or made at init), and every shader source starts
// with `#version 300 es` on its first line, which the tests check.

import { type TrackRole, type VizFrame, type VizPalette } from '../contracts';

/** A vertex shader for one triangle that covers the viewport; `vUv` runs 0..1 across it. */
export const FULLSCREEN_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

/** GLSL that names the six palette colours. Scenes upload them with `uploadPalette`. */
export const PALETTE_GLSL = `
uniform vec3 uPal[6];
#define PAL_BG uPal[0]
#define PAL_HORIZON uPal[1]
#define PAL_PRIMARY uPal[2]
#define PAL_SECONDARY uPal[3]
#define PAL_ACCENT uPal[4]
#define PAL_GLOW uPal[5]
`;

/** Shared GLSL helpers: hashing and value noise for scenes. */
export const NOISE_GLSL = `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise1(float x) { float i = floor(x); float f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(hash11(i), hash11(i + 1.0), f); }
float noise2(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}
`;

export class GlError extends Error {}

function numbered(src: string, line: number): string {
  const lines = src.split('\n');
  const from = Math.max(0, line - 3);
  const to = Math.min(lines.length, line + 2);
  const out: string[] = [];
  for (let i = from; i < to; i++) out.push(`${String(i + 1).padStart(4)}${i + 1 === line ? '>' : ' '} ${lines[i]}`);
  return out.join('\n');
}

function compile(gl: WebGL2RenderingContext, type: number, src: string, label: string): WebGLShader {
  const sh = gl.createShader(type);
  if (!sh) throw new GlError(`${label}: could not create a shader (context lost?)`);
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) {
    const log = gl.getShaderInfoLog(sh) ?? '';
    gl.deleteShader(sh);
    const m = /ERROR:\s*\d+:(\d+)/.exec(log);
    const where = m ? `\n${numbered(src, Number(m[1]))}` : '';
    throw new GlError(`${label} ${type === gl.VERTEX_SHADER ? 'vertex' : 'fragment'} shader: ${log.trim()}${where}`);
  }
  return sh;
}

/** Compile and link a program. Throws a GlError naming the program and the offending line. */
export function createProgram(gl: WebGL2RenderingContext, vs: string, fs: string, label: string): WebGLProgram {
  const v = compile(gl, gl.VERTEX_SHADER, vs, label);
  const f = compile(gl, gl.FRAGMENT_SHADER, fs, label);
  const prog = gl.createProgram();
  if (!prog) throw new GlError(`${label}: could not create a program (context lost?)`);
  gl.attachShader(prog, v);
  gl.attachShader(prog, f);
  gl.linkProgram(prog);
  gl.deleteShader(v);
  gl.deleteShader(f);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS) && !gl.isContextLost()) {
    const log = gl.getProgramInfoLog(prog) ?? '';
    gl.deleteProgram(prog);
    throw new GlError(`${label}: link failed: ${log.trim()}`);
  }
  return prog;
}

/** Look up uniform locations once, after linking. A name the compiler optimised away maps to null, which WebGL ignores. */
export function uniforms<K extends string>(gl: WebGL2RenderingContext, prog: WebGLProgram, names: readonly K[]): Record<K, WebGLUniformLocation | null> {
  const out = {} as Record<K, WebGLUniformLocation | null>;
  for (const n of names) out[n] = gl.getUniformLocation(prog, n);
  return out;
}

/** Draw the full-screen triangle with whatever program is bound. */
export function drawFullscreen(gl: WebGL2RenderingContext): void {
  gl.bindVertexArray(null);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
}

/** Whether colour attachments may be half float on this context (enables the extension as a side effect). */
export function halfFloatRenderable(gl: WebGL2RenderingContext): boolean {
  return !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float'));
}

/** An offscreen colour buffer, optionally with depth. */
export interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  depth: WebGLRenderbuffer | null;
  width: number;
  height: number;
  hdr: boolean;
}

function allocTarget(gl: WebGL2RenderingContext, t: Target): void {
  gl.bindTexture(gl.TEXTURE_2D, t.tex);
  if (t.hdr) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, t.width, t.height, 0, gl.RGBA, gl.HALF_FLOAT, null);
  else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, t.width, t.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  if (t.depth) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, t.depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, t.width, t.height);
    gl.bindRenderbuffer(gl.RENDERBUFFER, null);
  }
  gl.bindTexture(gl.TEXTURE_2D, null);
}

/**
 * Make a render target. With `hdr` it tries RGBA16F and falls back to RGBA8 when the framebuffer
 * is not complete, so a device without float colour buffers still draws (with less headroom).
 */
export function createTarget(gl: WebGL2RenderingContext, width: number, height: number, opts: { hdr: boolean; depth?: boolean }): Target {
  const tex = gl.createTexture();
  const fb = gl.createFramebuffer();
  if (!tex || !fb) throw new GlError('could not create a render target (context lost?)');
  const depth = opts.depth ? gl.createRenderbuffer() : null;
  const t: Target = { fb, tex, depth, width: Math.max(1, width | 0), height: Math.max(1, height | 0), hdr: opts.hdr };
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  allocTarget(gl, t);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  if (t.hdr && gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    t.hdr = false;
    allocTarget(gl, t);
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return t;
}

/** Resize a target in place; a no-op when the size is unchanged. */
export function resizeTarget(gl: WebGL2RenderingContext, t: Target, width: number, height: number): void {
  const w = Math.max(1, width | 0);
  const h = Math.max(1, height | 0);
  if (w === t.width && h === t.height) return;
  t.width = w;
  t.height = h;
  allocTarget(gl, t);
}

export function deleteTarget(gl: WebGL2RenderingContext, t: Target | null): void {
  if (!t) return;
  gl.deleteFramebuffer(t.fb);
  gl.deleteTexture(t.tex);
  if (t.depth) gl.deleteRenderbuffer(t.depth);
}

const linearCache = new WeakMap<VizPalette, Float32Array>();

/** The palette as 18 linear floats (sRGB-ish triples raised to 2.2), cached per palette object. */
export function linearPalette(p: VizPalette): Float32Array {
  let a = linearCache.get(p);
  if (a) return a;
  a = new Float32Array(18);
  const cols = [p.background, p.horizon, p.primary, p.secondary, p.accent, p.glow];
  for (let i = 0; i < 6; i++) for (let c = 0; c < 3; c++) a[i * 3 + c] = Math.pow(Math.max(0, cols[i]![c]!), 2.2);
  linearCache.set(p, a);
  return a;
}

/** Upload the palette into `uniform vec3 uPal[6]` (see PALETTE_GLSL). */
export function uploadPalette(gl: WebGL2RenderingContext, loc: WebGLUniformLocation | null, p: VizPalette): void {
  gl.uniform3fv(loc, linearPalette(p));
}

/**
 * Which palette slot pair and mix gives each track role its colour, so a role reads the same in
 * every scene and every palette: [slot a, slot b, mix]. Slots index the PALETTE_GLSL order.
 */
const ROLE_SLOTS: Record<TrackRole, readonly [number, number, number]> = {
  drums: [2, 2, 0],
  bass: [3, 3, 0],
  chords: [2, 5, 0.5],
  arp: [5, 5, 0],
  lead: [4, 4, 0],
  pad: [1, 5, 0.35],
  keys: [3, 4, 0.5],
  fx: [5, 4, 0.5],
};

/** Write a role's linear colour into `out` at `offset` (three floats). */
export function roleColor(role: TrackRole, p: VizPalette, out: Float32Array, offset: number): void {
  const lin = linearPalette(p);
  const s = ROLE_SLOTS[role] ?? ROLE_SLOTS.fx;
  const a = s[0] * 3;
  const b = s[1] * 3;
  const m = s[2];
  for (let c = 0; c < 3; c++) out[offset + c] = lin[a + c]! * (1 - m) + lin[b + c]! * m;
}

/**
 * A 512x2 R16F texture: row 0 holds the 512 waveform samples, row 1 the 64 spectrum bands (the
 * rest of that row stays 0). Linear filtering works on R16F in WebGL2, so shaders can sample the
 * spectrum smoothly with `spectrumUv`.
 */
export interface FrameTexture {
  tex: WebGLTexture;
  update(gl: WebGL2RenderingContext, frame: VizFrame): void;
  dispose(gl: WebGL2RenderingContext): void;
}

export const FRAME_TEX_GLSL = `
uniform sampler2D uFrameTex;
float specAt(float band) { return texture(uFrameTex, vec2((clamp(band, 0.0, 63.0) + 0.5) / 512.0, 0.75)).r; }
float waveAt(float i) { return texture(uFrameTex, vec2((clamp(i, 0.0, 511.0) + 0.5) / 512.0, 0.25)).r; }
`;

export function createFrameTexture(gl: WebGL2RenderingContext): FrameTexture {
  const tex = gl.createTexture();
  if (!tex) throw new GlError('could not create the frame texture (context lost?)');
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, 512, 2, 0, gl.RED, gl.FLOAT, new Float32Array(1024));
  gl.bindTexture(gl.TEXTURE_2D, null);
  return {
    tex,
    update(g, frame) {
      g.bindTexture(g.TEXTURE_2D, tex);
      g.pixelStorei(g.UNPACK_ALIGNMENT, 4);
      const wn = Math.min(512, frame.wave.length);
      if (wn > 0) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, wn, 1, g.RED, g.FLOAT, frame.wave);
      const sn = Math.min(64, frame.spectrum.length);
      if (sn > 0) g.texSubImage2D(g.TEXTURE_2D, 0, 0, 1, sn, 1, g.RED, g.FLOAT, frame.spectrum);
    },
    dispose(g) {
      g.deleteTexture(tex);
    },
  };
}

/** Frame-rate independent smoothing factor for a time constant `tau` seconds over `dt` seconds. */
export function smoothing(dt: number, tau: number): number {
  return 1 - Math.exp(-Math.max(0, dt) / Math.max(1e-4, tau));
}

/** Seconds between two frames, clamped so a paused tab or a seek does not make a scene jump. */
export function frameDelta(prev: number, now: number): number {
  const d = now - prev;
  return d > 0 && d < 0.25 ? d : d >= 0.25 ? 0.25 : 0;
}
