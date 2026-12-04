// Scene "lattice": a field of neon columns, one lane per track in the track's role colour, six
// columns across each lane and 48 rows deep. The front row is now: each sixteenth note it slides
// back and a new row forms, so the field is the song's recent history receding into the haze.
// Melodic notes raise the column for their pitch class in their lane; the drum lane lays the kick
// in its middle, the snare beside it and the hats at its edges, so the pattern is readable. Each
// snare sends a shock ring across the floor that lifts the columns it passes. The camera drifts
// with the bars.
//
// Before changing: positional motion (camera, the rows sliding back) comes only from frame.beat
// and frame.time, which the stage freezes for reduced motion. The history texture's rows advance
// on sixteenth-note steps, not on frames, so the field moves at the song's speed on any display.

import { type TrackRole, type VizFrame, type VizPalette, type VizScene } from '../../contracts';
import { FULLSCREEN_VS, NOISE_GLSL, PALETTE_GLSL, createProgram, drawFullscreen, frameDelta, linearPalette, roleColor, smoothing, uniforms } from '../gl';

const COLS = 6;
const ROWS = 48;
const MAX_LANES = 8;
const CELL = 1.0;
const GAP = 1.6;
const TEX_W = MAX_LANES * COLS;

const COMMON = `
uniform sampler2D uHist;
uniform float uHead;
uniform float uLanes;
uniform float uFrac;
uniform float uRing;
uniform float uRingAmp;
float laneWidth() { return float(${COLS}) * ${CELL.toFixed(2)}; }
float fieldWidth() { return uLanes * laneWidth() + (uLanes - 1.0) * ${GAP.toFixed(2)}; }
float histAt(float lane, float col, float row) {
  float y = mod(uHead - row + float(${ROWS * 4}), float(${ROWS}));
  return texelFetch(uHist, ivec2(int(lane) * ${COLS} + int(col), int(y)), 0).r;
}
`;

const BOX_VS = `#version 300 es
precision highp float;
${PALETTE_GLSL}
${COMMON}
uniform mat4 uViewProj;
uniform vec3 uLaneCol[${MAX_LANES}];
uniform float uTime;
uniform float uBreath;
out vec3 vLocal;
out vec3 vWorld;
flat out vec3 vNormal;
flat out vec3 vCol;
flat out float vV;
flat out float vRow;

const vec3 CUBE[30] = vec3[30](
  vec3(1,0,0), vec3(1,1,0), vec3(1,1,1), vec3(1,0,0), vec3(1,1,1), vec3(1,0,1),
  vec3(0,0,1), vec3(0,1,1), vec3(0,1,0), vec3(0,0,1), vec3(0,1,0), vec3(0,0,0),
  vec3(0,1,1), vec3(1,1,1), vec3(1,1,0), vec3(0,1,1), vec3(1,1,0), vec3(0,1,0),
  vec3(0,0,1), vec3(1,0,1), vec3(1,1,1), vec3(0,0,1), vec3(1,1,1), vec3(0,1,1),
  vec3(1,0,0), vec3(0,0,0), vec3(0,1,0), vec3(1,0,0), vec3(0,1,0), vec3(1,1,0)
);
const vec3 NORMALS[5] = vec3[5](vec3(1,0,0), vec3(-1,0,0), vec3(0,1,0), vec3(0,0,1), vec3(0,0,-1));

void main() {
  int inst = gl_InstanceID;
  int lanes = int(uLanes);
  float col = float(inst % ${COLS});
  float lane = float((inst / ${COLS}) % lanes);
  float row = float(inst / (${COLS} * lanes));
  float v = histAt(lane, col, row);
  float x = -0.5 * fieldWidth() + lane * (laneWidth() + ${GAP.toFixed(2)}) + (col + 0.5) * ${CELL.toFixed(2)};
  float z = -(row + uFrac) * ${CELL.toFixed(2)};
  // Idle breathing keeps the field alive when the song is stopped.
  float breath = uBreath * (0.5 + 0.5 * sin(uTime * 0.9 + x * 0.35 + z * 0.22)) * 0.5;
  float d = length(vec2(x, z));
  float ring = uRingAmp * exp(-pow((d - uRing) / 1.6, 2.0));
  float h = 0.1 + v * 4.2 + breath + ring * 1.6;
  vec3 c = CUBE[gl_VertexID];
  vec3 local = c;
  vec3 world = vec3(x, 0.0, z) + (c - vec3(0.5, 0.0, 0.5)) * vec3(0.8 * ${CELL.toFixed(2)}, h, 0.8 * ${CELL.toFixed(2)});
  vLocal = local;
  vWorld = world;
  vNormal = NORMALS[gl_VertexID / 6];
  vCol = uLaneCol[int(lane)];
  vV = clamp(v + ring * 0.5 + breath * 0.3, 0.0, 1.5);
  vRow = row + uFrac;
  gl_Position = uViewProj * vec4(world, 1.0);
}
`;

