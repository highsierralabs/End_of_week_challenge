// The planar partition of a label image: regions, the chains of boundary between them and the
// nodes where chains meet. Each chain is smoothed and simplified once and both of its neighbours
// use the same vertices, so the regions keep tiling the sheet without gaps or overlaps.
//
// Conventions (all coordinates in px, origin top-left, x right, y down):
// - A region is a 4-connected component of equal label. OUTSIDE is exterior, like the space
//   beyond the image frame. Where four pixels meet as A B / B A the two A pixels are separate
//   regions unless they connect elsewhere, and the corner is a node either way.
// - A node is a pixel corner where three or four boundary edges meet. A chain is a maximal
//   boundary path between nodes, or a closed loop that meets no node.
// - "Right" of a direction means clockwise from it as drawn on screen: walking toward +x, the
//   right-hand side is +y. A ring is walked with its region on the right, so an outer ring is
//   clockwise on screen and has positive shoelace area; a hole ring is anticlockwise, negative.

import { OUTSIDE, type LabelImage } from '../types';
import { connectedComponents } from './labels';

/** The `left` / `right` value of a chain side that faces OUTSIDE or the space beyond the frame. */
export const EXTERIOR = -1;

/**
 * Every output coordinate is a multiple of 1/GRID px. With coordinates on that lattice all the
 * orientation tests used to verify the result are exact in double arithmetic (up to 16384 px).
 */
export const GRID = 256;

/** Fallback rungs, weakest smoothing last. A chain's `level` says which one produced it. */
export const TraceLevel = {
  /** Smoothing and simplification as requested. */
  full: 0,
  /** Half the passes, half the tolerance. */
  half: 1,
  /** One pass, a quarter of the tolerance. */
  light: 2,
  /** Midpoints of the pixel edges only: cannot intersect, proven by construction. */
  midpoint: 3,
  /** The pixel-edge path itself. */
  raw: 4,
} as const;

export interface TraceOptions {
  /**
   * Smoothing passes over each chain (one pass is a Taubin shrink/inflate pair over the midpoints
   * of the chain's pixel edges). 0 keeps the pixel-edge path. Default 4.
   */
  readonly smooth?: number;
  /** Douglas-Peucker tolerance in px, applied after smoothing. 0 keeps every vertex. Default 0.2. */
  readonly simplify?: number;
  /** A millisecond clock, e.g. `() => performance.now()`. When given, `stats.ms` has stage timings. */
  readonly clock?: () => number;
}

export interface ChainEnd {
  readonly chain: number;
  /** True when the chain starts at this node, false when it ends here. */
  readonly atStart: boolean;
}

export interface TraceNode {
  readonly x: number;
  readonly y: number;
  /**
   * The chain ends at this node, clockwise on screen starting from east. The sector between
   * `ends[i]` and `ends[i + 1]` (cyclically) is one region corner, or exterior.
   */
  readonly ends: readonly ChainEnd[];
}

export interface Chain {
  /** Node index at the start and at the end; both -1 for a closed loop that meets no node. */
  readonly a: number;
  readonly b: number;
  /** Region index (or EXTERIOR) on each hand when walking from `a` to `b`. Never equal. */
  readonly left: number;
  readonly right: number;
  /** Vertices `x0, y0, x1, y1, ...`. When `closed`, the last vertex repeats the first. */
  readonly points: Float64Array;
  /** The chain returns to where it started (a loop without a node, or `a === b`). */
  readonly closed: boolean;
  /** Every pixel edge of the chain lies on the image frame; such chains are never moved. */
  readonly onFrame: boolean;
  /** Length of the pixel-edge path in px (a count of pixel edges). */
  readonly rawLength: number;
  /** Which rung of `TraceLevel` produced `points`. */
  readonly level: number;
}

export interface RingStep {
  readonly chain: number;
  /** Walk the chain from its end to its start. */
  readonly reversed: boolean;
}

export interface Ring {
  /** The chains of the ring in walking order, the region on the right. */
  readonly steps: readonly RingStep[];
  /** Signed shoelace area in px^2 of the smoothed ring: positive for outer rings, negative for holes. */
  readonly area: number;
}

export interface Region {
  /** Ink index 0..15, or BARE. */
  readonly label: number;
  /** Pixel count of the region in the label image. */
  readonly pixels: number;
  /** Area in px^2 of the smoothed polygon: the outer ring minus the holes. */
  readonly area: number;
  readonly outer: Ring;
  readonly holes: readonly Ring[];
}

/** One 4-connected piece of the sheet (everything that is not OUTSIDE), as an outline with holes. */
export interface Piece {
  readonly area: number;
  readonly outer: Ring;
  readonly holes: readonly Ring[];
}

export interface TraceStats {
  /** Verification rounds run (0 when nothing was smoothed). */
  readonly rounds: number;
  /** Count of chains per `TraceLevel` rung, frame chains excluded. */
  readonly levels: readonly number[];
  /** Stage timings in ms; empty unless a clock was given. */
  readonly ms: Readonly<Record<string, number>>;
}

export interface Partition {
  readonly width: number;
  readonly height: number;
  readonly nodes: readonly TraceNode[];
  readonly chains: readonly Chain[];
  readonly regions: readonly Region[];
  /** The outline of the sheet, made of the chains that have EXTERIOR on one side. */
  readonly outline: readonly Piece[];
  readonly stats: TraceStats;
}

// Taubin's pair: a shrinking step and a slightly larger inflating step. Unlike plain averaging
// it leaves gentle curves where they are, so small blobs do not lose area to their neighbours.
const LAMBDA = 0.5;
const MU = -0.53;
/** After this many verification rounds an offending chain drops straight to the midpoint rung. */
const ROUND_CAP = 6;

const DX = [1, 0, -1, 0] as const;
const DY = [0, 1, 0, -1] as const;
const POP = [0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4] as const;

interface Rung {
  readonly raw: boolean;
  readonly mid: boolean;
  readonly passes: number;
  readonly tol: number;
}

function rungFor(level: number, passes: number, tol: number): Rung {
  const raw: Rung = { raw: true, mid: false, passes: 0, tol: 0 };
  if (level >= TraceLevel.raw) return raw;
  if (passes === 0) {
    // No smoothing asked for: the rungs only weaken the simplification of the pixel-edge path.
    const t = level >= TraceLevel.midpoint ? 0 : tol / (1 << level);
    return t > 0 ? { raw: false, mid: false, passes: 0, tol: t } : raw;
  }
  if (level === TraceLevel.full) return { raw: false, mid: true, passes, tol };
  if (level === TraceLevel.half) return { raw: false, mid: true, passes: Math.ceil(passes / 2), tol: tol / 2 };
  if (level === TraceLevel.light) return { raw: false, mid: true, passes: 1, tol: tol / 4 };
  return { raw: false, mid: true, passes: 0, tol: 0 };
}

