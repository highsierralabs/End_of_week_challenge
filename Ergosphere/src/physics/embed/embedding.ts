// The embedding diagram of a hole's equatorial slice (plan T36): the shape a surface of
// revolution in flat 3-space must have so that distances measured on it are the distances in the
// equatorial plane of a Kerr hole at one instant of Boyer-Lindquist time. Without spin it is
// Flamm's paraboloid. Pure, Float64, no allocation after a table is built.
//
// The one thing to know before changing anything: the radial coordinate of the embedding is the
// circumferential radius R (a circle of the slice has length 2 pi R), not the Boyer-Lindquist r.
// R = 2M on the horizon for every spin, and a point's R about a hole is its distance from the
// hole's axis in the drawing, which is why the table, the shader and the markers all take R.
// The shader in src/render/embed/embed.glsl.ts has a twin of `zetaAt` with the same name.
//
// Sources (read for this plan, 2026-12-05):
//   Sadegh, Kiani and Nouri-Zonoz 2023, "Embedding diagrams in stationary spacetimes",
//   arXiv:2308.03104, section III.B: eq 29 (the slice's metric), eq 30 (r as a function of R),
//   eq 31 (dZ/dR), eq 11 (Flamm's paraboloid Z^2 = 8 m (r - 2m)).
//   Flamm 1916, Physikalische Zeitschrift 17, 448; Misner, Thorne and Wheeler 1973, section 23.8
//   (not re-read here: the closed form is checked against the paper above and against the
//   integral itself in the tests).
import { SWEEP_GAUSS_NODES, SWEEP_GAUSS_WEIGHTS } from '../kerr/sweep';

/** Samples of the table per doubling of R. */
export const EMBED_SAMPLES_PER_DOUBLING = 16;
/** Doublings of R the table covers, from the horizon (2M) to 2M * 2^44, about 3.5e13 M. */
export const EMBED_DOUBLINGS = 44;
/** Samples in a table: one more than the intervals. */
export const EMBED_TABLE_LENGTH = EMBED_SAMPLES_PER_DOUBLING * EMBED_DOUBLINGS + 1;

/** Kerr's Delta = r^2 - 2 M r + a^2. */
function delta(r: number, m: number, a: number): number {
  return r * r - 2 * m * r + a * a;
}

/** The horizon's Boyer-Lindquist radius, r+ = M + sqrt(M^2 - a^2) (Bardeen, Press and Teukolsky 1972, eq 2.6). */
function horizon(m: number, a: number): number {
  return m + Math.sqrt(Math.max(0, m * m - a * a));
}

/**
 * The circumferential radius of the equatorial circle at Boyer-Lindquist r:
 * R = sqrt(r^2 + a^2 + 2 M a^2 / r) (Sadegh et al. 2023, eq 29 and the line after it).
 */
export function circumferentialRadius(r: number, m: number, a: number): number {
  const rr = Math.max(r, 1e-300);
  return Math.sqrt(Math.max(0, rr * rr + a * a + (2 * m * a * a) / rr));
}

/**
 * The Boyer-Lindquist r of the equatorial circle of circumferential radius R, outside the
 * horizon: the root of r^3 + r (a^2 - R^2) + 2 M a^2 = 0 that becomes r = R without spin
 * (Sadegh et al. 2023, eq 30), then polished by two Newton steps on that cubic, since the arc
 * cosine loses digits where its argument is near -1 (close to the horizon of a fast spin).
 * R below the horizon's 2M is taken as 2M.
 */
