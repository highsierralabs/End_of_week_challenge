// The funnel's static meshes (plan T36): log-spaced rings and straight spokes in the table's
// sample index, and the five special rings, as GL line lists. Built once; the vertex shader
// places every vertex from the table and the hole's uniforms.
//
// The one thing to know before changing anything: the grid is ordered from the horizon outwards,
// one band (a ring and the spokes out to the next ring) after another, all bands the same size,
// so that drawing the first `bandsFor(rimOverMass) * EMBED_BAND_VERTICES` vertices draws exactly
// the funnel out to the rim and nothing beyond.
import { EMBED_SAMPLES_PER_DOUBLING, EMBED_DOUBLINGS } from '../../physics/embed/embedding';

/** Rings per doubling of the circumferential radius. */
export const EMBED_RINGS_PER_DOUBLING = 4;
/** Table samples between neighbouring rings (each spoke segment is one sample long). */
export const EMBED_SAMPLES_PER_RING = EMBED_SAMPLES_PER_DOUBLING / EMBED_RINGS_PER_DOUBLING;
/** Spokes round the funnel. */
export const EMBED_SPOKES = 48;
/** Straight pieces of each ring: four between neighbouring spokes, so a ring looks round. */
export const EMBED_RING_PIECES = EMBED_SPOKES * 4;
/** Bands in the mesh: rings from the horizon out to the table's end. */
export const EMBED_BANDS = EMBED_DOUBLINGS * EMBED_RINGS_PER_DOUBLING;
/** Vertices of one band: its ring and its spokes' pieces out to the next ring. */
export const EMBED_BAND_VERTICES = 2 * EMBED_RING_PIECES + 2 * EMBED_SPOKES * EMBED_SAMPLES_PER_RING;

export interface LineMesh {
  /** Two numbers per vertex (see the shaders' inputs). */
  readonly first: Float32Array;
  /** Cosine and sine of the vertex's angle. */
  readonly cs: Float32Array;
  readonly vertices: number;
}

/**
 * The grid. `first` holds (sample index along the spoke, kind): kind 0 a spoke, 1 a ring, 2 a
 * ring at a doubling of the radius (drawn brighter).
 */
export function funnelMesh(): LineMesh {
  const vertices = EMBED_BANDS * EMBED_BAND_VERTICES;
  const first = new Float32Array(vertices * 2);
  const cs = new Float32Array(vertices * 2);
  let v = 0;
  const put = (j: number, kind: number, angle: number): void => {
    first[2 * v] = j;
    first[2 * v + 1] = kind;
    cs[2 * v] = Math.cos(angle);
    cs[2 * v + 1] = Math.sin(angle);
    v++;
  };
  for (let b = 0; b < EMBED_BANDS; b++) {
    const j = b * EMBED_SAMPLES_PER_RING;
    const kind = b % EMBED_RINGS_PER_DOUBLING === 0 ? 2 : 1;
    for (let k = 0; k < EMBED_RING_PIECES; k++) {
      put(j, kind, (2 * Math.PI * k) / EMBED_RING_PIECES);
      put(j, kind, (2 * Math.PI * (k + 1)) / EMBED_RING_PIECES);
    }
    for (let s = 0; s < EMBED_SPOKES; s++) {
      const angle = (2 * Math.PI * s) / EMBED_SPOKES;
      for (let t = 0; t < EMBED_SAMPLES_PER_RING; t++) {
        put(j + t, 0, angle);
        put(j + t + 1, 0, angle);
      }
    }
  }
  return { first, cs, vertices };
}

/** Bands to draw for a rim at `rimOverMass` masses: every ring inside the rim, and one more. */
export function bandsFor(rimOverMass: number): number {
  if (!(rimOverMass > 2)) return 1;
  const rings = Math.ceil(EMBED_RINGS_PER_DOUBLING * Math.log2(rimOverMass / 2)) + 1;
  return Math.max(1, Math.min(EMBED_BANDS, rings));
}

/**
 * The special rings: five closed circles (horizon, prograde and retrograde photon orbit,
 * prograde and retrograde innermost stable orbit). `first` holds (which ring, fraction of the
 * way round, from 0 to 1, for the dash pattern).
 */
export function ringMesh(): LineMesh {
  const vertices = 5 * 2 * EMBED_RING_PIECES;
  const first = new Float32Array(vertices * 2);
  const cs = new Float32Array(vertices * 2);
  let v = 0;
  for (let which = 0; which < 5; which++) {
    for (let k = 0; k < EMBED_RING_PIECES; k++) {
      for (const e of [k, k + 1]) {
        const angle = (2 * Math.PI * e) / EMBED_RING_PIECES;
        first[2 * v] = which;
        first[2 * v + 1] = e / EMBED_RING_PIECES;
        cs[2 * v] = Math.cos(angle);
        cs[2 * v + 1] = Math.sin(angle);
        v++;
      }
    }
  }
  return { first, cs, vertices };
}
