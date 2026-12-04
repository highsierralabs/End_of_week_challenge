// Scene "tunnel": a night drive down an endless octagonal neon tunnel. The camera rides low over
// a road and passes one ring frame per beat, so the rings rush by at the song's tempo. Each kick
// fires a pulse of light down the tunnel that strikes the rings it passes; each snare sends a
// wider wash across the wall panels; the hats spark the nodes where rings meet the corner rails
// and flicker the road's centre dashes. Every wall face carries a neon strip in its track's role
// colour, mirrored left and right, cut into one segment per sixteenth note: the segment at the
// camera is the track's level now, and older steps travel away down the tunnel, so each wall is
// a level meter that recedes into the haze. The road edges do the same for the drums. Lead and
// arp notes come at the camera as light streaks placed round the walls by pitch. The chord root
// walks the light at the far end, the ring colour and the haze round the palette's four hues.
//
// Before changing: positional motion (the camera's travel, sway and roll, the segments moving
// away) comes only from frame.beat and frame.time, which the stage freezes for reduced motion.
// When time stops advancing (still mode) the travelling pulses and streaks hold their place and
// only fade. The forward travel is beat * RING, so a ring passes the camera on every beat.

import { type TrackRole, type VizFrame, type VizPalette, type VizScene } from '../../contracts';
import { FULLSCREEN_VS, NOISE_GLSL, PALETTE_GLSL, createProgram, drawFullscreen, frameDelta, linearPalette, roleColor, smoothing, uniforms } from '../gl';

/** Faces of the tunnel's cross-section: 0 is the road, 1..7 run up the right wall, over and down the left. */
export const FACES = 8;
/** World units between ring frames; the camera travels one ring per beat. */
export const RING = 2.0;
/** World units one sixteenth-note segment of the level strips occupies. */
const STEP = 0.55;
/** Sixteenth steps of level history kept (the strips' depth). */
const ROWS = 64;
const MAX_STREAKS = 8;
/** World units ahead where a note's streak appears. */
const STREAK_AHEAD = 26;
/** Face pairs that mirror one track left and right, bottom to top. */
const PAIRS: readonly (readonly number[])[] = [[1, 7], [2, 6], [3, 5], [4]];
/** The order faces take tracks when there are too many tracks to mirror. */
const SINGLE_ORDER: readonly number[] = [1, 7, 2, 6, 3, 5, 4];
const MELODIC = new Int16Array(64);

const FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
${PALETTE_GLSL}
${NOISE_GLSL}
uniform vec2 uRes;
uniform float uTime;
uniform float uDist;
uniform float uHead;
uniform float uFrac;
uniform vec2 uCamOff;
uniform float uRoll;
uniform float uKick;
uniform float uSnare;
uniform float uHat;
uniform float uLevel;
uniform float uLow;
uniform float uLive;
uniform float uStep;
uniform vec2 uKickWave;
uniform vec2 uSnareWave;
uniform vec3 uChord;
uniform vec3 uFaceCol[${FACES}];
uniform sampler2D uHist;
uniform vec4 uStreak[${MAX_STREAKS}];

const float R = 1.0;
const float HALF_SIDE = 0.41421356;
const float RING = ${RING.toFixed(2)};
const float STEP = ${STEP.toFixed(3)};
const float FOCAL = 0.95;
const vec2 N[8] = vec2[8](
  vec2(0.0, -1.0), vec2(0.70710678, -0.70710678), vec2(1.0, 0.0), vec2(0.70710678, 0.70710678),
  vec2(0.0, 1.0), vec2(-0.70710678, 0.70710678), vec2(-1.0, 0.0), vec2(-0.70710678, -0.70710678)
);

// One step of a face's level history, k steps old (0 is the step under way now).
float histAt(int face, float k) {
  float y = mod(uHead - k + float(${ROWS * 4}), float(${ROWS}));
  return texelFetch(uHist, ivec2(face, int(y)), 0).r;
}

// A line of half width w at distance d, antialiased over aa, that fades into its average
// coverage once the pattern it belongs to gets finer than a pixel (period per pixel = density).
float neon(float d, float w, float aa, float density) {
  float l = 1.0 - smoothstep(w, w + aa * 1.5, d);
  return mix(l, min(1.0, 2.0 * w / max(1.0 / max(density, 1e-4), 1e-4)), clamp(density * 2.5 - 0.5, 0.0, 1.0));
}

