// Printable solids from a traced partition, as indexed triangle meshes in millimetres with z up:
// an inlay kit (base plate plus one solid per ink, for multi-material printers) and a stepped
// relief (one solid whose height changes per ink, for filament changes by layer).
//
// The sheet is laid in the x-y plane as it looks on screen from above: x to the right, and the
// image's y axis flipped so that the top row of the image is at the far (+y) edge.
//
// Two notions of "closed" are reported, and they differ in one case.
// - By index (`manifold`): each edge, named by its two vertex indices, is used by exactly two
//   triangles, in opposite directions. Every solid built here is closed in this sense.
// - By position (`weldedBadEdges === 0`): the same once vertices at the same place are merged,
//   which is what a reader of an index-free format such as STL does. This fails where a solid
//   touches itself along a vertical line: at a pixel corner where four boundary edges meet and
//   two opposite corners belong to the same part (A B / B A), or stand higher than the two
//   between them in the relief. No surface is a manifold through such a line, so the vertices on
//   it are kept apart, one set per corner, and after welding the edge carries four triangles.
//   The reports count these places as `pinches`. A label image without such corners (no node of
//   degree four) gives `weldedBadEdges === 0` throughout.
//
// A region whose triangulation cannot be proved right is left out (see `faultyFaces`): what is
// built is always closed, at the price of a missing piece that the reports make visible.

import earcut from 'earcut';
import { BARE } from '../types';
import { GRID, type Partition, type Ring } from './trace';

export interface Mesh {
  /** `x, y, z` per vertex, in mm. */
  readonly positions: Float32Array;
  /** Three vertex indices per triangle, anticlockwise seen from outside. */
  readonly indices: Uint32Array;
}

export interface MeshReport {
  readonly vertices: number;
  readonly triangles: number;
  /**
   * Closed by index: every edge, named by its two vertex indices, is used by exactly two
   * triangles, in opposite directions. Vertices that share a position but not an index count as
   * different here; what a reader that merges them finds is `weldedBadEdges`.
   */
  readonly manifold: boolean;
  /** Edges (by index) used by a single triangle. */
  readonly openEdges: number;
  /** Edges (by index) used more than twice, or twice in the same direction. */
  readonly badEdges: number;
  /**
   * Edges used by other than exactly two triangles once vertices at the same position are
   * merged. 0 means watertight for a slicer reading an STL; each pinch adds to it.
   */
  readonly weldedBadEdges: number;
  /** Signed volume in mm^3; positive when the triangles face outward. */
  readonly volume: number;
  readonly bbox: {
    readonly min: readonly [number, number, number];
    readonly max: readonly [number, number, number];
  };
  /** Triangles with a repeated vertex or no area. */
  readonly degenerate: number;
}

/**
 * A polygon triangulator with earcut's contract: flat `x, y` coordinates, the vertex index at
 * which each hole ring starts, and index triples back.
 */
export type Triangulator = (coords: ArrayLike<number>, holeStarts: readonly number[]) => number[];

export interface SolidSheet {
  /** Physical width of the whole image in mm. */
  readonly widthMm: number;
  /** Physical height of the whole image in mm. */
  readonly heightMm: number;
  /**
   * Replaces earcut. Whatever it returns is checked like earcut's answers are, so a wrong one
   * costs a retry or a faulty face, never a wrong solid. It exists so that those paths can be
   * tested.
   */
  readonly triangulator?: Triangulator;
}

export interface InlayKitOptions extends SolidSheet {
  /** Thickness of the base plate, z from 0 to `baseMm`. 0 leaves the base plate out. */
  readonly baseMm: number;
  /** Thickness of the ink layer, z from `baseMm` to `baseMm + inlayMm`. */
  readonly inlayMm: number;
}

export interface KitPart {
  /** 'base', 'ink-<index>' or 'bare'. */
  readonly name: string;
  readonly kind: 'base' | 'ink' | 'bare';
  /** Ink index, BARE for the bare-paper part, -1 for the base plate. */
  readonly label: number;
  readonly mesh: Mesh;
  /** Plan area of the part in mm^2, from the partition; faulty faces left out of the mesh are still counted. */
  readonly areaMm2: number;
  /** `areaMm2` times the part's thickness: what the mesh volume should be. */
  readonly expectedVolumeMm3: number;
  readonly report: MeshReport;
  /** Regions (or outline pieces, for the base) in the mesh; each is its own closed shell. */
  readonly shells: number;
  /** Vertical lines along which the part touches itself (see the note at the top of this file). */
  readonly pinches: number;
}

export interface KitReport {
  /** Area of the sheet outline in mm^2. */
  readonly tileAreaMm2: number;
  /** Sum of the ink and bare parts' mesh volumes; equals `tileAreaMm2 * inlayMm` when they fill the tile. */
  readonly inlayVolumeMm3: number;
  readonly expectedInlayVolumeMm3: number;
  /** Every part is closed by index (see `MeshReport.manifold`). */
  readonly manifold: boolean;
  /** Sum of the parts' `weldedBadEdges`: 0 when every part is also closed for a reader that merges vertices. */
  readonly weldedBadEdges: number;
  /**
   * Regions (or outline pieces) for which no triangulation could be proved right. They are left
   * out of their part, which stays closed but is short of them. 0 when all is well.
   */
  readonly faultyFaces: number;
  /** Regions that earcut got wrong at first and that a retry in another frame got right. */
  readonly retriedFaces: number;
}

