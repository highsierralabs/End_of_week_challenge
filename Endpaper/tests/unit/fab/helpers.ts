// Shared test fixtures for the fabrication modules: a seeded PRNG, synthetic label images, and
// checks written independently of the code under test (brute-force crossings, point sampling).

import { BARE, OUTSIDE, type LabelImage } from '../../../src/core/types';
import { GRID, ringPoints, type Partition, type Region, type Ring } from '../../../src/core/fab/trace';

/** Deterministic PRNG (mulberry32); tests must not depend on Math.random. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function image(width: number, height: number, label: (x: number, y: number) => number): LabelImage {
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = label(x, y);
  return { width, height, data };
}

/** Rows of text, one character per pixel: digits and a..f are inks, '.' is BARE, '#' is OUTSIDE. */
export function fromRows(rows: readonly string[]): LabelImage {
  const height = rows.length;
  const width = rows[0]!.length;
  return image(width, height, (x, y) => {
    const ch = rows[y]![x]!;
    return ch === '.' ? BARE : ch === '#' ? OUTSIDE : parseInt(ch, 16);
  });
}

export function stripes(width: number, height: number, period: number, labels: number): LabelImage {
  return image(width, height, (x) => Math.floor(x / period) % labels);
}

export function diagonalStripes(width: number, height: number, period: number, labels: number): LabelImage {
  return image(width, height, (x, y) => Math.floor((x + 2 * y) / period) % labels);
}

export function concentric(size: number, band: number, labels: number): LabelImage {
  const c = size / 2;
  return image(size, size, (x, y) => Math.floor(Math.hypot(x + 0.5 - c, y + 0.5 - c) / band) % labels);
}

/**
 * Jittered-grid Voronoi cells with random labels: a few hundred blobs meeting three at a time,
 * with many same-label neighbours merging into odd shapes.
 */
export function blobs(width: number, height: number, cells: number, labels: number, seed: number): LabelImage {
  const rnd = prng(seed);
  const sx: number[] = [];
  const sy: number[] = [];
  const sl: number[] = [];
  const step = (Math.max(width, height) + 1) / cells;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      sx.push((i + rnd()) * step);
      sy.push((j + rnd()) * step);
      sl.push(Math.floor(rnd() * labels));
    }
  }
  return image(width, height, (x, y) => {
    const ci = Math.min(cells - 1, Math.floor(x / step));
    const cj = Math.min(cells - 1, Math.floor(y / step));
    let best = Infinity;
    let label = 0;
    for (let j = Math.max(0, cj - 2); j <= Math.min(cells - 1, cj + 2); j++) {
      for (let i = Math.max(0, ci - 2); i <= Math.min(cells - 1, ci + 2); i++) {
        const k = j * cells + i;
        const d = (sx[k]! - x) ** 2 + (sy[k]! - y) ** 2;
        if (d < best) {
          best = d;
          label = sl[k]!;
        }
      }
    }
    return label;
  });
}

/**
 * Marbling-like art: warped bands (long filaments), overlaid with random discs (stones). Gives
 * thin threads, specks and plenty of junctions.
 */
export function marbled(width: number, height: number, discs: number, labels: number, seed: number): LabelImage {
  const rnd = prng(seed);
  const k = (2 * Math.PI) / Math.max(width, height);
  const img = image(width, height, (x, y) => {
    const u = x + 40 * Math.sin(y * k * 5) + 18 * Math.sin(y * k * 17 + 1);
    const v = y + 30 * Math.sin(x * k * 3 + 2);
    const band = Math.floor((u + 0.5 * v) / 9 + 3 * Math.sin(v * k * 7));
    return ((band % labels) + labels) % labels;
  });
  for (let i = 0; i < discs; i++) {
    const cx = rnd() * width;
    const cy = rnd() * height;
    const r = 2 + rnd() * rnd() * Math.max(width, height) * 0.03;
    const label = Math.floor(rnd() * labels);
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(height - 1, Math.ceil(cy + r));
    for (let y = y0; y <= y1; y++) {
      const dy = y + 0.5 - cy;
      const half = Math.sqrt(Math.max(0, r * r - dy * dy));
      const x0 = Math.max(0, Math.round(cx - half));
      const x1 = Math.min(width - 1, Math.round(cx + half) - 1);
      for (let x = x0; x <= x1; x++) img.data[y * width + x] = label;
    }
  }
  return img;
}