void main() {
  vec2 frag = vUv * uRes;
  float minRes = min(uRes.x, uRes.y);
  vec2 p = (frag - 0.5 * uRes) / minRes;
  float cr = cos(uRoll), sr = sin(uRoll);
  vec2 q = vec2(cr * p.x - sr * p.y, sr * p.x + cr * p.y);
  vec3 rd = normalize(vec3(q, FOCAL));
  vec2 ro = uCamOff;

  // Hit the octagonal tunnel: the nearest face plane the ray is heading toward.
  float t = 1e4;
  int face = 0;
  for (int i = 0; i < 8; i++) {
    float dn = dot(rd.xy, N[i]);
    if (dn > 1e-5) {
      float ti = (R - dot(ro, N[i])) / dn;
      if (ti < t) { t = ti; face = i; }
    }
  }
  t = min(t, 400.0);
  vec2 hit = ro + rd.xy * t;
  vec2 tang = vec2(-N[face].y, N[face].x);
  float u = dot(hit, tang);
  float z = t * rd.z;
  float wz = z + uDist;
  float pix = t / (minRes * FOCAL);

  // Distance to the face's long edges (continuous across corners, so its derivative is sane).
  float e = HALF_SIDE - abs(u);
  float aaU = max(fwidth(e), pix * 0.5);
  float aaZ = max(fwidth(wz), 1e-5);

  float fog = 1.0 - exp(-z * 0.055);
  vec3 col = PAL_BG * 0.18 + uChord * 0.012;

  // Panel seams: thin lines across each face and along it, very faint.
  float seamZ = abs(fract(wz / (RING * 0.25) + 0.5) - 0.5) * RING * 0.25;
  float seamU = abs(abs(u) - HALF_SIDE * 0.5);
  float seams = max(neon(seamZ, 0.004, aaZ, aaZ / (RING * 0.25)), neon(seamU, 0.003, aaU, aaU / HALF_SIDE));
  col += mix(PAL_HORIZON, uChord, 0.4) * seams * 0.035;

  // Rings: one frame per beat, the bar's first a little hotter. A kick pulse strikes them as it
  // runs down the tunnel; all of them breathe a little with the kick and the low end.
  float rz = wz / RING;
  float ringD = abs(fract(rz + 0.5) - 0.5) * RING;
  float ringIdx = floor(rz + 0.5);
  float density = aaZ / RING;
  float ringLine = neon(ringD, 0.022, aaZ, density);
  float ringHalo = exp(-ringD / (0.09 + 0.05 * uLow)) * (1.0 - clamp(density * 2.0, 0.0, 1.0));
  float downbeat = step(fract(ringIdx / 4.0 + 0.01), 0.1);
  float kickHit = uKickWave.y * exp(-pow((z - uKickWave.x) / 1.6, 2.0));
  float snareHit = uSnareWave.y * exp(-pow((z - uSnareWave.x) / 3.5, 2.0));
  vec3 ringCol = mix(uChord, PAL_ACCENT, downbeat * 0.45);
  float ringI = 0.38 + 0.22 * uLevel + 0.35 * uKick * uLive + downbeat * 0.25;
  col += ringCol * (ringLine * 1.3 + ringHalo * 0.12) * ringI;
  col += mix(PAL_ACCENT, vec3(1.0), 0.25) * (ringLine * 2.6 + ringHalo * 0.5) * kickHit;

  // Corner rails, and nodes where they cross the rings, sparked by the hats.
  float rail = neon(e, 0.007, aaU, aaU / HALF_SIDE);
  float railGlow = exp(-e / 0.05);
  col += PAL_GLOW * (rail * (0.35 + 0.6 * uLevel) + railGlow * 0.04) * (1.0 + kickHit);
  float node = exp(-e / 0.035) * exp(-ringD / 0.07) * (1.0 - clamp(density * 2.0, 0.0, 1.0));
  float sparkle = step(0.55, hash11(ringIdx * 8.0 + float(face) + uStep * 0.37));
  col += mix(PAL_GLOW, vec3(1.0), 0.5) * node * (0.25 + uHat * 3.0 * sparkle);

  // The level strips: one segment per sixteenth, the newest at the camera, older ones further.
  float seg = z / STEP - uFrac;
  float k = max(floor(seg) + 1.0, 0.0);
  float sf = fract(seg);
  float gapAa = max(fwidth(seg), 1e-4);
  float segMask = smoothstep(0.0, gapAa * 1.5, sf - 0.06) * smoothstep(0.0, gapAa * 1.5, 0.94 - sf);
  segMask = mix(segMask, 0.88, clamp(gapAa * 2.0 - 0.5, 0.0, 1.0));
  float v = k < float(${ROWS}) ? histAt(face, k) : 0.0;
  vec3 fc = uFaceCol[face];

  if (face == 0) {
    // The road: glossy dark asphalt, edge lines carrying the drum history, dashed centre line.
    col = PAL_BG * 0.12 + uChord * 0.01;
    col += (uChord * 0.6 + PAL_PRIMARY * 0.4) * 0.05 * exp(-abs(u) * 6.0) * smoothstep(2.0, 30.0, z);
    float edge = abs(abs(u) - 0.33);
    float edgeLine = neon(edge, 0.012, aaU, aaU / HALF_SIDE);
    col += fc * edgeLine * (0.25 + 2.6 * v * segMask) + fc * exp(-edge / 0.05) * v * segMask * 0.25;
    float dz = fract(wz / (RING * 0.5));
    float dash = smoothstep(0.0, aaZ * 4.0 / RING, dz - 0.15) * smoothstep(0.0, aaZ * 4.0 / RING, 0.6 - dz);
    dash = mix(dash, 0.45, clamp(density * 4.0 - 0.5, 0.0, 1.0));
    float centre = neon(abs(u), 0.01, aaU, aaU / HALF_SIDE) * dash;
    col += mix(PAL_ACCENT, vec3(1.0), 0.2) * centre * (0.5 + 1.6 * uHat * uLive);
    // Ring light pooled on the road.
    col += ringCol * ringHalo * 0.12 * ringI;
    col += ringCol * ringLine * 0.6 * ringI;
    col += mix(PAL_ACCENT, vec3(1.0), 0.25) * ringLine * 2.0 * kickHit;
  } else {
    // A wall: the track's neon strip and the light it washes onto the panel.
    float d = abs(u);
    float core = neon(d, 0.016, aaU, aaU / HALF_SIDE);
    float glow = exp(-d / 0.07);
    col += fc * (core * (0.12 + 3.0 * v) * segMask + glow * v * 0.35 * segMask);
    col += fc * v * 0.025 * exp(-d * 3.0);
    // The snare's wash across the panels.
    float panel = 0.35 + 0.65 * smoothstep(0.1, 0.9, hash11(floor(wz / (RING * 0.25)) * 3.0 + float(face) * 17.0));
    col += mix(PAL_SECONDARY, PAL_ACCENT, 0.3) * snareHit * panel * 0.07 * (1.0 - glow * 0.5);
    col += mix(PAL_SECONDARY, PAL_ACCENT, 0.3) * snareHit * ringLine * 2.0;
  }

  // Light streaks for lead and arp notes, rushing at the camera round the walls.
  float phi = atan(hit.y, hit.x);
  float w = max(0.02, 1.4 * pix);
  for (int i = 0; i < ${MAX_STREAKS}; i++) {
    vec4 s = uStreak[i];
    if (s.z <= 0.0) continue;
    float dphi = mod(phi - s.x + 3.14159265, 6.2831853) - 3.14159265;
    float arc = abs(dphi) * length(hit);
    float along = z - s.y;
    float env = along < 0.0 ? exp(-along * along / 0.08) : exp(-along / s.w);
    float body = exp(-arc * arc / (w * w)) * (0.02 / w);
    col += mix(PAL_ACCENT, vec3(1.0), 0.35) * body * env * s.z * 3.5;
  }

  // Haze toward the far end, and the light there in the chord's colour.
  vec3 far = PAL_BG * 0.4 + uChord * 0.08;
  col = mix(col, far, fog);
  float ang = length(rd.xy) / rd.z;
  col += uChord * (exp(-ang * 5.0) * 0.3 + exp(-ang * 22.0) * 0.8) * fog * (0.8 + 0.4 * uLevel + 0.3 * uKick);
  col += mix(uChord, PAL_ACCENT, 0.5) * exp(-ang * 70.0) * fog * 0.9;
  o = vec4(max(col, vec3(0.0)), 1.0);
}
`;

export const TUNNEL_SOURCES: readonly string[] = [FULLSCREEN_VS, FS];

/**
 * Which track each tunnel face shows: `out[face]` is a track index, or -1 for none. The road
 * (face 0) takes the first drums track. The others take the melodic tracks: up to four are
 * mirrored onto the face pairs left and right, cycling so every wall is lit; more than four take
 * one face each, cycling over the seven. A song with no melodic track leaves the walls at -1.
 */
export function assignFaces(roles: readonly TrackRole[], out: Int8Array): void {
  out.fill(-1);
  // The melodic tracks' indices go into a scratch array made once, so a frame allocates nothing.
  let n = 0;
  for (let i = 0; i < roles.length; i++) {
    if (roles[i] === 'drums') {
      if (out[0]! < 0) out[0] = i;
    } else if (n < MELODIC.length) MELODIC[n++] = i;
  }
  if (n === 0) return;
  if (n <= PAIRS.length) {
    for (let k = 0; k < PAIRS.length; k++) {
      const pair = PAIRS[k]!;
      for (let j = 0; j < pair.length; j++) out[pair[j]!] = MELODIC[k % n]!;
    }
  } else {
    for (let j = 0; j < SINGLE_ORDER.length; j++) out[SINGLE_ORDER[j]!] = MELODIC[j % n]!;
  }
}

/** The four palette slots the chord colour walks round, in PALETTE_GLSL order: primary, glow, secondary, accent. */
const CHORD_SLOTS: readonly number[] = [2, 5, 3, 4];

/**
 * The colour for a chord root: its place on the circle of fifths, walked round four of the
 * palette's hues, so neighbouring chords sit near each other in colour. Writes three linear
 * floats to `out`. A root that is not a finite number counts as 0.
 */
export function chordColor(lin: Float32Array, chordRoot: number, out: Float32Array): void {
  const root = Number.isFinite(chordRoot) ? Math.floor(chordRoot) : 0;
  const fifths = ((((root * 7) % 12) + 12) % 12) / 12;
  const pos = fifths * CHORD_SLOTS.length;
  const i0 = Math.floor(pos) % CHORD_SLOTS.length;
  const i1 = (i0 + 1) % CHORD_SLOTS.length;
  const f = pos - Math.floor(pos);
  const m = f * f * (3 - 2 * f);
  const a = CHORD_SLOTS[i0]! * 3;
  const b = CHORD_SLOTS[i1]! * 3;
  for (let c = 0; c < 3; c++) out[c] = lin[a + c]! * (1 - m) + lin[b + c]! * m;
}

/** Whether a decaying drum impulse just struck: it jumped up, or sits near 1 after a quiet moment. */
export function isOnset(value: number, prev: number, age: number): boolean {
  return value > prev + 0.25 || (value > 0.9 && age > 0.2);
}

export function createTunnel(): VizScene {
  let prog: WebGLProgram | null = null;
  let hist: WebGLTexture | null = null;
  let u: Record<string, WebGLUniformLocation | null> = {};
  const faceTrack = new Int8Array(FACES);
  const faceCol = new Float32Array(FACES * 3);
  const row = new Float32Array(FACES);
  const accum = new Float32Array(FACES);
  const streaks = new Float32Array(MAX_STREAKS * 4);
  const chord = new Float32Array(3);
  const chordTarget = new Float32Array(3);
  let head = 0;
  let lastStep = -1;
  let lastTime = -1;
  let kickAge = 9;
  let snareAge = 9;
  let prevKick = 0;
  let prevSnare = 0;
  let idle = 0;
  let live = 0;
  let chordInit = false;

  function upload(gl: WebGL2RenderingContext, data: Float32Array): void {
    gl.bindTexture(gl.TEXTURE_2D, hist);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, head, FACES, 1, gl.RED, gl.FLOAT, data);
  }

  return {
    id: 'tunnel',
    label: 'Tunnel',
    init(gl) {
      prog = createProgram(gl, FULLSCREEN_VS, FS, 'tunnel');
      hist = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, hist);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, FACES, ROWS, 0, gl.RED, gl.FLOAT, new Float32Array(FACES * ROWS));
      gl.bindTexture(gl.TEXTURE_2D, null);
      u = uniforms(gl, prog, ['uPal', 'uHist', 'uRes', 'uTime', 'uDist', 'uHead', 'uFrac', 'uCamOff', 'uRoll', 'uKick', 'uSnare', 'uHat', 'uLevel', 'uLow', 'uLive', 'uStep', 'uKickWave', 'uSnareWave', 'uChord', 'uFaceCol', 'uStreak']);
      head = 0;
      lastStep = -1;
      lastTime = -1;
      chordInit = false;
    },
    render(gl, frame: VizFrame, palette: VizPalette, width, height) {
      if (!prog || !hist) return;
      // In still mode the stage holds frame.time, so a zero step means "do not travel".
      const frozen = lastTime >= 0 && frame.time === lastTime;
      const dt = lastTime < 0 ? 0 : frameDelta(lastTime, frame.time);
      lastTime = frame.time;
      const ageStep = dt > 0 ? dt : 1 / 60;
      const lin = linearPalette(palette);
      live += ((frame.playing ? 1 : 0) - live) * smoothing(dt, 0.4);

      // Faces: which track each shows, and its colour.
      assignFaces(frame.roles, faceTrack);
      for (let f = 0; f < FACES; f++) {
        const tr = faceTrack[f]!;
        if (f === 0) roleColor('drums', palette, faceCol, 0);
        else if (tr >= 0) roleColor(frame.roles[tr] ?? 'fx', palette, faceCol, f * 3);
        else for (let c = 0; c < 3; c++) faceCol[f * 3 + c] = lin[15 + c]!;
      }

      // This frame's levels per face; melodic note-ons light their faces brighter.
      const level = clamp01(frame.level);
      row[0] = Math.max(frame.kick, frame.snare * 0.85, frame.hat * 0.35);
      for (let f = 1; f < FACES; f++) {
        const tr = faceTrack[f]!;
        // A gentle curve lifts the quiet levels a real mix gives (a track rarely sits above 0.5).
        row[f] = tr >= 0 ? Math.pow(clamp01(frame.levels[tr] ?? 0), 0.7) * 0.9 : level * 0.4;
      }
      const stepSeconds = 15 / Math.max(30, frame.bpm || 120);
      for (let i = 0; i < frame.notes.length; i++) {
        const n = frame.notes[i]!;
        if (!(n.age <= stepSeconds * 1.5)) break;
        for (let f = 1; f < FACES; f++) {
          const tr = faceTrack[f]!;
          if (tr < 0 || frame.roles[tr] !== n.role) continue;
          const v = clamp01(n.velocity) * (0.55 + 0.45 * clamp01(frame.levels[tr] ?? 0)) * Math.exp(-n.age * 3);
          if (v > row[f]!) row[f] = v;
        }
      }

      // The strips' segments advance on sixteenth-note steps, as lattice's rows do.
      const beat = Number.isFinite(frame.beat) ? frame.beat : 0;
      const step = Math.floor(beat * 4);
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
      for (let i = 0; i < FACES; i++) accum[i] = frame.playing ? Math.max(accum[i]!, row[i]!) : row[i]!;
      upload(gl, accum);
      const frac = beat * 4 - step;

      // Drum pulses: a kick runs down the tunnel at six rings a beat, a snare a little slower.
      if (isOnset(frame.kick, prevKick, kickAge)) kickAge = 0;
      else kickAge += ageStep;
      if (isOnset(frame.snare, prevSnare, snareAge)) snareAge = 0;
      else snareAge += ageStep;
      prevKick = frame.kick;
      prevSnare = frame.snare;
      const beatsPerSecond = Math.max(30, frame.bpm || 120) / 60;
      const kickPos = frozen ? 7 : kickAge * beatsPerSecond * RING * 6;
      const kickAmp = kickAge < 4 ? Math.exp(-kickAge * 2.4) : 0;
      const snarePos = frozen ? 10 : 2 + snareAge * beatsPerSecond * RING * 4;
      const snareAmp = snareAge < 4 ? Math.exp(-snareAge * 2.0) : 0;

      // Lead notes as streaks (arp notes when the song has no lead): each starts in the haze and
      // reaches the camera two beats later, so the streaks arrive in time.
      streaks.fill(0);
      let s = 0;
      const streakSpeed = beatsPerSecond * STREAK_AHEAD * 0.5;
      for (let pass = 0; pass < 2 && s === 0; pass++) {
        const want: TrackRole = pass === 0 ? 'lead' : 'arp';
        for (let i = 0; i < frame.notes.length && s < MAX_STREAKS; i++) {
          const n = frame.notes[i]!;
          if (n.role !== want) continue;
          const ahead = frozen ? 8 + s * 3 : STREAK_AHEAD - n.age * streakSpeed;
          if (!(ahead > -3)) continue;
          const pc = ((n.pitch % 24) + 24) % 24;
          // Pitch places the streak round the walls, from the lower right over the top to the lower left.
          streaks[s * 4] = -0.55 + (pc / 23) * (Math.PI + 1.1);
          streaks[s * 4 + 1] = ahead;
          streaks[s * 4 + 2] = clamp01(n.velocity) * (pass === 0 ? 1 : 0.6) * Math.min(1, n.age * 8 + 0.15);
          streaks[s * 4 + 3] = 3 + 4 * clamp01(n.velocity);
          s++;
        }
      }

      // The chord colour, eased so a change glides.
      chordColor(lin, frame.chordRoot, chordTarget);
      const kc = chordInit ? smoothing(dt, 0.5) : 1;
      chordInit = true;
      for (let c = 0; c < 3; c++) chord[c] = chord[c]! + (chordTarget[c]! - chord[c]!) * kc;

      // Travel: one ring per beat while playing. Stopped, the camera creeps on the clock; playing
      // again, the creep eases back to a whole bar so the rings land on the beats.
      if (!frame.playing) idle += dt * 0.7;
      else {
        const bar = RING * 4;
        idle += (Math.round(idle / bar) * bar - idle) * smoothing(dt, 0.6);
      }
      const bars = beat / 4;
      const roll = Math.sin(bars * Math.PI * 0.125) * 0.12 + Math.sin(frame.time * 0.05) * 0.03;
      const ox = Math.sin(beat * Math.PI / 8) * 0.2 + Math.sin(frame.time * 0.09) * 0.04;
      const oy = -0.4 + Math.sin(bars * Math.PI * 0.25) * 0.05 + Math.sin(frame.time * 0.13) * 0.02;

      gl.useProgram(prog);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, hist);
      gl.uniform1i(u.uHist!, 0);
      gl.uniform3fv(u.uPal!, lin);
      gl.uniform2f(u.uRes!, width, height);
      gl.uniform1f(u.uTime!, frame.time);
      gl.uniform1f(u.uDist!, beat * RING + idle);
      gl.uniform1f(u.uHead!, head);
      gl.uniform1f(u.uFrac!, frac);
      gl.uniform2f(u.uCamOff!, ox, oy);
      gl.uniform1f(u.uRoll!, roll);
      gl.uniform1f(u.uKick!, clamp01(frame.kick));
      gl.uniform1f(u.uSnare!, clamp01(frame.snare));
      gl.uniform1f(u.uHat!, clamp01(frame.hat));
      gl.uniform1f(u.uLevel!, level);
      gl.uniform1f(u.uLow!, clamp01(frame.low));
      gl.uniform1f(u.uLive!, live);
      gl.uniform1f(u.uStep!, step);
      gl.uniform2f(u.uKickWave!, kickPos, kickAmp);
      gl.uniform2f(u.uSnareWave!, snarePos, snareAmp);
      gl.uniform3fv(u.uChord!, chord);
      gl.uniform3fv(u.uFaceCol!, faceCol);
      gl.uniform4fv(u.uStreak!, streaks);
      drawFullscreen(gl);
      gl.bindTexture(gl.TEXTURE_2D, null);
    },
    dispose(gl) {
      if (prog) gl.deleteProgram(prog);
      if (hist) gl.deleteTexture(hist);
      prog = null;
      hist = null;
    },
  };
}

function clamp01(x: number): number {
  return x > 0 ? (x < 1 ? x : 1) : 0;
}