export interface ReliefOptions extends SolidSheet {
  /** Height of level 0, in mm. Must be positive. */
  readonly baseMm: number;
  /** Height added per level, in mm. Must be positive. */
  readonly stepMm: number;
}

/** Level (0, 1, 2, ...) of each label: a function, a Map, or an object or array indexed by label. */
export type LevelOfLabel =
  | ((label: number) => number)
  | ReadonlyMap<number, number>
  | Readonly<Record<number, number>>;

export interface ReliefReport {
  /** Of the one solid. */
  readonly mesh: MeshReport;
  /** The same as `mesh.weldedBadEdges`: 0 when the solid is also closed for a reader that merges vertices. */
  readonly weldedBadEdges: number;
  /** Sum over all regions of area times height, faulty ones included. */
  readonly expectedVolumeMm3: number;
  /** Highest level in use. */
  readonly maxLevel: number;
  /**
   * Regions for which no triangulation could be proved right. Each is left out as if it were
   * outside the sheet: the solid stays closed, with a hole through it there. 0 when all is well.
   */
  readonly faultyFaces: number;
  /** Regions that earcut got wrong at first and that a retry in another frame got right. */
  readonly retriedFaces: number;
  /** Nodes above which the solid touches itself along a vertical line. */
  readonly pinches: number;
}

interface Topology {
  readonly p: Partition;
  /** Vertex identity of chain c's point 0; point i is `base[c] + i`. Node identities come first. */
  readonly base: Int32Array;
  /** Position in `node.ends` of chain c's start (`2c`) and end (`2c + 1`). */
  readonly endSlot: Int32Array;
  /** Chain points as integers (px * GRID), for exact predicates. */
  readonly grid: Int32Array[];
}

function topology(p: Partition): Topology {
  const base = new Int32Array(p.chains.length);
  const grid: Int32Array[] = [];
  let at = p.nodes.length;
  p.chains.forEach((c, i) => {
    base[i] = at;
    at += c.points.length >> 1;
    const g = new Int32Array(c.points.length);
    for (let k = 0; k < g.length; k++) g[k] = Math.round(c.points[k]! * GRID);
    grid.push(g);
  });
  const endSlot = new Int32Array(p.chains.length * 2).fill(-1);
  for (const node of p.nodes) {
    node.ends.forEach((e, slot) => {
      endSlot[e.chain * 2 + (e.atStart ? 0 : 1)] = slot;
    });
  }
  return { p, base, endSlot, grid };
}

/**
 * A triangulated face. A "slot" is one visit of a ring to a vertex: a node that a ring passes
 * twice (a pinch) has two slots, one per corner of the face there.
 */
interface FaceMesh {
  readonly n: number;
  /** Integer coordinates (px * GRID) per slot. */
  readonly x: Int32Array;
  readonly y: Int32Array;
  /** Chain and point index per slot. */
  readonly chain: Int32Array;
  readonly index: Int32Array;
  /** Node per slot, or -1; and the sector of that node this corner of the face lies in. */
  readonly node: Int32Array;
  readonly sector: Int32Array;
  /** The next slot around the ring. */
  readonly next: Int32Array;
  /** Slot triples, turning the same way as the outer ring (clockwise on screen). */
  readonly tris: number[];
  /** The triangles cover the face exactly and their boundary is the rings, edge for edge. */
  readonly ok: boolean;
  /** earcut's first answer failed that proof and a later attempt was needed. */
  readonly retried: boolean;
}

/** Vertex lattice subdivisions used when the visits of a pinched node are pulled apart. */
const FINE = 16;
/** Whole-number turns `[a, b]`: x' = a x - b y, y' = b x + a y (about 0, 6, -17 and 81 degrees). */
const TURNS = [[1, 0], [29, 3], [23, -7], [5, 31]] as const;
/** The order of triangulation attempts: which turn, and whether pinched visits are pulled apart. */
const ATTEMPTS = [[0, false], [1, false], [2, false], [0, true], [1, true], [3, false], [2, true], [3, true]] as const;

/** Is direction w inside the corner that opens clockwise (on screen) from `out` to `back`? */
function inCorner(wx: number, wy: number, ox: number, oy: number, bx: number, by: number): boolean {
  const turn = ox * by - oy * bx;
  const fromOut = ox * wy - oy * wx;
  const toBack = wx * by - wy * bx;
  if (turn > 0) return fromOut >= 0 && toBack >= 0;
  if (turn < 0) return !(fromOut < 0 && toBack < 0);
  return fromOut >= 0;
}

/**
 * Make the triangle edges agree with the ring edges. earcut drops ring vertices that lie exactly
 * on a straight line between their neighbours, which leaves a triangle edge spanning two or more
 * ring edges: a T-junction against the walls. Each such edge is split at the vertices on it.
 * Returns whether the triangulation is then exact: every ring edge once, every other edge twinned.
 */
