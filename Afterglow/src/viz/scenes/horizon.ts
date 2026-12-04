// Scene "horizon": a night drive toward a low banded sun. One full-screen fragment pass draws,
// back to front: a sky whose low band takes its hue from the chord under the playhead, stars that
// flash on the hats, lead notes falling as meteors (placed by pitch), the sun (swells and flares
// on the kick), drifting cloud bars across it, a far ridge whose skyline is the spectrum (low
// notes at the edges, highs in the middle so the sun stays clear), near dark hills, and the floor
// grid racing in at a speed tied to the tempo with a light wave per beat and brightness on the
// bass.
//
// Before changing: positional motion comes only from frame.beat and frame.time (the stage
// freezes both for reduced motion); everything else may only change brightness, size or colour.

import { type VizFrame, type VizPalette, type VizScene } from '../../contracts';
import { FRAME_TEX_GLSL, FULLSCREEN_VS, NOISE_GLSL, PALETTE_GLSL, createFrameTexture, createProgram, drawFullscreen, frameDelta, linearPalette, smoothing, type FrameTexture, uniforms } from '../gl';

const MAX_METEORS = 8;

const FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
${NOISE_GLSL}
${FRAME_TEX_GLSL}
uniform vec2 uRes;
uniform float uTime;
uniform float uScroll;
uniform float uBeatPhase;
uniform float uKick;
uniform float uSnare;
uniform float uHat;
uniform float uLow;
uniform float uBass;
uniform float uLevel;
uniform float uStep;
uniform vec3 uSky;
uniform vec3 uCam;
uniform float uLive;
uniform vec4 uMeteor[${MAX_METEORS}];

const float HORIZON = -0.06;

// Height of the far ridge above the horizon at screen x: the spectrum mirrored about the centre,
// lows at the edges, with fixed mountain noise so it reads as land, not as bars.
float farRidge(float x, float halfW) {
  float ax = abs(x) / halfW;
  float edge = smoothstep(0.12, 0.95, ax);
  float band = mix(46.0, 3.0, clamp(ax, 0.0, 1.0));
  float spec = specAt(band);
  float rock = noise1(x * 7.0 + 3.0) * 0.6 + noise1(x * 19.0) * 0.25 + noise1(x * 53.0) * 0.08;
  return edge * (0.018 + rock * 0.06 + spec * 0.2) + 0.004;
}

float nearRidge(float x, float halfW) {
  float ax = abs(x) / halfW;
  float edge = smoothstep(0.35, 1.1, ax);
  float n = noise1(x * 3.1 + 11.0) * 0.7 + noise1(x * 9.0 + 2.0) * 0.3;
  return edge * (0.02 + n * 0.09) - 0.004;
}

vec3 sun(vec2 p, vec2 c, float r, inout float cover) {
  vec2 q = p - c;
  float d = length(q);
  float px = 1.0 / uRes.y;
  float disc = 1.0 - smoothstep(r - 1.5 * px, r + 1.5 * px, d);
  // Bands cut into the lower half, wider toward the bottom, sliding down with the music.
  float y = (q.y / r);
  float bandPos = y * 9.0 + uScroll * 0.25;
  float gap = smoothstep(0.45, -0.7, y) * 0.7;
  float f = fract(bandPos);
  float bpx = 9.0 * px / r;
  float cut = smoothstep(gap - bpx, gap + bpx, f);
  cut = mix(1.0, cut, step(y, 0.45));
  float m = disc * cut;
  cover = disc * mix(0.55, 1.0, cut);
  float t = clamp(y * 0.5 + 0.5, 0.0, 1.0);
  vec3 col = mix(PAL_PRIMARY, PAL_SECONDARY, smoothstep(0.25, 0.7, t));
  col = mix(col, PAL_ACCENT, smoothstep(0.78, 1.0, t));
  col *= 1.05 + uKick * 0.9;
  float corona = exp(-max(d - r, 0.0) / (r * (0.35 + 0.25 * uKick))) * (1.0 - disc);
  return col * m + mix(PAL_SECONDARY, PAL_PRIMARY, 0.5) * corona * (0.22 + 0.45 * uKick);
}

