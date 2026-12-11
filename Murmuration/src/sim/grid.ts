// A uniform spatial hash, rebuilt every step by counting sort. Everything is allocated once in
// createGrid; buildGrid and nearest allocate nothing.

export interface Grid {
  cell: number;
  nx: number;
  ny: number;
  nz: number;
  minX: number;
  minY: number;
  minZ: number;
  /** Length cells + 1: birds of cell c are items[cellStart[c] .. cellStart[c + 1]). */
  cellStart: Int32Array;
  /** Bird indices in cell order. */
  items: Int32Array;
}

export function createGrid(
  capacity: number, cell: number,
  minX: number, minY: number, minZ: number,
  maxX: number, maxY: number, maxZ: number,
): Grid {
  const nx = Math.max(1, Math.ceil((maxX - minX) / cell));
  const ny = Math.max(1, Math.ceil((maxY - minY) / cell));
  const nz = Math.max(1, Math.ceil((maxZ - minZ) / cell));
  return {
    cell, nx, ny, nz, minX, minY, minZ,
    cellStart: new Int32Array(nx * ny * nz + 1),
    items: new Int32Array(capacity),
  };
}

function axisCell(v: number, min: number, cell: number, n: number): number {
  const c = Math.floor((v - min) / cell);
  return c < 0 ? 0 : c >= n ? n - 1 : c;
}

function cellIndex(g: Grid, x: number, y: number, z: number): number {
  const cx = axisCell(x, g.minX, g.cell, g.nx);
  const cy = axisCell(y, g.minY, g.cell, g.ny);
  const cz = axisCell(z, g.minZ, g.cell, g.nz);
  return (cz * g.ny + cy) * g.nx + cx;
}

/** Sort birds [0, count) into cells. A point outside the box goes to the nearest edge cell. */
export function buildGrid(g: Grid, px: Float32Array, py: Float32Array, pz: Float32Array, count: number): void {
  const start = g.cellStart;
  const items = g.items;
  start.fill(0);
  for (let i = 0; i < count; i++) {
    const c = cellIndex(g, px[i]!, py[i]!, pz[i]!);
    start[c] = start[c]! + 1;
  }
  // Running totals: start[c] becomes the end of cell c ...
  const cells = start.length - 1;
  let sum = 0;
  for (let c = 0; c < cells; c++) {
    sum += start[c]!;
    start[c] = sum;
  }
  start[cells] = sum;
  // ... and filling from the back turns each end into that cell's start.
  for (let i = count - 1; i >= 0; i--) {
    const c = cellIndex(g, px[i]!, py[i]!, pz[i]!);
    const at = start[c]! - 1;
    start[c] = at;
    items[at] = i;
  }
}

// Scratch for one query (single-threaded, so module state is safe and avoids closures).
let qx = 0;
let qy = 0;
let qz = 0;
let qSelf = 0;
let qR2 = 0;
let qK = 0;
let qCap = 0;
let qFound = 0;
let qExamined = 0;

function scan(
  g: Grid, from: number, to: number,
  px: Float32Array, py: Float32Array, pz: Float32Array,
  outIdx: Int32Array, outD2: Float32Array,
): void {
  const items = g.items;
  for (let q = from; q < to; q++) {
    if (qExamined >= qCap) return;
    const j = items[q]!;
    if (j === qSelf) continue;
    qExamined++;
    const dx = px[j]! - qx;
    const dy = py[j]! - qy;
    const dz = pz[j]! - qz;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= qR2) continue;
    let m: number;
    if (qFound < qK) m = qFound++;
    else if (d2 < outD2[qK - 1]!) m = qK - 1;
    else continue;
    while (m > 0 && outD2[m - 1]! > d2) {
      outD2[m] = outD2[m - 1]!;
      outIdx[m] = outIdx[m - 1]!;
      m--;
    }
    outD2[m] = d2;
    outIdx[m] = j;
  }
}

/**
 * The k nearest birds to bird `self` within `radius`, nearest first, written to outIdx and outD2
 * (squared distances). Returns how many were found. Cells are visited in shells outward from the
 * bird's own cell, and the search stops as soon as the k found are certainly the nearest, or when
 * `maxCandidates` birds have been examined. With no cap the answer is exact. `flip` reverses the
 * order shells are walked in, so a caller that hits the cap can alternate it and not favour a side.
 */
export function nearest(
  g: Grid, px: Float32Array, py: Float32Array, pz: Float32Array,
  self: number, radius: number, k: number, maxCandidates: number, flip: boolean,
  outIdx: Int32Array, outD2: Float32Array,
): number {
  qx = px[self]!;
  qy = py[self]!;
  qz = pz[self]!;
  qSelf = self;
  qR2 = radius * radius;
  qK = k;
  qCap = maxCandidates;
  qFound = 0;
  qExamined = 0;
  const { nx, ny, nz, cell } = g;
  const start = g.cellStart;
  const cx = axisCell(qx, g.minX, cell, nx);
  const cy = axisCell(qy, g.minY, cell, ny);
  const cz = axisCell(qz, g.minZ, cell, nz);
  const rings = Math.ceil(radius / cell);
  const s = flip ? -1 : 1;
  for (let r = 0; r <= rings; r++) {
    for (let a = -r; a <= r; a++) {
      const z = cz + s * a;
      if (z < 0 || z >= nz) continue;
      const onZ = a === -r || a === r;
      for (let b = -r; b <= r; b++) {
        const y = cy + s * b;
        if (y < 0 || y >= ny) continue;
        const row = (z * ny + y) * nx;
        if (onZ || b === -r || b === r) {
          // A whole row of the shell: its cells are consecutive, so it is one run of birds.
          const x0 = cx - r < 0 ? 0 : cx - r;
          const x1 = cx + r >= nx ? nx - 1 : cx + r;
          scan(g, start[row + x0]!, start[row + x1 + 1]!, px, py, pz, outIdx, outD2);
        } else {
          // Inside rows touch the shell only at their two ends.
          const xa = cx - s * r;
          const xb = cx + s * r;
          if (xa >= 0 && xa < nx) scan(g, start[row + xa]!, start[row + xa + 1]!, px, py, pz, outIdx, outD2);
          if (xb >= 0 && xb < nx) scan(g, start[row + xb]!, start[row + xb + 1]!, px, py, pz, outIdx, outD2);
        }
      }
    }
    if (qExamined >= qCap) break;
    // Shell r holds every bird within r cells, so k hits no farther than that cannot be beaten.
    const sure = r * cell;
    if (qFound === k && outD2[k - 1]! <= sure * sure) break;
  }
  return qFound;
}
