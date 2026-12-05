// The shapes of the wave grid (plan T26), as line lists in lattice units: a lattice of short
// lines in three planes through the source (the default) or rings on a cubic lattice inside a
// ball. Pure and built once; the vertex shader scales them by the spacing and displaces them by
// the wave.
//
// The one thing to know before changing anything: every vertex carries the centre of its own
// line or ring (`cell`) besides its offset from that centre (`corner`). The shader displaces a
// vertex by half the strain at the CENTRE times its offset from the centre: each line is a pair
// of free particles about its own middle, like one arm of a detector there. Displacing about the
// source instead would show nothing at all, since the far-field strain is transverse and
// `h_ij x_j` vanishes along the line from the source. Rev 3: the lines of a plane meet at the
// lattice's points (nearly: each is `SEGMENT_FILL` of a spacing), so the grid reads as one calm
// lattice instead of a field of separate squares, and each vertex also carries its plane's
// normal (`normal`), so a plane seen edge on can fade instead of piling its lines into one
// bright bundle.

/** Length of a lattice line as a fraction of the spacing: a hair short of the next point, so lines displaced about their own middles do not overlap at the joints. */
export const SEGMENT_FILL = 0.86;
/** Lattice points of the ring style are this many spacings apart. */
export const RING_STEP = 2;
/** Radius of a ring, in spacings. */
export const RING_RADIUS = 0.7;
/** Segments of a ring. */
export const RING_SEGMENTS = 16;

export interface GridShape {
  /** Three numbers per vertex: the centre of the vertex's line or ring, lattice units, in the orbit's axes. */
  readonly cell: Float32Array;
  /**
   * Three numbers per vertex. Lines: the offset from the centre in lattice units, orbit axes.
   * Rings: (cos, sin, 0) of the vertex's angle round the ring, which the shader turns to face
   * the source.
   */
  readonly corner: Float32Array;
  /** Three numbers per vertex: the unit normal of the vertex's plane in the orbit's axes, or zero (rings), which turns the edge-on fade off. */
  readonly normal: Float32Array;
  /** Vertices; pairs make lines. */
  readonly count: number;
}

/**
 * A lattice in each of the three planes through the source spanned by the orbit's axes: points at
 * half-integer positions out to `half` cells, so no line runs through the source or along the
 * line where two planes cross, joined to their neighbours by lines. Only lines whose middle lies
 * within `half` cells of the source are kept: the lattice is a disc in each plane, its edge
 * faded by the shader.
 */
export function planeLattice(half: number): GridShape {
  const cells: number[] = [];
  const corners: number[] = [];
  const normals: number[] = [];
  const h = SEGMENT_FILL / 2;
  for (let plane = 0; plane < 3; plane++) {
    // The plane's two axes among the orbit's three: (1,2) the orbit plane, then (1,3) and (2,3).
    const a = plane === 2 ? 1 : 0;
    const b = plane === 0 ? 1 : 2;
    const n = 3 - a - b;
    for (let i = -half; i < half; i++) {
      for (let j = -half; j < half; j++) {
        const pi = i + 0.5;
        const pj = j + 0.5;
        // From the point (pi, pj) to its neighbour along a, then along b.
        for (const [di, dj] of [[1, 0], [0, 1]] as const) {
          if (pi + di > half || pj + dj > half) continue;
          const ci = pi + di / 2;
          const cj = pj + dj / 2;
          if (ci * ci + cj * cj > half * half) continue;
          for (const s of [-1, 1]) {
            const cell = [0, 0, 0];
            const corner = [0, 0, 0];
            const normal = [0, 0, 0];
            cell[a] = ci;
            cell[b] = cj;
            corner[a] = s * h * di;
            corner[b] = s * h * dj;
            normal[n] = 1;
            cells.push(...cell);
            corners.push(...corner);
            normals.push(...normal);
          }
        }
      }
    }
  }
  return { cell: new Float32Array(cells), corner: new Float32Array(corners), normal: new Float32Array(normals), count: cells.length / 3 };
}

/**
 * Rings on the lattice points `RING_STEP` apart within a ball of `half` cells, leaving out the
 * point at the source. Each ring has `RING_SEGMENTS` lines.
 */
export function latticeRings(half: number): GridShape {
  const points: number[] = [];
  const reach = Math.floor(half / RING_STEP);
  for (let i = -reach; i <= reach; i++) {
    for (let j = -reach; j <= reach; j++) {
      for (let k = -reach; k <= reach; k++) {
        if (i === 0 && j === 0 && k === 0) continue;
        if (i * i + j * j + k * k > reach * reach) continue;
        points.push(i * RING_STEP, j * RING_STEP, k * RING_STEP);
      }
    }
  }
  const rings = points.length / 3;
  const count = rings * RING_SEGMENTS * 2;
  const cell = new Float32Array(count * 3);
  const corner = new Float32Array(count * 3);
  let v = 0;
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < RING_SEGMENTS; s++) {
      for (const end of [s, (s + 1) % RING_SEGMENTS]) {
        const angle = (2 * Math.PI * end) / RING_SEGMENTS;
        const o = v * 3;
        cell[o] = points[r * 3]!;
        cell[o + 1] = points[r * 3 + 1]!;
        cell[o + 2] = points[r * 3 + 2]!;
        corner[o] = Math.cos(angle);
        corner[o + 1] = Math.sin(angle);
        v++;
      }
    }
  }
  return { cell, corner, normal: new Float32Array(count * 3), count };
}
