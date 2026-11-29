// Printable solids: every part a closed manifold, volumes equal to area times thickness, the
// parts of a kit summing to the tile, and a stepped relief with vertices at every level.

import earcut from 'earcut';
import { describe, expect, it } from 'vitest';
import { applyMask } from '../../../src/core/fab/labels';
import { buildInlayKit, buildStepRelief, meshReport, toStlBinary, type Mesh, type Triangulator } from '../../../src/core/fab/solid';
import { tracePartition, type Partition } from '../../../src/core/fab/trace';
import { BARE, OUTSIDE, type LabelImage } from '../../../src/core/types';
import { blobs, concentric, diagonalStripes, filaments, fromRows, image, marbled, noise, stripes } from './helpers';

const round = { kind: 'roundRect', radius: 14, hole: { cx: 24, cy: 22, r: 6 } } as const;
const fixtures: Array<{ name: string; img: LabelImage }> = [
  { name: 'stripes', img: stripes(60, 40, 5, 4) },
  { name: 'diagonal stripes', img: diagonalStripes(72, 48, 6, 4) },
  { name: 'concentric rings', img: concentric(90, 5, 4) },
  { name: 'corner case A B / B A', img: fromRows(['01', '10']) },
  { name: 'a region touching itself', img: fromRows(['00000', '01100', '01010', '01110', '00000']) },
  { name: 'checkerboard', img: image(12, 10, (x, y) => (x + y) % 2) },
  { name: 'blobs, 400 cells and six labels', img: blobs(240, 240, 20, 6, 1) },
  { name: 'filaments one and two pixels wide', img: filaments(128) },
  { name: 'noise', img: noise(48, 48, 6, 3) },
  { name: 'two-label noise', img: noise(64, 48, 2, 8) },
  { name: 'marbled with bare paper', img: withBare(marbled(200, 160, 220, 6, 4)) },
  { name: 'stripes in an ellipse', img: applyMask(stripes(60, 40, 5, 4), { kind: 'ellipse' }) },
  { name: 'rings in a rounded rectangle with a hole', img: applyMask(concentric(90, 5, 4), round) },
  { name: 'corner case, two corners masked', img: fromRows(['0#', '#0']) },
  { name: 'two pieces touching at a corner', img: fromRows(['00##', '01##', '##11', '##10']) },
  { name: 'blobs in a circle with a hole', img: applyMask(blobs(240, 240, 20, 6, 2), { kind: 'ellipse', hole: { cx: 120, cy: 40, r: 11 } }) },
  { name: 'filaments in an ellipse', img: applyMask(filaments(128), { kind: 'ellipse' }) },
  { name: 'noise in a rounded rectangle with a hole', img: applyMask(noise(48, 48, 6, 3), round) },
];

function withBare(img: LabelImage): LabelImage {
  const data = img.data.map((v) => (v === 5 ? BARE : v));
  return { width: img.width, height: img.height, data };
}

const sheetFor = (img: LabelImage): { widthMm: number; heightMm: number } => ({ widthMm: img.width * 0.25, heightMm: img.height * 0.25 });
const levelOf = (label: number): number => (label === BARE ? 0 : 1 + (label % 3));

/** Area of the triangles facing up and facing down. */
function capAreas(mesh: Mesh): { up: number; down: number } {
  const { positions: p, indices: ix } = mesh;
  let up = 0;
  let down = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = ix[t]! * 3;
    const b = ix[t + 1]! * 3;
    const c = ix[t + 2]! * 3;
    const nz = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
    const flat = p[a + 2] === p[b + 2] && p[b + 2] === p[c + 2];
    if (!flat) continue;
    if (nz > 0) up += nz / 2;
    else down -= nz / 2;
  }
  return { up, down };
}

/**
 * Edges that are not used exactly twice once vertices at the same position are welded: what a
 * slicer reading an STL would count. Written here with string keys, apart from the module's own
 * count, which it must agree with.
 */
function weldedByMap(mesh: Mesh): number {
  const ids = new Map<string, number>();
  const id = (v: number): number => {
    const key = `${mesh.positions[3 * v]},${mesh.positions[3 * v + 1]},${mesh.positions[3 * v + 2]}`;
    let k = ids.get(key);
    if (k === undefined) {
      k = ids.size;
      ids.set(key, k);
    }
    return k;
  };
  const edges = new Map<string, number>();
  for (let t = 0; t < mesh.indices.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = id(mesh.indices[t + k]!);
      const b = id(mesh.indices[t + ((k + 1) % 3)]!);
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      edges.set(key, (edges.get(key) ?? 0) + 1);
    }
  }
  let bad = 0;
  for (const n of edges.values()) if (n !== 2) bad++;
  return bad;
}

