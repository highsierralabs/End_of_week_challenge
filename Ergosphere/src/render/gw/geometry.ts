// The shapes of the wave grid (plan T26), as line lists in lattice units: squares in three
// planes through the source (the default) or rings on a cubic lattice inside a ball. Pure and
// built once; the vertex shader scales them by the spacing and displaces them by the wave.
//
// The one thing to know before changing anything: every vertex carries the centre of its own
// square or ring (`cell`) besides its offset from that centre (`corner`). The shader displaces a
// vertex by half the strain at the CENTRE times its offset from the centre: each square is a
// little set of free particles round its own middle, which is what a detector there would see.
// Displacing about the source instead would show nothing at all, since the far-field strain is
// transverse and `h_ij x_j` vanishes along the line from the source.

/** Side of a square as a fraction of the spacing, so neighbours do not touch and each reads as its own. */
export const SQUARE_SIDE = 0.8;
/** Lattice points of the ring style are this many spacings apart. */
export const RING_STEP = 2;
/** Radius of a ring, in spacings. */
export const RING_RADIUS = 0.7;
/** Segments of a ring. */
export const RING_SEGMENTS = 16;

export interface GridShape {
  /** Three numbers per vertex: the centre of the vertex's square or ring, lattice units, in the orbit's axes. */
  readonly cell: Float32Array;
  /**
   * Three numbers per vertex. Squares: the offset from the centre in lattice units, orbit axes.
   * Rings: (cos, sin, 0) of the vertex's angle round the ring, which the shader turns to face
   * the source.
   */
  readonly corner: Float32Array;
  /** Vertices; pairs make lines. */
  readonly count: number;
}

/**
 * Squares on the three planes through the source spanned by the orbit's axes, `half` cells from
 * the source to each edge: `3 (2 half)^2` squares of four lines each.
 */
export function planeSquares(half: number): GridShape {
  const per = 2 * half;
  const squares = 3 * per * per;
  const count = squares * 8;
  const cell = new Float32Array(count * 3);
  const corner = new Float32Array(count * 3);
  const h = SQUARE_SIDE / 2;
  const loop: readonly (readonly [number, number])[] = [[-h, -h], [h, -h], [h, h], [-h, h]];
  let v = 0;
  for (let plane = 0; plane < 3; plane++) {
    // The plane's two axes among the orbit's three: (1,2) the orbit plane, then (1,3) and (2,3).
    const a = plane === 2 ? 1 : 0;
    const b = plane === 0 ? 1 : 2;
    for (let i = 0; i < per; i++) {
      for (let j = 0; j < per; j++) {
        const ci = i - half + 0.5;
        const cj = j - half + 0.5;
        for (let e = 0; e < 4; e++) {
          for (const end of [e, (e + 1) % 4]) {
            const o = v * 3;
            cell[o + a] = ci;
            cell[o + b] = cj;
            corner[o + a] = loop[end]![0];
            corner[o + b] = loop[end]![1];
            v++;
          }
        }
      }
    }
  }
  return { cell, corner, count };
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
  return { cell, corner, count };
}