export function radiusFromCircumferential(R: number, m: number, a: number): number {
  if (!(m > 0)) return Math.max(R, 0);
  if (a === 0) return Math.max(R, 2 * m);
  const big = Math.max(R, 2 * m);
  const s2 = big * big - a * a;
  const s = Math.sqrt(Math.max(s2, 0));
  const arg = Math.min(1, Math.max(-1, (-3 * Math.sqrt(3) * a * a * m) / Math.max(s2 * s, 1e-300)));
  let r = (2 / Math.sqrt(3)) * s * Math.cos(Math.acos(arg) / 3);
  const rp = horizon(m, a);
  for (let k = 0; k < 2; k++) {
    const f = r * r * r + r * (a * a - big * big) + 2 * m * a * a;
    const df = 3 * r * r + a * a - big * big;
    if (!(Math.abs(df) > 1e-300)) break;
    const next = r - f / df;
    if (!Number.isFinite(next)) break;
    r = next;
  }
  return Math.max(r, rp);
}

/**
 * The numerator of Sadegh et al. 2023, eq 31, without its factor m:
 * P(r) = -a^6 m + a^4 r (2 m^2 - m r + 2 r^2) + 4 a^2 r^4 (r - m) + 2 r^7.
 */
function eq31Numerator(r: number, m: number, a: number): number {
  const a2 = a * a;
  const a4 = a2 * a2;
  const r4 = r * r * r * r;
  return -a4 * a2 * m + a4 * r * (2 * m * m - m * r + 2 * r * r) + 4 * a2 * r4 * (r - m) + 2 * r4 * r * r * r;
}

/**
 * dZ/dR, the slope of the embedding against the circumferential radius, at Boyer-Lindquist r
 * outside the horizon (Sadegh et al. 2023, eq 31):
 * sqrt( m P(r) / ((r^3 - a^2 m)^2 Delta) ). Infinite on the horizon; 0 inside it, where the
 * slice is not spatial and nothing is drawn.
 */
export function embeddingSlopeCirc(r: number, m: number, a: number): number {
  const d = delta(r, m, a);
  if (!(d > 0) || !(r > horizon(m, a))) return d === 0 ? Infinity : 0;
  const c = r * r * r - a * a * m;
  return Math.sqrt(Math.max(0, (m * eq31Numerator(r, m, a)) / (c * c * d)));
}

/**
 * dZ/dr, the slope against Boyer-Lindquist r: eq 31 times dR/dr = (r^3 - M a^2) / (r^2 R),
 * which simplifies to sqrt( m P(r) / (Delta r^4 R^2) ). Written so that nothing cancels far
 * from the hole.
 */
export function embeddingSlopeR(r: number, m: number, a: number): number {
  const d = delta(r, m, a);
  if (!(d > 0) || !(r > horizon(m, a))) return d === 0 ? Infinity : 0;
  const R = circumferentialRadius(r, m, a);
  const r2 = r * r;
  return Math.sqrt(Math.max(0, (m * eq31Numerator(r, m, a)) / (d * r2 * r2 * R * R)));
}

/**
 * How far the slice is from failing to embed at r: g_rr - (dR/dr)^2 with g_rr = r^2/Delta.
 * The surface of revolution exists where this is not negative, since (dZ/dr)^2 equals it. The
 * direct form, for the tests; it cancels far from the hole, where `embeddingSlopeR` does not.
 */
export function embeddingMargin(r: number, m: number, a: number): number {
  const d = delta(r, m, a);
  if (!(d > 0)) return -Infinity;
  const R = circumferentialRadius(r, m, a);
  const dR = (r - (m * a * a) / (r * r)) / R;
  return (r * r) / d - dR * dR;
}

/** Flamm's paraboloid, Z = sqrt(8 M (r - 2M)) for r >= 2M (Sadegh et al. 2023, eq 11). */
export function flammZ(r: number, m: number): number {
  return Math.sqrt(Math.max(0, 8 * m * (r - 2 * m)));
}

/** A hole's embedding in units of its mass: Z/M at R/M = 2 * 2^(j / EMBED_SAMPLES_PER_DOUBLING). */
export interface EmbedTable {
  /** Dimensionless spin used, 0 to 1. */
  readonly chi: number;
  /** Z/M at each sample; 0 on the horizon. */
  readonly zeta: Float64Array;
}

