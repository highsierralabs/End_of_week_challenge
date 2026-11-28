// Woven cloth and threads, drawn from the drawdown rather than from a picture. The cloth shader
// works in thread space: for each pixel it finds the crossing it is in, which yarn lies on top
// there, how far across that yarn the pixel is, and whether the yarn is diving under its
// neighbour, and shades a round, twisted yarn accordingly. Far away, where a crossing is
// smaller than a pixel, it fades to a mipmapped average of the cloth's face so nothing shimmers.

import * as THREE from 'three';
import { type Draft, type Yarn } from '../../core/draft';

const FIBRE = {
  wool: { roughness: 0.95, sheen: 0.18, sheenRoughness: 0.8, fuzz: 0.35 },
  cotton: { roughness: 0.88, sheen: 0.12, sheenRoughness: 0.6, fuzz: 0.12 },
  linen: { roughness: 0.8, sheen: 0.1, sheenRoughness: 0.5, fuzz: 0.08 },
  silk: { roughness: 0.45, sheen: 0.45, sheenRoughness: 0.3, fuzz: 0.02 },
} as const;

export function fibreLook(f: Yarn['fibre']) { return FIBRE[f]; }

/**
 * The sRGB bytes of a '#rrggbb' colour, read straight from the hex. (THREE.Color would convert it
 * to linear first; the textures here hold sRGB and the shaders decode it once.)
 */