/** Vertices that sit strictly inside an edge of some triangle: T-junctions. Brute force. */
function tJunctions(mesh: Mesh): number {
  const { positions: p, indices: ix } = mesh;
  const nv = p.length / 3;
  let found = 0;
  for (let t = 0; t < ix.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = ix[t + k]! * 3;
      const b = ix[t + ((k + 1) % 3)]! * 3;
      const ex = p[b]! - p[a]!;
      const ey = p[b + 1]! - p[a + 1]!;
      const ez = p[b + 2]! - p[a + 2]!;
      const len2 = ex * ex + ey * ey + ez * ez;
      for (let v = 0; v < nv; v++) {
        const qx = p[3 * v]! - p[a]!;
        const qy = p[3 * v + 1]! - p[a + 1]!;
        const qz = p[3 * v + 2]! - p[a + 2]!;
        const dot = qx * ex + qy * ey + qz * ez;
        if (dot <= 1e-9 * len2 || dot >= (1 - 1e-9) * len2) continue;
        const cx = qy * ez - qz * ey;
        const cy = qz * ex - qx * ez;
        const cz = qx * ey - qy * ex;
        if (cx * cx + cy * cy + cz * cz < 1e-12 * len2) found++;
      }
    }
  }
  return found;
}

/**
 * A copy of the image with no pixel corner at which four boundary edges meet: wherever the four
 * pixels round a corner all differ from their neighbours, the lower right one is given the label
 * above it. Repeated until none is left, since a change can make a new such corner next to it.
 */
function withoutFourWayCorners(img: LabelImage): LabelImage {
  const { width: w, height: h } = img;
  const data = img.data.slice();
  for (let pass = 0; pass < 200; pass++) {
    let changed = 0;
    // Corners on the frame have two pixels beyond it on one side, which are the same exterior.
    for (let y = 1; y < h; y++) {
      for (let x = 1; x < w; x++) {
        const nw = data[(y - 1) * w + x - 1]!;
        const ne = data[(y - 1) * w + x]!;
        const sw = data[y * w + x - 1]!;
        const se = data[y * w + x]!;
        if (nw !== ne && ne !== se && se !== sw && sw !== nw) {
          data[y * w + x] = ne;
          changed++;
        }
      }
    }
    if (changed === 0) return { width: w, height: h, data };
  }
  throw new Error('four-way corners keep coming back');
}

/** Vertices - edges + faces of a closed mesh: 2 per shell, less 2 per through hole. */
function eulerCharacteristic(mesh: Mesh): number {
  return mesh.positions.length / 3 - (mesh.indices.length / 3) * 1.5 + mesh.indices.length / 3;
}

function cube(): Mesh {
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1]);
  const indices = new Uint32Array([
    0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4,
    1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7,
  ]);
  return { positions, indices };
}

describe('meshReport', () => {
  it('measures a unit cube', () => {
    const r = meshReport(cube());
    expect({ ...r, volume: 0 }).toEqual({
      vertices: 8, triangles: 12, manifold: true, openEdges: 0, badEdges: 0, weldedBadEdges: 0, volume: 0,
      bbox: { min: [0, 0, 0], max: [1, 1, 1] }, degenerate: 0,
    });
    expect(r.volume).toBeCloseTo(1, 12);
  });

  it('sees inside-out, open, doubled and degenerate triangles', () => {
    const c = cube();
    const flipped = { positions: c.positions, indices: c.indices.slice() };
    for (let t = 0; t < flipped.indices.length; t += 3) {
      const b = flipped.indices[t + 1]!;
      flipped.indices[t + 1] = flipped.indices[t + 2]!;
      flipped.indices[t + 2] = b;
    }
    expect(meshReport(flipped).volume).toBeCloseTo(-1, 12);
    expect(meshReport(flipped).manifold).toBe(true);

    const open = meshReport({ positions: c.positions, indices: c.indices.slice(3) });
    expect(open.manifold).toBe(false);
    expect(open.openEdges).toBe(3);

    const doubled = new Uint32Array(c.indices.length + 3);
    doubled.set(c.indices);
    doubled.set(c.indices.subarray(0, 3), c.indices.length);
    const twice = meshReport({ positions: c.positions, indices: doubled });
    expect(twice.manifold).toBe(false);
    expect(twice.badEdges).toBe(3);

    // One triangle turned the wrong way: its three edges run the same way as their twins.
    const one = c.indices.slice();
    one[1] = c.indices[2]!;
    one[2] = c.indices[1]!;
    expect(meshReport({ positions: c.positions, indices: one }).badEdges).toBe(3);

    const flat = meshReport({ positions: new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]), indices: new Uint32Array([0, 1, 2, 0, 0, 1]) });
    expect(flat.degenerate).toBe(2);
    expect(meshReport({ positions: new Float32Array(0), indices: new Uint32Array(0) }).manifold).toBe(false);
  });
});