function isFrameEdge(raw: Int32Array, i: number, W: number, H: number): boolean {
  const x0 = raw[2 * i]!;
  const y0 = raw[2 * i + 1]!;
  return y0 === raw[2 * i + 3]! ? y0 === 0 || y0 === H : x0 === 0 || x0 === W;
}

/** Drop repeated points and points exactly on the straight line between their neighbours. */
function reduce(p: ArrayLike<number>): Int32Array {
  const n = p.length >> 1;
  const o: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = p[2 * i]!;
    const y = p[2 * i + 1]!;
    let k = o.length;
    if (k >= 2 && o[k - 2] === x && o[k - 1] === y) continue;
    while (k >= 4) {
      const bx = o[k - 2]!;
      const by = o[k - 1]!;
      const ux = bx - o[k - 4]!;
      const uy = by - o[k - 3]!;
      const vx = x - bx;
      const vy = y - by;
      if (ux * vy - uy * vx !== 0 || ux * vx + uy * vy <= 0) break;
      k -= 2;
      o.length = k;
    }
    o.push(x, y);
  }
  return Int32Array.from(o);
}

// How a vertex of the working polyline may move while it is smoothed.
const FREE = 0;
/** A node, or a corner of the image frame. */
const PINNED = 1;
/** On the top or bottom frame line: may slide along x only. */
const SLIDE_X = 2;
/** On the left or right frame line: may slide along y only. */
const SLIDE_Y = 3;

function taubin(xs: Float64Array, ys: Float64Array, kind: Uint8Array, n: number, passes: number, cyclic: boolean): void {
  if (passes <= 0 || n < 3) return;
  const tx = new Float64Array(n);
  const ty = new Float64Array(n);
  for (let it = 0; it < passes * 2; it++) {
    const f = (it & 1) === 0 ? LAMBDA : MU;
    for (let i = 0; i < n; i++) {
      const k = kind[i]!;
      tx[i] = xs[i]!;
      ty[i] = ys[i]!;
      if (k === PINNED || (!cyclic && (i === 0 || i === n - 1))) continue;
      const p = i === 0 ? n - 1 : i - 1;
      const q = i === n - 1 ? 0 : i + 1;
      if (k !== SLIDE_Y) tx[i] = xs[i]! + f * ((xs[p]! + xs[q]!) / 2 - xs[i]!);
      if (k !== SLIDE_X) ty[i] = ys[i]! + f * ((ys[p]! + ys[q]!) / 2 - ys[i]!);
    }
    xs.set(tx.subarray(0, n));
    ys.set(ty.subarray(0, n));
  }
}

/** Douglas-Peucker between two kept indices, with an explicit stack (chains can be very long). */
function douglasPeucker(xs: Float64Array, ys: Float64Array, lo0: number, hi0: number, tol2: number, keep: Uint8Array): void {
  const stack: number[] = [lo0, hi0];
  while (stack.length > 0) {
    const hi = stack.pop()!;
    const lo = stack.pop()!;
    if (hi - lo < 2) continue;
    const ax = xs[lo]!;
    const ay = ys[lo]!;
    const dx = xs[hi]! - ax;
    const dy = ys[hi]! - ay;
    const len2 = dx * dx + dy * dy;
    let worst = -1;
    let at = -1;
    for (let i = lo + 1; i < hi; i++) {
      const px = xs[i]! - ax;
      const py = ys[i]! - ay;
      let t = len2 > 0 ? (px * dx + py * dy) / len2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = px - t * dx;
      const ey = py - t * dy;
      const d2 = ex * ex + ey * ey;
      if (d2 > worst) {
        worst = d2;
        at = i;
      }
    }
    if (worst > tol2) {
      keep[at] = 1;
      stack.push(lo, at, at, hi);
    }
  }
}

/** Simplify the stretch `lo..hi`, both ends kept. */
function simplifyStretch(xs: Float64Array, ys: Float64Array, lo: number, hi: number, tol: number, keep: Uint8Array): void {
  keep[lo] = 1;
  keep[hi] = 1;
  if (xs[lo] !== xs[hi] || ys[lo] !== ys[hi]) {
    douglasPeucker(xs, ys, lo, hi, tol * tol, keep);
    return;
  }
  // A stretch that returns to where it began has no chord to measure against; split it at the
  // point farthest from its start.
  let far = -1;
  let best = -1;
  for (let i = lo + 1; i < hi; i++) {
    const dx = xs[i]! - xs[lo]!;
    const dy = ys[i]! - ys[lo]!;
    const d2 = dx * dx + dy * dy;
    if (d2 > best) {
      best = d2;
      far = i;
    }
  }
  if (far < 0) return;
  keep[far] = 1;
  douglasPeucker(xs, ys, lo, far, tol * tol, keep);
  douglasPeucker(xs, ys, far, hi, tol * tol, keep);
}

/**
 * The geometry of one chain at one fallback rung, in grid units (px * GRID).
 *
 * Nodes and the corners of the image frame are pinned. Vertices on a frame line may only slide
 * along it, so a boundary that runs along the frame stays exactly on it while the stretch that
 * leaves the frame (a round mask touching the edge of the sheet) still comes away smoothly.
 */
