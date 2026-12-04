// Scene "scope": a phosphor oscilloscope. The master waveform is drawn as a glowing trace into a
// persistence buffer (two framebuffers in ping-pong) whose old light fades and rises like warm
// air, so the last second of sound hangs above the trace. Drum hits flash geometry into the same
// buffer (a ring on the kick, a turning hexagon on the snare, a row of sparks on the hats), lead
// and arpeggio notes rise from the trace as sparks placed by pitch, and below a baseline the
// spectrum stands as segmented bars with peak caps and a rippled reflection.
//
// Before changing: the stage's target is whatever framebuffer is bound when render() starts; the
// scene reads it back with getParameter and must bind it again before its last pass. Positional
// drift comes only from frame.time deltas (zero when the stage holds still).

import { type VizFrame, type VizPalette, type VizScene } from '../../contracts';
import {
  FRAME_TEX_GLSL, FULLSCREEN_VS, NOISE_GLSL, PALETTE_GLSL, createFrameTexture, createProgram, createTarget, deleteTarget, drawFullscreen,
  frameDelta, halfFloatRenderable, linearPalette, resizeTarget, smoothing, type FrameTexture, type Target, uniforms,
} from '../gl';

const MAX_SPARKS = 16;
const TRACE_Y = 0.1;
const BASE_Y = -0.3;

const FADE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
uniform sampler2D uPrev;
uniform float uDecay;
uniform vec2 uDrift;
uniform float uZoom;
uniform float uTint;
void main() {
  // Sample slightly below and toward the centre, so old light rises and spreads.
  vec2 c = vec2(0.5, 0.5);
  vec2 uv = c + (vUv - c) * uZoom - uDrift;
  vec3 prev = texture(uPrev, uv).rgb;
  // Old light cools toward the secondary hue as it fades.
  float l = max(prev.r, max(prev.g, prev.b));
  vec3 cooled = mix(prev, PAL_SECONDARY * l, uTint);
  o = vec4(cooled * uDecay, 1.0);
}
`;

const TRACE_VS = `#version 300 es
precision highp float;
uniform sampler2D uFrameTex;
uniform vec2 uRes;
uniform float uY;
uniform float uAmp;
uniform float uWidth;
uniform float uHalfX;
uniform float uOffset;
uniform float uSpan;
uniform float uTime;
uniform float uIdle;
out float vSide;
out float vI;
vec2 P(float i) {
  // A window of the waveform starting at the trigger point, so a steady tone stands still.
  float s = uOffset + i / 511.0 * uSpan;
  float w = texture(uFrameTex, vec2((s + 0.5) / 512.0, 0.25)).r;
  // Stopped: a slow standing wave breathes on the screen so it is never dead.
  float x = i / 511.0;
  w += uIdle * 0.22 * sin(x * 9.0 + uTime * 0.7) * sin(x * 3.1 - uTime * 0.23) * sin(3.14159 * x);
  return vec2(mix(-uHalfX, uHalfX, i / 511.0), uY + w * uAmp);
}
void main() {
  float i = float(gl_VertexID >> 1);
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec2 a = P(max(i - 1.0, 0.0));
  vec2 b = P(i);
  vec2 c = P(min(i + 1.0, 511.0));
  vec2 toPx = uRes * 0.5;
  vec2 t = (c - a) * toPx;
  t = length(t) > 1e-5 ? normalize(t) : vec2(1.0, 0.0);
  vec2 n = vec2(-t.y, t.x);
  vSide = side;
  vI = i / 511.0;
  gl_Position = vec4(b + n * side * uWidth / toPx, 0.0, 1.0);
}
`;

const TRACE_FS = `#version 300 es
precision highp float;
in float vSide;
in float vI;
out vec4 o;
${PALETTE_GLSL}
uniform float uGain;
uniform float uSoft;
void main() {
  float a = uSoft > 0.5 ? exp(-vSide * vSide * 3.0) : 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float ends = smoothstep(0.0, 0.06, vI) * smoothstep(1.0, 0.94, vI);
  vec3 col = mix(PAL_GLOW, PAL_PRIMARY, smoothstep(0.2, 0.8, vI) * 0.6);
  col = mix(col, vec3(1.0), uSoft > 0.5 ? 0.0 : 0.15);
  o = vec4(col * a * ends * uGain, 1.0);
}
`;

const FLASH_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
${NOISE_GLSL}
uniform vec2 uRes;
uniform float uHat;
uniform float uStep;
uniform float uHalfX;
uniform vec4 uSpark[${MAX_SPARKS}];

void main() {
  vec2 p = (vUv * uRes - 0.5 * uRes) / uRes.y;
  float px = 1.0 / uRes.y;
  vec2 c = vec2(0.0, ${TRACE_Y.toFixed(3)});
  vec3 col = vec3(0.0);
  // Hats: a row of small diamonds along the trace, a different few each step.
  float cellW = 0.045;
  float cx = floor(p.x / cellW);
  float pick = step(0.62, hash11(cx * 1.37 + uStep * 7.1));
  vec2 q = vec2(fract(p.x / cellW) - 0.5, (p.y - c.y + 0.16) / cellW);
  float dia = abs(q.x) + abs(q.y);
  col += PAL_GLOW * smoothstep(0.16, 0.08, dia) * pick * uHat * step(abs(p.x), uHalfX) * 1.2;
  // Sparks: note-ons rising from the trace, x from pitch.
  for (int i = 0; i < ${MAX_SPARKS}; i++) {
    vec4 s = uSpark[i];
    if (s.z <= 0.0) continue;
    float age = s.y;
    // Sparks leap up from the trace and fall back, drifting sideways a little.
    vec2 sp = vec2(s.x * uHalfX * 0.9 + age * 0.04 * sin(s.x * 31.0), c.y + 0.02 + age * 0.5 - age * age * 0.42);
    float size = mix(0.0022, 0.004, s.w) * (1.0 + age * 0.6);
    float d = length(p - sp);
    float f = exp(-age * (s.w > 0.5 ? 2.2 : 3.5)) * s.z;
    vec3 sc = s.w > 0.5 ? PAL_ACCENT : PAL_GLOW;
    col += sc * exp(-d * d / (size * size)) * f * 2.2;
  }
  o = vec4(col * 0.35, 1.0);
}
`;

