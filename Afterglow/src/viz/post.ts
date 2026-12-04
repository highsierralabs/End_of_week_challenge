// The stage's shared post pass. A scene draws linear HDR light into `begin()`'s target; `end()`
// turns it into the picture: a bloom built from five progressively halved blurs (a dual-filter
// down and up chain), a slight chromatic offset toward the corners, a vignette, ACES tone mapping
// to display gamma, faint scan lines and film grain.
//
// Before changing: the scene target carries a depth buffer and is bound with a clean GL state
// (no blend, no depth test, no culling) before a scene renders; scenes rely on both. Nothing in
// begin/end allocates.

import { type VizPalette } from '../contracts';
import { FULLSCREEN_VS, createProgram, createTarget, deleteTarget, drawFullscreen, halfFloatRenderable, linearPalette, resizeTarget, type Target, uniforms } from './gl';

const PREFILTER_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
void main() {
  // 13-tap downsample with a soft threshold so dark areas stay out of the bloom.
  vec2 t = uTexel;
  vec3 a = texture(uSrc, vUv + t * vec2(-1.0, -1.0)).rgb;
  vec3 b = texture(uSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 c = texture(uSrc, vUv + t * vec2(-1.0, 1.0)).rgb;
  vec3 d = texture(uSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 e = texture(uSrc, vUv).rgb;
  vec3 col = e * 0.4 + (a + b + c + d) * 0.15;
  float m = max(col.r, max(col.g, col.b));
  float w = smoothstep(0.08, 1.0, m);
  o = vec4(min(col * w, vec3(24.0)), 1.0);
}
`;

const DOWN_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
void main() {
  vec2 t = uTexel;
  vec3 s = texture(uSrc, vUv).rgb * 4.0;
  s += texture(uSrc, vUv + vec2(-t.x, -t.y)).rgb;
  s += texture(uSrc, vUv + vec2(t.x, -t.y)).rgb;
  s += texture(uSrc, vUv + vec2(-t.x, t.y)).rgb;
  s += texture(uSrc, vUv + vec2(t.x, t.y)).rgb;
  o = vec4(s / 8.0, 1.0);
}
`;

const UP_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uGain;
void main() {
  vec2 t = uTexel;
  vec3 s = texture(uSrc, vUv + vec2(-2.0 * t.x, 0.0)).rgb;
  s += texture(uSrc, vUv + vec2(2.0 * t.x, 0.0)).rgb;
  s += texture(uSrc, vUv + vec2(0.0, -2.0 * t.y)).rgb;
  s += texture(uSrc, vUv + vec2(0.0, 2.0 * t.y)).rgb;
  s += texture(uSrc, vUv + vec2(-t.x, -t.y)).rgb * 2.0;
  s += texture(uSrc, vUv + vec2(t.x, -t.y)).rgb * 2.0;
  s += texture(uSrc, vUv + vec2(-t.x, t.y)).rgb * 2.0;
  s += texture(uSrc, vUv + vec2(t.x, t.y)).rgb * 2.0;
  o = vec4(s / 12.0 * uGain, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform vec2 uRes;
uniform float uBloomAmt;
uniform float uChroma;
uniform float uVignette;
uniform float uGrain;
uniform float uScan;
uniform float uSeed;
uniform vec3 uTint;

float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 d = vUv - 0.5;
  float r2 = dot(d, d);
  vec2 off = d * r2 * uChroma;
  vec3 col;
  col.r = texture(uScene, vUv - off).r;
  col.g = texture(uScene, vUv).g;
  col.b = texture(uScene, vUv + off).b;
  vec3 bloom = texture(uBloom, vUv).rgb;
  col += bloom * uBloomAmt;
  // A faint lift of the palette's background into the blacks keeps shadows coloured, not grey.
  col += uTint * 0.012;
  float aspect = uRes.x / uRes.y;
  vec2 vd = d * vec2(mix(1.0, aspect, 0.5), 1.0);
  float vig = smoothstep(0.95, 0.25, length(vd));
  col *= mix(1.0, vig, uVignette);
  col = aces(col * 1.05);
  col = pow(col, vec3(1.0 / 2.2));
  // Scan lines: about 360 across the height whatever the resolution, so a phone and a 4K
  // screen show the same texture and the lines never alias into moire.
  float lines = max(2.0, uRes.y / 360.0);
  float s = 0.5 + 0.5 * cos(gl_FragCoord.y * 6.2831853 / lines);
  col *= 1.0 - uScan * s;
  float g = hash(gl_FragCoord.xy + vec2(uSeed * 37.0, uSeed * 91.0)) - 0.5;
  float lum = dot(col, vec3(0.299, 0.587, 0.114));
  col += g * uGrain * mix(1.4, 0.5, lum);
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

/** Every shader source in the post pass, for the source checks in tests. */
export const POST_SOURCES: readonly string[] = [FULLSCREEN_VS, PREFILTER_FS, DOWN_FS, UP_FS, COMPOSITE_FS];

export interface Post {
  /** Bind the scene target at this size, with a clean state and cleared. */
  begin(width: number, height: number): void;
  /**
   * Bloom and composite the scene target into the canvas. `strength` 0..1 scales bloom, grain,
   * scan lines and colour fringing; `seed` picks the grain pattern (hold it to freeze the grain).
   * Positional arguments, not an options object, so a frame allocates nothing.
   */
  end(strength: number, seed: number, palette: VizPalette): void;
  readonly hdr: boolean;
  dispose(): void;
}

const LEVELS = 5;

export function createPost(gl: WebGL2RenderingContext): Post {
  const hdr = halfFloatRenderable(gl);
  const scene = createTarget(gl, 1, 1, { hdr, depth: true });
  const chain: Target[] = [];
  for (let i = 0; i < LEVELS; i++) chain.push(createTarget(gl, 1, 1, { hdr }));
  const pre = createProgram(gl, FULLSCREEN_VS, PREFILTER_FS, 'post prefilter');
  const down = createProgram(gl, FULLSCREEN_VS, DOWN_FS, 'post down');
  const up = createProgram(gl, FULLSCREEN_VS, UP_FS, 'post up');
  const comp = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS, 'post composite');
  const uPre = uniforms(gl, pre, ['uSrc', 'uTexel']);
  const uDown = uniforms(gl, down, ['uSrc', 'uTexel']);
  const uUp = uniforms(gl, up, ['uSrc', 'uTexel', 'uGain']);
  const uComp = uniforms(gl, comp, ['uScene', 'uBloom', 'uRes', 'uBloomAmt', 'uChroma', 'uVignette', 'uGrain', 'uScan', 'uSeed', 'uTint']);
  let width = 1;
  let height = 1;

  function cleanState(): void {
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.SCISSOR_TEST);
    gl.depthMask(true);
    gl.colorMask(true, true, true, true);
  }

  function pass(prog: WebGLProgram, src: Target, dst: Target | null, texel: WebGLUniformLocation | null, srcLoc: WebGLUniformLocation | null): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst ? dst.fb : null);
    gl.viewport(0, 0, dst ? dst.width : width, dst ? dst.height : height);
    gl.useProgram(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, src.tex);
    gl.uniform1i(srcLoc, 0);
    gl.uniform2f(texel, 1 / src.width, 1 / src.height);
    drawFullscreen(gl);
  }

  return {
    hdr: scene.hdr,
    begin(w, h) {
      if (w !== width || h !== height) {
        width = w;
        height = h;
        resizeTarget(gl, scene, w, h);
        let cw = w;
        let ch = h;
        for (const t of chain) {
          cw = Math.max(1, Math.ceil(cw / 2));
          ch = Math.max(1, Math.ceil(ch / 2));
          resizeTarget(gl, t, cw, ch);
        }
      }
      cleanState();
      gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb);
      gl.viewport(0, 0, w, h);
      gl.clearColor(0, 0, 0, 1);
      gl.clearDepth(1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    end(strength, seed, palette) {
      cleanState();
      const s = Math.min(1, Math.max(0, strength));
      if (s > 0) {
        pass(pre, scene, chain[0]!, uPre.uTexel, uPre.uSrc);
        for (let i = 1; i < LEVELS; i++) pass(down, chain[i - 1]!, chain[i]!, uDown.uTexel, uDown.uSrc);
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(up);
        gl.uniform1f(uUp.uGain, 1.0);
        for (let i = LEVELS - 1; i > 0; i--) pass(up, chain[i]!, chain[i - 1]!, uUp.uTexel, uUp.uSrc);
        gl.disable(gl.BLEND);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.useProgram(comp);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(uComp.uScene, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, chain[0]!.tex);
      gl.uniform1i(uComp.uBloom, 1);
      gl.uniform2f(uComp.uRes, width, height);
      gl.uniform1f(uComp.uBloomAmt, s > 0 ? 0.32 * s : 0);
      gl.uniform1f(uComp.uChroma, 0.012 * s);
      gl.uniform1f(uComp.uVignette, 0.55 + 0.25 * s);
      gl.uniform1f(uComp.uGrain, 0.035 * s);
      gl.uniform1f(uComp.uScan, 0.05 * s);
      gl.uniform1f(uComp.uSeed, seed % 1000);
      const lin = linearPalette(palette);
      gl.uniform3f(uComp.uTint, lin[0]!, lin[1]!, lin[2]!);
      drawFullscreen(gl);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    dispose() {
      deleteTarget(gl, scene);
      for (const t of chain) deleteTarget(gl, t);
      gl.deleteProgram(pre);
      gl.deleteProgram(down);
      gl.deleteProgram(up);
      gl.deleteProgram(comp);
    },
  };
}