function chainGeometry(
  rawIn: Int32Array, nodeless: boolean, W: number, H: number, level: number, passes: number, tol: number,
): Int32Array {
  const edges = (rawIn.length >> 1) - 1;
  const rung = rungFor(level, passes, tol);
  let frameEdges = 0;
  for (let i = 0; i < edges; i++) if (isFrameEdge(rawIn, i, W, H)) frameEdges++;
  if (rung.raw || frameEdges === edges) {
    const scaled = new Int32Array(rawIn.length);
    for (let i = 0; i < rawIn.length; i++) scaled[i] = rawIn[i]! * GRID;
    return reduce(scaled);
  }

  const horizontal = (r: Int32Array, i: number): boolean => r[2 * i + 1] === r[2 * i + 3];
  // Must the lattice point between edges p and q stay put? Always at a corner of the frame; and
  // where the chain joins or leaves the frame, unless midpoints are used (they round that corner
  // like any other).
  const pinnedBetween = (r: Int32Array, p: number, q: number): boolean => {
    const fp = isFrameEdge(r, p, W, H);
    const fq = isFrameEdge(r, q, W, H);
    if (fp && fq) return horizontal(r, p) !== horizontal(r, q);
    return fp !== fq && !rung.mid;
  };

  let raw = rawIn;
  let cyclic = nodeless;
  if (nodeless && frameEdges > 0) {
    // A loop has no node to start from. If it has a point that must stay put, start there and
    // treat it as an open chain with that point at both ends.
    for (let t = 0; t < edges; t++) {
      if (!pinnedBetween(rawIn, (t + edges - 1) % edges, t)) continue;
      raw = new Int32Array(rawIn.length);
      for (let k = 0; k <= edges; k++) {
        const src = (t + k) % edges;
        raw[2 * k] = rawIn[2 * src]!;
        raw[2 * k + 1] = rawIn[2 * src + 1]!;
      }
      cyclic = false;
      break;
    }
  }

  const px: number[] = [];
  const py: number[] = [];
  const pk: number[] = [];
  const slide = (i: number): number => (isFrameEdge(raw, i, W, H) ? (horizontal(raw, i) ? SLIDE_X : SLIDE_Y) : FREE);
  if (rung.mid) {
    // Midpoints of the pixel edges turn a staircase into its diagonal before any averaging.
    if (!cyclic) {
      px.push(raw[0]!);
      py.push(raw[1]!);
      pk.push(PINNED);
    }
    for (let i = 0; i < edges; i++) {
      px.push((raw[2 * i]! + raw[2 * i + 2]!) / 2);
      py.push((raw[2 * i + 1]! + raw[2 * i + 3]!) / 2);
      pk.push(slide(i));
      if (i + 1 < edges && pinnedBetween(raw, i, i + 1)) {
        px.push(raw[2 * i + 2]!);
        py.push(raw[2 * i + 3]!);
        pk.push(PINNED);
      }
    }
    if (!cyclic) {
      px.push(raw[2 * edges]!);
      py.push(raw[2 * edges + 1]!);
      pk.push(PINNED);
    }
  } else {
    const last = cyclic ? edges - 1 : edges;
    for (let i = 0; i <= last; i++) {
      px.push(raw[2 * i]!);
      py.push(raw[2 * i + 1]!);
      if (!cyclic && (i === 0 || i === edges)) pk.push(PINNED);
      else if (pinnedBetween(raw, (i + edges - 1) % edges, i % edges)) pk.push(PINNED);
      else pk.push(slide(i % edges));
    }
  }

  const n = px.length;
  // One spare slot: a cyclic polyline is closed by repeating its first vertex.
  const xs = new Float64Array(n + 1);
  const ys = new Float64Array(n + 1);
  const kind = new Uint8Array(n + 1);
  xs.set(px);
  ys.set(py);
  kind.set(pk);
  taubin(xs, ys, kind, n, rung.passes, cyclic);
  // The inflating step can overshoot by a fraction of a pixel; the sheet must stay in its frame.
  for (let k = 0; k < n; k++) {
    xs[k] = Math.min(W, Math.max(0, xs[k]!));
    ys[k] = Math.min(H, Math.max(0, ys[k]!));
  }
  let count = n;
  if (cyclic) {
    xs[n] = xs[0]!;
    ys[n] = ys[0]!;
    kind[n] = kind[0]!;
    count = n + 1;
  }

  const keep = new Uint8Array(count);
  if (rung.tol <= 0) keep.fill(1);
  else {
    // Simplify between the vertices that must stay: the pinned ones, and the first and last
    // vertex of every stretch along the frame. A stretch on the frame is straight, so it shrinks
    // to its two ends and stays exactly where it was; without the second rule a tolerance of a
    // pixel could cut the corner between two places where the chain leaves the frame.
    let from = 0;
    for (let i = 1; i < count; i++) {
      if (i < count - 1 && kind[i] !== PINNED) {
        if (kind[i] === FREE) continue;
        const before = kind[i - 1]!;
        const after = i + 1 < n ? kind[i + 1]! : kind[cyclic ? (i + 1) % n : n - 1]!;
        if (before !== FREE && after !== FREE) continue;
      }
      simplifyStretch(xs, ys, from, i, rung.tol, keep);
      from = i;
    }
  }
  const out: number[] = [];
  for (let k = 0; k < count; k++) {
    if (keep[k] === 1) out.push(Math.round(xs[k]! * GRID), Math.round(ys[k]! * GRID));
  }
  return reduce(out);
}

/** All segments of all chains with a uniform grid over them, for intersection and ray queries. */
interface SegIndex {
  readonly count: number;
  readonly x0: Int32Array;
  readonly y0: Int32Array;
  readonly x1: Int32Array;
  readonly y1: Int32Array;
  readonly chain: Int32Array;
  /** Identity of the node at a segment end that is also a chain end, else -1. */
  readonly n0: Int32Array;
  readonly n1: Int32Array;
  readonly cell: number;
  readonly gw: number;
  readonly gh: number;
  readonly cellStart: Int32Array;
  readonly cellSeg: Int32Array;
}

/** The grid cells a segment touches, columns first; conservative by one grid unit. */
function segmentCells(
  x0: number, y0: number, x1: number, y1: number, cell: number, gw: number, gh: number, out: number[],
): void {
  out.length = 0;
  const xmin = x0 < x1 ? x0 : x1;
  const xmax = x0 < x1 ? x1 : x0;
  const ca = Math.min(gw - 1, Math.max(0, Math.floor(xmin / cell)));
  const cb = Math.min(gw - 1, Math.max(0, Math.floor(xmax / cell)));
  if (ca === cb || y0 === y1) {
    const ra = Math.min(gh - 1, Math.max(0, Math.floor((y0 < y1 ? y0 : y1) / cell)));
    const rb = Math.min(gh - 1, Math.max(0, Math.floor((y0 < y1 ? y1 : y0) / cell)));
    for (let cx = ca; cx <= cb; cx++) for (let cy = ra; cy <= rb; cy++) out.push(cy * gw + cx);
    return;
  }
  const slope = (y1 - y0) / (x1 - x0);
  for (let cx = ca; cx <= cb; cx++) {
    const xa = Math.max(xmin, cx * cell);
    const xb = Math.min(xmax, (cx + 1) * cell);
    const ya = y0 + (xa - x0) * slope;
    const yb = y0 + (xb - x0) * slope;
    const ra = Math.min(gh - 1, Math.max(0, Math.floor(((ya < yb ? ya : yb) - 1) / cell)));
    const rb = Math.min(gh - 1, Math.max(0, Math.floor(((ya < yb ? yb : ya) + 1) / cell)));
    for (let cy = ra; cy <= rb; cy++) out.push(cy * gw + cx);
  }
}