function srgbBytes(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0xc8c8c8;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The textures behind one piece of cloth: which yarn is on top at each crossing, a face colour
 * per crossing (mipmapped, for distance), and per-thread colour and width. Rows are picks, kept
 * in a ring of `rows` so a long cloth on the loom needs no more texture than it shows.
 */
export class ClothTextures {
  readonly E: number;
  readonly rows: number;
  readonly draw: THREE.DataTexture;
  readonly face: THREE.DataTexture;
  readonly back: THREE.DataTexture;
  readonly warp: THREE.DataTexture;
  readonly weft: THREE.DataTexture;
  private drawData: Uint8Array;
  private faceData: Uint8Array;
  private backData: Uint8Array;
  private weftDia: number[] = [];
  private warpData: Uint8Array;
  private weftData: Uint8Array;
  private warpRgb: [number, number, number][] = [];
  private yarnRgb: [number, number, number][] = [];
  private yarnHalf: number[] = [];

  /** The pick each row holds, or -1. */
  private pickOf: Int32Array;
  private weftRgb: [number, number, number][] = [];

  constructor(readonly draft: Draft, rows: number) {
    this.E = Math.max(1, draft.threading.length);
    this.rows = Math.max(1, rows);
    this.drawData = new Uint8Array(this.E * this.rows * 4);
    this.faceData = new Uint8Array(this.E * this.rows * 4);
    this.backData = new Uint8Array(this.E * this.rows * 4);
    this.warpData = new Uint8Array(this.E * 4);
    this.weftData = new Uint8Array(this.rows * 4);
    this.pickOf = new Int32Array(this.rows).fill(-1);
    this.draw = this.tex(this.drawData, this.E, this.rows, THREE.RGBAFormat, false);
    this.face = this.tex(this.faceData, this.E, this.rows, THREE.RGBAFormat, true);
    this.back = this.tex(this.backData, this.E, this.rows, THREE.RGBAFormat, true);
    this.warp = this.tex(this.warpData, this.E, 1, THREE.RGBAFormat, false);
    this.weft = this.tex(this.weftData, this.rows, 1, THREE.RGBAFormat, false);
    this.setYarns(draft);
  }

  private tex(data: Uint8Array, w: number, h: number, format: THREE.PixelFormat, mip: boolean): THREE.DataTexture {
    const t = new THREE.DataTexture(data, w, h, format, THREE.UnsignedByteType);
    t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
    t.magFilter = mip ? THREE.LinearFilter : THREE.NearestFilter;
    t.generateMipmaps = mip;
    if (mip) t.anisotropy = 8;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (format === THREE.RGBAFormat && mip) t.colorSpace = THREE.SRGBColorSpace;
    t.unpackAlignment = 1;
    t.needsUpdate = true;
    return t;
  }

  /** Thread colours and widths. Width is stored as the half-width of the yarn as a fraction of its cell. */
  setYarns(d: Draft) {
    this.yarnRgb = d.yarns.map((y) => srgbBytes(y.color));
    this.yarnHalf = d.yarns.map((y) => y.diameter);
    for (let e = 0; e < this.E; e++) {
      const y = d.warp[e] ?? 0;
      const rgb = this.yarnRgb[y] ?? [200, 200, 200];
      this.warpRgb[e] = rgb;
      const half = d.threading[e]! < 0 ? 0 : Math.min(0.5, Math.max(0.12, (this.yarnHalf[y] ?? 0.5) * d.epc / 20 * 1.15));
      this.warpData.set([...rgb, Math.round(half * 255 * 1.6)], e * 4);
    }
    this.warp.needsUpdate = true;
  }

  private row(pick: number): number { return ((pick % this.rows) + this.rows) % this.rows; }

  /** Write pick `pick` (stored in row pick mod rows): its lift mask and weft yarn. */
  setPick(pick: number, mask: number, yarn: number, d: Draft, refresh = true) {
    const row = this.row(pick);
    const rgb = this.yarnRgb[yarn] ?? [200, 200, 200];
    this.weftRgb[row] = rgb;
    this.weftDia[row] = this.yarnHalf[yarn] ?? 0.5;
    const half = Math.min(0.5, Math.max(0.12, (this.yarnHalf[yarn] ?? 0.5) * d.ppc / 20 * 1.15));
    this.weftData.set([...rgb, Math.round(half * 255 * 1.6)], row * 4);
    const o = row * this.E;
    for (let e = 0; e < this.E; e++) {
      const s = d.threading[e]!;
      this.drawData[(o + e) * 4] = s >= 0 && (mask & (1 << s)) !== 0 ? 255 : 0;
    }
    this.pickOf[row] = pick;
    if (refresh) { this.refresh(pick - 1); this.refresh(pick); }
  }

  /** Blank a row (a pick not woven yet). */
  clearPick(pick: number) {
    const row = this.row(pick);
    this.drawData.fill(0, row * this.E * 4, (row + 1) * this.E * 4);
    this.faceData.fill(0, row * this.E * 4, (row + 1) * this.E * 4);
    this.backData.fill(0, row * this.E * 4, (row + 1) * this.E * 4);
    this.pickOf[row] = -1;
    this.refresh(pick - 1);
  }

  /**
   * Work out which crossings of a pick are buried, and the face colour of each. A crossing is
   * buried on the face when the ends on both sides of it lie over its pick and the picks on both
   * sides of it lie over its end: both its threads are then under threads of another layer, as
   * in double weave, and what shows there is those threads spreading over it. Plain weave, twills
   * and satins never bury a crossing. The back is the same with over and under exchanged.
   */
  refresh(pick: number) {
    const row = this.row(pick);
    if (this.pickOf[row] !== pick) return;
    const E = this.E, R = this.rows;
    const up = (e: number, r: number) => this.drawData[(r * E + e) * 4]! > 127;
    const prev = (row - 1 + R) % R, next = (row + 1) % R;
    const hasPrev = this.pickOf[prev] === pick - 1, hasNext = this.pickOf[next] === pick + 1;
    const wrgb = this.weftRgb[row] ?? [200, 200, 200];
    // A fine weft between two much thicker ones (tabby between pattern picks in overshot) is
    // covered wherever both thick neighbours float over the same end: they spread over it.
    const thin = hasPrev && hasNext && Math.min(this.weftDia[prev] ?? 0, this.weftDia[next] ?? 0) > 1.5 * (this.weftDia[row] ?? 1);
    const nbRgb = [0, 1, 2].map((ch) => ((this.weftRgb[prev] ?? wrgb)[ch]! + (this.weftRgb[next] ?? wrgb)[ch]!) / 2);
    for (let e = 0; e < E; e++) {
      const k = (row * E + e) * 4;
      const u = up(e, row);
      let front = 0, back = 0;
      if (e > 0 && e < E - 1 && hasPrev && hasNext) {
        const l = up(e - 1, row), r = up(e + 1, row), a = up(e, prev), b = up(e, next);
        front = l && r && !a && !b ? 2 : 0;
        back = !l && !r && a && b ? 2 : 0;
      }
      if (thin && hasPrev && hasNext && !front && !up(e, prev) && !up(e, next)) front = 1;
      if (thin && hasPrev && hasNext && !back && up(e, prev) && up(e, next)) back = 1;
      this.drawData[k + 1] = front === 2 ? 255 : front === 1 ? 128 : 0;
      this.drawData[k + 2] = back === 2 ? 255 : back === 1 ? 128 : 0;
      const shade = (side: number, top: boolean): number[] => {
        if (side === 2) {
          const c = [this.warpRgb[e - 1]!, this.warpRgb[e + 1]!, this.weftRgb[prev] ?? wrgb, this.weftRgb[next] ?? wrgb];
          return [0, 1, 2].map((ch) => (c[0]![ch]! + c[1]![ch]! + c[2]![ch]! + c[3]![ch]!) / 4 * 0.82);
        }
        if (side === 1) return nbRgb.map((x) => x * 0.84);
        const t = top ? this.warpRgb[e]! : wrgb, un = top ? wrgb : this.warpRgb[e]!;
        return [0, 1, 2].map((ch) => (t[ch]! * 0.86 + un[ch]! * 0.14) * 0.86);
      };
      let rgb = shade(front, u), brgb = shade(back, !u);
      if (this.draft.threading[e]! < 0) { rgb = wrgb.map((x) => x * 0.7); brgb = rgb; }
      for (let ch = 0; ch < 3; ch++) { this.faceData[k + ch] = Math.round(rgb[ch]!); this.backData[k + ch] = Math.round(brgb[ch]!); }
      this.faceData[k + 3] = 255; this.backData[k + 3] = 255;
    }
  }

  /** Refresh every filled row (after writing many picks with refresh = false). */
  refreshAll() {
    for (let r = 0; r < this.rows; r++) if (this.pickOf[r]! >= 0) this.refresh(this.pickOf[r]!);
  }

  commit() {
    this.draw.needsUpdate = true;
    this.face.needsUpdate = true;
    this.back.needsUpdate = true;
    this.weft.needsUpdate = true;
  }

  dispose() {
    this.draw.dispose(); this.face.dispose(); this.back.dispose(); this.warp.dispose(); this.weft.dispose();
  }
}

export interface ClothUniforms {
  uDraw: { value: THREE.Texture };
  uFace: { value: THREE.Texture };
  uBack: { value: THREE.Texture };
  uWarp: { value: THREE.Texture };
  uWeft: { value: THREE.Texture };
  /** E, ring rows, pick at v = 0, picks across v = 0..1. */
  uThreads: { value: THREE.Vector4 };
  /** Threads across u = 0..1 (for a cloth wider than the warp, the warp repeats). */
  uAcross: { value: number };
  /** Twist: tan of the surface fibre angle, signed (Z positive), warp and weft; ply count. */
  uTwist: { value: THREE.Vector3 };
  /** Picks woven: rows past this are not drawn (the cloth ends at the fell). */
  uWoven: { value: number };
  uDetail: { value: number };
  uFuzz: { value: number };
}

/** The cloth material. One per piece of cloth; update its uniforms to scroll or re-point it. */
export function clothMaterial(tex: ClothTextures, d: Draft, opts: { side?: THREE.Side } = {}): { material: THREE.MeshPhysicalMaterial; uniforms: ClothUniforms } {
  const mainWarp = d.yarns[d.warp[0] ?? 0] ?? d.yarns[0]!;
  const look = fibreLook(mainWarp.fibre);
  const uniforms: ClothUniforms = {
    uDraw: { value: tex.draw },
    uFace: { value: tex.face },
    uBack: { value: tex.back },
    uWarp: { value: tex.warp },
    uWeft: { value: tex.weft },
    uThreads: { value: new THREE.Vector4(tex.E, tex.rows, 0, tex.rows) },
    uAcross: { value: tex.E },
    uTwist: { value: twistOf(d) },
    uWoven: { value: 1e9 },
    uDetail: { value: 1 },
    uFuzz: { value: look.fuzz },
  };
  const material = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: look.roughness,
    metalness: 0,
    sheen: look.sheen,
    sheenRoughness: look.sheenRoughness,
    sheenColor: new THREE.Color(0xffffff),
    side: opts.side ?? THREE.DoubleSide,
  });
  material.defines = { USE_UV: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${CLOTH_GLSL}`)
      .replace('#include <map_fragment>', CLOTH_MAP)
      .replace('#include <normal_fragment_maps>', CLOTH_NORMAL);
  };
  material.customProgramCacheKey = () => 'loom-cloth-v2';
  return { material, uniforms };
}

/** Surface fibre angle for the main warp and weft yarns. tan(angle) = pi * d * T for a helix. */
export function twistOf(d: Draft): THREE.Vector3 {
  const w = d.yarns[d.warp[0] ?? 0] ?? d.yarns[0]!;
  const f = d.yarns[d.weft[0] ?? 0] ?? d.yarns[0]!;
  const t = (y: Yarn) => (y.twist === 'Z' ? 1 : -1) * Math.PI * (y.diameter / 1000) * y.tpm;
  return new THREE.Vector3(t(w), t(f), Math.max(w.plies, f.plies));
}

const CLOTH_GLSL = /* glsl */ `
uniform sampler2D uDraw;
uniform sampler2D uFace;
uniform sampler2D uBack;
uniform sampler2D uWarp;
uniform sampler2D uWeft;
uniform vec4 uThreads;
uniform float uAcross;
uniform vec3 uTwist;
uniform float uWoven;
uniform float uDetail;
uniform float uFuzz;
vec3 gWeaveN;
float wHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float wUp(ivec2 c) {
  int E = int(uThreads.x);
  int x = c.x - E * int(floor(float(c.x) / float(E)));
  int R = int(uThreads.y);
  int y = c.y - R * int(floor(float(c.y) / float(R)));
  float u = texelFetch(uDraw, ivec2(x, y), 0).r;
  return gl_FrontFacing ? u : 1.0 - u;
}
float wHide(ivec2 c) {
  int E = int(uThreads.x);
  int x = c.x - E * int(floor(float(c.x) / float(E)));
  int R = int(uThreads.y);
  int y = c.y - R * int(floor(float(c.y) / float(R)));
  vec4 t = texelFetch(uDraw, ivec2(x, y), 0);
  return gl_FrontFacing ? t.g : t.b;
}
vec4 wWarp(int x) { int E = int(uThreads.x); return texelFetch(uWarp, ivec2(x - E * int(floor(float(x) / float(E))), 0), 0); }
vec4 wWeft(int y) { int R = int(uThreads.y); return texelFetch(uWeft, ivec2(y - R * int(floor(float(y) / float(R))), 0), 0); }
// Shade one yarn: s across (-1..1), a along the yarn in cells (from the cell centre), its
// neighbours along it (1 = this yarn on top there), whether it is on top here.
vec4 wYarn(float s, float a, float onTop, float prevTop, float nextTop, float tanA, float plies, float pitch, out vec3 n) {
  float cs = sqrt(max(0.0, 1.0 - s * s));
  // Height along the yarn: on top it is high in the middle and dives where a neighbour holds it under.
  float h = 1.0, dh = 0.0;
  if (onTop > 0.5) {
    float toward = a > 0.0 ? nextTop : prevTop;
    float k = smoothstep(0.08, 0.5, abs(a)) * (1.0 - toward);
    h = 1.0 - 0.75 * k;
    dh = -sign(a) * 1.6 * (1.0 - toward) * smoothstep(0.08, 0.5, abs(a)) * (1.0 - smoothstep(0.35, 0.5, abs(a)) * 0.4);
  } else {
    h = 0.35;
  }
  // Plies twisted round each other: ridges across the yarn at the twist angle.
  float phase = a / max(pitch, 0.05) + tanA * s * 0.5 / max(pitch, 0.05) * 0.35;
  float ridge = 0.5 + 0.5 * cos(6.2831853 * phase * plies);
  float groove = mix(1.0, 0.72 + 0.28 * ridge, 0.85);
  n = normalize(vec3(s * 0.9, dh * 0.6 - 0.25 * sin(6.2831853 * phase * plies) * cs, cs + 0.35));
  float ao = mix(0.55, 1.0, h) * mix(0.7, 1.0, cs);
  return vec4(vec3(groove * ao), h);
}
`;

const CLOTH_MAP = /* glsl */ `
vec2 tt = vec2(vUv.x * uAcross, uThreads.z + vUv.y * uThreads.w);
vec2 fw = fwidth(tt);
ivec2 cc = ivec2(floor(tt));
vec2 ff = fract(tt) - 0.5;
if (tt.y >= uWoven || tt.y < 0.0) discard;
float upHere = wUp(cc);
vec4 wp = wWarp(cc.x);
vec4 wf = wWeft(cc.y);
float hw = max(wp.a / 1.6, 0.0001), hf = max(wf.a / 1.6, 0.05);
bool inWarp = abs(ff.x) < hw;
bool inWeft = abs(ff.y) < hf;
vec3 cWarp = pow(wp.rgb, vec3(2.2));
vec3 cWeft = pow(wf.rgb, vec3(2.2));
vec3 alb; vec3 nT = vec3(0.0, 0.0, 1.0);
float pitchWarp = 0.9, pitchWeft = 0.9;
float hideHere = wHide(cc);
if (hideHere > 0.25 && hideHere < 0.75) {
  // A fine weft covered by the thick wefts either side, spreading over it.
  vec4 nb = wWeft(cc.y + (ff.y > 0.0 ? 1 : -1));
  float s = (abs(ff.y) - 0.5) * 2.0;
  alb = pow(nb.rgb, vec3(2.2)) * mix(0.66, 0.92, 1.0 + s);
  nT = vec3(0.0, sign(ff.y) * 0.4, 0.9);
} else if (hideHere > 0.75) {
  // Buried under another layer: the threads either side spread over it.
  bool horiz = abs(ff.x) > abs(ff.y);
  vec4 nb = horiz ? wWarp(cc.x + (ff.x > 0.0 ? 1 : -1)) : wWeft(cc.y + (ff.y > 0.0 ? 1 : -1));
  float s = horiz ? (abs(ff.x) - 0.5) * 2.0 : (abs(ff.y) - 0.5) * 2.0;
  alb = pow(nb.rgb, vec3(2.2)) * mix(0.62, 0.9, 1.0 + s);
  nT = horiz ? vec3(sign(ff.x) * 0.45, 0.0, 0.9) : vec3(0.0, sign(ff.y) * 0.45, 0.9);
} else if (upHere > 0.5 && inWarp || (upHere < 0.5 && !inWeft && inWarp)) {
  float s = ff.x / hw;
  vec3 n;
  vec4 y = wYarn(s, ff.y, upHere, wUp(cc + ivec2(0, -1)), wUp(cc + ivec2(0, 1)), uTwist.x, uTwist.z, pitchWarp, n);
  alb = cWarp * y.rgb;
  nT = vec3(n.x, n.y, n.z);
} else if (inWeft) {
  float s = ff.y / hf;
  vec3 n;
  vec4 y = wYarn(s, ff.x, 1.0 - upHere, 1.0 - wUp(cc + ivec2(-1, 0)), 1.0 - wUp(cc + ivec2(1, 0)), uTwist.y, uTwist.z, pitchWeft, n);
  alb = cWeft * y.rgb;
  nT = vec3(n.y, n.x, n.z);
} else {
  alb = mix(cWarp, cWeft, 0.5) * 0.12;
}
// A little fuzz: fibres standing off the yarn, more for wool.
alb *= 1.0 - uFuzz * 0.25 * wHash(floor(tt * 23.0));
vec2 ring = vec2(tt.x / uAcross, (tt.y - uThreads.y * floor(tt.y / uThreads.y)) / uThreads.y);
vec2 gx = dFdx(tt) / vec2(uAcross, uThreads.y), gy = dFdy(tt) / vec2(uAcross, uThreads.y);
vec3 far = gl_FrontFacing ? textureGrad(uFace, ring, gx, gy).rgb : textureGrad(uBack, ring, gx, gy).rgb;
float detail = uDetail * (1.0 - smoothstep(0.16, 0.45, max(fw.x, fw.y)));
diffuseColor.rgb *= mix(far, alb, detail);
gWeaveN = normalize(mix(vec3(0.0, 0.0, 1.0), nT, detail));
`;

const CLOTH_NORMAL = /* glsl */ `
{
  vec3 q0 = dFdx(-vViewPosition);
  vec3 q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vUv);
  vec2 st1 = dFdy(vUv);
  vec3 N = normal;
  vec3 q1perp = cross(q1, N);
  vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  vec3 B = q1perp * st0.y + q0perp * st1.y;
  float det = max(dot(T, T), dot(B, B));
  float sc = (det == 0.0) ? 0.0 : inversesqrt(det);
  normal = normalize(T * (gWeaveN.x * sc) + B * (gWeaveN.y * sc) + N * gWeaveN.z);
}
`;

// ------------------------------------------------------------------------- threads in sheets

export interface StripeUniforms {
  uColor: { value: THREE.Texture };
  uMask: { value: THREE.Texture };
  uCount: { value: number };
  /** Which mask value is drawn: 1 = ends whose mask is set, 0 = ends whose mask is clear, 2 = all. */
  uWhich: { value: number };
  /** Half-width of a thread as a fraction of its spacing. */
  uHalf: { value: number };
  /** Offset of the stripes within their cell (0 = centred, 0.5 = on the cell edges, for reed wires). */
  uOffset: { value: number };
  /** Heddle eye: widen the stripe near v = 0.5 (0 = none). */
  uEye: { value: number };
}

/**
 * A sheet of parallel threads (the warp between two places on the loom, the heddles on a shaft,
 * the wires of the reed) drawn as one quad. Each thread is an analytically anti-aliased stripe;
 * far away the stripes fade to their mipmapped average coverage, so a hundred threads a
 * centimetre neither vanish nor shimmer. Uses alpha to coverage, so it needs an MSAA target.
 */
export function stripeMaterial(color: THREE.Texture, mask: THREE.Texture, count: number, opts: { which?: number; half?: number; offset?: number; eye?: number; metal?: boolean; roughness?: number }): { material: THREE.MeshStandardMaterial; uniforms: StripeUniforms } {
  const uniforms: StripeUniforms = {
    uColor: { value: color },
    uMask: { value: mask },
    uCount: { value: count },
    uWhich: { value: opts.which ?? 2 },
    uHalf: { value: opts.half ?? 0.3 },
    uOffset: { value: opts.offset ?? 0 },
    uEye: { value: opts.eye ?? 0 },
  };
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: opts.roughness ?? 0.8,
    metalness: opts.metal ? 0.9 : 0,
    side: THREE.DoubleSide,
    alphaToCoverage: true,
    transparent: false,
  });
  material.defines = { USE_UV: '' };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${STRIPE_GLSL}`)
      .replace('#include <map_fragment>', STRIPE_MAP)
      .replace('#include <normal_fragment_maps>', STRIPE_NORMAL)
      .replace('#include <alphatest_fragment>', '');
  };
  material.customProgramCacheKey = () => 'loom-stripe-v1';
  return { material, uniforms };
}