function reconcile(n: number, next: Int32Array, prev: Int32Array, x: Int32Array, y: Int32Array, tris: number[]): boolean {
  for (let round = 0; round < 16; round++) {
    const edge = new Map<number, number>();
    const count = tris.length / 3;
    for (let t = 0; t < count; t++) {
      for (let k = 0; k < 3; k++) {
        const key = tris[3 * t + k]! * n + tris[3 * t + ((k + 1) % 3)]!;
        if (edge.has(key)) return false;
        edge.set(key, 3 * t + k);
      }
    }
    // Faults: ring edges with no triangle edge, and triangle edges that are neither a ring edge
    // nor twinned. Every vertex at either end of a fault is a place an edge may need splitting.
    const involved = new Set<number>();
    let faults = 0;
    for (let s = 0; s < n; s++) {
      if (!edge.has(s * n + next[s]!)) {
        involved.add(s).add(next[s]!);
        faults++;
      }
    }
    const loose: number[] = [];
    for (const [key, code] of edge) {
      const a = Math.floor(key / n);
      const b = key - a * n;
      if (next[a] === b || edge.has(b * n + a)) continue;
      involved.add(a).add(b);
      loose.push(code);
      faults++;
    }
    if (faults === 0) return true;

    const candidates = [...involved];
    const split = new Set<number>();
    let changed = false;
    for (const code of loose) {
      const t = Math.floor(code / 3);
      if (split.has(t)) continue;
      const k = code - 3 * t;
      const a = tris[3 * t + k]!;
      const b = tris[3 * t + ((k + 1) % 3)]!;
      const apex = tris[3 * t + ((k + 2) % 3)]!;
      const ex = x[b]! - x[a]!;
      const ey = y[b]! - y[a]!;
      const len2 = ex * ex + ey * ey;
      // The vertices lying exactly on the open segment a-b, in order from a.
      const on: Array<[number, number]> = [];
      for (const q of candidates) {
        const qx = x[q]! - x[a]!;
        const qy = y[q]! - y[a]!;
        if (qx * ey - qy * ex !== 0) continue;
        const dot = qx * ex + qy * ey;
        if (dot > 0 && dot < len2) on.push([dot, q]);
      }
      if (on.length === 0) continue;
      on.sort((u, v) => u[0] - v[0] || u[1] - v[1]);
      const path = [a];
      for (let i = 0; i < on.length; ) {
        // Both visits of a pinched node may lie on the edge. The one to split at is the one
        // whose corner of the face holds this triangle, that is, faces its apex.
        let j = i;
        let pick = on[i]![1];
        for (; j < on.length && on[j]![0] === on[i]![0]; j++) {
          const q = on[j]![1];
          const o = next[q]!;
          const back = prev[q]!;
          if (inCorner(x[apex]! - x[q]!, y[apex]! - y[q]!, x[o]! - x[q]!, y[o]! - y[q]!, x[back]! - x[q]!, y[back]! - y[q]!)) pick = q;
        }
        path.push(pick);
        i = j;
      }
      path.push(b);
      tris[3 * t] = a;
      tris[3 * t + 1] = path[1]!;
      tris[3 * t + 2] = apex;
      for (let i = 1; i + 1 < path.length; i++) tris.push(path[i]!, path[i + 1]!, apex);
      split.add(t);
      changed = true;
    }
    if (!changed) return false;
  }
  return false;
}