function buildSegIndex(
  geo: readonly Int32Array[], chA: ArrayLike<number>, chB: ArrayLike<number>, W: number, H: number,
): SegIndex {
  let count = 0;
  for (const g of geo) count += (g.length >> 1) - 1;
  const x0 = new Int32Array(count);
  const y0 = new Int32Array(count);
  const x1 = new Int32Array(count);
  const y1 = new Int32Array(count);
  const chain = new Int32Array(count);
  const n0 = new Int32Array(count).fill(-1);
  const n1 = new Int32Array(count).fill(-1);
  let s = 0;
  for (let c = 0; c < geo.length; c++) {
    const g = geo[c]!;
    const segs = (g.length >> 1) - 1;
    if (segs < 1) continue;
    // A loop without a node still joins its own two ends; give that seam a private identity.
    n0[s] = chA[c]! >= 0 ? chA[c]! : -2 - c;
    n1[s + segs - 1] = chB[c]! >= 0 ? chB[c]! : -2 - c;
    for (let i = 0; i < segs; i++, s++) {
      x0[s] = g[2 * i]!;
      y0[s] = g[2 * i + 1]!;
      x1[s] = g[2 * i + 2]!;
      y1[s] = g[2 * i + 3]!;
      chain[s] = c;
    }
  }
  const cellPx = Math.max(4, Math.ceil(Math.max(W, H) / 1024));
  const cell = cellPx * GRID;
  const gw = Math.floor(W / cellPx) + 1;
  const gh = Math.floor(H / cellPx) + 1;
  const cellStart = new Int32Array(gw * gh + 1);
  const scratch: number[] = [];
  for (let i = 0; i < count; i++) {
    segmentCells(x0[i]!, y0[i]!, x1[i]!, y1[i]!, cell, gw, gh, scratch);
    for (const c of scratch) cellStart[c + 1]!++;
  }
  for (let c = 0; c < gw * gh; c++) cellStart[c + 1]! += cellStart[c]!;
  const fill = cellStart.slice(0, gw * gh);
  const cellSeg = new Int32Array(cellStart[gw * gh]!);
  for (let i = 0; i < count; i++) {
    segmentCells(x0[i]!, y0[i]!, x1[i]!, y1[i]!, cell, gw, gh, scratch);
    for (const c of scratch) cellSeg[fill[c]!++] = i;
  }
  return { count, x0, y0, x1, y1, chain, n0, n1, cell, gw, gh, cellStart, cellSeg };
}

/**
 * Do segments s < t meet anywhere they are not allowed to? Allowed: consecutive segments of a
 * chain at their common vertex, and chain ends at the node they share. Everything else counts,
 * including touching and overlapping. Exact: the coordinates are integers.
 */
function pairBad(ix: SegIndex, s: number, t: number): boolean {
  const ax = ix.x0[s]!;
  const ay = ix.y0[s]!;
  const bx = ix.x1[s]!;
  const by = ix.y1[s]!;
  const cx = ix.x0[t]!;
  const cy = ix.y0[t]!;
  const dx = ix.x1[t]!;
  const dy = ix.y1[t]!;
  if ((ax < bx ? bx : ax) < (cx < dx ? cx : dx) || (cx < dx ? dx : cx) < (ax < bx ? ax : bx)) return false;
  if ((ay < by ? by : ay) < (cy < dy ? cy : dy) || (cy < dy ? dy : cy) < (ay < by ? ay : by)) return false;

  if (t === s + 1 && ix.chain[s] === ix.chain[t]) {
    if (ax === dx && ay === dy) return true; // out and straight back
    const ux = bx - ax;
    const uy = by - ay;
    const vx = dx - cx;
    const vy = dy - cy;
    return ux * vy - uy * vx === 0 && ux * vx + uy * vy < 0;
  }

  // A shared end point is legitimate only where both chains end at the same node.
  let shared = 0;
  let legit = false;
  let sx = 0;
  let sy = 0;
  let px = 0;
  let py = 0;
  let qx = 0;
  let qy = 0;
  if (ax === cx && ay === cy) {
    shared++;
    legit = ix.n0[s] !== -1 && ix.n0[s] === ix.n0[t];
    sx = ax; sy = ay; px = bx; py = by; qx = dx; qy = dy;
  }
  if (ax === dx && ay === dy) {
    shared++;
    legit = ix.n0[s] !== -1 && ix.n0[s] === ix.n1[t];
    sx = ax; sy = ay; px = bx; py = by; qx = cx; qy = cy;
  }
  if (bx === cx && by === cy) {
    shared++;
    legit = ix.n1[s] !== -1 && ix.n1[s] === ix.n0[t];
    sx = bx; sy = by; px = ax; py = ay; qx = dx; qy = dy;
  }
  if (bx === dx && by === dy) {
    shared++;
    legit = ix.n1[s] !== -1 && ix.n1[s] === ix.n1[t];
    sx = bx; sy = by; px = ax; py = ay; qx = cx; qy = cy;
  }
  if (shared >= 2) return true;
  if (shared === 1) {
    if (!legit) return true;
    const ux = px - sx;
    const uy = py - sy;
    const vx = qx - sx;
    const vy = qy - sy;
    return ux * vy - uy * vx === 0 && ux * vx + uy * vy > 0;
  }

  const o1 = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
  const o2 = (bx - ax) * (dy - ay) - (by - ay) * (dx - ax);
  const o3 = (dx - cx) * (ay - cy) - (dy - cy) * (ax - cx);
  const o4 = (dx - cx) * (by - cy) - (dy - cy) * (bx - cx);
  if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true;
  // The bounding boxes overlap, so a collinear point of one segment lies on the other.
  if (o1 === 0 && between(ax, ay, bx, by, cx, cy)) return true;
  if (o2 === 0 && between(ax, ay, bx, by, dx, dy)) return true;
  if (o3 === 0 && between(cx, cy, dx, dy, ax, ay)) return true;
  if (o4 === 0 && between(cx, cy, dx, dy, bx, by)) return true;
  return false;
}

function between(ax: number, ay: number, bx: number, by: number, px: number, py: number): boolean {
  return px >= (ax < bx ? ax : bx) && px <= (ax < bx ? bx : ax) && py >= (ay < by ? ay : by) && py <= (ay < by ? by : ay);
}

/** Chain pairs `(a, b, a, b, ...)` whose segments meet unlawfully. With `fresh`, only pairs touching a fresh chain. */
function badPairs(ix: SegIndex, fresh: Uint8Array | null): number[] {
  const pairs: number[] = [];
  const cells = ix.gw * ix.gh;
  for (let c = 0; c < cells; c++) {
    const from = ix.cellStart[c]!;
    const to = ix.cellStart[c + 1]!;
    for (let i = from; i < to; i++) {
      const s = ix.cellSeg[i]!;
      const cs = ix.chain[s]!;
      for (let j = i + 1; j < to; j++) {
        const t = ix.cellSeg[j]!;
        const ct = ix.chain[t]!;
        if (fresh !== null && fresh[cs] === 0 && fresh[ct] === 0) continue;
        if (pairBad(ix, s, t)) pairs.push(cs, ct);
      }
    }
  }
  return pairs;
}