/** Curved and diagonal filaments one and two pixels wide on a plain ground. */
export function filaments(size: number): LabelImage {
  const img = image(size, size, () => 0);
  const put = (x: number, y: number, l: number): void => {
    if (x >= 0 && y >= 0 && x < size && y < size) img.data[Math.round(y) * size + Math.round(x)] = l;
  };
  for (let t = 0; t < size; t++) {
    put(t, t, 1); // a pure diagonal: every pixel its own region, joined corner to corner
    put(t, size - 1 - t, 2);
    put(t, Math.floor(size / 3), 3); // straight, one pixel wide
    put(t, Math.floor(size / 2), 4); // straight, two pixels wide
    put(t, Math.floor(size / 2) + 1, 4);
    const wave = size * 0.75 + 6 * Math.sin(t / 5);
    put(t, Math.floor(wave), 5); // wavy, one pixel wide
    const wave2 = size * 0.15 + 4 * Math.sin(t / 3);
    put(t, Math.floor(wave2), 1); // wavy, two pixels wide
    put(t, Math.floor(wave2) + 1, 1);
    put(Math.floor(size * 0.6 + t / 3), t, 2); // steep, one pixel wide
  }
  // Spirals: thin threads that curl around themselves.
  for (let a = 0; a < 60; a += 0.01) {
    const r = 1.2 * a;
    put(size * 0.3 + r * Math.cos(a), size * 0.6 + r * Math.sin(a), 3);
  }
  return img;
}

/** Salt-and-pepper noise: the worst case for speck and junction counts. */
export function noise(width: number, height: number, labels: number, seed: number): LabelImage {
  const rnd = prng(seed);
  return image(width, height, () => Math.floor(rnd() * labels));
}

export function nonOutside(img: LabelImage): number {
  let n = 0;
  for (const v of img.data) if (v !== OUTSIDE) n++;
  return n;
}

/** How many times each chain is walked forward and reversed by region rings. */
export function chainUses(p: Partition): { forward: Int32Array; reversed: Int32Array } {
  const forward = new Int32Array(p.chains.length);
  const reversed = new Int32Array(p.chains.length);
  const add = (ring: Ring): void => {
    for (const s of ring.steps) (s.reversed ? reversed : forward)[s.chain]!++;
  };
  for (const r of p.regions) {
    add(r.outer);
    for (const h of r.holes) add(h);
  }
  return { forward, reversed };
}

/** The rings of a region as point lists, outer first. */
export function regionRings(p: Partition, r: Region): Float64Array[] {
  return [r.outer, ...r.holes].map((ring) => ringPoints(p.chains, ring));
}

/**
 * Brute-force, written apart from the tracer: the number of segment pairs (over all chains) that
 * share a point other than a vertex both are entitled to. Quadratic, so only for small inputs.
 */