function triangulateFace(topo: Topology, rings: readonly Ring[], triangulate: Triangulator): FaceMesh {
  const { p } = topo;
  let n = 0;
  for (const ring of rings) for (const s of ring.steps) n += (p.chains[s.chain]!.points.length >> 1) - 1;
  const x = new Int32Array(n);
  const y = new Int32Array(n);
  const chain = new Int32Array(n);
  const index = new Int32Array(n);
  const node = new Int32Array(n).fill(-1);
  const sector = new Int32Array(n).fill(-1);
  const next = new Int32Array(n);
  const prev = new Int32Array(n);
  const holeStarts: number[] = [];
  /** Slots per node, for nodes this face passes more than once. */
  let pinched: Map<number, number[]> | null = null;
  const firstSlot = new Map<number, number>();

  let s = 0;
  for (let r = 0; r < rings.length; r++) {
    const steps = rings[r]!.steps;
    const start = s;
    if (r > 0) holeStarts.push(start);
    for (let si = 0; si < steps.length; si++) {
      const step = steps[si]!;
      const c = p.chains[step.chain]!;
      const g = topo.grid[step.chain]!;
      const m = g.length >> 1;
      for (let j = 0; j < m - 1; j++) {
        const i = step.reversed ? m - 1 - j : j;
        x[s] = g[2 * i]!;
        y[s] = g[2 * i + 1]!;
        chain[s] = step.chain;
        index[s] = i;
        const at = j === 0 ? (step.reversed ? c.b : c.a) : -1;
        if (at >= 0) {
          // The corner of the face at this node is the sector the walk turns through: it arrived
          // by the previous step's chain end and leaves by the end just before it.
          const before = steps[(si + steps.length - 1) % steps.length]!;
          const slot = topo.endSlot[before.chain * 2 + (before.reversed ? 0 : 1)]!;
          const degree = p.nodes[at]!.ends.length;
          node[s] = at;
          sector[s] = (slot + degree - 1) % degree;
          const seen = firstSlot.get(at);
          if (seen === undefined) firstSlot.set(at, s);
          else {
            pinched ??= new Map<number, number[]>();
            const list = pinched.get(at);
            if (list) list.push(s);
            else pinched.set(at, [seen, s]);
          }
        }
        s++;
      }
    }
    for (let k = start; k < s; k++) {
      next[k] = k + 1 === s ? start : k + 1;
      prev[k] = k === start ? s - 1 : k - 1;
    }
  }

  // Coordinates relative to the face's own corner keep every product in earcut's predicates an
  // exact integer in double arithmetic.
  let minX = Infinity;
  let minY = Infinity;
  for (let k = 0; k < n; k++) {
    if (x[k]! < minX) minX = x[k]!;
    if (y[k]! < minY) minY = y[k]!;
  }
  let ringArea = 0;
  for (let k = 0; k < n; k++) {
    const j = next[k]!;
    ringArea += (x[k]! - minX) * (y[j]! - minY) - (x[j]! - minX) * (y[k]! - minY);
  }

  /**
   * Turn raw earcut output into a triangulation of the face and say whether it is one. The test
   * is a proof, not a heuristic: triangles that all turn the way of the outer ring, whose edges
   * are the ring edges once each and otherwise pair up, and whose areas sum to the polygon's,
   * cover the face exactly once.
   */
  const settle = (tris: number[], visitsMerged: boolean): boolean => {
    let triArea = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]!;
      const b = tris[t + 1]!;
      const c = tris[t + 2]!;
      triArea += (x[b]! - x[a]!) * (y[c]! - y[a]!) - (x[c]! - x[a]!) * (y[b]! - y[a]!);
    }
    if (triArea < 0) {
      for (let t = 0; t < tris.length; t += 3) {
        const b = tris[t + 1]!;
        tris[t + 1] = tris[t + 2]!;
        tris[t + 2] = b;
      }
    }
    // A triangle without area covers nothing; dropping it leaves a T-junction that the
    // reconciliation below closes by splitting its neighbour instead.
    let kept = 0;
    let inverted = false;
    triArea = 0;
    for (let t = 0; t < tris.length; t += 3) {
      const a = tris[t]!;
      const b = tris[t + 1]!;
      const c = tris[t + 2]!;
      const area = (x[b]! - x[a]!) * (y[c]! - y[a]!) - (x[c]! - x[a]!) * (y[b]! - y[a]!);
      if (area === 0) continue;
      if (area < 0) inverted = true;
      triArea += area;
      tris[kept] = a;
      tris[kept + 1] = b;
      tris[kept + 2] = c;
      kept += 3;
    }
    tris.length = kept;
    if (inverted || kept === 0 || Math.abs(triArea - ringArea) > 1e-9 * Math.abs(ringArea)) return false;

    if (visitsMerged && pinched !== null) {
      // earcut saw the two visits of a pinched node as one point and may have given a triangle
      // to either. Each triangle corner belongs to the visit whose corner of the face holds it.
      for (let t = 0; t < tris.length; t += 3) {
        for (let k = 0; k < 3; k++) {
          const slot = tris[t + k]!;
          const at = node[slot]!;
          if (at < 0) continue;
          const visits = pinched.get(at);
          if (visits === undefined) continue;
          const u = tris[t + ((k + 1) % 3)]!;
          const v = tris[t + ((k + 2) % 3)]!;
          const wx = x[u]! + x[v]! - 2 * x[slot]!;
          const wy = y[u]! + y[v]! - 2 * y[slot]!;
          let chosen = -1;
          for (const cand of visits) {
            const o = next[cand]!;
            const b = prev[cand]!;
            if (inCorner(wx, wy, x[o]! - x[cand]!, y[o]! - y[cand]!, x[b]! - x[cand]!, y[b]! - y[cand]!)) {
              chosen = cand;
              break;
            }
          }
          if (chosen < 0) return false;
          tris[t + k] = chosen;
        }
      }
    }
    return reconcile(n, next, prev, x, y, tris);
  };

  /**
   * For a ring that touches itself: how far to pull each visit of a pinched node into its own
   * corner, as a whole step on a grid FINE times finer than the vertex lattice. With the visits
   * apart the polygon is simple in the strict sense.
   */
  const separation = (): Int16Array => {
    const steps = new Int16Array(n * 2);
    if (pinched === null) return steps;
    for (const visits of pinched.values()) {
      for (const slot of visits) {
        const o = next[slot]!;
        const b = prev[slot]!;
        const ox = x[o]! - x[slot]!;
        const oy = y[o]! - y[slot]!;
        const bx = x[b]! - x[slot]!;
        const by = y[b]! - y[slot]!;
        const turn = ox * by - oy * bx;
        // A visit that passes straight through stays where it is; its partner moves away.
        if (turn === 0) continue;
        // The smallest step strictly inside the corner, and of those the nearest to its middle.
        const ol = Math.hypot(ox, oy);
        const bl = Math.hypot(bx, by);
        const mx = (ox / ol + bx / bl) * (turn > 0 ? 1 : -1);
        const my = (oy / ol + by / bl) * (turn > 0 ? 1 : -1);
        let best = -Infinity;
        for (let r = 1; r <= 64 && best === -Infinity; r++) {
          for (let dy = -r; dy <= r; dy++) {
            // Only the rim of the square of radius r: the inside was tried at smaller radii.
            const stride = Math.abs(dy) === r ? 1 : 2 * r;
            for (let dx = -r; dx <= r; dx += stride) {
              const fromOut = ox * dy - oy * dx;
              const toBack = dx * by - dy * bx;
              const inside = turn > 0 ? fromOut > 0 && toBack > 0 : fromOut > 0 || toBack > 0;
              if (!inside) continue;
              const score = (dx * mx + dy * my) / Math.hypot(dx, dy);
              if (score > best) {
                best = score;
                steps[2 * slot] = dx;
                steps[2 * slot + 1] = dy;
              }
            }
          }
        }
      }
    }
    return steps;
  };

  // earcut is fast and nearly always right, but its hole bridging can go wrong when vertices
  // line up exactly with the ray it casts, and a ring that touches itself can stall its
  // clipping. Both depend on the frame the coordinates are given in, so on a failed proof the
  // same polygon is offered again turned by a few degrees, and with the pinched visits apart.
  const flat = new Float64Array(n * 2);
  let steps: Int16Array | null = null;
  let tris: number[] = [];
  let ok = false;
  let attempts = 0;
  for (const [turnIndex, apart] of ATTEMPTS) {
    if (apart && pinched === null) continue;
    if (apart && steps === null) steps = separation();
    const [ca, cb] = TURNS[turnIndex]!;
    for (let k = 0; k < n; k++) {
      let fx = x[k]! - minX;
      let fy = y[k]! - minY;
      if (apart) {
        fx = fx * FINE + steps![2 * k]!;
        fy = fy * FINE + steps![2 * k + 1]!;
      }
      // A turn and a uniform scale, in whole numbers: orientation and collinearity are kept.
      flat[2 * k] = ca * fx - cb * fy;
      flat[2 * k + 1] = cb * fx + ca * fy;
    }
    const candidate = triangulate(flat, holeStarts);
    attempts++;
    if (settle(candidate, !apart)) {
      tris = candidate;
      ok = true;
      break;
    }
    if (tris.length === 0) tris = candidate;
  }
  return { n, x, y, chain, index, node, sector, next, tris, ok, retried: attempts > 1 };
}