/** R/M of sample j of a table. */
export function tableX(j: number): number {
  return 2 * Math.pow(2, j / EMBED_SAMPLES_PER_DOUBLING);
}

/**
 * The integrand of Z in u = sqrt(r - r+), in units of M: dZ/du = 2 u dZ/dr
 * = 2 sqrt( P(r) / ((u^2 + r+ - r-) r^4 R^2) ), which is finite on the horizon (u = 0) for any
 * spin below 1, because Delta = u^2 (u^2 + r+ - r-).
 */
function dzdu(u: number, rp: number, gap: number, a: number): number {
  const r = rp + u * u;
  const R2 = r * r + a * a + (2 * a * a) / r;
  const r2 = r * r;
  const v = eq31Numerator(r, 1, a) / ((u * u + gap) * r2 * r2 * R2);
  return 2 * Math.sqrt(Math.max(0, v));
}

/**
 * The table of Z/M for a dimensionless spin (clamped to [0, 0.9999]; the throat of an extreme
 * hole is infinitely deep). Z is integrated from the horizon in u = sqrt(r - r+) with 16-point
 * Gauss-Legendre quadrature over each interval between samples (T02's nodes).
 */
export function embeddingTable(chi: number): EmbedTable {
  const c = Math.min(0.9999, Math.max(0, Number.isFinite(chi) ? Math.abs(chi) : 0));
  const a = c;
  const rp = horizon(1, a);
  const gap = 2 * Math.sqrt(Math.max(0, 1 - a * a));
  const zeta = new Float64Array(EMBED_TABLE_LENGTH);
  let uPrev = 0;
  for (let j = 1; j < EMBED_TABLE_LENGTH; j++) {
    const r = radiusFromCircumferential(tableX(j), 1, a);
    const u = Math.sqrt(Math.max(0, r - rp));
    const mid = 0.5 * (u + uPrev);
    const half = 0.5 * (u - uPrev);
    let sum = 0;
    for (let k = 0; k < SWEEP_GAUSS_NODES.length; k++) {
      const x = SWEEP_GAUSS_NODES[k]!;
      const w = SWEEP_GAUSS_WEIGHTS[k]!;
      sum += w * (dzdu(mid + half * x, rp, gap, a) + dzdu(mid - half * x, rp, gap, a));
    }
    zeta[j] = zeta[j - 1]! + half * sum;
    uPrev = u;
  }
  return { chi: c, zeta };
}

/**
 * Z/M at circumferential radius R/M = x, read from a table: linear in the sample index
 * (logarithmic in R), 0 at and inside the horizon, and past the table's end continued with
 * Flamm's form, whose difference from Kerr's falls off as a^2/R there. Twin of the shader's
 * `zetaAt`.
 */
export function zetaAt(table: EmbedTable, x: number): number {
  const z = table.zeta;
  const last = EMBED_TABLE_LENGTH - 1;
  if (!(x > 2)) return 0;
  const f = EMBED_SAMPLES_PER_DOUBLING * Math.log2(x / 2);
  if (f >= last) {
    const xl = tableX(last);
    return z[last]! + Math.sqrt(8 * (x - 2)) - Math.sqrt(8 * (xl - 2));
  }
  const i = Math.floor(f);
  const t = f - i;
  return z[i]! * (1 - t) + z[i + 1]! * t;
}

/**
 * How far below its rim the drawn surface of one hole lies at distance R from the hole's axis,
 * in the units of `mass`: M (zeta(R_rim/M) - zeta(R/M)), never negative. Z has no finite value
 * far away (it grows as sqrt(8 M R)), so the diagram measures depth from a rim.
 */
export function wellDepth(table: EmbedTable, mass: number, rim: number, R: number): number {
  if (!(mass > 0) || !(R < rim)) return 0;
  return mass * Math.max(0, zetaAt(table, rim / mass) - zetaAt(table, R / mass));
}