describe.each(fixtures)('solids: $name', ({ img }) => {
  const traces: Array<[string, Partition]> = [
    ['pixel edges', tracePartition(img, { smooth: 0, simplify: 0 })],
    ['default smoothing', tracePartition(img)],
    ['heavy smoothing', tracePartition(img, { smooth: 12, simplify: 2 })],
  ];
  const sheet = sheetFor(img);
  const mm2 = 0.25 * 0.25;

  it.each(traces)('inlay kit, %s: closed parts that fill the tile', (_name, p) => {
    const baseMm = 0.6;
    const inlayMm = 0.4;
    const kit = buildInlayKit(p, { ...sheet, baseMm, inlayMm });
    expect(kit.report.faultyFaces).toBe(0);
    expect(kit.report.manifold).toBe(true);
    let tile = 0;
    for (const piece of p.outline) tile += piece.area * mm2;
    expect(Math.abs(kit.report.tileAreaMm2 - tile)).toBeLessThan(1e-9 * tile);

    const labels = [...new Set(p.regions.map((r) => r.label))].sort((a, b) => a - b);
    expect(kit.parts.map((part) => part.label)).toEqual([-1, ...labels]);
    let inkArea = 0;
    let inkVolume = 0;
    let welded = 0;
    for (const part of kit.parts) {
      const r = part.report;
      expect(r.manifold).toBe(true);
      expect(r.openEdges + r.badEdges).toBe(0);
      expect(r.degenerate).toBe(0);
      expect(r.weldedBadEdges).toBe(weldedByMap(part.mesh));
      welded += r.weldedBadEdges;
      // A part that does not touch itself is closed for a welding reader too.
      if (part.pinches === 0) expect(r.weldedBadEdges).toBe(0);
      else expect(r.weldedBadEdges).toBeGreaterThan(0);
      const thickness = part.kind === 'base' ? baseMm : inlayMm;
      // Volume against area times thickness, from the mesh on one side and the partition on the other.
      expect(Math.abs(part.expectedVolumeMm3 - part.areaMm2 * thickness)).toBeLessThan(1e-9 * part.expectedVolumeMm3);
      expect(Math.abs(r.volume - part.expectedVolumeMm3) / part.expectedVolumeMm3).toBeLessThan(2e-5);
      // The triangulated caps have the polygon's area.
      const caps = capAreas(part.mesh);
      expect(Math.abs(caps.up - part.areaMm2) / part.areaMm2).toBeLessThan(2e-5);
      expect(Math.abs(caps.down - part.areaMm2) / part.areaMm2).toBeLessThan(2e-5);
      const z0 = part.kind === 'base' ? 0 : baseMm;
      expect(r.bbox.min[2]).toBeCloseTo(z0, 6);
      expect(r.bbox.max[2]).toBeCloseTo(z0 + thickness, 6);
      expect(r.bbox.min[0]).toBeGreaterThanOrEqual(-1e-6);
      expect(r.bbox.min[1]).toBeGreaterThanOrEqual(-1e-6);
      expect(r.bbox.max[0]).toBeLessThanOrEqual(sheet.widthMm + 1e-5);
      expect(r.bbox.max[1]).toBeLessThanOrEqual(sheet.heightMm + 1e-5);
      if (part.kind === 'base') {
        expect(part.name).toBe('base');
        expect(Math.abs(part.areaMm2 - tile)).toBeLessThan(1e-9 * tile);
        expect(part.shells).toBe(p.outline.length);
      } else {
        expect(part.kind).toBe(part.label === BARE ? 'bare' : 'ink');
        expect(part.name).toBe(part.label === BARE ? 'bare' : `ink-${part.label}`);
        expect(part.shells).toBe(p.regions.filter((region) => region.label === part.label).length);
        // Each region is its own closed shell: 2 for a block, 0 more per hole.
        let holes = 0;
        for (const region of p.regions) if (region.label === part.label) holes += region.holes.length;
        expect(eulerCharacteristic(part.mesh)).toBe(2 * part.shells - 2 * holes);
        inkArea += part.areaMm2;
        inkVolume += r.volume;
      }
    }
    // The ink parts together are the tile: same plan area, same volume.
    expect(Math.abs(inkArea - tile)).toBeLessThan(1e-9 * tile);
    expect(Math.abs(inkVolume - kit.report.inlayVolumeMm3)).toBeLessThan(1e-9 * inkVolume);
    expect(Math.abs(kit.report.expectedInlayVolumeMm3 - tile * inlayMm)).toBeLessThan(1e-9 * tile);
    expect(Math.abs(kit.report.inlayVolumeMm3 - kit.report.expectedInlayVolumeMm3) / kit.report.expectedInlayVolumeMm3).toBeLessThan(2e-5);
    expect(kit.report.weldedBadEdges).toBe(welded);
  });

  it.each(traces)('step relief, %s: one closed solid with the right volume', (_name, p) => {
    const baseMm = 0.8;
    const stepMm = 0.2;
    const relief = buildStepRelief(p, levelOf, { ...sheet, baseMm, stepMm });
    const r = relief.report.mesh;
    expect(relief.report.faultyFaces).toBe(0);
    expect(r.manifold).toBe(true);
    expect(r.openEdges + r.badEdges).toBe(0);
    expect(r.degenerate).toBe(0);
    expect(r.weldedBadEdges).toBe(weldedByMap(relief.mesh));
    if (relief.report.pinches === 0) expect(r.weldedBadEdges).toBe(0);
    else expect(r.weldedBadEdges).toBeGreaterThan(0);
    let expected = 0;
    let tile = 0;
    let top = 0;
    for (const region of p.regions) {
      expected += region.area * mm2 * (baseMm + levelOf(region.label) * stepMm);
      tile += region.area * mm2;
      top = Math.max(top, levelOf(region.label));
    }
    expect(relief.report.maxLevel).toBe(top);
    expect(Math.abs(relief.report.expectedVolumeMm3 - expected)).toBeLessThan(1e-9 * expected);
    expect(Math.abs(r.volume - expected) / expected).toBeLessThan(2e-5);
    expect(r.bbox.min[2]).toBe(0);
    expect(r.bbox.max[2]).toBeCloseTo(baseMm + top * stepMm, 6);
    // Seen from above and from below the solid covers the tile once.
    const caps = capAreas(relief.mesh);
    expect(Math.abs(caps.up - tile) / tile).toBeLessThan(2e-5);
    expect(Math.abs(caps.down - tile) / tile).toBeLessThan(2e-5);

    // Every vertex is on the floor or at the top of a level.
    const allowed = new Set<number>([0]);
    for (let k = 0; k <= top; k++) allowed.add(Math.fround(baseMm + k * stepMm));
    let stray = 0;
    const at = new Set<string>();
    const pos = relief.mesh.positions;
    for (let i = 0; i < pos.length; i += 3) {
      if (!allowed.has(pos[i + 2]!)) stray++;
      at.add(`${pos[i]},${pos[i + 1]},${pos[i + 2]}`);
    }
    expect(stray).toBe(0);

    // Vertices exist at every level at every node, from the lowest corner around it to the highest.
    const heightOf = (region: number): number => (region < 0 ? 0 : 1 + levelOf(p.regions[region]!.label));
    const zOf = (k: number): number => (k === 0 ? 0 : baseMm + (k - 1) * stepMm);
    let missing = 0;
    for (const node of p.nodes) {
      let lo = Infinity;
      let hi = -Infinity;
      for (const end of node.ends) {
        const c = p.chains[end.chain]!;
        for (const side of [c.left, c.right]) {
          lo = Math.min(lo, heightOf(side));
          hi = Math.max(hi, heightOf(side));
        }
      }
      for (let k = lo; k <= hi; k++) {
        const key = `${Math.fround(node.x * 0.25)},${Math.fround((p.height - node.y) * 0.25)},${Math.fround(zOf(k))}`;
        if (!at.has(key)) missing++;
      }
    }
    expect(missing).toBe(0);
  });
});