const COMPOSE_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
${NOISE_GLSL}
${FRAME_TEX_GLSL}
uniform sampler2D uTrail;
uniform vec2 uRes;
uniform vec4 uPeak[16];
uniform float uTime;
uniform float uKick;
uniform float uLevel;
uniform float uHalfX;
uniform float uKickAge;
uniform float uSnareAge;
uniform float uSnareSpin;
uniform float uShapeScale;
uniform float uIdle;

float hexagon(vec2 p, float r) {
  const vec3 k = vec3(-0.866025404, 0.5, 0.577350269);
  p = abs(p);
  p -= 2.0 * min(dot(k.xy, p), 0.0) * k.xy;
  p -= vec2(clamp(p.x, -k.z * r, k.z * r), r);
  return length(p) * sign(p.y);
}

float peakAt(int i) { vec4 v = uPeak[i >> 2]; int k = i & 3; return k == 0 ? v.x : k == 1 ? v.y : k == 2 ? v.z : v.w; }

void main() {
  vec2 p = (vUv * uRes - 0.5 * uRes) / uRes.y;
  float px = 1.0 / uRes.y;
  // Ground: near-black with the palette's background lifting toward the centre.
  vec3 col = PAL_BG * (0.35 + 0.5 * exp(-dot(p, p) * 3.0));
  col += PAL_HORIZON * 0.05 * exp(-abs(p.y - ${TRACE_Y.toFixed(3)}) * 6.0) * (1.0 + uLevel);
  // Graticule: fine divisions and brighter axes, as on a scope's face.
  float div = 0.1;
  vec2 g = abs(fract(p / div + 0.5) - 0.5) * div;
  float grid = exp(-min(g.x, g.y) / (px * 0.8));
  vec2 ax = abs(p - vec2(0.0, ${TRACE_Y.toFixed(3)}));
  float axes = exp(-min(ax.x, ax.y) / (px * 0.9));
  float tick = (1.0 - step(0.006, ax.y)) * exp(-abs(fract(p.x / 0.02 + 0.5) - 0.5) * 0.02 / (px * 0.9));
  float inside = step(abs(p.x), uHalfX) * step(${BASE_Y.toFixed(3)} + 0.002, p.y);
  col += PAL_HORIZON * (grid * 0.045 + axes * 0.08 + tick * 0.1) * inside;

  col += texture(uTrail, vUv).rgb;

  // Kick: a thin ring that leaves the trace's centre, with a fainter echo inside it.
  vec2 c = vec2(0.0, ${TRACE_Y.toFixed(3)});
  float dc = length(p - c);
  float kr = (0.04 + sqrt(uKickAge) * 0.55) * uShapeScale;
  float kf = exp(-uKickAge * 4.0);
  col += PAL_ACCENT * exp(-abs(dc - kr) / (px * 1.3)) * kf * 1.6;
  col += PAL_ACCENT * exp(-abs(dc - kr * 0.72) / (px * 1.0)) * kf * 0.5;
  col += PAL_ACCENT * exp(-dc * 9.0) * kf * 0.25;
  // Snare: a turning hexagon, quicker and wider.
  float sr = (0.06 + sqrt(uSnareAge) * 0.5) * uShapeScale;
  float sf = exp(-uSnareAge * 7.0);
  float a = uSnareSpin + uSnareAge * 1.2;
  mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
  col += PAL_PRIMARY * exp(-abs(hexagon(rot * (p - c), sr)) / (px * 1.3)) * sf * 1.5;

  // Spectrum bars standing on the baseline, cut into segments, with peak caps.
  float base = ${BASE_Y.toFixed(3)};
  float maxH = 0.2;
  float u = (p.x + uHalfX) / (2.0 * uHalfX);
  if (u > 0.0 && u < 1.0) {
    float fi = u * 64.0;
    int bi = int(floor(fi));
    float inBar = fract(fi);
    float barMask = smoothstep(0.08, 0.16, inBar) * smoothstep(0.92, 0.84, inBar);
    float v = max(specAt(float(bi)), uIdle * (0.05 + 0.05 * sin(fi * 0.25 - uTime * 1.3)));
    float hgt = v * maxH;
    float y = p.y - base;
    vec3 barCol = mix(PAL_SECONDARY, PAL_PRIMARY, smoothstep(0.0, maxH, abs(y)));
    barCol = mix(barCol, PAL_ACCENT, smoothstep(0.75, 1.0, abs(y) / maxH) * 0.7);
    float seg = smoothstep(0.15, 0.3, fract(abs(y) / 0.0125)) ;
    if (y > 0.0) {
      float fill = step(y, hgt) * seg;
      col += barCol * fill * barMask * (0.9 + 0.8 * uKick * step(fi, 12.0));
      float pk = peakAt(bi) * maxH;
      col += PAL_ACCENT * exp(-abs(y - pk - 0.006) / (px * 1.2)) * barMask * 0.9;
    } else {
      // Reflection: the bars mirrored, faded with depth and rippled sideways.
      float ry = -y;
      float ripple = 0.004 * sin(ry * 90.0 - uTime * 3.0) * smoothstep(0.0, 0.05, ry);
      float fi2 = (u + ripple) * 64.0;
      int bi2 = int(floor(fi2));
      float in2 = fract(fi2);
      float m2 = smoothstep(0.08, 0.16, in2) * smoothstep(0.92, 0.84, in2);
      float h2 = max(specAt(float(bi2)), uIdle * (0.05 + 0.05 * sin(fi2 * 0.25 - uTime * 1.3))) * maxH;
      float fill = step(ry, h2) * seg;
      col += barCol * fill * m2 * 0.22 * exp(-ry * 9.0);
    }
  }
  // Baseline.
  col += mix(PAL_HORIZON, PAL_GLOW, 0.4) * exp(-abs(p.y - base) / (px * 1.2)) * step(abs(p.x), uHalfX + 0.02) * 0.8;
  o = vec4(col, 1.0);
}
`;

export const SCOPE_SOURCES: readonly string[] = [FULLSCREEN_VS, FADE_FS, TRACE_VS, TRACE_FS, FLASH_FS, COMPOSE_FS];

export function createScope(): VizScene {
  let fade: WebGLProgram | null = null;
  let trace: WebGLProgram | null = null;
  let flash: WebGLProgram | null = null;
  let compose: WebGLProgram | null = null;
  let tex: FrameTexture | null = null;
  let trails: [Target, Target] | null = null;
  let which = 0;
  let uF: Record<string, WebGLUniformLocation | null> = {};
  let uT: Record<string, WebGLUniformLocation | null> = {};
  let uX: Record<string, WebGLUniformLocation | null> = {};
  let uC: Record<string, WebGLUniformLocation | null> = {};
  const peaks = new Float32Array(64);
  const sparks = new Float32Array(MAX_SPARKS * 4);
  let lastTime = -1;
  let kickAge = 9;
  let snareAge = 9;
  let snareSpin = 0;
  let prevKick = 0;
  let prevSnare = 0;
  let fresh = true;
  let idle = 0;

  return {
    id: 'scope',
    label: 'Scope',
    init(gl) {
      fade = createProgram(gl, FULLSCREEN_VS, FADE_FS, 'scope fade');
      trace = createProgram(gl, TRACE_VS, TRACE_FS, 'scope trace');
      flash = createProgram(gl, FULLSCREEN_VS, FLASH_FS, 'scope flash');
      compose = createProgram(gl, FULLSCREEN_VS, COMPOSE_FS, 'scope compose');
      tex = createFrameTexture(gl);
      const hdr = halfFloatRenderable(gl);
      trails = [createTarget(gl, 1, 1, { hdr }), createTarget(gl, 1, 1, { hdr })];
      uF = uniforms(gl, fade, ['uPal', 'uPrev', 'uDecay', 'uDrift', 'uZoom', 'uTint']);
      uT = uniforms(gl, trace, ['uPal', 'uFrameTex', 'uRes', 'uY', 'uAmp', 'uWidth', 'uHalfX', 'uGain', 'uSoft', 'uOffset', 'uSpan', 'uTime', 'uIdle']);
      uX = uniforms(gl, flash, ['uPal', 'uRes', 'uHat', 'uStep', 'uHalfX', 'uSpark']);
      uC = uniforms(gl, compose, ['uPal', 'uFrameTex', 'uTrail', 'uRes', 'uPeak', 'uTime', 'uKick', 'uLevel', 'uHalfX', 'uKickAge', 'uSnareAge', 'uSnareSpin', 'uShapeScale', 'uIdle']);
      lastTime = -1;
      fresh = true;
    },
    render(gl, frame: VizFrame, palette: VizPalette, width, height) {
      if (!fade || !trace || !flash || !compose || !tex || !trails) return;
      const out = gl.getParameter(gl.FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
      const dt = lastTime < 0 ? 0 : frameDelta(lastTime, frame.time);
      lastTime = frame.time;
      // Persistence needs a real step even when the stage holds time still.
      const step = dt > 0 ? dt : 1 / 60;
      idle += ((frame.playing ? 0 : 1) - idle) * smoothing(step, 0.8);
      const lin = linearPalette(palette);
      const halfX = Math.min(0.46 * (width / height), 0.8);

      // Drum onsets: an impulse that jumps up starts a new shape.
      if (frame.kick > prevKick + 0.25 || (frame.kick > 0.92 && kickAge > 0.2)) kickAge = 0;
      else kickAge += step;
      if (frame.snare > prevSnare + 0.25 || (frame.snare > 0.9 && snareAge > 0.15)) {
        snareAge = 0;
        snareSpin += 0.7;
      } else snareAge += step;
      prevKick = frame.kick;
      prevSnare = frame.snare;

      for (let i = 0; i < 64; i++) {
        const v = frame.spectrum[i] ?? 0;
        peaks[i] = v > peaks[i]! ? v : Math.max(v, peaks[i]! - step * 0.25);
      }
      sparks.fill(0);
      let n = 0;
      for (let i = 0; i < frame.notes.length && n < MAX_SPARKS; i++) {
        const note = frame.notes[i]!;
        const lead = note.role === 'lead';
        if ((!lead && note.role !== 'arp') || note.age > (lead ? 1.6 : 0.8)) continue;
        sparks[n * 4] = Math.max(-1, Math.min(1, (note.pitch - 72) / 18));
        sparks[n * 4 + 1] = note.age;
        sparks[n * 4 + 2] = note.velocity;
        sparks[n * 4 + 3] = lead ? 1 : 0;
        n++;
      }

      const prev = trails[which]!;
      const next = trails[1 - which]!;
      if (prev.width !== width || prev.height !== height) {
        resizeTarget(gl, prev, width, height);
        resizeTarget(gl, next, width, height);
        fresh = true;
      }
      if (fresh) {
        for (const t of trails) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
          gl.clearColor(0, 0, 0, 1);
          gl.clear(gl.COLOR_BUFFER_BIT);
        }
        fresh = false;
      }

      // Trigger: the steepest rising zero crossing in the first quarter, as a scope locks on.
      let trig = 0;
      let best = 0;
      const wave = frame.wave;
      for (let i = 1; i < 128 && i < wave.length; i++) {
        const a = wave[i - 1]!;
        const b = wave[i]!;
        if (a < 0 && b >= 0 && b - a > best) {
          best = b - a;
          trig = i;
        }
      }

      tex.update(gl, frame);
      gl.viewport(0, 0, width, height);

      // 1. Fade the old light into the next buffer.
      gl.bindFramebuffer(gl.FRAMEBUFFER, next.fb);
      gl.disable(gl.BLEND);
      gl.useProgram(fade);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, prev.tex);
      gl.uniform1i(uF.uPrev!, 0);
      gl.uniform3fv(uF.uPal!, lin);
      gl.uniform1f(uF.uDecay!, Math.exp(-step * 4.2));
      gl.uniform2f(uF.uDrift!, 0, dt * 0.035);
      gl.uniform1f(uF.uZoom!, 1 - dt * 0.03);
      gl.uniform1f(uF.uTint!, Math.min(1, step * 1.5));
      drawFullscreen(gl);

      // 2. New light: drum shapes, sparks, then the trace, all added.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(flash);
      gl.uniform3fv(uX.uPal!, lin);
      gl.uniform2f(uX.uRes!, width, height);
      gl.uniform1f(uX.uHat!, frame.hat);
      gl.uniform1f(uX.uStep!, Math.floor(frame.beat * 4));
      gl.uniform1f(uX.uHalfX!, halfX);
      gl.uniform4fv(uX.uSpark!, sparks);
      // The shapes are drawn at a fraction of full brightness: the buffer integrates them over
      // frames, so this sets their trail, not their peak.
      drawFullscreen(gl);

      gl.useProgram(trace);
      gl.bindTexture(gl.TEXTURE_2D, tex.tex);
      gl.uniform1i(uT.uFrameTex!, 0);
      gl.uniform3fv(uT.uPal!, lin);
      gl.uniform2f(uT.uRes!, width, height);
      gl.uniform1f(uT.uY!, TRACE_Y * 2);
      gl.uniform1f(uT.uAmp!, 0.42);
      gl.uniform1f(uT.uHalfX!, (halfX * 2 * height) / width);
      gl.uniform1f(uT.uOffset!, trig);
      gl.uniform1f(uT.uTime!, frame.time);
      gl.uniform1f(uT.uIdle!, idle);
      // Fewer samples across a narrow screen, so the wave keeps its shape on a phone.
      gl.uniform1f(uT.uSpan!, Math.max(96, Math.min(380, 300 * halfX)));
      const scale = Math.min(width, height) / 720;
      const gain = 0.6 + frame.level * 0.8;
      gl.uniform1f(uT.uWidth!, 9 * scale);
      gl.uniform1f(uT.uGain!, 0.022 * gain);
      gl.uniform1f(uT.uSoft!, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 1024);
      gl.uniform1f(uT.uWidth!, Math.max(1.2, 1.6 * scale));
      gl.uniform1f(uT.uGain!, 0.03 * gain);
      gl.uniform1f(uT.uSoft!, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 1024);
      gl.disable(gl.BLEND);

      // 3. Compose onto the stage's target.
      gl.bindFramebuffer(gl.FRAMEBUFFER, out);
      gl.useProgram(compose);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex.tex);
      gl.uniform1i(uC.uFrameTex!, 0);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, next.tex);
      gl.uniform1i(uC.uTrail!, 1);
      gl.uniform3fv(uC.uPal!, lin);
      gl.uniform2f(uC.uRes!, width, height);
      gl.uniform4fv(uC.uPeak!, peaks);
      gl.uniform1f(uC.uTime!, frame.time);
      gl.uniform1f(uC.uKick!, frame.kick);
      gl.uniform1f(uC.uLevel!, frame.level);
      gl.uniform1f(uC.uHalfX!, halfX);
      gl.uniform1f(uC.uKickAge!, kickAge);
      gl.uniform1f(uC.uSnareAge!, snareAge);
      gl.uniform1f(uC.uSnareSpin!, snareSpin);
      gl.uniform1f(uC.uShapeScale!, Math.min(1, halfX / 0.7));
      gl.uniform1f(uC.uIdle!, idle);
      drawFullscreen(gl);

      // 4. The live trace on top, crisp: the persistence holds only its afterglow.
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(trace);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex.tex);
      gl.uniform1f(uT.uWidth!, 7 * scale);
      gl.uniform1f(uT.uGain!, 0.25 * gain);
      gl.uniform1f(uT.uSoft!, 1);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 1024);
      gl.uniform1f(uT.uWidth!, Math.max(1.0, 1.3 * scale));
      gl.uniform1f(uT.uGain!, 2.2 * gain);
      gl.uniform1f(uT.uSoft!, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 1024);
      gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, null);
      which = 1 - which;
    },
    dispose(gl) {
      for (const p of [fade, trace, flash, compose]) if (p) gl.deleteProgram(p);
      tex?.dispose(gl);
      if (trails) {
        deleteTarget(gl, trails[0]);
        deleteTarget(gl, trails[1]);
      }
      fade = trace = flash = compose = null;
      tex = null;
      trails = null;
    },
  };
}