const STRIPE_GLSL = /* glsl */ `
uniform sampler2D uColor;
uniform sampler2D uMask;
uniform float uCount;
uniform float uWhich;
uniform float uHalf;
uniform float uOffset;
uniform float uEye;
float gStripeS;
`;

const STRIPE_MAP = /* glsl */ `
float sx = vUv.x * uCount + uOffset;
float px = max(fwidth(sx), 1e-4);
int si = int(clamp(floor(sx), 0.0, uCount - 1.0));
float sf = fract(sx) - 0.5;
vec4 m = texelFetch(uMask, ivec2(si, 0), 0);
float present = uWhich > 1.5 ? 1.0 : (uWhich > 0.5 ? m.r : 1.0 - m.r);
float half_ = uHalf * (1.0 + uEye * 2.5 * exp(-pow((vUv.y - 0.5) * 18.0, 2.0)));
float eyeHole = uEye > 0.0 ? (1.0 - smoothstep(0.35, 0.55, abs(sf) / max(half_, 1e-3))) * exp(-pow((vUv.y - 0.5) * 22.0, 2.0)) : 0.0;
float sharp = clamp((half_ - abs(sf)) / px + 0.5, 0.0, 1.0) * present * (1.0 - eyeHole);
vec2 gx = vec2(dFdx(vUv.x), 0.0), gy = vec2(dFdy(vUv.x), 0.0);
float avgMask = textureGrad(uMask, vec2(vUv.x, 0.5), gx, gy).g;
float avgPresent = uWhich > 1.5 ? 1.0 : (uWhich > 0.5 ? avgMask : 1.0 - avgMask);
float far = min(1.0, 2.0 * half_) * avgPresent;
float k = smoothstep(0.5, 1.5, px);
float cover = mix(sharp, far, k);
if (cover < 0.01) discard;
vec3 col = pow(texelFetch(uColor, ivec2(si, 0), 0).rgb, vec3(2.2));
vec3 colFar = pow(textureGrad(uColor, vec2(vUv.x, 0.5), gx, gy).rgb, vec3(2.2));
diffuseColor.rgb *= mix(col, colFar, k);
diffuseColor.a = cover;
gStripeS = clamp(sf / max(half_, 1e-3), -1.0, 1.0) * (1.0 - k);
`;