const earcutTriangulator: Triangulator = (coords, holeStarts) => earcut(coords, holeStarts, 2);

class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly indices: number[] = [];

  get vertexCount(): number {
    return this.positions.length / 3;
  }

  vertex(x: number, y: number, z: number): number {
    this.positions.push(x, y, z);
    return this.positions.length / 3 - 1;
  }

  triangle(a: number, b: number, c: number): void {
    this.indices.push(a, b, c);
  }

  build(): Mesh {
    return { positions: Float32Array.from(this.positions), indices: Uint32Array.from(this.indices) };
  }
}

/**
 * A prism over a face from z0 to z1: both caps and a wall along every ring edge. Slots index the
 * vertices, so the two visits of a pinched node stay apart and the prism is a manifold by index.
 */
function addPrism(b: MeshBuilder, face: FaceMesh, sx: number, sy: number, height: number, z0: number, z1: number): void {
  const base = b.vertexCount;
  const n = face.n;
  for (const z of [z0, z1]) {
    for (let s = 0; s < n; s++) b.vertex((face.x[s]! / GRID) * sx, (height - face.y[s]! / GRID) * sy, z);
  }
  // With y flipped, triangles that are clockwise on screen face down: they are the bottom cap.
  for (let t = 0; t < face.tris.length; t += 3) {
    const a = face.tris[t]!;
    const c = face.tris[t + 1]!;
    const d = face.tris[t + 2]!;
    b.triangle(base + a, base + c, base + d);
    b.triangle(base + n + a, base + n + d, base + n + c);
  }
  for (let s = 0; s < n; s++) {
    const u = base + s;
    const v = base + face.next[s]!;
    b.triangle(v, u, u + n);
    b.triangle(v, u + n, v + n);
  }
}

function emptyBounds(): { min: [number, number, number]; max: [number, number, number] } {
  return { min: [0, 0, 0], max: [0, 0, 0] };
}

