// The planar partition: exact areas before smoothing, a gap-free and overlap-free tiling after it,
// chains shared by exactly two rings, and no crossings on inputs chosen to provoke them.

import { describe, expect, it } from 'vitest';
import { applyMask } from '../../../src/core/fab/labels';
import {
  countCrossings, EXTERIOR, GRID, ringPoints, signedArea, TraceLevel, tracePartition,
  type Partition, type Ring,
} from '../../../src/core/fab/trace';
import { BARE, OUTSIDE, type LabelImage } from '../../../src/core/types';
import {
  blobs, bruteCrossings, chainUses, concentric, coverageProblems, diagonalStripes, filaments, fromRows, image, marbled,
  noise, nonOutside, polyArea, regionRings, sampleCoverage, stripes,
} from './helpers';

/**
 * Stated tolerance for the default settings (4 passes, 0.2 px): a region's smoothed area differs
 * from its pixel count by at most this many px^2 per px of its pixel-edge perimeter.
 */
const AREA_PER_PERIMETER = 0.3;

interface Fixture {
  name: string;
  img: LabelImage;
}

const round = { kind: 'roundRect', radius: 14, hole: { cx: 24, cy: 22, r: 6 } } as const;
const fixtures: Fixture[] = [
  { name: 'stripes', img: stripes(60, 40, 5, 4) },
  { name: 'stripes one pixel wide', img: stripes(40, 30, 1, 3) },
  { name: 'diagonal stripes', img: diagonalStripes(72, 48, 6, 4) },
  { name: 'concentric rings', img: concentric(90, 5, 4) },
  { name: 'corner case A B / B A', img: fromRows(['01', '10']) },
  { name: 'checkerboard', img: image(16, 12, (x, y) => (x + y) % 2) },
  { name: 'blobs, 400 cells and six labels', img: blobs(240, 240, 20, 6, 1) },
  { name: 'filaments one and two pixels wide', img: filaments(128) },
  { name: 'noise', img: noise(48, 48, 6, 3) },
  { name: 'two-label noise', img: noise(64, 48, 2, 8) },
  { name: 'marbled', img: marbled(200, 160, 220, 6, 4) },
  { name: 'stripes in an ellipse', img: applyMask(stripes(60, 40, 5, 4), { kind: 'ellipse' }) },
  { name: 'rings in a rounded rectangle with a hole', img: applyMask(concentric(90, 5, 4), round) },
  { name: 'corner case, two corners masked', img: fromRows(['0#', '#0']) },
  { name: 'blobs in a circle with a hole', img: applyMask(blobs(240, 240, 20, 6, 2), { kind: 'ellipse', hole: { cx: 120, cy: 40, r: 11 } }) },
  { name: 'filaments in an ellipse', img: applyMask(filaments(128), { kind: 'ellipse' }) },
  { name: 'noise in a rounded rectangle with a hole', img: applyMask(noise(48, 48, 6, 3), round) },
  { name: 'marbled in an ellipse', img: applyMask(marbled(200, 160, 220, 6, 4), { kind: 'ellipse', hole: { cx: 60, cy: 60, r: 9 } }) },
];

function segmentCount(p: Partition): number {
  let n = 0;
  for (const c of p.chains) n += c.points.length / 2 - 1;
  return n;
}

function perimeter(p: Partition, rings: readonly Ring[]): number {
  let n = 0;
  for (const ring of rings) for (const s of ring.steps) n += p.chains[s.chain]!.rawLength;
  return n;
}