const STRIPE_NORMAL = /* glsl */ `
{
  vec3 q0 = dFdx(-vViewPosition);
  vec3 q1 = dFdy(-vViewPosition);
  vec2 st0 = dFdx(vUv);
  vec2 st1 = dFdy(vUv);
  vec3 N = normal;
  vec3 q1perp = cross(q1, N);
  vec3 q0perp = cross(N, q0);
  vec3 T = q1perp * st0.x + q0perp * st1.x;
  float det = dot(T, T);
  float sc = (det == 0.0) ? 0.0 : inversesqrt(det);
  float cz = sqrt(max(0.0, 1.0 - gStripeS * gStripeS));
  normal = normalize(T * (gStripeS * sc) + N * (cz + 0.2));
}
`;

/** A one-row texture of per-thread colours (sRGB bytes) with mipmaps, for stripe sheets. */
export function rowTexture(rgb: [number, number, number][], mip = true): THREE.DataTexture {
  const n = Math.max(1, rgb.length);
  const data = new Uint8Array(n * 4);
  rgb.forEach((c, i) => data.set([...c, 255], i * 4));
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.NearestFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = mip;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

/**
 * A one-row mask texture: R holds the mask (read exactly, by texel), G the same value for the
 * mipmapped average coverage.
 */
export function maskTexture(values: ArrayLike<number>): THREE.DataTexture {
  const n = Math.max(1, values.length);
  const data = new Uint8Array(n * 4);
  for (let i = 0; i < values.length; i++) { const v = values[i] ? 255 : 0; data[i * 4] = v; data[i * 4 + 1] = v; data[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(data, n, 1, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.NearestFilter;
  t.generateMipmaps = true;
  t.wrapS = THREE.ClampToEdgeWrapping;
  t.needsUpdate = true;
  return t;
}

export function setMask(t: THREE.DataTexture, values: ArrayLike<number>) {
  const data = t.image.data as Uint8Array;
  for (let i = 0; i < values.length && i * 4 < data.length; i++) { const v = values[i] ? 255 : 0; data[i * 4] = v; data[i * 4 + 1] = v; }
  t.needsUpdate = true;
}

export { srgbBytes };