/** Counts, edge check, signed volume, bounding box and degenerate triangles of a mesh. */
export function meshReport(mesh: Mesh): MeshReport {
  const { positions, indices } = mesh;
  const vertices = positions.length / 3;
  const triangles = indices.length / 3;
  const bbox = emptyBounds();
  if (vertices > 0) {
    bbox.min = [Infinity, Infinity, Infinity];
    bbox.max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = positions[i + k]!;
        if (v < bbox.min[k]!) bbox.min[k] = v;
        if (v > bbox.max[k]!) bbox.max[k] = v;
      }
    }
  }
  // One key per triangle edge: the undirected edge, with the direction in the lowest bit. After
  // sorting, a sound edge is a pair (forward, backward) and nothing else.
  const keys = new Float64Array(triangles * 3);
  let volume = 0;
  let degenerate = 0;
  for (let t = 0; t < triangles; t++) {
    const a = indices[3 * t]!;
    const b = indices[3 * t + 1]!;
    const c = indices[3 * t + 2]!;
    for (let k = 0; k < 3; k++) {
      const from = k === 0 ? a : k === 1 ? b : c;
      const to = k === 0 ? b : k === 1 ? c : a;
      keys[3 * t + k] = from < to ? (from * vertices + to) * 2 : (to * vertices + from) * 2 + 1;
    }
    const ax = positions[3 * a]!;
    const ay = positions[3 * a + 1]!;
    const az = positions[3 * a + 2]!;
    const ux = positions[3 * b]! - ax;
    const uy = positions[3 * b + 1]! - ay;
    const uz = positions[3 * b + 2]! - az;
    const vx = positions[3 * c]! - ax;
    const vy = positions[3 * c + 1]! - ay;
    const vz = positions[3 * c + 2]! - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    // Each triangle and the origin span a tetrahedron; their signed volumes sum to the solid's.
    volume += (ax * nx + ay * ny + az * nz) / 6;
    if (a === b || b === c || a === c || (nx === 0 && ny === 0 && nz === 0)) degenerate++;
  }
  keys.sort();
  let openEdges = 0;
  let badEdges = 0;
  let notTwice = 0;
  for (let i = 0; i < keys.length; ) {
    const edge = Math.floor(keys[i]! / 2);
    let forward = 0;
    let backward = 0;
    while (i < keys.length && Math.floor(keys[i]! / 2) === edge) {
      if (keys[i]! % 2 === 0) forward++;
      else backward++;
      i++;
    }
    if (forward + backward === 1) openEdges++;
    else if (forward !== 1 || backward !== 1) badEdges++;
    if (forward + backward !== 2) notTwice++;
  }

  // The same count as a reader without indices would make it: vertices at one position are one
  // vertex. They are found with a hash table over the coordinates' bit patterns (adding 0 first
  // turns a negative zero into the positive one it equals).
  const tidy = new Float32Array(positions.length);
  for (let i = 0; i < positions.length; i++) tidy[i] = positions[i]! + 0;
  const bits = new Int32Array(tidy.buffer);
  let size = 16;
  while (size < vertices * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const welded = new Uint32Array(vertices);
  let places = 0;
  for (let v = 0; v < vertices; v++) {
    const bx = bits[3 * v]!;
    const by = bits[3 * v + 1]!;
    const bz = bits[3 * v + 2]!;
    let slot = (Math.imul(bx, 73856093) ^ Math.imul(by, 19349663) ^ Math.imul(bz, 83492791)) & (size - 1);
    for (;;) {
      const u = table[slot]!;
      if (u < 0) {
        table[slot] = v;
        welded[v] = places++;
        break;
      }
      if (bits[3 * u] === bx && bits[3 * u + 1] === by && bits[3 * u + 2] === bz) {
        welded[v] = welded[u]!;
        break;
      }
      slot = (slot + 1) & (size - 1);
    }
  }
  let weldedBadEdges = notTwice;
  if (places < vertices) {
    weldedBadEdges = 0;
    let used = 0;
    for (let t = 0; t < triangles; t++) {
      for (let k = 0; k < 3; k++) {
        const from = welded[indices[3 * t + k]!]!;
        const to = welded[indices[3 * t + ((k + 1) % 3)]!]!;
        // An edge between two vertices at one place has no length; it bounds nothing.
        if (from !== to) keys[used++] = from < to ? from * places + to : to * places + from;
      }
    }
    const weldedKeys = keys.subarray(0, used).sort();
    for (let i = 0; i < used; ) {
      let j = i + 1;
      while (j < used && weldedKeys[j] === weldedKeys[i]) j++;
      if (j - i !== 2) weldedBadEdges++;
      i = j;
    }
  }
  return {
    vertices,
    triangles,
    manifold: triangles > 0 && openEdges === 0 && badEdges === 0,
    openEdges,
    badEdges,
    weldedBadEdges,
    volume,
    bbox,
    degenerate,
  };
}

/** Sector labels around each node: region index or -1, in the order of `node.ends`. */
function sectorFaces(p: Partition): Int32Array[] {
  return p.nodes.map((node) => {
    const d = node.ends.length;
    const faces = new Int32Array(d);
    for (let i = 0; i < d; i++) {
      // Sector i lies anticlockwise of end i + 1: on the left of a chain that starts there, on
      // the right of one that ends there.
      const e = node.ends[(i + 1) % d]!;
      const c = p.chains[e.chain]!;
      faces[i] = e.atStart ? c.left : c.right;
    }
    return faces;
  });
}

/**
 * The inlay kit: a base plate under the whole sheet outline (z from 0 to `baseMm`) and one part
 * per ink, bare paper included, made of the prisms of its regions (z from `baseMm` to
 * `baseMm + inlayMm`). All parts are built from the same chain vertices, so they sit flush,
 * touch without overlapping and together fill the tile exactly.
 */
export function buildInlayKit(p: Partition, opts: InlayKitOptions): { parts: KitPart[]; report: KitReport } {
  if (!(opts.inlayMm > 0) || !(opts.baseMm >= 0)) throw new RangeError('buildInlayKit: bad thickness');
  const topo = topology(p);
  const triangulate = opts.triangulator ?? earcutTriangulator;
  const sx = opts.widthMm / p.width;
  const sy = opts.heightMm / p.height;
  const mm2 = sx * sy;
  const sectors = sectorFaces(p);
  const parts: KitPart[] = [];
  let faultyFaces = 0;
  let retriedFaces = 0;

  let tileArea = 0;
  for (const piece of p.outline) tileArea += piece.area * mm2;
  if (opts.baseMm > 0 && p.outline.length > 0) {
    const b = new MeshBuilder();
    let shells = 0;
    for (const piece of p.outline) {
      const face = triangulateFace(topo, [piece.outer, ...piece.holes], triangulate);
      if (!face.ok) {
        // No proven triangulation: better a missing piece than an open or overlapping one.
        faultyFaces++;
        continue;
      }
      if (face.retried) retriedFaces++;
      addPrism(b, face, sx, sy, p.height, 0, opts.baseMm);
      shells++;
    }
    let pinches = 0;
    for (const faces of sectors) {
      // Sheet, exterior, sheet, exterior around a node: the plate touches itself there.
      if (faces.length !== 4) continue;
      const solid = [faces[0]! >= 0, faces[1]! >= 0, faces[2]! >= 0, faces[3]! >= 0];
      if (solid[0] === solid[2] && solid[1] === solid[3] && solid[0] !== solid[1]) pinches++;
    }
    const mesh = b.build();
    parts.push({
      name: 'base', kind: 'base', label: -1, mesh, areaMm2: tileArea,
      expectedVolumeMm3: tileArea * opts.baseMm, report: meshReport(mesh), shells, pinches,
    });
  }

  const labels = [...new Set(p.regions.map((r) => r.label))].sort((a, b) => a - b);
  let inlayVolume = 0;
  for (const label of labels) {
    const b = new MeshBuilder();
    let area = 0;
    let shells = 0;
    for (const region of p.regions) {
      if (region.label !== label) continue;
      area += region.area * mm2;
      const face = triangulateFace(topo, [region.outer, ...region.holes], triangulate);
      if (!face.ok) {
        faultyFaces++;
        continue;
      }
      if (face.retried) retriedFaces++;
      addPrism(b, face, sx, sy, p.height, opts.baseMm, opts.baseMm + opts.inlayMm);
      shells++;
    }
    let pinches = 0;
    for (const faces of sectors) {
      if (faces.length !== 4) continue;
      for (let i = 0; i < 2; i++) {
        const f = faces[i]!;
        const g = faces[i + 2]!;
        if (f >= 0 && g >= 0 && p.regions[f]!.label === label && p.regions[g]!.label === label) pinches++;
      }
    }
    const mesh = b.build();
    const report = meshReport(mesh);
    inlayVolume += report.volume;
    parts.push({
      name: label === BARE ? 'bare' : `ink-${label}`, kind: label === BARE ? 'bare' : 'ink', label, mesh,
      areaMm2: area, expectedVolumeMm3: area * opts.inlayMm, report, shells, pinches,
    });
  }

  return {
    parts,
    report: {
      tileAreaMm2: tileArea,
      inlayVolumeMm3: inlayVolume,
      expectedInlayVolumeMm3: tileArea * opts.inlayMm,
      manifold: parts.every((part) => part.report.manifold),
      weldedBadEdges: parts.reduce((sum, part) => sum + part.report.weldedBadEdges, 0),
      faultyFaces,
      retriedFaces,
    },
  };
}

