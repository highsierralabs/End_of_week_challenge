// The flock: one instanced draw of a screen-facing quad per bird. The silhouette is analytic: a body and
// two jointed wings built from the bird's own forward, right and up axes projected to the screen, so a
// bird seen side-on, head-on or from below looks different and the flock shimmers as it turns.
// The falcon is the last instance: larger, swept wings, a warm rim.
import type { Falcon, Flock } from '../sim';
import type { Camera } from './camera';
import { createProgram } from './gl';

const FLOATS = 8;
const MAX_INSTANCES = 8001;
/** Half wingspan in metres. Far larger than a real starling, so that a bird is a mark and not a dot. */
const HALF_SPAN = 0.85;

const VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec3 iPos;
layout(location = 2) in vec3 iVel;
layout(location = 3) in vec2 iPhaseAlarm;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform vec3 uEye;
uniform vec2 uRes;
uniform float uPxPerMetre;
uniform float uHalfSpan;
uniform float uMinPx;
uniform int uFalcon;
out vec2 vQ;
flat out vec2 vF;
flat out vec2 vR;
flat out vec2 vU;
flat out vec4 vInfo;
flat out float vPx;

void main() {
  bool falcon = gl_InstanceID == uFalcon;
  float alarm = falcon ? 0.0 : iPhaseAlarm.y;
  vec4 clip = uViewProj * vec4(iPos, 1.0);
  float span = falcon ? uHalfSpan * 6.5 : uHalfSpan * (1.0 + 0.38 * alarm);
  float halfPx = max(span * uPxPerMetre / max(clip.w, 1.0), falcon ? uMinPx * 4.5 : uMinPx);

  vec3 f = normalize(iVel + vec3(1e-4, 0.0, 0.0));
  vec3 r = normalize(cross(f, vec3(0.0, 1.0, 0.0)) + vec3(0.0, 0.0, 1e-4));
  vec3 u = cross(r, f);
  vF = vec2(dot(f, uCamRight), dot(f, uCamUp));
  vR = vec2(dot(r, uCamRight), dot(r, uCamUp));
  vU = vec2(dot(u, uCamRight), dot(u, uCamUp));
  if (falcon) {
    // Seen side-on a bird is a line. The falcon is shown banked toward the viewer so it can be found.
    vec2 across = vec2(-vF.y, vF.x);
    float len = length(across);
    if (len > 0.05) vR = mix(vR, across / len, 0.8);
  }

  float flap = falcon ? sin(iPhaseAlarm.x) * 0.36 + 0.34 : sin(iPhaseAlarm.x) * 0.95 + 0.08;
  float fade = smoothstep(170.0, 350.0, distance(iPos, uEye)) * 0.55 * (1.0 - 0.7 * alarm);
  vInfo = vec4(flap, alarm, fade, falcon ? 1.0 : 0.0);
  vPx = halfPx;
  vQ = aCorner * 1.35;
  gl_Position = vec4(clip.xy + vQ * halfPx * 2.0 / uRes * clip.w, clip.z, clip.w);
}
`;

const FRAGMENT = `#version 300 es
precision highp float;
in vec2 vQ;
flat in vec2 vF;
flat in vec2 vR;
flat in vec2 vU;
flat in vec4 vInfo;
flat in float vPx;
out vec4 outColor;

float seg(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-5), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}