describe('solids: particular cases', () => {
  it('has no T-junctions (brute force on small meshes)', () => {
    for (const img of [fromRows(['01', '10']), stripes(20, 12, 4, 3), fromRows(['0011', '0221', '3321', '3300']), applyMask(concentric(24, 4, 3), { kind: 'ellipse' })]) {
      for (const opts of [{ smooth: 0, simplify: 0 }, {}]) {
        const p = tracePartition(img, opts);
        const sheet = sheetFor(img);
        const relief = buildStepRelief(p, [0, 2, 1, 3], { ...sheet, baseMm: 0.5, stepMm: 0.25 });
        expect(relief.report.mesh.manifold).toBe(true);
        expect(tJunctions(relief.mesh)).toBe(0);
        for (const part of buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5 }).parts) expect(tJunctions(part.mesh)).toBe(0);
      }
    }
  });

  it('a wall has a band per level it passes', () => {
    // Two halves, levels 0 and 3: the wall between them is three bands high.
    const p = tracePartition(fromRows(['01', '01']), { smooth: 0, simplify: 0 });
    const relief = buildStepRelief(p, new Map([[0, 0], [1, 3]]), { widthMm: 2, heightMm: 2, baseMm: 1, stepMm: 0.5 });
    const zs = new Set<number>();
    for (let i = 2; i < relief.mesh.positions.length; i += 3) zs.add(relief.mesh.positions[i]!);
    expect([...zs].sort((a, b) => a - b)).toEqual([0, 1, 1.5, 2, 2.5]);
    expect(relief.report.mesh.volume).toBeCloseTo(2 * 1 + 2 * 2.5, 6);
    // On the wall x = 1 there are vertices at both ends at every level from 1 to 2.5.
    const onWall = new Set<string>();
    const pos = relief.mesh.positions;
    for (let i = 0; i < pos.length; i += 3) if (pos[i] === 1) onWall.add(`${pos[i + 1]},${pos[i + 2]}`);
    for (const y of [0, 2]) for (const z of [0, 1, 1.5, 2, 2.5]) expect(onWall.has(`${y},${z}`)).toBe(true);
    expect(relief.report.mesh.manifold).toBe(true);
    expect(tJunctions(relief.mesh)).toBe(0);
  });

  it('where a solid touches itself along a line it stays a manifold by index and says so', () => {
    const p = tracePartition(fromRows(['01', '10']), { smooth: 0, simplify: 0 });
    const sheet = { widthMm: 2, heightMm: 2 };
    const relief = buildStepRelief(p, [0, 2], { ...sheet, baseMm: 1, stepMm: 1 });
    expect(relief.report.pinches).toBe(1);
    expect(relief.report.mesh.manifold).toBe(true);
    expect(relief.report.mesh.volume).toBeCloseTo(2 * 1 + 2 * 3, 6);
    // Welded by position, the two raised corners share their vertical edge: four faces on it.
    expect(weldedByMap(relief.mesh)).toBeGreaterThan(0);
    // Two vertical edges (one per level between the low and the high corners) carry four faces.
    expect(relief.report.mesh.weldedBadEdges).toBe(2);
    expect(relief.report.weldedBadEdges).toBe(2);
    // The same partition with equal heights is a plain slab and has no such edge.
    const slab = buildStepRelief(p, () => 1, { ...sheet, baseMm: 1, stepMm: 1 });
    expect(slab.report.pinches).toBe(0);
    expect(weldedByMap(slab.mesh)).toBe(0);
    expect(slab.report.mesh.volume).toBeCloseTo(8, 6);

    const kit = buildInlayKit(p, { ...sheet, baseMm: 1, inlayMm: 1 });
    expect(kit.parts.map((part) => part.pinches)).toEqual([0, 1, 1]);
    expect(kit.report.manifold).toBe(true);
    expect(weldedByMap(kit.parts[0]!.mesh)).toBe(0);
    expect(weldedByMap(kit.parts[1]!.mesh)).toBeGreaterThan(0);
    expect(kit.parts.map((part) => part.report.weldedBadEdges)).toEqual([0, 1, 1]);
    expect(kit.report.weldedBadEdges).toBe(2);

    const masked = tracePartition(fromRows(['0#', '#0']), { smooth: 0, simplify: 0 });
    const base = buildInlayKit(masked, { ...sheet, baseMm: 1, inlayMm: 1 }).parts[0]!;
    expect(base.pinches).toBe(1);
    expect(base.report.manifold).toBe(true);
  });

  it('outlines that touch themselves at many nodes, found by fuzzing', () => {
    // A sheet riddled with one-pixel holes: its outline is one ring that passes dozens of nodes
    // twice, with further holes lined up on the pixel rows inside it.
    const first = fromRows([
      '0000#2222#0##1#10#0#', '##0022#2200011110#01', '000222#2000011#10#1#', '0##2#2210#00#111011#', '#22#1#0000#1#1110000',
      '222#1#0#0##1111##0##', '22#2000#0#111##00#00', '#22##0001#1110#00000', '#0##00011#111111122#', '0#1100111#1211##2222',
      '#1#101##11221#1##222', '#111#11112#2112222#1', '###1##001##1222#11#2', '##110##1##112##2##22', '0111#011111#22#2#222',
      '##1101#111#1#22122##', '#1111##100#0110##2#0', '#11111##0#0##000#20#', '1##111120000##00200#',
    ]);
    const second = fromRows([
      '10###0#0##11#100#1#', '##0#1##11#010111110', '1111#1#1010#0101010', '10#1101#1#10101#1#1', '#1110111001101##000',
      '1001011#011#01#0#0#', '##010#100#0000#01#0', '#00#00#111000#00001', '#101011#0#0##01010#', '1#000#1010##0000001',
      '101##101#0001101#10',
    ]);
    let retried = 0;
    for (const [img, opts] of [[first, { smooth: 12, simplify: 2 }], [second, { smooth: 2, simplify: 1 }], [second, { smooth: 12, simplify: 2 }], [first, {}], [second, {}]] as const) {
      const p = tracePartition(img, opts);
      const sheet = sheetFor(img);
      const kit = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5 });
      expect(kit.report.faultyFaces).toBe(0);
      expect(kit.report.manifold).toBe(true);
      for (const part of kit.parts) {
        expect(part.report.degenerate).toBe(0);
        expect(Math.abs(part.report.volume - part.expectedVolumeMm3) / part.expectedVolumeMm3).toBeLessThan(2e-5);
      }
      expect(kit.parts[0]!.pinches).toBeGreaterThan(10);
      const relief = buildStepRelief(p, levelOf, { ...sheet, baseMm: 0.5, stepMm: 0.25 });
      expect(relief.report.faultyFaces).toBe(0);
      expect(relief.report.mesh.manifold).toBe(true);
      retried += kit.report.retriedFaces;
    }
    // On the second sheet earcut's first triangulation of the base overlaps itself; the proof
    // rejects it and a retry in a turned frame is accepted instead.
    expect(retried).toBeGreaterThan(0);
  });

  it('without corners where four edges meet, every solid is closed for a reader that welds vertices', () => {
    const sources = [
      blobs(240, 240, 20, 6, 1),
      blobs(160, 120, 14, 6, 7),
      applyMask(blobs(240, 240, 20, 6, 2), { kind: 'ellipse', hole: { cx: 120, cy: 40, r: 11 } }),
      applyMask(blobs(160, 120, 14, 6, 9), round),
      withBare(marbled(120, 96, 60, 6, 4)),
      noise(48, 48, 6, 3),
    ];
    let removed = 0;
    for (const source of sources) {
      const img = withoutFourWayCorners(source);
      for (let i = 0; i < img.data.length; i++) if (img.data[i] !== source.data[i]) removed++;
      for (const opts of [{ smooth: 0, simplify: 0 }, {}]) {
        const p = tracePartition(img, opts);
        // No node of degree four reaches the builders.
        expect(p.nodes.every((node) => node.ends.length === 3)).toBe(true);
        const sheet = sheetFor(img);
        const kit = buildInlayKit(p, { ...sheet, baseMm: 0.6, inlayMm: 0.4 });
        expect(kit.report.manifold).toBe(true);
        expect(kit.report.faultyFaces).toBe(0);
        expect(kit.report.weldedBadEdges).toBe(0);
        for (const part of kit.parts) {
          expect(part.pinches).toBe(0);
          expect(part.report.weldedBadEdges).toBe(0);
          expect(weldedByMap(part.mesh)).toBe(0);
        }
        const relief = buildStepRelief(p, levelOf, { ...sheet, baseMm: 0.8, stepMm: 0.2 });
        expect(relief.report.mesh.manifold).toBe(true);
        expect(relief.report.pinches).toBe(0);
        expect(relief.report.mesh.weldedBadEdges).toBe(0);
        expect(weldedByMap(relief.mesh)).toBe(0);
      }
    }
    // The fixtures did have such corners to begin with.
    expect(removed).toBeGreaterThan(0);

    // And with one, the count is not zero: A B / B A.
    const corner = tracePartition(fromRows(['01', '10']));
    const sheet = { widthMm: 2, heightMm: 2 };
    const kit = buildInlayKit(corner, { ...sheet, baseMm: 1, inlayMm: 1 });
    expect(kit.report.manifold).toBe(true);
    expect(kit.report.weldedBadEdges).toBeGreaterThan(0);
    expect(kit.parts.filter((part) => part.kind === 'ink').every((part) => part.report.weldedBadEdges > 0)).toBe(true);
    const relief = buildStepRelief(corner, [0, 1], { ...sheet, baseMm: 1, stepMm: 1 });
    expect(relief.report.mesh.manifold).toBe(true);
    expect(relief.report.mesh.weldedBadEdges).toBeGreaterThan(0);
  });

  it('a face with no proven triangulation is left out, and what is built stays closed', () => {
    // A triangulator that gives up on any polygon with a hole: every ring-shaped region fails
    // all its attempts.
    const noHoles: Triangulator = (coords, holeStarts) => (holeStarts.length > 0 ? [] : earcut(coords, holeStarts as number[], 2));
    const img = concentric(60, 6, 3);
    const p = tracePartition(img);
    const sheet = sheetFor(img);
    const mm2 = 0.25 * 0.25;
    const ringed = p.regions.filter((r) => r.holes.length > 0);
    expect(ringed.length).toBeGreaterThanOrEqual(3);

    const kit = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5, triangulator: noHoles });
    expect(kit.report.faultyFaces).toBe(ringed.length);
    let kept = 0;
    let empty = 0;
    for (const part of kit.parts) {
      const regions = p.regions.filter((r) => r.label === part.label);
      const solid = regions.filter((r) => r.holes.length === 0);
      if (part.kind !== 'base' && solid.length === 0) {
        // Every region of this ink was ring-shaped: the part is listed, and empty.
        expect(part.mesh.indices.length).toBe(0);
        expect(part.report.manifold).toBe(false);
        empty++;
        continue;
      }
      // Closed by index and by position, without degenerate triangles: a sound solid, only smaller.
      expect(part.report.manifold).toBe(true);
      expect(part.report.weldedBadEdges).toBe(0);
      expect(part.report.degenerate).toBe(0);
      if (part.kind === 'base') continue;
      expect(part.shells).toBe(solid.length);
      const built = solid.reduce((sum, r) => sum + r.area * mm2 * 0.5, 0);
      expect(Math.abs(part.report.volume - built) / built).toBeLessThan(2e-5);
      // The report still says what the part should have been.
      const whole = regions.reduce((sum, r) => sum + r.area * mm2 * 0.5, 0);
      expect(Math.abs(part.expectedVolumeMm3 - whole) / whole).toBeLessThan(1e-9);
      kept += part.report.volume;
    }
    expect(kit.report.manifold).toBe(empty === 0);
    expect(kit.report.inlayVolumeMm3).toBeCloseTo(kept, 9);
    expect(kit.report.inlayVolumeMm3).toBeLessThan(0.9 * kit.report.expectedInlayVolumeMm3);

    // In the relief a left-out region is a hole through the solid, walled like an outer edge.
    const relief = buildStepRelief(p, levelOf, { ...sheet, baseMm: 0.5, stepMm: 0.25, triangulator: noHoles });
    expect(relief.report.faultyFaces).toBe(ringed.length);
    expect(relief.report.mesh.manifold).toBe(true);
    expect(relief.report.mesh.weldedBadEdges).toBe(0);
    expect(relief.report.mesh.degenerate).toBe(0);
    let built = 0;
    let whole = 0;
    for (const r of p.regions) {
      const volume = r.area * mm2 * (0.5 + levelOf(r.label) * 0.25);
      whole += volume;
      if (r.holes.length === 0) built += volume;
    }
    expect(Math.abs(relief.report.mesh.volume - built) / built).toBeLessThan(2e-5);
    expect(Math.abs(relief.report.expectedVolumeMm3 - whole) / whole).toBeLessThan(1e-9);
    expect(tJunctions(relief.mesh)).toBe(0);

    // With nothing triangulated at all there is nothing to build, and the report says so.
    const nothing = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5, triangulator: () => [] });
    expect(nothing.report.faultyFaces).toBe(p.regions.length + p.outline.length);
    expect(nothing.report.manifold).toBe(false);
    expect(nothing.parts.every((part) => part.mesh.indices.length === 0)).toBe(true);
    const flat = buildStepRelief(p, levelOf, { ...sheet, baseMm: 0.5, stepMm: 0.25, triangulator: () => [] });
    expect(flat.mesh.indices.length).toBe(0);
    expect(flat.report.faultyFaces).toBe(p.regions.length);
  });

  it('a wrong triangulation is caught and retried, never built', () => {
    const img = withBare(blobs(96, 72, 8, 6, 5));
    const p = tracePartition(img);
    const sheet = sheetFor(img);
    const reference = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5 });
    const faces = p.regions.length + p.outline.length;

    // Wrong the first time for every face: a fan over the outer ring, which overlaps itself on
    // anything not convex and covers the holes; earcut after that.
    let calls = 0;
    const fanFirst: Triangulator = (coords, holeStarts) => {
      if (calls++ % 2 === 1) return earcut(coords, holeStarts as number[], 2);
      const outer = holeStarts.length > 0 ? holeStarts[0]! : coords.length / 2;
      const fan: number[] = [];
      for (let i = 1; i + 1 < outer; i++) fan.push(0, i, i + 1);
      return fan;
    };
    const kit = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5, triangulator: fanFirst });
    expect(kit.report.faultyFaces).toBe(0);
    expect(kit.report.manifold).toBe(true);
    // A fan is right for a convex face, so not every face needs its second attempt.
    expect(kit.report.retriedFaces).toBeGreaterThan(0);
    expect(kit.report.retriedFaces).toBeLessThanOrEqual(faces);
    kit.parts.forEach((part, i) => {
      expect(part.report.manifold).toBe(true);
      expect(part.report.degenerate).toBe(0);
      expect(Math.abs(part.report.volume - reference.parts[i]!.report.volume)).toBeLessThan(1e-6 * part.report.volume);
    });

    // Always wrong in a way that is not obviously empty: reversed triangles, a doubled one,
    // one missing. Every face fails its proof and nothing is built from them.
    for (const spoil of [
      (t: number[]): number[] => t.slice(3),
      (t: number[]): number[] => [...t, t[0]!, t[1]!, t[2]!],
      (t: number[]): number[] => [t[0]!, t[2]!, t[1]!, ...t.slice(3)],
    ]) {
      const bad: Triangulator = (coords, holeStarts) => spoil(earcut(coords, holeStarts as number[], 2));
      const spoilt = buildInlayKit(p, { ...sheet, baseMm: 0.5, inlayMm: 0.5, triangulator: bad });
      // Dropping or doubling a triangle is always caught. Reversing one is caught too, except
      // where the face is a single triangle, which reversed is the same triangulation.
      expect(spoilt.report.faultyFaces).toBeGreaterThan(faces - 8);
      for (const part of spoilt.parts) {
        expect(part.report.openEdges + part.report.badEdges).toBe(0);
        expect(part.report.volume).toBeLessThanOrEqual(part.expectedVolumeMm3 * (1 + 2e-5));
      }
    }
  });

  it('a hole in the mask goes through the base plate', () => {
    const img = applyMask(image(60, 40, () => 0), { kind: 'roundRect', radius: 8, hole: { cx: 12, cy: 20, r: 5 } });
    const kit = buildInlayKit(tracePartition(img), { widthMm: 60, heightMm: 40, baseMm: 1, inlayMm: 1 });
    expect(kit.parts.length).toBe(2);
    for (const part of kit.parts) {
      expect(part.report.manifold).toBe(true);
      expect(eulerCharacteristic(part.mesh)).toBe(0); // a torus: one through hole
    }
    const plain = buildInlayKit(tracePartition(image(60, 40, () => 0)), { widthMm: 60, heightMm: 40, baseMm: 1, inlayMm: 1 });
    expect(eulerCharacteristic(plain.parts[0]!.mesh)).toBe(2);
    expect(plain.parts[0]!.report.triangles).toBe(12);
    expect(plain.parts[0]!.report.volume).toBeCloseTo(2400, 3);
  });

  it('the sheet is laid as seen from above, the top row of the image at +y', () => {
    // One pixel of ink 1 in the top-left corner of a 4 x 2 image.
    const p = tracePartition(fromRows(['1000', '0000']), { smooth: 0, simplify: 0 });
    const kit = buildInlayKit(p, { widthMm: 4, heightMm: 2, baseMm: 1, inlayMm: 1 });
    const one = kit.parts.find((part) => part.label === 1)!;
    expect(one.report.bbox).toEqual({ min: [0, 1, 1], max: [1, 2, 2] });
    expect(one.report.volume).toBeCloseTo(1, 6);
  });

  it('accepts levels as a function, a Map, an object or an array', () => {
    const p = tracePartition(withBare(blobs(60, 40, 5, 6, 4)));
    const opts = { widthMm: 60, heightMm: 40, baseMm: 0.6, stepMm: 0.3 };
    const fn = buildStepRelief(p, (l) => (l === BARE ? 0 : l + 1), opts);
    const map = buildStepRelief(p, new Map([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5]]), opts);
    const obj = buildStepRelief(p, { 0: 1, 1: 2, 2: 3, 3: 4, 4: 5, [BARE]: 0 }, opts);
    const arr = buildStepRelief(p, [1, 2, 3, 4, 5], opts);
    for (const other of [map, obj, arr]) {
      expect([...other.mesh.positions]).toEqual([...fn.mesh.positions]);
      expect([...other.mesh.indices]).toEqual([...fn.mesh.indices]);
    }
    expect(fn.report.maxLevel).toBe(5);
  });

  it('rejects impossible thicknesses and levels, and copes with an empty sheet', () => {
    const p = tracePartition(stripes(8, 8, 2, 2));
    const sheet = { widthMm: 8, heightMm: 8 };
    expect(() => buildStepRelief(p, () => 0, { ...sheet, baseMm: 0, stepMm: 1 })).toThrow(RangeError);
    expect(() => buildStepRelief(p, () => 0, { ...sheet, baseMm: 1, stepMm: 0 })).toThrow(RangeError);
    expect(() => buildStepRelief(p, () => 0.5, { ...sheet, baseMm: 1, stepMm: 1 })).toThrow(RangeError);
    expect(() => buildStepRelief(p, () => -1, { ...sheet, baseMm: 1, stepMm: 1 })).toThrow(RangeError);
    expect(() => buildInlayKit(p, { ...sheet, baseMm: 1, inlayMm: 0 })).toThrow(RangeError);
    const noBase = buildInlayKit(p, { ...sheet, baseMm: 0, inlayMm: 1 });
    expect(noBase.parts.map((part) => part.kind)).toEqual(['ink', 'ink']);

    const empty = tracePartition(image(5, 5, () => OUTSIDE));
    const kit = buildInlayKit(empty, { ...sheet, baseMm: 1, inlayMm: 1 });
    expect(kit.parts).toEqual([]);
    expect(kit.report.tileAreaMm2).toBe(0);
    const relief = buildStepRelief(empty, () => 0, { ...sheet, baseMm: 1, stepMm: 1 });
    expect(relief.mesh.indices.length).toBe(0);
    expect(relief.report.mesh.manifold).toBe(false);
  });
});

