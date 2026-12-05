// The wave field the grid and the slice draw (plan T26), in TypeScript: the twin, function for
// function and name for name, of the `gwfield` GLSL chunk in gw.glsl.ts, plus the packing of
// the wave history into the texture both read. The dev page compares the two on the GPU
// (architecture.md section 10); the Node tests check the physics on this side.
//
// The one thing to know before changing anything: everything here reads the history as the
// texture holds it, Float32 and divided by `scale`, so that the GLSL and this file see the same
// numbers. The strain in sim units is `scale / unit` times what `gwField` returns, divided by
// the distance in render units (see `strainFactor`). Change the layout or the normalisation in
// both files at once.
//
// The formula is the quadrupole formula of Einstein (1918) as written by Blanchet, "Post-
// Newtonian theory for gravitational waves", Living Rev. Relativ. (arXiv:1310.1528v6, 2024),
// section 1.1.2, equation 2 with the projector of equation 3:
//   h_ij(x, t) = (2 / r) [P_ia P_jb - (1/2) P_ij P_ab] Qdd_ab(t - r),  P = 1 - n n,
// (G = c = 1; Blanchet's minus sign is for the "gothic" metric, and his text after equation 178
// says it flips for the ordinary metric perturbation used here). The polarisations are his
// equation 183, h+ = (1/2)(P P - Q Q) : h, hx = (1/2)(P Q + Q P) : h. The energy per solid angle
// is his equation 109, dE/dt dOmega = r^2 hdot_ij hdot_ij / (32 pi).
import { GW_STRIDE, type GwHistory } from '../../contracts/gw';

/** Samples per row of the history texture. Each sample takes two texels, one above the other. */
export const GW_COLS = 1024;
/** The oldest samples of the history fade in over this many, so the first wave recorded has no hard edge. */
export const GW_EDGE_SAMPLES = 8;

/** Six numbers of a symmetric tensor: xx, xy, xz, yy, yz, zz (the contract's order). */
export type Sym6 = Float64Array | number[];

/** The history as the shader reads it. `data` is RGBA32F texels, bottom row first. */
export interface GwTexture {
  data: Float32Array;
  /** Texture size in texels. */
  cols: number;
  rows: number;
  /** Samples held. */
  count: number;
  /** What the stored numbers were divided by: the largest size of the trace-free Qdd in the history. */
  scale: number;
}

export function createGwTexture(): GwTexture {
  return { data: new Float32Array(GW_COLS * 2 * 4), cols: GW_COLS, rows: 2, count: 0, scale: 1 };
}

/** The size (Frobenius norm) of the trace-free part of a symmetric tensor given by its six components. */
export function traceFreeNorm(xx: number, xy: number, xz: number, yy: number, yz: number, zz: number): number {
  const t = (xx + yy + zz) / 3;
  const a = xx - t;
  const b = yy - t;
  const c = zz - t;
  return Math.sqrt(a * a + b * b + c * c + 2 * (xy * xy + xz * xz + yz * yz));
}

/**
 * Fill `tex` from a history. Each sample `k` is two texels in column `k % GW_COLS`: (xx, xy, xz,
 * yy) in row `2 floor(k / GW_COLS)` and (yz, zz, 0, 0) in the row above. Numbers are divided by
 * the largest trace-free size in the history, so they are of order one whatever the source.
 * Grows `tex.data` when needed; otherwise allocates nothing.
 */
export function packHistory(tex: GwTexture, history: GwHistory): GwTexture {
  const count = Math.max(0, Math.min(Math.floor(history.count), Math.floor(history.q2.length / GW_STRIDE)));
  const q = history.q2;
  let peak = 0;
  for (let k = 0; k < count; k++) {
    const o = k * GW_STRIDE;
    const s = traceFreeNorm(q[o]!, q[o + 1]!, q[o + 2]!, q[o + 3]!, q[o + 4]!, q[o + 5]!);
    if (s > peak) peak = s;
  }
  const scale = peak > 0 && Number.isFinite(peak) ? peak : 1;
  const rows = 2 * Math.max(1, Math.ceil(count / GW_COLS));
  const need = GW_COLS * rows * 4;
  if (tex.data.length < need) tex.data = new Float32Array(need);
  const d = tex.data;
  d.fill(0, 0, need);
  for (let k = 0; k < count; k++) {
    const o = k * GW_STRIDE;
    const col = k % GW_COLS;
    const row = 2 * Math.floor(k / GW_COLS);
    const a = (row * GW_COLS + col) * 4;
    const b = ((row + 1) * GW_COLS + col) * 4;
    const v = (x: number): number => (Number.isFinite(x) ? x / scale : 0);
    d[a] = v(q[o]!);
    d[a + 1] = v(q[o + 1]!);
    d[a + 2] = v(q[o + 2]!);
    d[a + 3] = v(q[o + 3]!);
    d[b] = v(q[o + 4]!);
    d[b + 1] = v(q[o + 5]!);
  }
  tex.cols = GW_COLS;
  tex.rows = rows;
  tex.count = count;
  tex.scale = scale;
  return tex;
}