export function bruteCrossings(p: Partition): number {
  interface Seg { ax: number; ay: number; bx: number; by: number; chain: number; index: number; last: boolean }
  const segs: Seg[] = [];
  p.chains.forEach((c, chain) => {
    const n = c.points.length / 2;
    for (let i = 0; i + 1 < n; i++) {
      segs.push({
        ax: Math.round(c.points[2 * i]! * GRID), ay: Math.round(c.points[2 * i + 1]! * GRID),
        bx: Math.round(c.points[2 * i + 2]! * GRID), by: Math.round(c.points[2 * i + 3]! * GRID),
        chain, index: i, last: i + 2 === n,
      });
    }
  });
  const orient = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number): bigint =>
    (BigInt(bx) - BigInt(ax)) * (BigInt(cy) - BigInt(ay)) - (BigInt(by) - BigInt(ay)) * (BigInt(cx) - BigInt(ax));
  const sign = (v: bigint): number => (v > 0n ? 1 : v < 0n ? -1 : 0);
  const inBox = (s: Seg, x: number, y: number): boolean =>
    x >= Math.min(s.ax, s.bx) && x <= Math.max(s.ax, s.bx) && y >= Math.min(s.ay, s.by) && y <= Math.max(s.ay, s.by);
  // Points two segments may share: the vertex between neighbours in a chain, and a node at which
  // both chains end.
  const allowed = (s: Seg, t: Seg): Array<[number, number]> => {
    const out: Array<[number, number]> = [];
    if (s.chain === t.chain && Math.abs(s.index - t.index) === 1) {
      const first = s.index < t.index ? s : t;
      out.push([first.bx, first.by]);
    }
    // A loop without a node may only meet itself at its seam, never another chain.
    const same = s.chain === t.chain;
    const ends = (u: Seg): Array<[number, number]> => {
      const c = p.chains[u.chain]!;
      const list: Array<[number, number]> = [];
      if (u.index === 0 && (c.a >= 0 || (same && c.closed))) list.push([u.ax, u.ay]);
      if (u.last && (c.b >= 0 || (same && c.closed))) list.push([u.bx, u.by]);
      return list;
    };
    if (!(s.chain === t.chain && Math.abs(s.index - t.index) === 1)) {
      for (const e of ends(s)) for (const f of ends(t)) if (e[0] === f[0] && e[1] === f[1]) out.push(e);
    }
    return out;
  };
  let bad = 0;
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]!;
    for (let j = i + 1; j < segs.length; j++) {
      const t = segs[j]!;
      if (Math.max(s.ax, s.bx) < Math.min(t.ax, t.bx) || Math.max(t.ax, t.bx) < Math.min(s.ax, s.bx)) continue;
      if (Math.max(s.ay, s.by) < Math.min(t.ay, t.by) || Math.max(t.ay, t.by) < Math.min(s.ay, s.by)) continue;
      const o1 = sign(orient(s.ax, s.ay, s.bx, s.by, t.ax, t.ay));
      const o2 = sign(orient(s.ax, s.ay, s.bx, s.by, t.bx, t.by));
      const o3 = sign(orient(t.ax, t.ay, t.bx, t.by, s.ax, s.ay));
      const o4 = sign(orient(t.ax, t.ay, t.bx, t.by, s.bx, s.by));
      const ok = allowed(s, t);
      if (o1 === 0 && o2 === 0 && o3 === 0 && o4 === 0) {
        // Collinear: they may share at most one allowed end point and nothing beyond it.
        const pts: Array<[number, number]> = [[s.ax, s.ay], [s.bx, s.by], [t.ax, t.ay], [t.bx, t.by]];
        let overlap = false;
        for (const [x, y] of pts) {
          if (inBox(s, x, y) && inBox(t, x, y) && !ok.some((e) => e[0] === x && e[1] === y)) overlap = true;
        }
        // Two collinear segments sharing exactly an allowed end may still run the same way.
        if (!overlap && ok.length === 1) {
          const [ex, ey] = ok[0]!;
          const sx = (s.ax === ex && s.ay === ey ? s.bx : s.ax) - ex;
          const sy = (s.ax === ex && s.ay === ey ? s.by : s.ay) - ey;
          const tx = (t.ax === ex && t.ay === ey ? t.bx : t.ax) - ex;
          const ty = (t.ax === ex && t.ay === ey ? t.by : t.ay) - ey;
          if (sx * tx + sy * ty > 0) overlap = true;
        }
        if (overlap || ok.length > 1) bad++;
        continue;
      }
      if (o1 * o2 < 0 && o3 * o4 < 0) {
        bad++;
        continue;
      }
      // Touching: an end point of one lying on the other.
      const touch: Array<[number, number]> = [];
      if (o1 === 0 && inBox(s, t.ax, t.ay)) touch.push([t.ax, t.ay]);
      if (o2 === 0 && inBox(s, t.bx, t.by)) touch.push([t.bx, t.by]);
      if (o3 === 0 && inBox(t, s.ax, s.ay)) touch.push([s.ax, s.ay]);
      if (o4 === 0 && inBox(t, s.bx, s.by)) touch.push([s.bx, s.by]);
      if (touch.some(([x, y]) => !ok.some((e) => e[0] === x && e[1] === y))) bad++;
    }
  }
  return bad;
}

/**
 * Sample polygons (each a list of rings, filled even-odd) at one point per pixel and count how
 * many contain it. Written apart from the tracer, as a scanline fill. The sample offset is off
 * the vertex lattice so that no sample sits on a vertex.
 */
function samplePolygons(w: number, h: number, polygons: readonly Float64Array[][]): { count: Uint8Array; owner: Int32Array } {
  const count = new Uint8Array(w * h);
  const owner = new Int32Array(w * h).fill(-1);
  const off = 0.5 + 1 / 1024;
  polygons.forEach((rings, index) => {
    const rows = new Map<number, number[]>();
    for (const ring of rings) {
      const n = ring.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        // Order each edge by y so both neighbours of an edge compute the same crossing.
        let x1 = ring[2 * i]!;
        let y1 = ring[2 * i + 1]!;
        let x2 = ring[2 * j]!;
        let y2 = ring[2 * j + 1]!;
        if (y1 > y2 || (y1 === y2 && x1 > x2)) [x1, y1, x2, y2] = [x2, y2, x1, y1];
        if (y1 === y2) continue;
        for (let y = Math.max(0, Math.ceil(y1 - off)); y < h && y + off < y2; y++) {
          const sy = y + off;
          if (sy < y1) continue;
          const x = x1 + ((sy - y1) * (x2 - x1)) / (y2 - y1);
          const list = rows.get(y);
          if (list) list.push(x);
          else rows.set(y, [x]);
        }
      }
    }
    for (const [y, xs] of rows) {
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.max(0, Math.ceil(xs[k]! - off)); x < w && x + off < xs[k + 1]!; x++) {
          if (x + off < xs[k]!) continue;
          count[y * w + x]!++;
          owner[y * w + x] = index;
        }
      }
    }
  });
  return { count, owner };
}

/** Per pixel-centre sample: how many regions contain it, and which one. */
export function sampleCoverage(p: Partition): { count: Uint8Array; owner: Int32Array } {
  return samplePolygons(p.width, p.height, p.regions.map((region) => regionRings(p, region)));
}