const BOX_FS = `#version 300 es
precision highp float;
${PALETTE_GLSL}
in vec3 vLocal;
in vec3 vWorld;
flat in vec3 vNormal;
flat in vec3 vCol;
flat in float vV;
flat in float vRow;
out vec4 o;
uniform vec3 uEye;
uniform vec3 uFog;
uniform float uKick;

float edgeLine(vec2 f) {
  vec2 w = fwidth(f);
  vec2 e = min(f, 1.0 - f) / max(w, vec2(1e-5));
  float m = min(e.x, e.y);
  float fade = clamp(1.6 - max(w.x, w.y) * 6.0, 0.0, 1.0);
  return (1.0 - smoothstep(0.6, 1.6, m)) * fade;
}

void main() {
  vec2 f = abs(vNormal.x) > 0.5 ? vLocal.yz : abs(vNormal.y) > 0.5 ? vLocal.xz : vLocal.xy;
  float edge = edgeLine(f);
  float top = step(0.5, vNormal.y);
  float lit = 0.35 + 0.65 * vLocal.y;
  vec3 body = PAL_BG * 0.3 + vCol * (0.025 + 0.14 * vV) * lit;
  vec3 cap = vCol * (0.12 + 1.5 * vV) * (1.0 + 0.3 * uKick);
  vec3 col = mix(body, cap, top);
  col += vCol * edge * (0.25 + 1.2 * vV);
  float dist = length(vWorld - uEye);
  float fog = 1.0 - exp(-dist * 0.017);
  col *= exp(-vRow * 0.018);
  col = mix(col, uFog, fog);
  o = vec4(col, 1.0);
}
`;

const FLOOR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
${NOISE_GLSL}
${COMMON}
uniform mat4 uInvViewProj;
uniform vec3 uEye;
uniform vec3 uLaneCol[${MAX_LANES}];
uniform vec3 uFog;
uniform vec3 uSky;
uniform float uKick;
uniform float uLevel;
uniform float uTime;

vec3 laneColAt(float lane) {
  int i = int(clamp(lane, 0.0, float(${MAX_LANES - 1})));
  return uLaneCol[i];
}