function levelLookup(levels: LevelOfLabel): (label: number) => number {
  if (typeof levels === 'function') return levels;
  if (levels instanceof Map) return (label) => (levels as ReadonlyMap<number, number>).get(label) ?? 0;
  return (label) => (levels as Readonly<Record<number, number>>)[label] ?? 0;
}

/**
 * The stepped relief: one solid in which a region whose label has level k stands
 * `baseMm + k * stepMm` high. A label without a level counts as level 0.
 *
 * The walls between regions of different height are stacked bands, one per level, along the
 * chain they share, so every wall has vertices at every level it passes and meets its neighbours
 * edge to edge: no T-junctions. Around a node the vertices on its vertical line are shared by all
 * the corners that are solid and adjacent at that height, which is what closes the surface there.
 */
export function buildStepRelief(p: Partition, levelOfLabel: LevelOfLabel, opts: ReliefOptions): { mesh: Mesh; report: ReliefReport } {
  if (!(opts.baseMm > 0) || !(opts.stepMm > 0)) throw new RangeError('buildStepRelief: baseMm and stepMm must be positive');
  const lookup = levelLookup(levelOfLabel);
  const topo = topology(p);
  const sx = opts.widthMm / p.width;
  const sy = opts.heightMm / p.height;
  const H = p.height;

  // Height index: 0 is the floor (z = 0), k >= 1 is the top of level k - 1.
  const heightOf = new Int32Array(p.regions.length);
  let top = 1;
  let expected = 0;
  p.regions.forEach((region, r) => {
    const level = lookup(region.label);
    if (!Number.isInteger(level) || level < 0) throw new RangeError(`buildStepRelief: level of label ${region.label} is not a whole number >= 0`);
    heightOf[r] = level + 1;
    if (level + 1 > top) top = level + 1;
    expected += region.area * sx * sy * (opts.baseMm + level * opts.stepMm);
  });
  const zOf = (k: number): number => (k === 0 ? 0 : opts.baseMm + (k - 1) * opts.stepMm);
  const span = top + 1;

  // Triangulate before anything is built: a region without a proven triangulation is given
  // height 0, the height of the space outside the sheet. Its neighbours then wall it off down to
  // the floor like any outer edge, and the solid stays closed, with a hole through it there.
  const triangulate = opts.triangulator ?? earcutTriangulator;
  let faultyFaces = 0;
  let retriedFaces = 0;
  const faces = p.regions.map((region, r) => {
    const face = triangulateFace(topo, [region.outer, ...region.holes], triangulate);
    if (!face.ok) {
      faultyFaces++;
      heightOf[r] = 0;
    } else if (face.retried) {
      retriedFaces++;
    }
    return face;
  });

  const sectors = sectorFaces(p).map((around) => around.map((f) => (f < 0 ? 0 : heightOf[f]!)));
  let pinches = 0;
  for (const h of sectors) {
    // Two opposite corners both higher than the two between them: they touch along the node's line.
    if (h.length === 4 && (Math.min(h[0]!, h[2]!) > Math.max(h[1]!, h[3]!) || Math.min(h[1]!, h[3]!) > Math.max(h[0]!, h[2]!))) pinches++;
  }

  const b = new MeshBuilder();
  const chainVertices = new Map<number, number>();
  const nodeVertices = new Map<number, number>();
  const chainVertex = (c: number, i: number, k: number): number => {
    const pts = p.chains[c]!.points;
    // A loop without a node closes on its own first point.
    const at = i === (pts.length >> 1) - 1 && p.chains[c]!.a < 0 ? 0 : i;
    const key = (topo.base[c]! + at) * span + k;
    let v = chainVertices.get(key);
    if (v === undefined) {
      v = b.vertex(pts[2 * at]! * sx, (H - pts[2 * at + 1]!) * sy, zOf(k));
      chainVertices.set(key, v);
    }
    return v;
  };
  const nodeVertex = (node: number, sector: number, k: number): number => {
    // At height k the corners that are solid there (reaching at least k, and at least the base)
    // share a vertex with their solid neighbours; separate runs of solid corners get their own.
    const heights = sectors[node]!;
    const d = heights.length;
    const reach = k < 1 ? 1 : k;
    let first = sector;
    let steps = 0;
    while (steps < d && heights[(first + d - 1) % d]! >= reach) {
      first = (first + d - 1) % d;
      steps++;
    }
    if (steps === d) first = 0;
    const key = (node * 4 + first) * span + k;
    let v = nodeVertices.get(key);
    if (v === undefined) {
      v = b.vertex(p.nodes[node]!.x * sx, (H - p.nodes[node]!.y) * sy, zOf(k));
      nodeVertices.set(key, v);
    }
    return v;
  };

  faces.forEach((face, r) => {
    const h = heightOf[r]!;
    if (h === 0) return;
    const low = new Int32Array(face.n);
    const high = new Int32Array(face.n);
    for (let s = 0; s < face.n; s++) {
      if (face.node[s]! >= 0) {
        low[s] = nodeVertex(face.node[s]!, face.sector[s]!, 0);
        high[s] = nodeVertex(face.node[s]!, face.sector[s]!, h);
      } else {
        low[s] = chainVertex(face.chain[s]!, face.index[s]!, 0);
        high[s] = chainVertex(face.chain[s]!, face.index[s]!, h);
      }
    }
    for (let t = 0; t < face.tris.length; t += 3) {
      const a = face.tris[t]!;
      const c = face.tris[t + 1]!;
      const d = face.tris[t + 2]!;
      b.triangle(low[a]!, low[c]!, low[d]!);
      b.triangle(high[a]!, high[d]!, high[c]!);
    }
  });

  p.chains.forEach((c, ci) => {
    const hl = c.left < 0 ? 0 : heightOf[c.left]!;
    const hr = c.right < 0 ? 0 : heightOf[c.right]!;
    if (hl === hr) return;
    // The wall belongs to the higher side; walk the chain with that side on the right.
    const highRight = hr > hl;
    const lo = Math.min(hl, hr);
    const hi = Math.max(hl, hr);
    const m = c.points.length >> 1;
    const column = (k: number): Int32Array => {
      const col = new Int32Array(m);
      for (let j = 0; j < m; j++) {
        const i = highRight ? j : m - 1 - j;
        const atStart = i === 0 && c.a >= 0;
        const atEnd = i === m - 1 && c.b >= 0;
        if (atStart || atEnd) {
          const node = atStart ? c.a : c.b;
          const d = p.nodes[node]!.ends.length;
          const slot = topo.endSlot[ci * 2 + (atStart ? 0 : 1)]!;
          // Leaving a node, a chain has its right side in the sector clockwise of it; arriving,
          // in the sector anticlockwise.
          const sector = atStart === highRight ? slot : (slot + d - 1) % d;
          col[j] = nodeVertex(node, sector, k);
        } else {
          col[j] = chainVertex(ci, i, k);
        }
      }
      return col;
    };
    let below = column(lo);
    for (let k = lo; k < hi; k++) {
      const above = column(k + 1);
      for (let j = 0; j + 1 < m; j++) {
        b.triangle(below[j + 1]!, below[j]!, above[j]!);
        b.triangle(below[j + 1]!, above[j]!, above[j + 1]!);
      }
      below = above;
    }
  });

  const mesh = b.build();
  const report = meshReport(mesh);
  return {
    mesh,
    report: { mesh: report, weldedBadEdges: report.weldedBadEdges, expectedVolumeMm3: expected, maxLevel: top - 1, faultyFaces, retriedFaces, pinches },
  };
}