void main() {
  float a = vInfo.x;
  float alarm = vInfo.y;
  bool falcon = vInfo.w > 0.5;
  float sweep = falcon ? 0.42 : 0.16;
  float a2 = a * 1.35 - 0.12;

  float d = seg(vQ, -0.46 * vF, 0.40 * vF, falcon ? 0.10 : 0.06, falcon ? 0.13 : 0.115);
  for (int i = 0; i < 2; i++) {
    float s = i == 0 ? -1.0 : 1.0;
    vec2 shoulder = 0.12 * vF + s * 0.05 * vR;
    vec2 wrist = shoulder + 0.44 * (s * cos(a) * vR + sin(a) * vU) + 0.07 * vF;
    vec2 tip = wrist + 0.52 * (s * cos(a2) * vR + sin(a2) * vU) - sweep * vF;
    d = min(d, seg(vQ, shoulder, wrist, 0.105, 0.08));
    d = min(d, seg(vQ, wrist, tip, 0.08, 0.012));
  }
  // Keep the smallest birds from thinning to nothing.
  d -= 0.3 / vPx;
  float cover = clamp(0.5 - d * vPx, 0.0, 1.0);

  vec3 haze = vec3(0.74, 0.47, 0.47);
  if (falcon) {
    float rimW = max(0.085, 1.8 / vPx);
    float rim = smoothstep(-rimW, -rimW * 0.25, d);
    vec3 rgb = mix(vec3(0.06, 0.025, 0.035), vec3(1.0, 0.78, 0.42), rim);
    float halo = (exp(-max(d, 0.0) * 3.2) * 0.30 + exp(-dot(vQ, vQ) * 2.6) * 0.30) * smoothstep(1.35, 0.8, length(vQ));
    float alpha = max(cover, halo);
    outColor = vec4(mix(vec3(1.0, 0.80, 0.50), rgb, cover), alpha);
  } else {
    vec3 rgb = mix(vec3(0.19, 0.11, 0.155), vec3(0.02, 0.008, 0.022), smoothstep(0.0, 0.8, alarm));
    rgb = mix(rgb, haze, vInfo.z);
    outColor = vec4(rgb, cover * mix(0.88, 1.0, alarm));
  }
  if (outColor.a < 0.004) discard;
}
`;

export interface Birds {
  /** Draws flock.count birds and then the falcon. `falconPhase` is the falcon's wing-beat phase. */
  draw(flock: Flock, falcon: Falcon, falconPhase: number, camera: Camera, width: number, height: number): void;
}

export function createBirds(gl: WebGL2RenderingContext): Birds {
  const program = createProgram(gl, VERTEX, FRAGMENT);
  const data = new Float32Array(MAX_INSTANCES * FLOATS);

  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

  const instances = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, instances);
  gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
  const stride = FLOATS * 4;
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 12);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribPointer(3, 2, gl.FLOAT, false, stride, 24);
  gl.vertexAttribDivisor(3, 1);
  gl.bindVertexArray(null);

  const uViewProj = gl.getUniformLocation(program, 'uViewProj');
  const uCamRight = gl.getUniformLocation(program, 'uCamRight');
  const uCamUp = gl.getUniformLocation(program, 'uCamUp');
  const uEye = gl.getUniformLocation(program, 'uEye');
  const uRes = gl.getUniformLocation(program, 'uRes');
  const uPxPerMetre = gl.getUniformLocation(program, 'uPxPerMetre');
  const uHalfSpan = gl.getUniformLocation(program, 'uHalfSpan');
  const uMinPx = gl.getUniformLocation(program, 'uMinPx');
  const uFalcon = gl.getUniformLocation(program, 'uFalcon');

  return {
    draw(flock, falcon, falconPhase, camera, width, height) {
      const n = Math.min(flock.count, MAX_INSTANCES - 1);
      const { px, py, pz, vx, vy, vz, phase, alarm } = flock;
      let o = 0;
      for (let i = 0; i < n; i++) {
        data[o] = px[i]!;
        data[o + 1] = py[i]!;
        data[o + 2] = pz[i]!;
        data[o + 3] = vx[i]!;
        data[o + 4] = vy[i]!;
        data[o + 5] = vz[i]!;
        data[o + 6] = phase[i]!;
        data[o + 7] = alarm[i]!;
        o += FLOATS;
      }
      data[o] = falcon.x;
      data[o + 1] = falcon.y;
      data[o + 2] = falcon.z;
      data[o + 3] = falcon.vx;
      data[o + 4] = falcon.vy;
      data[o + 5] = falcon.vz;
      data[o + 6] = falconPhase;
      data[o + 7] = 0;

      gl.useProgram(program);
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, instances);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, (n + 1) * FLOATS);
      gl.uniformMatrix4fv(uViewProj, false, camera.viewProj);
      gl.uniform3f(uCamRight, camera.right.x, camera.right.y, camera.right.z);
      gl.uniform3f(uCamUp, camera.up.x, camera.up.y, camera.up.z);
      gl.uniform3f(uEye, camera.eye.x, camera.eye.y, camera.eye.z);
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uPxPerMetre, (0.5 * height) / camera.tanHalfY);
      gl.uniform1f(uHalfSpan, HALF_SPAN);
      gl.uniform1f(uMinPx, Math.max(2.2, height / 420));
      gl.uniform1i(uFalcon, n);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n + 1);
      gl.disable(gl.BLEND);
      gl.bindVertexArray(null);
    },
  };
}