function pointInPolygon(pts: ArrayLike<number>, x: number, y: number): boolean {
  const n = pts.length / 2;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[2 * i]!;
    const yi = pts[2 * i + 1]!;
    const xj = pts[2 * j]!;
    const yj = pts[2 * j + 1]!;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/**
 * Checks that hold for every partition, smoothed or not. Failures are collected and asserted
 * once: an `expect` per vertex would dominate the run time.
 */
function checkStructure(img: LabelImage, p: Partition): void {
  const { width: W, height: H } = img;
  const problems: string[] = [];
  const check = (ok: boolean, what: string): void => {
    if (!ok && problems.length < 12) problems.push(what);
  };

  // Nodes sit on pixel corners, have three or four ends, and never move.
  for (const [index, node] of p.nodes.entries()) {
    check(Number.isInteger(node.x) && Number.isInteger(node.y), `node ${index} off the lattice`);
    check(node.ends.length === 3 || node.ends.length === 4, `node ${index} has ${node.ends.length} ends`);
    const angles: number[] = [];
    for (const end of node.ends) {
      const c = p.chains[end.chain]!;
      check((end.atStart ? c.a : c.b) === index, `node ${index}: chain ${end.chain} does not end here`);
      const k = end.atStart ? 0 : c.points.length - 2;
      check(c.points[k] === node.x && c.points[k + 1] === node.y, `node ${index}: chain ${end.chain} end moved`);
      const j = end.atStart ? 2 : c.points.length - 4;
      angles.push(Math.atan2(c.points[j + 1]! - node.y, c.points[j]! - node.x));
    }
    // Ends are listed clockwise on screen: with y down that is increasing atan2, one wrap.
    let wraps = 0;
    for (let i = 0; i < angles.length; i++) if (!(angles[(i + 1) % angles.length]! > angles[i]!)) wraps++;
    check(wraps === 1, `node ${index}: ends out of order`);
  }

  p.chains.forEach((c, index) => {
    check(c.left !== c.right, `chain ${index}: same region on both sides`);
    check(c.a < 0 === c.b < 0, `chain ${index}: one end without a node`);
    check(c.closed === (c.a === c.b), `chain ${index}: closed flag`);
    const n = c.points.length / 2;
    check(n >= 2, `chain ${index}: fewer than two points`);
    if (c.closed) {
      check(c.points[0] === c.points[2 * n - 2] && c.points[1] === c.points[2 * n - 1], `chain ${index}: not closed`);
      check(n >= 4, `chain ${index}: closed with fewer than three sides`);
    }
    for (let i = 0; i < n; i++) {
      const x = c.points[2 * i]!;
      const y = c.points[2 * i + 1]!;
      check(x >= 0 && x <= W && y >= 0 && y <= H, `chain ${index}: vertex outside the image`);
      check(Number.isInteger(x * GRID) && Number.isInteger(y * GRID), `chain ${index}: vertex off the 1/GRID lattice`);
      if (c.onFrame) check(x === 0 || x === W || y === 0 || y === H, `chain ${index}: frame chain left the frame`);
    }
    if (c.onFrame) check(c.left === EXTERIOR || c.right === EXTERIOR, `chain ${index}: frame chain without an exterior side`);
  });

  // Each chain is walked once forward by the region on its right and once reversed by the
  // region on its left; a side that faces the exterior is walked by nobody.
  const uses = chainUses(p);
  p.chains.forEach((c, i) => {
    check(uses.forward[i] === (c.right === EXTERIOR ? 0 : 1), `chain ${i}: walked forward ${uses.forward[i]} times`);
    check(uses.reversed[i] === (c.left === EXTERIOR ? 0 : 1), `chain ${i}: walked reversed ${uses.reversed[i]} times`);
  });

  // Rings: consecutive steps join at a node; the region is on the right of every step; outer
  // rings are clockwise on screen (positive), holes anticlockwise; holes lie inside the outer
  // ring and outside each other.
  let total = 0;
  p.regions.forEach((region, index) => {
    const rings = [region.outer, ...region.holes];
    const polys = regionRings(p, region);
    let area = 0;
    rings.forEach((ring, k) => {
      const steps = ring.steps;
      steps.forEach((s, i) => {
        const c = p.chains[s.chain]!;
        const t = steps[(i + 1) % steps.length]!;
        const d = p.chains[t.chain]!;
        check((s.reversed ? c.left : c.right) === index, `region ${index}: not on the right of chain ${s.chain}`);
        check((s.reversed ? c.a : c.b) === (t.reversed ? d.b : d.a), `region ${index}: ring broken after chain ${s.chain}`);
      });
      const a = polyArea(polys[k]!);
      check(Math.abs(a - ring.area) < 1e-6 * (1 + Math.abs(a)), `region ${index}: ring area ${ring.area} but polygon ${a}`);
      check(Math.abs(signedArea(polys[k]!) - a) < 1e-6 * (1 + Math.abs(a)), `region ${index}: signedArea disagrees`);
      if (k === 0) check(a > 0, `region ${index}: outer ring not clockwise`);
      else {
        check(a < 0, `region ${index}: hole ${k} not anticlockwise`);
        check(pointInPolygon(polys[0]!, polys[k]![0]!, polys[k]![1]!), `region ${index}: hole ${k} outside the outer ring`);
        for (let other = 1; other < polys.length; other++) {
          if (other !== k) check(!pointInPolygon(polys[other]!, polys[k]![0]!, polys[k]![1]!), `region ${index}: hole ${k} inside hole ${other}`);
        }
      }
      area += a;
    });
    check(Math.abs(area - region.area) < 1e-6 * (1 + area), `region ${index}: area ${region.area} but rings give ${area}`);
    check(region.area > 0, `region ${index}: no area`);
    check(region.label !== OUTSIDE, `region ${index}: labelled OUTSIDE`);
    total += region.area;
  });

  // The regions together are the sheet outline, and for an unmasked image the whole frame.
  let outline = 0;
  for (const piece of p.outline) {
    outline += piece.area;
    check(polyArea(ringPoints(p.chains, piece.outer)) > 0, 'outline: outer ring not clockwise');
    for (const hole of piece.holes) check(polyArea(ringPoints(p.chains, hole)) < 0, 'outline: hole not anticlockwise');
    for (const ring of [piece.outer, ...piece.holes]) {
      for (const s of ring.steps) {
        const c = p.chains[s.chain]!;
        check((s.reversed ? c.right : c.left) === EXTERIOR, `outline: chain ${s.chain} has no exterior on its left`);
      }
    }
  }
  check(Math.abs(total - outline) < 1e-6 * (1 + outline), `regions sum to ${total} but the outline is ${outline}`);
  if (nonOutside(img) === W * H) check(Math.abs(total - W * H) < 1e-6 * W * H, `regions sum to ${total}, not ${W * H}`);
  let pixels = 0;
  for (const r of p.regions) pixels += r.pixels;
  check(pixels === nonOutside(img), `pixel counts sum to ${pixels}`);
  expect(problems).toEqual([]);
}

/** No two segments meet except at a shared node, by the grid test and (when small) by brute force. */
function checkNoCrossings(p: Partition): void {
  expect(countCrossings(p)).toBe(0);
  if (segmentCount(p) <= 3000) expect(bruteCrossings(p)).toBe(0);
}

/**
 * How far, in px, the masked edge of the sheet may sit from the pixel edges for given settings.
 * Stated bound: untouched pixel edges do not move; with up to four passes a boundary moves by
 * less than one pixel plus the simplification tolerance. Heavier smoothing has no stated bound
 * (-1): there only the tiling of the traced sheet is checked.
 */
function reachFor(smooth: number, simplify: number): number {
  if (smooth === 0 && simplify === 0) return 0;
  return smooth <= 4 ? Math.ceil(simplify) + 1 : -1;
}

/**
 * Point sampling, masked or not: every sample inside the traced sheet lies in exactly one region
 * and none outside it does; and the traced sheet is the image's sheet to within the stated reach.
 */
function checkCoverage(img: LabelImage, p: Partition, smooth: number, simplify: number): void {
  expect(coverageProblems(img, p, reachFor(smooth, simplify), smooth === 0 && simplify === 0)).toEqual([]);
}

describe.each(fixtures)('tracePartition: $name', ({ img }) => {
  it('before smoothing: polygon areas equal pixel counts exactly', () => {
    const p = tracePartition(img, { smooth: 0, simplify: 0 });
    checkStructure(img, p);
    let sum = 0;
    for (const r of p.regions) {
      expect(r.area).toBe(r.pixels);
      sum += r.area;
    }
    expect(sum).toBe(nonOutside(img));
    let outline = 0;
    for (const piece of p.outline) outline += piece.area;
    expect(outline).toBe(nonOutside(img));
    for (const c of p.chains) {
      expect(c.level).toBe(TraceLevel.raw);
      for (const v of c.points) expect(Number.isInteger(v)).toBe(true);
    }
    expect(p.stats.rounds).toBe(0);
    checkNoCrossings(p);
    checkCoverage(img, p, 0, 0);
  });

  it('default smoothing: still a tiling, each region within the stated tolerance', () => {
    const p = tracePartition(img);
    checkStructure(img, p);
    checkNoCrossings(p);
    checkCoverage(img, p, 4, 0.2);
    for (const r of p.regions) {
      const limit = AREA_PER_PERIMETER * perimeter(p, [r.outer, ...r.holes]);
      expect(Math.abs(r.area - r.pixels)).toBeLessThanOrEqual(limit);
    }
  });

  it('heavy smoothing and simplification: no crossings, fallback keeps the topology', () => {
    for (const [smooth, simplify] of [[12, 2], [40, 6], [0, 3], [1, 0]] as const) {
      const p = tracePartition(img, { smooth, simplify });
      checkStructure(img, p);
      checkNoCrossings(p);
      checkCoverage(img, p, smooth, simplify);
    }
  });
});

describe('tracePartition: particular cases', () => {
  it('A B / B A: four regions, the corner is a node of degree four', () => {
    const p = tracePartition(fromRows(['01', '10']), { smooth: 0, simplify: 0 });
    expect(p.regions.length).toBe(4);
    expect(p.regions.map((r) => r.label)).toEqual([0, 1, 1, 0]);
    expect(p.nodes.length).toBe(5);
    expect(p.chains.length).toBe(8);
    const centre = p.nodes.find((n) => n.x === 1 && n.y === 1)!;
    expect(centre.ends.length).toBe(4);
    // Clockwise from east: the far ends are (2,1), (1,2), (0,1), (1,0).
    const far = centre.ends.map((e) => {
      const c = p.chains[e.chain]!;
      const k = e.atStart ? c.points.length - 2 : 0;
      return [c.points[k], c.points[k + 1]];
    });
    expect(far).toEqual([[2, 1], [1, 2], [0, 1], [1, 0]]);
    for (const n of p.nodes) if (n !== centre) expect(n.ends.length).toBe(3);
  });

  it('left and right follow the documented convention', () => {
    // Walking toward +x, the right-hand side is +y (the pixel below the edge).
    const img = fromRows(['0011', '2233']);
    const p = tracePartition(img, { smooth: 0, simplify: 0 });
    const labelAt = (x: number, y: number): number =>
      x < 0 || y < 0 || x >= img.width || y >= img.height ? OUTSIDE : img.data[y * img.width + x]!;
    for (const c of p.chains) {
      const dx = Math.sign(c.points[2]! - c.points[0]!);
      const dy = Math.sign(c.points[3]! - c.points[1]!);
      const x = c.points[0]!;
      const y = c.points[1]!;
      // The unit edge leaving the start point: its right-hand pixel, turning clockwise on screen.
      const right = dx === 1 ? [x, y] : dx === -1 ? [x - 1, y - 1] : dy === 1 ? [x - 1, y] : [x, y - 1];
      const left = dx === 1 ? [x, y - 1] : dx === -1 ? [x - 1, y] : dy === 1 ? [x, y] : [x - 1, y - 1];
      const want = (px: number[]): number => labelAt(px[0]!, px[1]!);
      expect(c.right === EXTERIOR ? OUTSIDE : p.regions[c.right]!.label).toBe(want(right));
      expect(c.left === EXTERIOR ? OUTSIDE : p.regions[c.left]!.label).toBe(want(left));
    }
  });

  it('a region that touches itself diagonally passes that node twice in one ring', () => {
    const img = fromRows(['00000', '01100', '01010', '01110', '00000']);
    for (const opts of [{ smooth: 0, simplify: 0 }, {}]) {
      const p = tracePartition(img, opts);
      const ones = p.regions.filter((r) => r.label === 1);
      expect(ones.length).toBe(1);
      expect(ones[0]!.pixels).toBe(7);
      // The enclosed pixel is reached through the pinch, so it is not a hole of the C shape.
      expect(ones[0]!.holes.length).toBe(0);
      const pinch = p.nodes.findIndex((n) => n.x === 3 && n.y === 2);
      expect(p.nodes[pinch]!.ends.length).toBe(4);
      let visits = 0;
      for (const s of ones[0]!.outer.steps) if ((s.reversed ? p.chains[s.chain]!.b : p.chains[s.chain]!.a) === pinch) visits++;
      expect(visits).toBe(2);
      expect(p.regions.filter((r) => r.label === 0).map((r) => r.pixels).sort((a, b) => a - b)).toEqual([1, 17]);
      checkStructure(img, p);
      checkNoCrossings(p);
    }
  });

  it('one region: a single closed chain on the frame, four corners', () => {
    const p = tracePartition(image(7, 5, () => BARE));
    expect(p.regions.length).toBe(1);
    expect(p.regions[0]!.label).toBe(BARE);
    expect(p.nodes.length).toBe(0);
    expect(p.chains.length).toBe(1);
    expect(p.chains[0]!.onFrame).toBe(true);
    expect(p.chains[0]!.a).toBe(-1);
    expect([...p.chains[0]!.points]).toEqual([0, 0, 7, 0, 7, 5, 0, 5, 0, 0]);
    expect(p.regions[0]!.area).toBe(35);
    expect(p.outline.length).toBe(1);
  });

  it('nothing but OUTSIDE: an empty partition', () => {
    const p = tracePartition(image(6, 4, () => OUTSIDE));
    expect(p.regions.length).toBe(0);
    expect(p.chains.length).toBe(0);
    expect(p.nodes.length).toBe(0);
    expect(p.outline.length).toBe(0);
  });

  it('islands become holes, and holes of holes nest', () => {
    const img = concentric(60, 6, 3);
    const p = tracePartition(img);
    // Every ring but the innermost disc and the cut-off corners has exactly one hole.
    const withHole = p.regions.filter((r) => r.holes.length === 1).length;
    expect(withHole).toBeGreaterThanOrEqual(3);
    for (const r of p.regions) expect(r.holes.length).toBeLessThanOrEqual(1);
    checkStructure(img, p);
  });

  it('chains on the frame stay exactly on it; unmasked, every exterior chain is one', () => {
    const img = blobs(160, 120, 12, 6, 5);
    const p = tracePartition(img);
    let frameLength = 0;
    for (const c of p.chains) {
      const exterior = c.left === EXTERIOR || c.right === EXTERIOR;
      expect(c.onFrame).toBe(exterior);
      if (!exterior) continue;
      expect(c.level).toBe(TraceLevel.raw);
      for (let i = 0; i + 3 < c.points.length; i += 2) {
        frameLength += Math.hypot(c.points[i + 2]! - c.points[i]!, c.points[i + 3]! - c.points[i + 1]!);
      }
    }
    expect(frameLength).toBe(2 * (160 + 120));
    expect(p.outline.length).toBe(1);
    expect(p.outline[0]!.area).toBe(160 * 120);
  });

  it('a chain that runs out to the frame and back keeps its stretch on the frame', () => {
    // The right-hand edge of the middle region is one chain between two nodes that sit a pixel
    // inside the frame, beside two masked pixels. Its straight chord would cut a pixel-wide
    // strip off the sheet, and a tolerance of one pixel allows a simplifier exactly that.
    const img = fromRows(['0000000', '000000#', '1111110', '0000000', '0000000', '1111110', '000000#', '0000000']);
    for (const [smooth, simplify] of [[2, 1], [4, 1.5], [0, 1], [1, 3]] as const) {
      const p = tracePartition(img, { smooth, simplify });
      const a = p.nodes.findIndex((n) => n.x === 6 && n.y === 2);
      const b = p.nodes.findIndex((n) => n.x === 6 && n.y === 6);
      const chain = p.chains.find((c) => (c.a === a && c.b === b) || (c.a === b && c.b === a))!;
      expect(chain.left === EXTERIOR || chain.right === EXTERIOR).toBe(true);
      let onFrame = 0;
      let length = 0;
      for (let i = 0; i < chain.points.length; i += 2) {
        if (chain.points[i] === 7) onFrame++;
        if (i >= 2 && chain.points[i] === 7 && chain.points[i - 2] === 7) length += Math.abs(chain.points[i + 1]! - chain.points[i - 1]!);
      }
      expect(onFrame).toBeGreaterThanOrEqual(2);
      // Four pixel edges of it lie on the frame; rounding the two corners takes about half of
      // one at each end.
      expect(length).toBeGreaterThanOrEqual(2.5);
      const cov = sampleCoverage(p);
      const middle = p.regions.findIndex((r) => r.label === 0 && r.pixels === 16);
      for (const y of [3, 4]) expect(cov.owner[y * 7 + 6]).toBe(middle);
      checkStructure(img, p);
      checkNoCrossings(p);
      checkCoverage(img, p, smooth, simplify);
    }
  });

  it('a circular mask comes out as a smooth circle', () => {
    const size = 240;
    const img = applyMask(image(size, size, () => 2), { kind: 'ellipse' });
    const measure = (p: Partition): { n: number; worst: number; sharpest: number; onFrame: number } => {
      const pts = ringPoints(p.chains, p.outline[0]!.outer);
      const n = pts.length / 2;
      let worst = 0;
      let sharpest = 0;
      let onFrame = 0;
      for (let i = 0; i < n; i++) {
        const x = pts[2 * i]!;
        const y = pts[2 * i + 1]!;
        worst = Math.max(worst, Math.abs(Math.hypot(x - size / 2, y - size / 2) - size / 2));
        if (x === 0 || y === 0 || x === size || y === size) onFrame++;
        const a = (i + n - 1) % n;
        const b = (i + 1) % n;
        const t1 = Math.atan2(y - pts[2 * a + 1]!, x - pts[2 * a]!);
        const t2 = Math.atan2(pts[2 * b + 1]! - y, pts[2 * b]! - x);
        let turn = Math.abs(t2 - t1);
        if (turn > Math.PI) turn = 2 * Math.PI - turn;
        sharpest = Math.max(sharpest, turn);
      }
      return { n, worst, sharpest, onFrame };
    };
    const p = tracePartition(img);
    expect(p.regions.length).toBe(1);
    expect(p.outline.length).toBe(1);
    const m = measure(p);
    // Within half a pixel of the true circle everywhere. A pixel staircase turns by 90 degrees
    // at every step; what is left turns by under 40 at its worst, where the circle is nearly
    // parallel to the pixel rows and one step follows a run of twenty pixels.
    expect(m.worst).toBeLessThan(0.5);
    expect(m.sharpest).toBeLessThan((40 * Math.PI) / 180);
    expect(m.n).toBeGreaterThan(60);
    expect(Math.abs(p.outline[0]!.area - Math.PI * (size / 2) ** 2) / (Math.PI * (size / 2) ** 2)).toBeLessThan(0.003);
    // The circle touches the frame on all four sides and stays exactly on it there.
    expect(m.onFrame).toBeGreaterThanOrEqual(8);
    checkStructure(img, p);
    checkNoCrossings(p);
    // More passes round the remaining steps further.
    const smoother = measure(tracePartition(img, { smooth: 16, simplify: 0.3 }));
    expect(smoother.sharpest).toBeLessThan((30 * Math.PI) / 180);
    expect(smoother.worst).toBeLessThan(0.5);
  });

  it('a mask with a hole: one outline piece with one hole, regions sum to it', () => {
    const img = applyMask(blobs(160, 100, 10, 5, 9), { kind: 'roundRect', radius: 20, hole: { cx: 30, cy: 50, r: 8 } });
    const p = tracePartition(img);
    expect(p.outline.length).toBe(1);
    expect(p.outline[0]!.holes.length).toBe(1);
    const holeArea = -polyArea(ringPoints(p.chains, p.outline[0]!.holes[0]!));
    expect(Math.abs(holeArea - Math.PI * 64) / (Math.PI * 64)).toBeLessThan(0.03);
    expect(Math.abs(p.outline[0]!.area - nonOutside(img)) / nonOutside(img)).toBeLessThan(0.002);
  });

  it('two pieces that touch at a corner are two outline pieces', () => {
    const img = fromRows(['00##', '00##', '##11', '##11']);
    const p = tracePartition(img, { smooth: 0, simplify: 0 });
    expect(p.outline.length).toBe(2);
    expect(p.outline.map((o) => o.area)).toEqual([4, 4]);
    expect(p.nodes.length).toBe(1);
    expect(p.nodes[0]!.ends.length).toBe(4);
    checkStructure(img, p);
  });

  it('falls back per chain: thin threads lose smoothing, broad shapes keep it', () => {
    const p = tracePartition(filaments(128), { smooth: 12, simplify: 2 });
    expect(p.stats.rounds).toBeGreaterThan(1);
    expect(p.stats.levels[TraceLevel.full]).toBeGreaterThan(0);
    const weakened = p.stats.levels.slice(1).reduce((a, b) => a + b, 0);
    expect(weakened).toBeGreaterThan(0);
    expect(p.stats.levels.reduce((a, b) => a + b, 0)).toBe(p.chains.filter((c) => !c.onFrame).length);
    checkNoCrossings(p);
  });

  it('a hole swallowed without any crossing is caught by the containment check', () => {
    // Label 0 above, label 1 below, with a bay of 0 reaching down into 1 and a one-pixel island
    // of 2 at the bottom of the bay. A coarse simplification straightens the 0/1 boundary and
    // would leave the island on the wrong side of it, crossing nothing.
    const img = image(40, 40, (x, y) => {
      if (x === 19 && y === 23) return 2;
      if (y < 20) return 0;
      return x >= 18 && x <= 20 && y <= 24 ? 0 : 1;
    });
    const p = tracePartition(img, { smooth: 0, simplify: 8 });
    const island = p.regions.findIndex((r) => r.label === 2);
    const zero = p.regions.findIndex((r) => r.label === 0);
    expect(p.regions[zero]!.holes.length).toBe(1);
    const boundary = p.chains.find((c) => (c.left === zero && c.right !== island && c.right !== EXTERIOR) || (c.right === zero && c.left !== island && c.left !== EXTERIOR))!;
    expect(boundary.level).toBeGreaterThan(TraceLevel.full);
    checkStructure(img, p);
    checkNoCrossings(p);
    checkCoverage(img, p, 0, 8);
    const cov = sampleCoverage(p);
    expect(cov.owner[23 * 40 + 19]).toBe(island);
  });

  it('is deterministic and leaves its input alone', () => {
    const img = marbled(160, 120, 150, 6, 77);
    const before = img.data.slice();
    const a = tracePartition(img);
    const b = tracePartition(img);
    expect([...img.data]).toEqual([...before]);
    expect(a.chains.length).toBe(b.chains.length);
    a.chains.forEach((c, i) => expect([...c.points]).toEqual([...b.chains[i]!.points]));
    expect(a.regions.map((r) => r.area)).toEqual(b.regions.map((r) => r.area));
  });

  it('reports stage timings only when given a clock, and rejects bad input', () => {
    const img = blobs(64, 64, 6, 4, 2);
    expect(Object.keys(tracePartition(img).stats.ms)).toEqual([]);
    let t = 0;
    const timed = tracePartition(img, { clock: () => (t += 1) });
    expect(Object.keys(timed.stats.ms)).toEqual(['components', 'corners', 'chains', 'rings', 'smooth', 'verify', 'assemble']);
    expect(() => tracePartition({ width: 4, height: 4, data: new Uint8Array(15) })).toThrow(RangeError);
  });
});