/**
 * The first segment met by a ray from (px, py) toward +x, or -1 if it meets none. The ray is
 * tilted infinitesimally toward +y, which settles every degenerate case: a vertex on the ray's
 * own row counts as above the ray when it lies east of the start and below it when it lies
 * west, so the ray passes through no vertex and along no segment.
 */
function firstHitEast(ix: SegIndex, px: number, py: number, stamp: Int32Array, query: number): number {
  const row = Math.min(ix.gh - 1, Math.max(0, Math.floor(py / ix.cell)));
  let best = -1;
  // The best crossing so far, as the exact fraction bestU + bestN / bestD along the row, and
  // the lean bestL / bestD of its segment (how fast it runs east going down).
  let bestU = 0;
  let bestN = 0;
  let bestD = 1;
  let bestL = 0;
  for (let cx = Math.min(ix.gw - 1, Math.max(0, Math.floor(px / ix.cell))); cx < ix.gw; cx++) {
    const c = row * ix.gw + cx;
    for (let i = ix.cellStart[c]!; i < ix.cellStart[c + 1]!; i++) {
      const s = ix.cellSeg[i]!;
      if (stamp[s] === query) continue;
      stamp[s] = query;
      const xa = ix.x0[s]!;
      const ya = ix.y0[s]!;
      const xb = ix.x1[s]!;
      const yb = ix.y1[s]!;
      if (ya === yb) continue;
      const belowA = ya > py || (ya === py && xa < px);
      const belowB = yb > py || (yb === py && xb < px);
      if (belowA === belowB) continue;
      const ux = belowA ? xb : xa;
      const uy = belowA ? yb : ya;
      const lean = (belowA ? xa : xb) - ux;
      const d = (belowA ? ya : yb) - uy;
      const num = (py - uy) * lean;
      // The segment crosses the row at ux + num / d. On the ray only if strictly east of px.
      if (num <= (px - ux) * d) continue;
      if (best >= 0) {
        const diff = ux + num / d - (bestU + bestN / bestD);
        let earlier = diff < 0;
        if (Math.abs(diff) < 1e-6) {
          // Too close for doubles: the same comparison in whole numbers, and for two segments
          // that leave one vertex on the row, the one leaning less to the east is met first.
          const mine = (BigInt(ux) * BigInt(d) + BigInt(num)) * BigInt(bestD);
          const theirs = (BigInt(bestU) * BigInt(bestD) + BigInt(bestN)) * BigInt(d);
          earlier = mine !== theirs ? mine < theirs : lean * bestD < bestL * d;
        }
        if (!earlier) continue;
      }
      best = s;
      bestU = ux;
      bestN = num;
      bestD = d;
      bestL = lean;
    }
    // Segments not yet seen cross the row east of this cell. Leave a margin for rounding.
    if (best >= 0 && bestU + bestN / bestD < (cx + 1) * ix.cell - 1e-6) break;
  }
  return best;
}

/** Is direction u strictly before v, going clockwise on screen from east? */
function dirLess(ux: number, uy: number, vx: number, vy: number): boolean {
  const hu = uy > 0 || (uy === 0 && ux > 0) ? 0 : 1;
  const hv = vy > 0 || (vy === 0 && vx > 0) ? 0 : 1;
  return hu !== hv ? hu < hv : ux * vy - uy * vx > 0;
}

/** Shoelace area (doubled, in grid units) of a walk over directed chains `chain * 2 + reversed`. */
function walkArea2(steps: readonly number[], geo: readonly Int32Array[]): number {
  const first = geo[steps[0]! >> 1]!;
  const ox = (steps[0]! & 1) === 0 ? first[0]! : first[first.length - 2]!;
  const oy = (steps[0]! & 1) === 0 ? first[1]! : first[first.length - 1]!;
  // Measured from the walk's own first vertex, so a small ring's sign is computed exactly.
  let sum = 0;
  for (const dc of steps) {
    const g = geo[dc >> 1]!;
    const n = g.length >> 1;
    if ((dc & 1) === 0) {
      for (let i = 0; i < n - 1; i++) {
        sum += (g[2 * i]! - ox) * (g[2 * i + 3]! - oy) - (g[2 * i + 2]! - ox) * (g[2 * i + 1]! - oy);
      }
    } else {
      for (let i = n - 1; i > 0; i--) {
        sum += (g[2 * i]! - ox) * (g[2 * i - 1]! - oy) - (g[2 * i - 2]! - ox) * (g[2 * i + 1]! - oy);
      }
    }
  }
  return sum;
}

/**
 * Trace the label image into a planar partition.
 *
 * Every chain is smoothed and simplified on its own, then the whole result is verified exactly:
 * no two segments may cross, touch or overlap; the chains must leave every node in their original
 * order; every ring must keep its orientation; every hole must still lie inside its region and
 * outside its sibling holes. A chain involved in a failure drops one rung of `TraceLevel` and
 * the check repeats. The last two rungs cannot fail, so the loop ends and the result always has
 * the topology of the pixel image.
 */