/** Binary STL (little-endian, 80-byte header, one facet normal per triangle). */
export function toStlBinary(mesh: Mesh, header = 'Endpaper'): Uint8Array<ArrayBuffer> {
  const triangles = mesh.indices.length / 3;
  const out = new Uint8Array(84 + triangles * 50);
  // A header must not begin with "solid", or readers take the file for ASCII STL.
  const text = header.replace(/^solid/i, 'Solid').slice(0, 80);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0x7f;
  const view = new DataView(out.buffer);
  view.setUint32(80, triangles, true);
  const pos = mesh.positions;
  let at = 84;
  for (let t = 0; t < triangles; t++) {
    const a = mesh.indices[3 * t]! * 3;
    const b = mesh.indices[3 * t + 1]! * 3;
    const c = mesh.indices[3 * t + 2]! * 3;
    const ux = pos[b]! - pos[a]!;
    const uy = pos[b + 1]! - pos[a + 1]!;
    const uz = pos[b + 2]! - pos[a + 2]!;
    const vx = pos[c]! - pos[a]!;
    const vy = pos[c + 1]! - pos[a + 1]!;
    const vz = pos[c + 2]! - pos[a + 2]!;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len > 0) {
      nx /= len;
      ny /= len;
      nz /= len;
    }
    view.setFloat32(at, nx, true);
    view.setFloat32(at + 4, ny, true);
    view.setFloat32(at + 8, nz, true);
    for (const v of [a, b, c]) {
      at += 12;
      view.setFloat32(at, pos[v]!, true);
      view.setFloat32(at + 4, pos[v + 1]!, true);
      view.setFloat32(at + 8, pos[v + 2]!, true);
    }
    at += 14; // the last vertex, then the unused attribute count
  }
  return out;
}