/** Per pixel-centre sample: how many pieces of the sheet outline contain it. */
export function sampleOutline(p: Partition): Uint8Array {
  return samplePolygons(p.width, p.height, p.outline.map((piece) => [piece.outer, ...piece.holes].map((ring) => ringPoints(p.chains, ring)))).count;
}

/**
 * What point sampling must show of a partition, masked or not.
 * - The regions tile the traced sheet: a sample inside the outline lies in exactly one region,
 *   a sample outside it in none.
 * - The traced sheet is the sheet of the image, give or take `reach` px at its masked edge: a
 *   sample with no OUTSIDE pixel within `reach` (itself included) is covered, a sample with only
 *   OUTSIDE pixels within `reach` is not. `reach` 0 is for untouched pixel edges, where it says
 *   every sample of the sheet is covered once and no other; pass -1 to leave this part out.
 *   The image frame never moves, so pixels beyond it do not count either way.
 * - With `exactLabels`, each covered sample lies in a region of its pixel's label.
 * Returns what does not hold.
 */
export function coverageProblems(img: LabelImage, p: Partition, reach: number, exactLabels: boolean): string[] {
  const { width: w, height: h } = img;
  const cov = sampleCoverage(p);
  const sheet = sampleOutline(p);
  let untiled = 0;
  let lost = 0;
  let spilt = 0;
  let mislabelled = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (cov.count[i] !== sheet[i] || sheet[i]! > 1) untiled++;
      if (exactLabels && cov.count[i] === 1 && p.regions[cov.owner[i]!]!.label !== img.data[i]) mislabelled++;
      if (reach < 0) continue;
      let anyOutside = false;
      let anySheet = false;
      for (let yy = Math.max(0, y - reach); yy <= Math.min(h - 1, y + reach); yy++) {
        for (let xx = Math.max(0, x - reach); xx <= Math.min(w - 1, x + reach); xx++) {
          if (img.data[yy * w + xx] === OUTSIDE) anyOutside = true;
          else anySheet = true;
        }
      }
      if (!anyOutside && sheet[i] !== 1) lost++;
      if (!anySheet && sheet[i] !== 0) spilt++;
    }
  }
  const problems: string[] = [];
  if (untiled > 0) problems.push(`${untiled} samples are not covered once inside the outline and never outside it`);
  if (lost > 0) problems.push(`${lost} samples well inside the sheet are outside the traced outline`);
  if (spilt > 0) problems.push(`${spilt} samples well outside the sheet are inside the traced outline`);
  if (mislabelled > 0) problems.push(`${mislabelled} samples lie in a region of another label`);
  return problems;
}

/** The polygons or polylines of an SVG path `d` (M/L/Z, m/l/z, implicit repeats), as point lists. */
export function parsePath(d: string): number[][] {
  const tokens = d.match(/[MmLlZz]|-?\d*\.?\d+(?:e-?\d+)?/g) ?? [];
  const polys: number[][] = [];
  let cur: number[] = [];
  let x = 0;
  let y = 0;
  let cmd = '';
  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i]!;
    if (/[MmLlZz]/.test(tok)) {
      cmd = tok;
      i++;
      if (cmd === 'Z' || cmd === 'z') {
        if (cur.length > 0) {
          x = cur[0]!;
          y = cur[1]!;
        }
        continue;
      }
    }
    const a = Number(tokens[i]);
    const b = Number(tokens[i + 1]);
    i += 2;
    if (cmd === 'M' || cmd === 'm') {
      if (cur.length > 0) polys.push(cur);
      cur = [];
      x = cmd === 'M' ? a : x + a;
      y = cmd === 'M' ? b : y + b;
      cmd = cmd === 'M' ? 'L' : 'l';
    } else if (cmd === 'L') {
      x = a;
      y = b;
    } else {
      x += a;
      y += b;
    }
    cur.push(x, y);
  }
  if (cur.length > 0) polys.push(cur);
  return polys;
}

export function polyArea(pts: ArrayLike<number>): number {
  const n = pts.length / 2;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    sum += pts[2 * i]! * pts[2 * j + 1]! - pts[2 * j]! * pts[2 * i + 1]!;
  }
  return sum / 2;
}

export function polyLength(pts: ArrayLike<number>, closed: boolean): number {
  const n = pts.length / 2;
  let sum = 0;
  for (let i = 0; i + 1 < n; i++) sum += Math.hypot(pts[2 * i + 2]! - pts[2 * i]!, pts[2 * i + 3]! - pts[2 * i + 1]!);
  if (closed && n > 1) sum += Math.hypot(pts[0]! - pts[2 * n - 2]!, pts[1]! - pts[2 * n - 1]!);
  return sum;
}