export function tracePartition(img: LabelImage, opts: TraceOptions = {}): Partition {
  const W = img.width;
  const H = img.height;
  if (!Number.isInteger(W) || !Number.isInteger(H) || W < 1 || H < 1 || img.data.length !== W * H) {
    throw new RangeError('tracePartition: bad image dimensions');
  }
  if (W > 16384 || H > 16384) throw new RangeError('tracePartition: image larger than 16384 px a side');
  const passes = Math.max(0, Math.round(opts.smooth ?? 4));
  const tol = Math.max(0, opts.simplify ?? 0.2);
  const clock = opts.clock;
  const ms: Record<string, number> = {};
  let lapStart = clock ? clock() : 0;
  const lap = (name: string): void => {
    if (!clock) return;
    const now = clock();
    ms[name] = (ms[name] ?? 0) + (now - lapStart);
    lapStart = now;
  };

  // --- Faces. A one-pixel OUTSIDE border makes the space beyond the frame one component (face 0),
  // so exterior faces can be treated like regions when the result is verified.
  const PW = W + 2;
  const PH = H + 2;
  const padded = new Uint8Array(PW * PH).fill(OUTSIDE);
  for (let y = 0; y < H; y++) padded.set(img.data.subarray(y * W, (y + 1) * W), (y + 1) * PW + 1);
  const cc = connectedComponents(padded, PW, PH, false);
  const fid = cc.ids;
  const faceCount = cc.count;
  lap('components');

  // --- Boundary edges at every pixel corner: bit 0 east, 1 south, 2 west, 3 north.
  const CW = W + 1;
  const CH = H + 1;
  const mask = new Uint8Array(CW * CH);
  const nodeAt = new Map<number, number>();
  const nodeCorner: number[] = [];
  for (let cy = 0; cy < CH; cy++) {
    for (let cx = 0; cx < CW; cx++) {
      const nw = fid[cy * PW + cx]!;
      const ne = fid[cy * PW + cx + 1]!;
      const sw = fid[(cy + 1) * PW + cx]!;
      const se = fid[(cy + 1) * PW + cx + 1]!;
      const m = (ne !== se ? 1 : 0) | (sw !== se ? 2 : 0) | (nw !== sw ? 4 : 0) | (nw !== ne ? 8 : 0);
      if (m === 0) continue;
      mask[cy * CW + cx] = m;
      if (POP[m]! >= 3) {
        nodeAt.set(cy * CW + cx, nodeCorner.length);
        nodeCorner.push(cy * CW + cx);
      }
    }
  }
  const nodeCount = nodeCorner.length;
  lap('corners');

  // --- Chains: from every node along every boundary edge, then the loops that meet no node.
  const chA: number[] = [];
  const chB: number[] = [];
  const chDirA: number[] = [];
  const chDirB: number[] = [];
  const chLeft: number[] = [];
  const chRight: number[] = [];
  const chRaw: Int32Array[] = [];
  /** Per node and direction: `chain * 2 + (1 if the chain ends here)`, or -1. */
  const nodeEnds = new Int32Array(nodeCount * 4).fill(-1);
  const visited = new Uint8Array(CW * CH);
  const scratch: number[] = [];

  const traceFrom = (c0: number, d0: number, startNode: number): void => {
    let cx = c0 % CW;
    let cy = (c0 - cx) / CW;
    const nw = fid[cy * PW + cx]!;
    const ne = fid[cy * PW + cx + 1]!;
    const sw = fid[(cy + 1) * PW + cx]!;
    const se = fid[(cy + 1) * PW + cx + 1]!;
    const right = d0 === 0 ? se : d0 === 1 ? sw : d0 === 2 ? nw : ne;
    const left = d0 === 0 ? ne : d0 === 1 ? se : d0 === 2 ? sw : nw;
    scratch.length = 0;
    scratch.push(cx, cy);
    let c = c0;
    let d = d0;
    let endNode = -1;
    for (;;) {
      visited[c]! |= 1 << d;
      cx += DX[d]!;
      cy += DY[d]!;
      c = cy * CW + cx;
      visited[c]! |= 1 << (d ^ 2);
      scratch.push(cx, cy);
      const m = mask[c]!;
      if (POP[m]! >= 3) {
        endNode = nodeAt.get(c)!;
        break;
      }
      if (c === c0) break;
      const rest = m & ~(1 << (d ^ 2));
      d = rest === 1 ? 0 : rest === 2 ? 1 : rest === 4 ? 2 : 3;
    }
    const id = chRaw.length;
    chRaw.push(Int32Array.from(scratch));
    chA.push(startNode);
    chB.push(endNode);
    chDirA.push(d0);
    chDirB.push(d ^ 2);
    chLeft.push(left);
    chRight.push(right);
    if (startNode >= 0) {
      nodeEnds[startNode * 4 + d0] = id * 2;
      nodeEnds[endNode * 4 + (d ^ 2)] = id * 2 + 1;
    }
  };

  for (let n = 0; n < nodeCount; n++) {
    const c = nodeCorner[n]!;
    for (let d = 0; d < 4; d++) {
      if (((mask[c]! >> d) & 1) === 1 && ((visited[c]! >> d) & 1) === 0) traceFrom(c, d, n);
    }
  }
  for (let c = 0; c < mask.length; c++) {
    const m = mask[c]!;
    if (m !== 0 && visited[c] === 0) traceFrom(c, (m & 1) !== 0 ? 0 : (m & 2) !== 0 ? 1 : 2, -1);
  }
  const nCh = chRaw.length;
  lap('chains');

  // --- Walks. Arriving at a node, a walk that keeps its face on the right leaves by the next
  // chain end anticlockwise, which stays with the same pixel of that face: this is what makes
  // regions 4-connected. A directed chain is `chain * 2 + (1 if reversed)`.
  const nextDc = (dc: number, only: Uint8Array | null): number => {
    const ch = dc >> 1;
    const node = (dc & 1) === 1 ? chA[ch]! : chB[ch]!;
    if (node < 0) return dc;
    let s = (dc & 1) === 1 ? chDirA[ch]! : chDirB[ch]!;
    for (;;) {
      s = (s + 3) & 3;
      const ref = nodeEnds[node * 4 + s]!;
      // Leaving by a chain's start walks it forward, by its end walks it reversed: `ref` as it is.
      if (ref >= 0 && (only === null || only[ref >> 1] === 1)) return ref;
    }
  };
  const rawCross = new Float64Array(nCh);
  for (let ch = 0; ch < nCh; ch++) {
    const r = chRaw[ch]!;
    let sum = 0;
    for (let i = 0; i + 3 < r.length; i += 2) sum += r[i]! * r[i + 3]! - r[i + 2]! * r[i + 1]!;
    rawCross[ch] = sum;
  }
  const collectWalks = (only: Uint8Array | null, wanted: (dc: number) => boolean): { steps: number[][]; of: Int32Array } => {
    const of = new Int32Array(nCh * 2).fill(-1);
    const steps: number[][] = [];
    for (let dc = 0; dc < nCh * 2; dc++) {
      if (of[dc] !== -1 || !wanted(dc)) continue;
      const list: number[] = [];
      let d = dc;
      do {
        of[d] = steps.length;
        list.push(d);
        d = nextDc(d, only);
      } while (d !== dc);
      steps.push(list);
    }
    return { steps, of };
  };
  const rawArea2 = (steps: readonly number[]): number => {
    let sum = 0;
    for (const dc of steps) sum += (dc & 1) === 1 ? -rawCross[dc >> 1]! : rawCross[dc >> 1]!;
    return sum;
  };
  const faceRight = (dc: number): number => ((dc & 1) === 1 ? chLeft[dc >> 1]! : chRight[dc >> 1]!);

  const walks = collectWalks(null, () => true);
  const walkFace = new Int32Array(walks.steps.length);
  const walkOuter = new Uint8Array(walks.steps.length);
  const faceOuter = new Int32Array(faceCount).fill(-1);
  const faceHoles: (number[] | undefined)[] = new Array<number[] | undefined>(faceCount);
  for (let w = 0; w < walks.steps.length; w++) {
    const steps = walks.steps[w]!;
    const f = faceRight(steps[0]!);
    walkFace[w] = f;
    if (rawArea2(steps) > 0) {
      walkOuter[w] = 1;
      faceOuter[f] = w;
    } else {
      (faceHoles[f] ??= []).push(w);
    }
  }

  const regionOfFace = new Int32Array(faceCount).fill(-1);
  const faceOfRegion: number[] = [];
  for (let f = 0; f < faceCount; f++) {
    if (cc.labels[f] === OUTSIDE) continue;
    regionOfFace[f] = faceOfRegion.length;
    faceOfRegion.push(f);
  }
  const regionCount = faceOfRegion.length;

  // --- The sheet outline: the same walk over exterior chains only, sheet on the right. Regions
  // joined across an interior chain belong to one piece.
  const isExterior = new Uint8Array(nCh);
  const pieceParent = new Int32Array(regionCount);
  for (let r = 0; r < regionCount; r++) pieceParent[r] = r;
  const find = (r: number): number => {
    let root = r;
    while (pieceParent[root] !== root) root = pieceParent[root]!;
    while (pieceParent[r] !== root) {
      const up = pieceParent[r]!;
      pieceParent[r] = root;
      r = up;
    }
    return root;
  };
  for (let ch = 0; ch < nCh; ch++) {
    const l = regionOfFace[chLeft[ch]!]!;
    const r = regionOfFace[chRight[ch]!]!;
    if (l < 0 || r < 0) isExterior[ch] = 1;
    else {
      const a = find(l);
      const b = find(r);
      if (a !== b) pieceParent[a < b ? b : a] = a < b ? a : b;
    }
  }
  const outlineWalks = collectWalks(isExterior, (dc) => isExterior[dc >> 1] === 1 && regionOfFace[faceRight(dc)]! >= 0);
  lap('rings');

  // --- Geometry, then verify and fall back until nothing is wrong.
  const level = new Uint8Array(nCh);
  const onFrame = new Uint8Array(nCh);
  const geo: Int32Array[] = new Array<Int32Array>(nCh);
  for (let ch = 0; ch < nCh; ch++) {
    const raw = chRaw[ch]!;
    const edges = (raw.length >> 1) - 1;
    let frameEdges = 0;
    for (let i = 0; i < edges; i++) if (isFrameEdge(raw, i, W, H)) frameEdges++;
    if (frameEdges === edges) {
      onFrame[ch] = 1;
      level[ch] = TraceLevel.raw;
    } else if (rungFor(0, passes, tol).raw) {
      level[ch] = TraceLevel.raw;
    }
    geo[ch] = chainGeometry(raw, chA[ch]! < 0, W, H, level[ch]!, passes, tol);
  }
  lap('smooth');

  let rounds = 0;
  if (!rungFor(0, passes, tol).raw) {
    let fresh: Uint8Array | null = null;
    for (;;) {
      rounds++;
      const demote = new Uint8Array(nCh);
      // Held in an object because it is set from inside blame().
      const found = { any: false };
      const tryBlame = (chains: Iterable<number>): boolean => {
        // Blame what can still give way: smoothed chains first, then the midpoint rung.
        for (const limit of [TraceLevel.midpoint, TraceLevel.raw]) {
          let hit = false;
          for (const ch of chains) {
            if (level[ch]! < limit) {
              demote[ch] = 1;
              hit = true;
            }
          }
          if (hit) {
            found.any = true;
            return true;
          }
        }
        return false;
      };
      const blame = (chains: Iterable<number>): void => {
        if (!tryBlame(chains)) throw new Error('tracePartition: the pixel-edge geometry failed verification');
      };

      const ix = buildSegIndex(geo, chA, chB, W, H);
      const pairs = badPairs(ix, fresh);
      for (let i = 0; i < pairs.length; i += 2) {
        const a = pairs[i]!;
        const b = pairs[i + 1]!;
        // The more heavily smoothed chain of the two is the one that strayed.
        const lo = Math.min(level[a]!, level[b]!);
        const guilty: number[] = [];
        if (level[a] === lo) guilty.push(a);
        if (b !== a && level[b] === lo) guilty.push(b);
        blame(guilty);
      }

      if (!found.any) {
        // Chains must leave each node in their original order.
        for (let n = 0; n < nodeCount; n++) {
          const vx: number[] = [];
          const vy: number[] = [];
          const at: number[] = [];
          for (let d = 0; d < 4; d++) {
            const ref = nodeEnds[n * 4 + d]!;
            if (ref < 0) continue;
            const g = geo[ref >> 1]!;
            const e = g.length;
            if ((ref & 1) === 0) {
              vx.push(g[2]! - g[0]!);
              vy.push(g[3]! - g[1]!);
            } else {
              vx.push(g[e - 4]! - g[e - 2]!);
              vy.push(g[e - 3]! - g[e - 1]!);
            }
            at.push(ref >> 1);
          }
          let wraps = 0;
          for (let k = 0; k < at.length; k++) {
            const j = (k + 1) % at.length;
            if (!dirLess(vx[k]!, vy[k]!, vx[j]!, vy[j]!)) wraps++;
          }
          if (wraps !== 1) blame(at);
        }
        // Every ring must keep its orientation, with area to spare.
        for (let w = 0; w < walks.steps.length; w++) {
          const steps = walks.steps[w]!;
          const a2 = walkArea2(steps, geo);
          if (walkOuter[w] === 1 ? a2 <= 0 : a2 >= 0) blame(steps.map((dc) => dc >> 1));
        }
      }

      if (!found.any) {
        // Every hole must still lie in its own face: inside the outer ring, outside the sibling
        // holes. From the hole's extreme vertex (largest x, then largest y) a ray runs east,
        // tilted a hair to the south so that it passes through no vertex. Nothing of the hole
        // lies that way, so the ray starts on the face's side of the hole, and the first segment
        // it meets must show that same face on its west side; meeting nothing, the face must be
        // the unbounded one. If every hole passes, none has changed face: of the holes that sit
        // in a wrong face, the one reaching farthest east would meet either that face's own
        // boundary or a hole that reaches farther still and so belongs there, and both show a
        // face other than its own. The cost is one short walk along a grid row per hole.
        const stamp = new Int32Array(ix.count);
        let query = 0;
        for (let hw = 0; hw < walks.steps.length; hw++) {
          if (walkOuter[hw] === 1) continue;
          const f = walkFace[hw]!;
          const steps = walks.steps[hw]!;
          let px = -Infinity;
          let py = -Infinity;
          for (const dc of steps) {
            const g = geo[dc >> 1]!;
            for (let i = 0; i < g.length; i += 2) {
              if (g[i]! > px || (g[i] === px && g[i + 1]! > py)) {
                px = g[i]!;
                py = g[i + 1]!;
              }
            }
          }
          const hit = firstHitEast(ix, px, py, stamp, ++query);
          let west = 0; // meeting nothing, the ray is in the unbounded exterior, which is face 0
          if (hit >= 0) {
            // Walking a segment downward, west is the right-hand side.
            west = ix.y1[hit]! > ix.y0[hit]! ? chRight[ix.chain[hit]!]! : chLeft[ix.chain[hit]!]!;
          }
          if (west === f) continue;

          // Something moved past this hole. First suspects: the hole, the face's outer ring, and
          // the rings through the segment that was met.
          const near = steps.map((dc) => dc >> 1);
          if (faceOuter[f]! >= 0) for (const dc of walks.steps[faceOuter[f]!]!) near.push(dc >> 1);
          if (hit >= 0) {
            for (const dc of walks.steps[walks.of[ix.chain[hit]! * 2]!]!) near.push(dc >> 1);
            for (const dc of walks.steps[walks.of[ix.chain[hit]! * 2 + 1]!]!) near.push(dc >> 1);
          }
          if (tryBlame(near)) continue;
          // They have all given way already: widen to every ring of the faces involved, and in
          // the last resort to every chain that is still smoothed.
          const wide: number[] = [];
          const faces = hit >= 0 ? [f, chLeft[ix.chain[hit]!]!, chRight[ix.chain[hit]!]!] : [f];
          for (const face of faces) {
            if (faceOuter[face]! >= 0) for (const dc of walks.steps[faceOuter[face]!]!) wide.push(dc >> 1);
            for (const w of faceHoles[face] ?? []) for (const dc of walks.steps[w]!) wide.push(dc >> 1);
          }
          if (tryBlame(wide)) continue;
          const all: number[] = [];
          for (let ch = 0; ch < nCh; ch++) all.push(ch);
          blame(all);
        }
      }

      if (!found.any) break;
      fresh = demote;
      for (let ch = 0; ch < nCh; ch++) {
        if (demote[ch] === 0) continue;
        const next = rounds >= ROUND_CAP ? Math.max(level[ch]! + 1, TraceLevel.midpoint) : level[ch]! + 1;
        level[ch] = Math.min(TraceLevel.raw, next);
        geo[ch] = chainGeometry(chRaw[ch]!, chA[ch]! < 0, W, H, level[ch]!, passes, tol);
      }
    }
  }
  lap('verify');

  // --- Assemble the public shape.
  const scale = 1 / (GRID * GRID * 2);
  const toRing = (steps: readonly number[]): Ring => ({
    steps: steps.map((dc) => ({ chain: dc >> 1, reversed: (dc & 1) === 1 })),
    area: walkArea2(steps, geo) * scale,
  });

  const chains: Chain[] = [];
  const levels = [0, 0, 0, 0, 0];
  for (let ch = 0; ch < nCh; ch++) {
    const g = geo[ch]!;
    const points = new Float64Array(g.length);
    for (let i = 0; i < g.length; i++) points[i] = g[i]! / GRID;
    if (onFrame[ch] === 0) levels[level[ch]!]!++;
    chains.push({
      a: chA[ch]!,
      b: chB[ch]!,
      left: regionOfFace[chLeft[ch]!]!,
      right: regionOfFace[chRight[ch]!]!,
      points,
      closed: chA[ch] === chB[ch],
      onFrame: onFrame[ch] === 1,
      rawLength: (chRaw[ch]!.length >> 1) - 1,
      level: level[ch]!,
    });
  }

  const nodes: TraceNode[] = [];
  for (let n = 0; n < nodeCount; n++) {
    const c = nodeCorner[n]!;
    const ends: ChainEnd[] = [];
    for (let d = 0; d < 4; d++) {
      const ref = nodeEnds[n * 4 + d]!;
      if (ref >= 0) ends.push({ chain: ref >> 1, atStart: (ref & 1) === 0 });
    }
    nodes.push({ x: c % CW, y: Math.floor(c / CW), ends });
  }

  const regions: Region[] = [];
  for (let r = 0; r < regionCount; r++) {
    const f = faceOfRegion[r]!;
    const outer = toRing(walks.steps[faceOuter[f]!]!);
    const holes = (faceHoles[f] ?? []).map((w) => toRing(walks.steps[w]!));
    let area = outer.area;
    for (const h of holes) area += h.area;
    regions.push({ label: cc.labels[f]!, pixels: cc.areas[f]!, area, outer, holes });
  }

  const pieceOuter = new Map<number, Ring>();
  const pieceHoles = new Map<number, Ring[]>();
  for (const steps of outlineWalks.steps) {
    const piece = find(regionOfFace[faceRight(steps[0]!)]!);
    const ring = toRing(steps);
    if (rawArea2(steps) > 0) pieceOuter.set(piece, ring);
    else {
      const list = pieceHoles.get(piece);
      if (list) list.push(ring);
      else pieceHoles.set(piece, [ring]);
    }
  }
  const outline: Piece[] = [];
  for (const [piece, outer] of pieceOuter) {
    const holes = pieceHoles.get(piece) ?? [];
    let area = outer.area;
    for (const h of holes) area += h.area;
    outline.push({ area, outer, holes });
  }
  lap('assemble');

  return { width: W, height: H, nodes, chains, regions, outline, stats: { rounds, levels, ms } };
}