void main() {
  vec4 a = uInvViewProj * vec4(vUv * 2.0 - 1.0, -1.0, 1.0);
  vec4 b = uInvViewProj * vec4(vUv * 2.0 - 1.0, 1.0, 1.0);
  vec3 ro = a.xyz / a.w;
  vec3 rd = normalize(b.xyz / b.w - ro);
  // Sky: the fog colour at the horizon rising into the background, a band of chord colour.
  float up = rd.y;
  vec3 sky = mix(uFog, PAL_BG * 0.35, smoothstep(0.0, 0.3, up));
  sky += uSky * exp(-max(up, 0.0) * 22.0) * (0.1 + 0.1 * uLevel);
  // Distant light pillars on the horizon, slow and faint.
  float az = atan(rd.x, -rd.z);
  float pill = pow(noise1(az * 18.0 + 4.0), 6.0) * exp(-max(up, 0.0) * 9.0) * step(0.0, up);
  sky += PAL_GLOW * pill * 0.12;
  // A few cold stars high up.
  vec2 sg = vec2(az * 60.0, up * 60.0);
  vec2 cell = floor(sg);
  float star = step(0.93, hash21(cell)) * exp(-dot(fract(sg) - 0.5, fract(sg) - 0.5) * 60.0);
  sky += mix(PAL_GLOW, vec3(1.0), 0.5) * star * smoothstep(0.05, 0.3, up) * 0.8;
  vec3 col = sky;
  if (rd.y < -1e-4) {
    float t = -uEye.y / rd.y;
    vec3 p = uEye + rd * t;
    float lw = laneWidth() + ${GAP.toFixed(2)};
    float fx = p.x + 0.5 * fieldWidth();
    float lane = floor(fx / lw);
    float inLane = fx - lane * lw;
    float row = -p.z / ${CELL.toFixed(2)} - uFrac;
    vec3 floorCol = PAL_BG * 0.22;
    // Glow pools under the columns, sampled smoothly from the history.
    if (lane >= 0.0 && lane < uLanes && row > -1.5 && row < float(${ROWS})) {
      float c = clamp(inLane / ${CELL.toFixed(2)} - 0.5, 0.0, float(${COLS - 1}));
      float c0 = floor(c);
      float r0 = floor(max(row, 0.0));
      float v = mix(histAt(lane, c0, r0), histAt(lane, min(c0 + 1.0, float(${COLS - 1})), r0), fract(c));
      float inside = smoothstep(-0.4, 0.4, inLane) * smoothstep(laneWidth() + 0.4, laneWidth() - 0.4, inLane);
      floorCol += laneColAt(lane) * v * 0.35 * inside * smoothstep(-1.5, 0.0, row);
      // Lane rails.
      float rail = min(abs(inLane + 0.3), abs(inLane - laneWidth() - 0.3));
      floorCol += laneColAt(lane) * exp(-rail / max(fwidth(inLane) * 1.2, 1e-4)) * 0.18;
    }
    // Floor grid.
    vec2 g = vec2(p.x, p.z);
    vec2 gw = fwidth(g);
    vec2 gd = abs(fract(g + 0.5) - 0.5) / max(gw, vec2(1e-5));
    float grid = (1.0 - min(min(gd.x, gd.y), 1.0)) * clamp(1.0 - max(gw.x, gw.y) * 1.5, 0.0, 1.0);
    floorCol += PAL_HORIZON * grid * 0.08;
    // Shock ring from the front centre.
    float d = length(p.xz);
    float ring = exp(-abs(d - uRing) / 0.35) * uRingAmp;
    floorCol += PAL_ACCENT * ring * 1.4;
    // The front edge breathes with the kick.
    floorCol += PAL_PRIMARY * exp(-abs(p.z - 0.6) * 1.2) * uKick * 0.25;
    float fog = 1.0 - exp(-t * 0.017);
    // Beyond the field the floor sinks into the dark before the haze takes it.
    floorCol *= mix(1.0, 0.35, smoothstep(float(${ROWS}) * 0.6, float(${ROWS}) * 1.3, -p.z));
    col = mix(floorCol, uFog, fog);
  }
  o = vec4(col, 1.0);
}
`;

export const LATTICE_SOURCES: readonly string[] = [FULLSCREEN_VS, BOX_VS, BOX_FS, FLOOR_FS];

// --- small matrix helpers on preallocated arrays (column-major, as WebGL expects) ---

function perspective(out: Float32Array, fovy: number, aspect: number, near: number, far: number): void {
  const f = 1 / Math.tan(fovy / 2);
  out.fill(0);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
}

function lookAt(out: Float32Array, ex: number, ey: number, ez: number, tx: number, ty: number, tz: number): void {
  let zx = ex - tx, zy = ey - ty, zz = ez - tz;
  let l = Math.hypot(zx, zy, zz) || 1;
  zx /= l; zy /= l; zz /= l;
  // x = up(0,1,0) cross z
  let xx = zz, xy = 0, xz = -zx;
  l = Math.hypot(xx, xy, xz) || 1;
  xx /= l; xy /= l; xz /= l;
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  out[0] = xx; out[1] = yx; out[2] = zx; out[3] = 0;
  out[4] = xy; out[5] = yy; out[6] = zy; out[7] = 0;
  out[8] = xz; out[9] = yz; out[10] = zz; out[11] = 0;
  out[12] = -(xx * ex + xy * ey + xz * ez);
  out[13] = -(yx * ex + yy * ey + yz * ez);
  out[14] = -(zx * ex + zy * ey + zz * ez);
  out[15] = 1;
}

function multiply(out: Float32Array, a: Float32Array, b: Float32Array): void {
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] = a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!;
    }
  }
}

function invert(out: Float32Array, m: Float32Array): void {
  const a00 = m[0]!, a01 = m[1]!, a02 = m[2]!, a03 = m[3]!;
  const a10 = m[4]!, a11 = m[5]!, a12 = m[6]!, a13 = m[7]!;
  const a20 = m[8]!, a21 = m[9]!, a22 = m[10]!, a23 = m[11]!;
  const a30 = m[12]!, a31 = m[13]!, a32 = m[14]!, a33 = m[15]!;
  const b00 = a00 * a11 - a01 * a10, b01 = a00 * a12 - a02 * a10, b02 = a00 * a13 - a03 * a10;
  const b03 = a01 * a12 - a02 * a11, b04 = a01 * a13 - a03 * a11, b05 = a02 * a13 - a03 * a12;
  const b06 = a20 * a31 - a21 * a30, b07 = a20 * a32 - a22 * a30, b08 = a20 * a33 - a23 * a30;
  const b09 = a21 * a32 - a22 * a31, b10 = a21 * a33 - a23 * a31, b11 = a22 * a33 - a23 * a32;
  let det = b00 * b11 - b01 * b10 + b02 * b09 + b03 * b08 - b04 * b07 + b05 * b06;
  if (!det) { out.fill(0); return; }
  det = 1 / det;
  out[0] = (a11 * b11 - a12 * b10 + a13 * b09) * det;
  out[1] = (a02 * b10 - a01 * b11 - a03 * b09) * det;
  out[2] = (a31 * b05 - a32 * b04 + a33 * b03) * det;
  out[3] = (a22 * b04 - a21 * b05 - a23 * b03) * det;
  out[4] = (a12 * b08 - a10 * b11 - a13 * b07) * det;
  out[5] = (a00 * b11 - a02 * b08 + a03 * b07) * det;
  out[6] = (a32 * b02 - a30 * b05 - a33 * b01) * det;
  out[7] = (a20 * b05 - a22 * b02 + a23 * b01) * det;
  out[8] = (a10 * b10 - a11 * b08 + a13 * b06) * det;
  out[9] = (a01 * b08 - a00 * b10 - a03 * b06) * det;
  out[10] = (a30 * b04 - a31 * b02 + a33 * b00) * det;
  out[11] = (a21 * b02 - a20 * b04 - a23 * b00) * det;
  out[12] = (a11 * b07 - a10 * b09 - a12 * b06) * det;
  out[13] = (a00 * b09 - a01 * b07 + a02 * b06) * det;
  out[14] = (a31 * b01 - a30 * b03 - a32 * b00) * det;
  out[15] = (a20 * b03 - a21 * b01 + a22 * b00) * det;
}

/** Column (0..5) for a pitch: its pitch class, two to a column. */
function pitchCol(pitch: number): number {
  return Math.floor((((pitch % 12) + 12) % 12) / 2);
}

export function createLattice(): VizScene {
  let box: WebGLProgram | null = null;
  let floor: WebGLProgram | null = null;
  let hist: WebGLTexture | null = null;
  let uB: Record<string, WebGLUniformLocation | null> = {};
  let uF: Record<string, WebGLUniformLocation | null> = {};
  const row = new Float32Array(TEX_W);
  const accum = new Float32Array(TEX_W);
  const laneCol = new Float32Array(MAX_LANES * 3);
  const proj = new Float32Array(16);
  const view = new Float32Array(16);
  const viewProj = new Float32Array(16);
  const inv = new Float32Array(16);
  const fog = new Float32Array(3);
  const sky = new Float32Array(3);
  const laneRole: TrackRole[] = new Array<TrackRole>(MAX_LANES).fill('fx');
  let head = 0;
  let lastStep = -1;
  let lastTime = -1;
  let ringAge = 9;
  let prevSnare = 0;
  let breath = 0;
  let skyInit = false;

  function upload(gl: WebGL2RenderingContext, data: Float32Array): void {
    gl.bindTexture(gl.TEXTURE_2D, hist);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head, TEX_W, 1, gl.RED, gl.FLOAT, data);
  }

  return {
    id: 'lattice',
    label: 'Lattice',
    init(gl) {
      box = createProgram(gl, BOX_VS, BOX_FS, 'lattice boxes');
      floor = createProgram(gl, FULLSCREEN_VS, FLOOR_FS, 'lattice floor');
      hist = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, hist);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, TEX_W, ROWS, 0, gl.RED, gl.FLOAT, new Float32Array(TEX_W * ROWS));
      gl.bindTexture(gl.TEXTURE_2D, null);
      const common = ['uPal', 'uHist', 'uHead', 'uLanes', 'uFrac', 'uRing', 'uRingAmp', 'uLaneCol', 'uTime'] as const;
      uB = uniforms(gl, box, [...common, 'uViewProj', 'uBreath', 'uEye', 'uFog', 'uKick']);
      uF = uniforms(gl, floor, [...common, 'uInvViewProj', 'uEye', 'uFog', 'uSky', 'uKick', 'uLevel']);
      head = 0;
      lastStep = -1;
      lastTime = -1;
      skyInit = false;
    },
    render(gl, frame: VizFrame, palette: VizPalette, width, height) {
      if (!box || !floor || !hist) return;
      const dt = lastTime < 0 ? 0 : frameDelta(lastTime, frame.time);
      lastTime = frame.time;
      const lin = linearPalette(palette);
      const lanes = Math.max(1, Math.min(MAX_LANES, frame.levels.length));
      for (let l = 0; l < lanes; l++) {
        const role = frame.roles[l] ?? 'fx';
        laneRole[l] = role;
        roleColor(role, palette, laneCol, l * 3);
      }

      // This frame's row: levels shaped across each lane, notes on their pitch columns.
      row.fill(0);
      for (let l = 0; l < lanes; l++) {
        const lv = Math.min(1, Math.max(0, frame.levels[l] ?? 0));
        const o = l * COLS;
        if (laneRole[l] === 'drums') {
          const k = frame.kick, s = frame.snare, h = frame.hat;
          row[o] = h * 0.55; row[o + 5] = h * 0.55;
          row[o + 1] = s * 0.85; row[o + 4] = s * 0.85;
          row[o + 2] = k; row[o + 3] = k;
        } else {
          for (let c = 0; c < COLS; c++) row[o + c] = lv * (0.22 + 0.12 * Math.sin(((c + 0.5) / COLS) * Math.PI));
        }
      }
      const stepSeconds = 15 / Math.max(30, frame.bpm);
      for (let i = 0; i < frame.notes.length; i++) {
        const n = frame.notes[i]!;
        if (n.age > stepSeconds * 1.5) break;
        for (let l = 0; l < lanes; l++) {
          if (laneRole[l] !== n.role) continue;
          const lv = Math.min(1, frame.levels[l] ?? 0);
          const idx = l * COLS + pitchCol(n.pitch);
          const v = n.velocity * (0.45 + 0.55 * lv) * Math.exp(-n.age * 3);
          if (v > row[idx]!) row[idx] = v;
          break;
        }
      }

      // Rows advance on sixteenth-note steps.
      const step = Math.floor(frame.beat * 4);
      if (lastStep < 0) lastStep = step;
      if (step !== lastStep) {
        const jump = step > lastStep ? Math.min(step - lastStep, 4) : 1;
        for (let j = 0; j < jump; j++) {
          upload(gl, accum);
          head = (head + 1) % ROWS;
        }
        accum.fill(0);
        lastStep = step;
      }
      for (let i = 0; i < TEX_W; i++) accum[i] = frame.playing ? Math.max(accum[i]!, row[i]!) : row[i]!;
      upload(gl, accum);
      const frac = frame.beat * 4 - step;

      // Snare shock ring.
      if (frame.snare > prevSnare + 0.25 || (frame.snare > 0.9 && ringAge > 0.2)) ringAge = 0;
      else ringAge += dt > 0 ? dt : 1 / 60;
      prevSnare = frame.snare;
      breath += ((frame.playing ? 0 : 1) - breath) * smoothing(dt, 0.8);

      // Fog and sky tint from the palette and the chord.
      const fifths = ((frame.chordRoot * 7) % 12) / 12;
      const w = 0.5 + 0.5 * Math.cos(fifths * Math.PI * 2);
      const k = skyInit ? smoothing(dt, 0.6) : 1;
      skyInit = true;
      for (let c = 0; c < 3; c++) {
        fog[c] = lin[3 + c]! * 0.06 + lin[c]! * 0.4;
        const target = lin[6 + c]! * w + lin[15 + c]! * (1 - w);
        sky[c] = sky[c]! + (target - sky[c]!) * k;
      }

      // Camera: drifts with the bars across the lanes; idles on time when stopped.
      const aspect = width / height;
      const bars = frame.beat / 4;
      const fieldW = lanes * COLS * CELL + (lanes - 1) * GAP;
      const portrait = aspect < 1 ? 1 / aspect - 1 : 0;
      const ex = Math.sin(bars * 0.39) * fieldW * 0.16 + Math.sin(frame.time * 0.07) * 0.8;
      const ey = 9.0 + Math.sin(bars * 0.23) * 1.0 + portrait * 11.0;
      const ez = 11 + Math.sin(frame.time * 0.05) * 0.6 + portrait * 7.0;
      const fovy = aspect >= 1 ? 0.9 : Math.min(1.4, 0.9 + portrait * 0.45);
      perspective(proj, fovy, aspect, 0.3, 160);
      lookAt(view, ex, ey, ez, ex * 0.35, 0.0, -17 + portrait * 9);
      multiply(viewProj, proj, view);
      invert(inv, viewProj);

      const ringPos = ringAge * 24;
      const ringAmp = Math.exp(-ringAge * 1.6) * (ringAge < 5 ? 1 : 0);

      // Floor and sky.
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(floor);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, hist);
      gl.uniform1i(uF.uHist!, 0);
      gl.uniform3fv(uF.uPal!, lin);
      gl.uniform1f(uF.uHead!, head);
      gl.uniform1f(uF.uLanes!, lanes);
      gl.uniform1f(uF.uFrac!, frac);
      gl.uniform1f(uF.uRing!, ringPos);
      gl.uniform1f(uF.uRingAmp!, ringAmp);
      gl.uniform3fv(uF.uLaneCol!, laneCol);
      gl.uniform1f(uF.uTime!, frame.time);
      gl.uniformMatrix4fv(uF.uInvViewProj!, false, inv);
      gl.uniform3f(uF.uEye!, ex, ey, ez);
      gl.uniform3fv(uF.uFog!, fog);
      gl.uniform3fv(uF.uSky!, sky);
      gl.uniform1f(uF.uKick!, frame.kick);
      gl.uniform1f(uF.uLevel!, frame.level);
      drawFullscreen(gl);

      // Columns.
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LESS);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(box);
      gl.uniform1i(uB.uHist!, 0);
      gl.uniform3fv(uB.uPal!, lin);
      gl.uniform1f(uB.uHead!, head);
      gl.uniform1f(uB.uLanes!, lanes);
      gl.uniform1f(uB.uFrac!, frac);
      gl.uniform1f(uB.uRing!, ringPos);
      gl.uniform1f(uB.uRingAmp!, ringAmp);
      gl.uniform3fv(uB.uLaneCol!, laneCol);
      gl.uniform1f(uB.uTime!, frame.time);
      gl.uniformMatrix4fv(uB.uViewProj!, false, viewProj);
      gl.uniform1f(uB.uBreath!, breath);
      gl.uniform3f(uB.uEye!, ex, ey, ez);
      gl.uniform3fv(uB.uFog!, fog);
      gl.uniform1f(uB.uKick!, frame.kick);
      gl.bindVertexArray(null);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 30, lanes * COLS * ROWS);
      gl.disable(gl.DEPTH_TEST);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    dispose(gl) {
      if (box) gl.deleteProgram(box);
      if (floor) gl.deleteProgram(floor);
      if (hist) gl.deleteTexture(hist);
      box = floor = null;
      hist = null;
    },
  };
}