float segment(vec2 p, vec2 a, vec2 b, out float h) {
  vec2 pa = p - a, ba = b - a;
  h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec2 frag = vUv * uRes;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  float aspect = uRes.x / uRes.y;
  float halfW = 0.5 * aspect;
  float px = 1.0 / uRes.y;
  p.x += uCam.x * min(1.0, aspect);
  float h = p.y - HORIZON;
  vec3 col = vec3(0.0);

  if (h > 0.0) {
    // Sky: deep background above, a hot band on the horizon tinted by the chord.
    float up = smoothstep(0.0, 0.42, h);
    vec3 band = mix(PAL_HORIZON, uSky, 0.5);
    col = mix(band * 0.55, PAL_BG * 0.45, pow(up, 0.45));
    col += uSky * exp(-h * 14.0) * (0.18 + 0.2 * uLevel);
    col += PAL_HORIZON * exp(-h * 50.0) * 0.5;

    // Stars: a sparse jittered grid; each twinkles idly, a changing subset flashes on the hats.
    vec2 sg = p * vec2(46.0, 46.0) + vec2(uTime * 0.05, 0.0);
    vec2 cell = floor(sg);
    vec2 jitter = vec2(hash21(cell), hash21(cell + 7.3));
    float has = step(0.72, hash21(cell + 3.1));
    vec2 sp = (cell + 0.2 + 0.6 * jitter);
    float sd = length(sg - sp) / (46.0 * px);
    float mag = hash21(cell + 5.9);
    float twinkle = 0.35 + 0.3 * sin(uTime * (1.0 + jitter.x * 2.0) + jitter.y * 40.0);
    float flash = uHat * step(0.6, fract(hash21(cell + 1.7) * 13.0 + uStep * 0.618));
    float size = 0.7 + mag * 0.9 + flash * 0.8;
    float star = has * exp(-sd * sd / (size * size)) * (twinkle * (0.4 + mag) + flash * 2.5) * smoothstep(0.03, 0.25, h);
    col += mix(PAL_GLOW, vec3(1.0), 0.6) * star;

    // Meteors: one per recent lead note, x from pitch, falling and fading with age.
    for (int i = 0; i < ${MAX_METEORS}; i++) {
      vec4 m = uMeteor[i];
      if (m.w <= 0.0) continue;
      float age = m.z;
      vec2 head = vec2(m.x * halfW * 0.85, 0.46 - m.y * 0.12) + vec2(-0.16, -0.22) * age;
      vec2 tail = head + vec2(0.16, 0.22) * (0.25 + age * 0.4);
      float t;
      float d = segment(p, head, tail, t);
      float fade = exp(-age * 2.2) * m.w;
      float core = exp(-d * d / (px * px * 3.0)) * (1.0 - t);
      col += mix(PAL_ACCENT, vec3(1.0), 0.3) * core * fade * 2.5;
      col += PAL_ACCENT * exp(-length(p - head) * 60.0) * fade * 0.6;
    }

    // Sun.
    float r = min(0.26, 0.3 * aspect) * (1.0 + 0.045 * uKick);
    vec2 c = vec2(0.0, HORIZON + r * 0.42);
    float cover;
    vec3 s = sun(p, c, r, cover);
    col = col * (1.0 - cover) + s;

    // Cloud bars drifting across the sun, lit from below.
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      float cy = HORIZON + r * (0.55 + fi * 0.32) + 0.004 * sin(uTime * 0.2 + fi);
      float len = noise1(p.x * (2.5 + fi) / max(r * 3.0, 0.3) + uTime * (0.03 + fi * 0.015) + fi * 9.0);
      float thick = (0.0025 + 0.0018 * fi) * smoothstep(0.5, 0.75, len) * 2.0;
      float dy = abs(p.y - cy);
      float body = (1.0 - smoothstep(thick - px, thick + px, dy)) * smoothstep(0.0, px, thick) * exp(-pow(p.x / (r * 1.8), 2.0));
      vec3 lit = PAL_BG * 0.3 + PAL_PRIMARY * 0.35 * smoothstep(thick, -thick, p.y - cy);
      col = mix(col, lit, body * 0.95);
    }

    // Far ridge: dark land with a bright skyline and two faint contour lines.
    float fr = farRidge(p.x, halfW);
    if (h < fr) {
      float k = h / max(fr, 1e-4);
      vec3 land = mix(PAL_HORIZON * 0.18, PAL_BG * 0.35, k);
      float contour = 0.0;
      for (int i = 1; i < 3; i++) {
        float lv = fr * (float(i) / 3.0);
        contour += exp(-abs(h - lv) / (px * 1.2)) * 0.25;
      }
      col = land + PAL_GLOW * contour * (0.4 + uLevel);
    }
    float rim = exp(-abs(h - fr) / (px * 1.4));
    col += mix(PAL_GLOW, PAL_ACCENT, specAt(mix(46.0, 3.0, abs(p.x) / halfW)) * 0.6) * rim * (0.9 + 1.2 * uLevel);

    // Near hills: silhouettes framing the edges.
    float nr = nearRidge(p.x + 0.3 * halfW, halfW);
    if (h < nr) col = mix(PAL_BG * 0.25, PAL_HORIZON * 0.1, 1.0 - h / max(nr, 1e-4));
    col += PAL_PRIMARY * exp(-abs(h - nr) / (px * 1.0)) * 0.5 * step(0.003, nr);
  } else {
    // Floor: perspective grid. z is distance, x world across.
    float camH = uCam.y;
    float z = camH / max(-h, 1e-4);
    float wx = p.x * z;
    float wz = z + uScroll;
    vec2 g = vec2(wx * 1.4, wz);
    vec2 fw = fwidth(g);
    vec2 gd = abs(fract(g + 0.5) - 0.5) / max(fw, vec2(1e-5));
    float lineX = 1.0 - min(gd.x, 1.0);
    float lineZ = 1.0 - min(gd.y, 1.0);
    float fadeX = clamp(1.0 - fw.x * 1.2, 0.0, 1.0);
    float fadeZ = clamp(1.0 - fw.y * 1.2, 0.0, 1.0);
    float grid = max(lineX * fadeX, lineZ * fadeZ);
    // A faint sub-grid fills the near floor.
    vec2 g4 = g * 4.0;
    vec2 fw4 = fwidth(g4);
    vec2 gd4 = abs(fract(g4 + 0.5) - 0.5) / max(fw4, vec2(1e-5));
    float sub = (1.0 - min(min(gd4.x, gd4.y), 1.0)) * clamp(1.0 - max(fw4.x, fw4.y) * 1.5, 0.0, 1.0);
    float glowLines = max(exp(-gd.x * 0.35) * fadeX, exp(-gd.y * 0.35) * fadeZ);
    // A wave of light leaves the camera on each beat; the whole grid lifts with the bass.
    float wave = exp(-pow((z - (1.5 + pow(uBeatPhase, 0.8) * 26.0)) * 0.35, 2.0)) * uKick * uLive;
    float intensity = 0.55 + uBass * 1.6 + uLow * 0.6 + wave * 2.5;
    float fog = exp(-z * 0.055);
    vec3 lineCol = mix(PAL_PRIMARY, PAL_GLOW, smoothstep(2.0, 30.0, z));
    col = mix(PAL_HORIZON * 0.25, PAL_BG * 0.5, smoothstep(0.0, 0.25, -h));
    col += lineCol * (grid * 1.1 + glowLines * 0.18 + sub * 0.12) * intensity * mix(0.25, 1.0, fog);
    // A glossy floor: the sky band and the sun's colour mirrored faintly near the horizon.
    col += mix(PAL_HORIZON, uSky, 0.5) * exp(h * 9.0) * 0.12;
    // The sun's reflection: a broken vertical streak on the floor.
    float streak = exp(-abs(p.x) * 7.0 / (1.0 + (-h) * 2.0)) * exp(h * 5.0);
    float breakup = smoothstep(0.2, 0.8, noise1(z * 6.0 + uScroll * 0.6));
    col += mix(PAL_SECONDARY, PAL_PRIMARY, 0.4) * streak * breakup * (0.4 + 0.4 * uKick);
    col += PAL_HORIZON * exp(h * 60.0) * 0.5;
  }

  // The horizon line itself.
  col += mix(PAL_HORIZON, PAL_ACCENT, 0.3) * exp(-abs(h) / (px * 1.2)) * (0.7 + 0.6 * uKick);
  o = vec4(col, 1.0);
}
`;

export const HORIZON_SOURCES: readonly string[] = [FULLSCREEN_VS, FS];

export function createHorizon(): VizScene {
  let prog: WebGLProgram | null = null;
  let tex: FrameTexture | null = null;
  let u: Record<string, WebGLUniformLocation | null> = {};
  const meteors = new Float32Array(MAX_METEORS * 4);
  const sky = new Float32Array(3);
  let lastTime = -1;
  let idle = 0;
  let live = 0;
  let skyInit = false;

  return {
    id: 'horizon',
    label: 'Horizon',
    init(gl) {
      prog = createProgram(gl, FULLSCREEN_VS, FS, 'horizon');
      tex = createFrameTexture(gl);
      u = uniforms(gl, prog, ['uPal', 'uFrameTex', 'uRes', 'uTime', 'uScroll', 'uBeatPhase', 'uKick', 'uSnare', 'uHat', 'uLow', 'uBass', 'uLevel', 'uStep', 'uSky', 'uCam', 'uLive', 'uMeteor']);
      lastTime = -1;
      skyInit = false;
    },
    render(gl, frame: VizFrame, palette: VizPalette, width, height) {
      if (!prog || !tex) return;
      const dt = lastTime < 0 ? 0 : frameDelta(lastTime, frame.time);
      lastTime = frame.time;
      // Idle scroll so the grid still creeps forward while stopped; it never runs while playing,
      // so the beat lock holds.
      if (!frame.playing) idle += dt * 0.35;
      live += ((frame.playing ? 1 : 0) - live) * smoothing(dt, 0.4);

      // Sky tint: the chord root walked round the circle of fifths, between primary and glow.
      const lin = linearPalette(palette);
      const fifths = ((frame.chordRoot * 7) % 12) / 12;
      const w = 0.5 + 0.5 * Math.cos(fifths * Math.PI * 2);
      const k = skyInit ? smoothing(dt, 0.6) : 1;
      skyInit = true;
      for (let c = 0; c < 3; c++) {
        const target = lin[6 + c]! * w + lin[15 + c]! * (1 - w);
        sky[c] = sky[c]! + (target - sky[c]!) * k;
      }

      // Meteors from the newest lead notes.
      meteors.fill(0);
      let m = 0;
      const notes = frame.notes;
      for (let i = 0; i < notes.length && m < MAX_METEORS; i++) {
        const n = notes[i]!;
        if (n.role !== 'lead' || n.age > 1.6) continue;
        const x = Math.max(-1, Math.min(1, (n.pitch - 78) / 14));
        meteors[m * 4] = x;
        meteors[m * 4 + 1] = ((n.pitch * 7) % 5) / 5;
        meteors[m * 4 + 2] = n.age;
        meteors[m * 4 + 3] = n.velocity;
        m++;
      }

      let bass = 0;
      for (let i = 0; i < frame.roles.length; i++) if (frame.roles[i] === 'bass') bass = Math.max(bass, frame.levels[i] ?? 0);

      tex.update(gl, frame);
      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex.tex);
      gl.uniform1i(u.uFrameTex!, 0);
      gl.uniform3fv(u.uPal!, lin);
      gl.uniform2f(u.uRes!, width, height);
      gl.uniform1f(u.uTime!, frame.time);
      gl.uniform1f(u.uScroll!, frame.beat * 0.5 + idle);
      gl.uniform1f(u.uBeatPhase!, frame.beatPhase);
      gl.uniform1f(u.uKick!, frame.kick);
      gl.uniform1f(u.uSnare!, frame.snare);
      gl.uniform1f(u.uHat!, frame.hat);
      gl.uniform1f(u.uLow!, frame.low);
      gl.uniform1f(u.uBass!, bass);
      gl.uniform1f(u.uLevel!, frame.level);
      gl.uniform1f(u.uStep!, Math.floor(frame.beat * 4));
      gl.uniform3fv(u.uSky!, sky);
      const sway = Math.sin(frame.beat * Math.PI / 16) * 0.05 + Math.sin(frame.time * 0.11) * 0.02;
      gl.uniform3f(u.uCam!, sway, 0.21 + 0.008 * Math.sin(frame.time * 0.23), 0);
      gl.uniform1f(u.uLive!, live);
      gl.uniform4fv(u.uMeteor!, meteors);
      drawFullscreen(gl);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    dispose(gl) {
      if (prog) gl.deleteProgram(prog);
      tex?.dispose(gl);
      prog = null;
      tex = null;
    },
  };
}