/** Twin of GLSL `gwFetch`: sample `k` as six numbers into `out`. */
export function gwFetch(tex: GwTexture, k: number, out: Sym6): Sym6 {
  const col = k % GW_COLS;
  const row = 2 * Math.floor(k / GW_COLS);
  const a = (row * GW_COLS + col) * 4;
  const b = ((row + 1) * GW_COLS + col) * 4;
  const d = tex.data;
  out[0] = d[a]!;
  out[1] = d[a + 1]!;
  out[2] = d[a + 2]!;
  out[3] = d[a + 3]!;
  out[4] = d[b]!;
  out[5] = d[b + 1]!;
  return out;
}

const fa: number[] = [0, 0, 0, 0, 0, 0];
const fb: number[] = [0, 0, 0, 0, 0, 0];

/**
 * Twin of GLSL `gwSample`: the history at fractional sample index `x` (0 is the oldest sample),
 * linearly interpolated, into `out`. Past the newest sample it holds the newest (the snapshot
 * is at most a step ahead of it). Returns the weight: 0 before the oldest sample (nothing was
 * recorded that early), rising to 1 over the first `GW_EDGE_SAMPLES`.
 */
export function gwSample(tex: GwTexture, x: number, out: Sym6): number {
  for (let c = 0; c < 6; c++) out[c] = 0;
  if (tex.count < 1 || !(x >= 0)) return 0;
  const last = tex.count - 1;
  const xc = Math.min(x, last);
  const k = Math.min(Math.floor(xc), Math.max(tex.count - 2, 0));
  const k1 = Math.min(k + 1, last);
  const f = tex.count > 1 ? xc - k : 0;
  gwFetch(tex, k, fa);
  gwFetch(tex, k1, fb);
  for (let c = 0; c < 6; c++) out[c] = fa[c]! * (1 - f) + fb[c]! * f;
  return Math.min(1, Math.max(0, x / GW_EDGE_SAMPLES));
}

/**
 * Twin of GLSL `gwTT`: the transverse-traceless part of `q` for the direction `n` (a unit
 * vector), Blanchet's projector (equation 3): `P q P - (1/2) P tr(P q)`, with P = 1 - n n.
 */
export function gwTT(q: ArrayLike<number>, nx: number, ny: number, nz: number, out: Sym6): Sym6 {
  // P as a full matrix, then A = P q P.
  const p00 = 1 - nx * nx;
  const p01 = -nx * ny;
  const p02 = -nx * nz;
  const p11 = 1 - ny * ny;
  const p12 = -ny * nz;
  const p22 = 1 - nz * nz;
  const q00 = q[0]!;
  const q01 = q[1]!;
  const q02 = q[2]!;
  const q11 = q[3]!;
  const q12 = q[4]!;
  const q22 = q[5]!;
  // B = q P (q and P symmetric).
  const b00 = q00 * p00 + q01 * p01 + q02 * p02;
  const b01 = q00 * p01 + q01 * p11 + q02 * p12;
  const b02 = q00 * p02 + q01 * p12 + q02 * p22;
  const b10 = q01 * p00 + q11 * p01 + q12 * p02;
  const b11 = q01 * p01 + q11 * p11 + q12 * p12;
  const b12 = q01 * p02 + q11 * p12 + q12 * p22;
  const b20 = q02 * p00 + q12 * p01 + q22 * p02;
  const b21 = q02 * p01 + q12 * p11 + q22 * p12;
  const b22 = q02 * p02 + q12 * p12 + q22 * p22;
  // A = P B.
  const a00 = p00 * b00 + p01 * b10 + p02 * b20;
  const a01 = p00 * b01 + p01 * b11 + p02 * b21;
  const a02 = p00 * b02 + p01 * b12 + p02 * b22;
  const a11 = p01 * b01 + p11 * b11 + p12 * b21;
  const a12 = p01 * b02 + p11 * b12 + p12 * b22;
  const a22 = p02 * b02 + p12 * b12 + p22 * b22;
  const half = 0.5 * (a00 + a11 + a22);
  out[0] = a00 - half * p00;
  out[1] = a01 - half * p01;
  out[2] = a02 - half * p02;
  out[3] = a11 - half * p11;
  out[4] = a12 - half * p12;
  out[5] = a22 - half * p22;
  return out;
}

const fq: number[] = [0, 0, 0, 0, 0, 0];

/**
 * Twin of GLSL `gwField`: `r h_ij` at the point `c` (render units, relative to the source) in
 * the history's normalised units, already multiplied by the history's edge weight, into `out`.
 * `now` is the snapshot's time as a fractional sample index and `perUnit` the samples light
 * takes to cross one render unit, so the retarded time is `now - r perUnit`. Returns the weight.
 * Multiply by `strainFactor` and divide by r (render units) for the real strain.
 */