describe('toStlBinary', () => {
  it('writes a binary STL that reads back to the same solid', () => {
    const img = applyMask(blobs(80, 60, 6, 4, 6), { kind: 'ellipse' });
    const relief = buildStepRelief(tracePartition(img), (l) => l, { widthMm: 40, heightMm: 30, baseMm: 0.8, stepMm: 0.3 });
    const stl = toStlBinary(relief.mesh, 'solid tile');
    const triangles = relief.mesh.indices.length / 3;
    expect(stl.length).toBe(84 + 50 * triangles);
    const view = new DataView(stl.buffer);
    expect(view.getUint32(80, true)).toBe(triangles);
    // The header must not start with "solid": readers would take the file for ASCII STL.
    const header = String.fromCharCode(...stl.subarray(0, 10));
    expect(header).toBe('Solid tile');
    expect(String.fromCharCode(...stl.subarray(0, 5))).not.toBe('solid');

    let volume = 0;
    let badNormals = 0;
    for (let t = 0; t < triangles; t++) {
      const at = 84 + 50 * t;
      const f = (k: number): number => view.getFloat32(at + 4 * k, true);
      const n = [f(0), f(1), f(2)];
      const a = [f(3), f(4), f(5)];
      const b = [f(6), f(7), f(8)];
      const c = [f(9), f(10), f(11)];
      expect(view.getUint16(at + 48, true)).toBe(0);
      const u = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!];
      const v = [c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
      const cr = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const len = Math.hypot(cr[0]!, cr[1]!, cr[2]!);
      const dot = (cr[0]! * n[0]! + cr[1]! * n[1]! + cr[2]! * n[2]!) / len;
      if (Math.abs(Math.hypot(n[0]!, n[1]!, n[2]!) - 1) > 1e-5 || dot < 0.9999) badNormals++;
      volume += (a[0]! * cr[0]! + a[1]! * cr[1]! + a[2]! * cr[2]!) / 6;
    }
    expect(badNormals).toBe(0);
    expect(Math.abs(volume - relief.report.mesh.volume)).toBeLessThan(1e-9 * volume);
    expect(toStlBinary({ positions: new Float32Array(0), indices: new Uint32Array(0) }).length).toBe(84);
  });
});