/** The vertices of a ring as `x0, y0, x1, y1, ...`, each once (the ring closes back to the first). */
export function ringPoints(chains: readonly Chain[], ring: Ring): Float64Array {
  let n = 0;
  for (const s of ring.steps) n += (chains[s.chain]!.points.length >> 1) - 1;
  const out = new Float64Array(n * 2);
  let k = 0;
  for (const s of ring.steps) {
    const pts = chains[s.chain]!.points;
    const m = pts.length >> 1;
    if (!s.reversed) {
      for (let i = 0; i < m - 1; i++) {
        out[k++] = pts[2 * i]!;
        out[k++] = pts[2 * i + 1]!;
      }
    } else {
      for (let i = m - 1; i > 0; i--) {
        out[k++] = pts[2 * i]!;
        out[k++] = pts[2 * i + 1]!;
      }
    }
  }
  return out;
}

/** Shoelace area of a closed polygon `x0, y0, ...`: positive when clockwise on screen (y down). */
export function signedArea(points: ArrayLike<number>): number {
  const n = points.length >> 1;
  if (n < 3) return 0;
  const ox = points[0]!;
  const oy = points[1]!;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    sum += (points[2 * i]! - ox) * (points[2 * j + 1]! - oy) - (points[2 * j]! - ox) * (points[2 * i + 1]! - oy);
  }
  return sum / 2;
}

/**
 * Re-run the exact intersection test on a finished partition: the number of chain pairs whose
 * segments cross, touch or overlap anywhere other than a node they share. Always 0 for a
 * partition from `tracePartition`; exported so that callers and tests can confirm it.
 */
export function countCrossings(p: Partition): number {
  const geo = p.chains.map((c) => {
    const g = new Int32Array(c.points.length);
    for (let i = 0; i < g.length; i++) g[i] = Math.round(c.points[i]! * GRID);
    return g;
  });
  const ix = buildSegIndex(geo, p.chains.map((c) => c.a), p.chains.map((c) => c.b), p.width, p.height);
  return badPairs(ix, null).length / 2;
}