export function gwField(tex: GwTexture, now: number, perUnit: number, cx: number, cy: number, cz: number, out: Sym6): number {
  const r = Math.hypot(cx, cy, cz);
  for (let c = 0; c < 6; c++) out[c] = 0;
  if (!(r > 0)) return 0;
  const w = gwSample(tex, now - r * perUnit, fq);
  gwTT(fq, cx / r, cy / r, cz / r, out);
  for (let c = 0; c < 6; c++) out[c] = 2 * w * out[c]!;
  return w;
}

/** Sim strain per unit of what `gwField` returns, over the distance in render units: `scale / unit`. */
export function strainFactor(tex: GwTexture, unit: number): number {
  return unit > 0 ? tex.scale / unit : 0;
}

/**
 * Twin of GLSL `gwAnyPerp`: a unit vector perpendicular to `n`, used where the plane's axis and
 * the line of sight coincide and the polarisation axes are not defined by them.
 */
export function gwAnyPerp(nx: number, ny: number, nz: number, out: number[]): number[] {
  const rx = Math.abs(nx) > 0.9 ? 0 : 1;
  const ry = 1 - rx;
  const d = rx * nx + ry * ny;
  let x = rx - d * nx;
  let y = ry - d * ny;
  let z = -d * nz;
  const l = Math.hypot(x, y, z) || 1;
  x /= l;
  y /= l;
  z /= l;
  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

const pe: number[] = [0, 0, 0];

/** h q-contracted on both sides: a . h . b for symmetric h given by six numbers. */
function form(h: ArrayLike<number>, ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return ax * (h[0]! * bx + h[1]! * by + h[2]! * bz) + ay * (h[1]! * bx + h[3]! * by + h[4]! * bz) + az * (h[2]! * bx + h[4]! * by + h[5]! * bz);
}

/**
 * Twin of GLSL `gwPlus` and `gwCross`: the two polarisations (Blanchet's equation 183) of the
 * tensor `h` for the direction `n`, with the polarisation axes fixed by `axis` (the slice's
 * normal, normally the orbit's): phi = axis x n, theta = phi x n. For axis +z these are the
 * contract's `strainAt` axes (p = theta, q = phi), so `plus` matches it. Writes [plus, cross].
 */
export function gwPolarisations(h: ArrayLike<number>, nx: number, ny: number, nz: number, ax: number, ay: number, az: number, out: number[]): number[] {
  let px = ay * nz - az * ny;
  let py = az * nx - ax * nz;
  let pz = ax * ny - ay * nx;
  const l = Math.hypot(px, py, pz);
  if (l > 1e-6) {
    px /= l;
    py /= l;
    pz /= l;
  } else {
    gwAnyPerp(nx, ny, nz, pe);
    px = pe[0]!;
    py = pe[1]!;
    pz = pe[2]!;
  }
  const tx = py * nz - pz * ny;
  const ty = pz * nx - px * nz;
  const tz = px * ny - py * nx;
  out[0] = 0.5 * (form(h, tx, ty, tz, tx, ty, tz) - form(h, px, py, pz, px, py, pz));
  out[1] = form(h, tx, ty, tz, px, py, pz);
  return out;
}

/** The double contraction a_ij a_ij of a symmetric tensor given by six numbers. */
export function squareNorm6(a: ArrayLike<number>): number {
  return a[0]! * a[0]! + a[3]! * a[3]! + a[5]! * a[5]! + 2 * (a[1]! * a[1]! + a[2]! * a[2]! + a[4]! * a[4]!);
}

const fd0: number[] = [0, 0, 0, 0, 0, 0];
const fd1: number[] = [0, 0, 0, 0, 0, 0];
const ftt: number[] = [0, 0, 0, 0, 0, 0];

/**
 * Twin of GLSL `gwFlux`: the energy the wave carries through the point `c` per unit time and
 * solid angle, times 32 pi (Blanchet's equation 109: r^2 hdot_ij hdot_ij), in the history's
 * normalised units per sample squared: `4 TT(Qddd) : TT(Qddd)` with Qddd from the difference
 * of the history half a sample either side of the retarded time. Returns it times the weight.
 */
export function gwFlux(tex: GwTexture, now: number, perUnit: number, cx: number, cy: number, cz: number): number {
  const r = Math.hypot(cx, cy, cz);
  if (!(r > 0)) return 0;
  const x = now - r * perUnit;
  const w0 = gwSample(tex, x - 0.5, fd0);
  const w1 = gwSample(tex, x + 0.5, fd1);
  for (let c = 0; c < 6; c++) fd1[c] = fd1[c]! - fd0[c]!;
  gwTT(fd1, cx / r, cy / r, cz / r, ftt);
  return 4 * Math.min(w0, w1) * squareNorm6(ftt);
}

/**
 * The packed texels as the kit takes them (Rev 3): exactly `cols x rows` RGBA texels. The buffer
 * is kept between histories and only grows, so after a long history it is longer than a shorter
 * one needs, and the kit refuses any other length.
 */
export function packedTexels(tex: GwTexture): Float32Array {
  const n = tex.cols * tex.rows * 4;
  return tex.data.length === n ? tex.data : tex.data.subarray(0, n);
}
