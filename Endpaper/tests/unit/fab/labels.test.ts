// Label-image preparation: masks, the majority filter, speck merging and the counts.

import { describe, expect, it } from 'vitest';
import { applyMask, connectedComponents, labelCounts, mergeSpecks, modeFilter } from '../../../src/core/fab/labels';
import { BARE, OUTSIDE, type LabelImage } from '../../../src/core/types';
import { blobs, fromRows, image, noise, nonOutside } from './helpers';

function rows(img: LabelImage): string[] {
  const out: string[] = [];
  for (let y = 0; y < img.height; y++) {
    let s = '';
    for (let x = 0; x < img.width; x++) {
      const v = img.data[y * img.width + x]!;
      s += v === BARE ? '.' : v === OUTSIDE ? '#' : v.toString(16);
    }
    out.push(s);
  }
  return out;
}

/** Specks that still have somewhere to go: components under minArea with a non-OUTSIDE neighbour of another label. */
function mergeableSpecks(img: LabelImage, minArea: number): number {
  const cc = connectedComponents(img.data, img.width, img.height, true);
  const { width: w, height: h, data } = img;
  let n = 0;
  for (let c = 0; c < cc.count; c++) {
    if (cc.areas[c]! >= minArea) continue;
    let hasNeighbour = false;
    for (let i = cc.starts[c]!; i < cc.starts[c]! + cc.areas[c]!; i++) {
      const p = cc.order[i]!;
      const x = p % w;
      const y = Math.floor(p / w);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const qx = x + dx;
        const qy = y + dy;
        if (qx < 0 || qy < 0 || qx >= w || qy >= h) continue;
        const l = data[qy * w + qx]!;
        if (l !== OUTSIDE && l !== cc.labels[c]) hasNeighbour = true;
      }
    }
    if (hasNeighbour) n++;
  }
  return n;
}

describe('connectedComponents', () => {
  it('treats diagonal neighbours as separate (4-connectivity)', () => {
    const img = fromRows(['01', '10']);
    const cc = connectedComponents(img.data, 2, 2, true);
    expect(cc.count).toBe(4);
    expect([...cc.areas]).toEqual([1, 1, 1, 1]);
  });

  it('groups pixels by component and skips OUTSIDE on request', () => {
    const img = fromRows(['00#1', '0##1', '2221']);
    const skip = connectedComponents(img.data, 4, 3, true);
    expect(skip.count).toBe(3);
    expect([...skip.labels]).toEqual([0, 1, 2]);
    expect([...skip.areas]).toEqual([3, 3, 3]);
    expect(skip.ids[2]).toBe(-1);
    for (let c = 0; c < skip.count; c++) {
      for (let i = skip.starts[c]!; i < skip.starts[c]! + skip.areas[c]!; i++) expect(skip.ids[skip.order[i]!]).toBe(c);
    }
    const all = connectedComponents(img.data, 4, 3, false);
    expect(all.count).toBe(4);
    expect(all.labels[1]).toBe(OUTSIDE);
  });
});

describe('labelCounts', () => {
  it('counts every label, bare paper and outside included', () => {
    const img = fromRows(['00.#', '1..#']);
    const c = labelCounts(img);
    expect(c[0]).toBe(2);
    expect(c[1]).toBe(1);
    expect(c[BARE]).toBe(3);
    expect(c[OUTSIDE]).toBe(2);
    expect(c.reduce((a, b) => a + b, 0)).toBe(8);
  });
});

describe('applyMask', () => {
  const plain = image(120, 80, (x, y) => (x + y) % 5);

  it('rect keeps everything and returns a copy', () => {
    const out = applyMask(plain, { kind: 'rect' });
    expect(out.data).not.toBe(plain.data);
    expect([...out.data]).toEqual([...plain.data]);
  });

  it('ellipse is inscribed: area near pi a b, symmetric, corners gone, centre kept', () => {
    const out = applyMask(plain, { kind: 'ellipse' });
    const kept = nonOutside(out);
    expect(Math.abs(kept - Math.PI * 60 * 40)).toBeLessThan(60);
    expect(out.data[0]).toBe(OUTSIDE);
    expect(out.data[40 * 120 + 60]).toBe(plain.data[40 * 120 + 60]);
    // The widest and tallest rows reach the frame.
    expect(out.data[40 * 120]).not.toBe(OUTSIDE);
    expect(out.data[60]).not.toBe(OUTSIDE);
    for (let y = 0; y < 80; y++) {
      for (let x = 0; x < 120; x++) {
        const a = out.data[y * 120 + x] === OUTSIDE;
        expect(out.data[(79 - y) * 120 + (119 - x)] === OUTSIDE).toBe(a);
      }
    }
  });

  it('a square image gives a circle', () => {
    const out = applyMask(image(101, 101, () => 3), { kind: 'ellipse' });
    for (let y = 0; y < 101; y++) {
      for (let x = 0; x < 101; x++) {
        const inside = Math.hypot(x + 0.5 - 50.5, y + 0.5 - 50.5) <= 50.5;
        expect(out.data[y * 101 + x] !== OUTSIDE).toBe(inside);
      }
    }
  });

  it('roundRect rounds only the corners', () => {
    const r = 20;
    const out = applyMask(plain, { kind: 'roundRect', radius: r });
    const expected = 120 * 80 - (4 - Math.PI) * r * r;
    expect(Math.abs(nonOutside(out) - expected)).toBeLessThan(20);
    expect(out.data[0]).toBe(OUTSIDE);
    expect(out.data[119]).toBe(OUTSIDE);
    expect(out.data[79 * 120]).toBe(OUTSIDE);
    // Edge midpoints are untouched.
    expect(out.data[60]).not.toBe(OUTSIDE);
    expect(out.data[40 * 120]).not.toBe(OUTSIDE);
    expect(out.data[r * 120 + r]).not.toBe(OUTSIDE);
  });

  it('roundRect clamps an oversized radius to a stadium', () => {
    const out = applyMask(plain, { kind: 'roundRect', radius: 1000 });
    const expected = 40 * 80 + Math.PI * 40 * 40;
    expect(Math.abs(nonOutside(out) - expected)).toBeLessThan(40);
  });

  it('cuts a circular hole, on any shape, and never restores OUTSIDE', () => {
    const hole = { cx: 30, cy: 25, r: 8 };
    for (const kind of ['rect', 'roundRect', 'ellipse'] as const) {
      const out = applyMask(plain, { kind, radius: 10, hole });
      let cut = 0;
      for (let y = 0; y < 80; y++) {
        for (let x = 0; x < 120; x++) {
          const inHole = Math.hypot(x + 0.5 - hole.cx, y + 0.5 - hole.cy) < hole.r;
          if (inHole) {
            expect(out.data[y * 120 + x]).toBe(OUTSIDE);
            cut++;
          }
        }
      }
      expect(Math.abs(cut - Math.PI * 64)).toBeLessThan(12);
    }
    const already = applyMask(applyMask(plain, { kind: 'ellipse' }), { kind: 'rect' });
    expect(already.data[0]).toBe(OUTSIDE);
  });
});

describe('modeFilter', () => {
  it('removes a line one pixel wide and a lone pixel, and keeps broad shapes', () => {
    const img = image(40, 40, (x, y) => (x === 20 ? 1 : x === 5 && y === 5 ? 2 : y >= 28 ? 3 : 0));
    const out = modeFilter(img, 2);
    const c = labelCounts(out);
    expect(c[1]).toBe(0);
    expect(c[2]).toBe(0);
    // The broad band keeps its straight edge except where the thin line crossed it.
    expect(Math.abs(c[3]! - 12 * 40)).toBeLessThanOrEqual(8);
    expect(out.data[35 * 40 + 10]).toBe(3);
  });

  it('removes a straight band narrower than the radius, keeps one as wide', () => {
    // A band of width w fills about 2 r w of the disc's pi r^2, so it loses the vote somewhere
    // below w = r; on the pixel grid the last width to go is r - 1 for these radii.
    for (const [width, radius, survives] of [[2, 3, false], [3, 3, true], [4, 5, false], [5, 5, true], [8, 3, true]] as const) {
      const img = image(60, 60, (x) => (x >= 30 && x < 30 + width ? 1 : 0));
      const out = modeFilter(img, radius);
      expect(labelCounts(out)[1]! > 0).toBe(survives);
    }
  });

  it('never changes OUTSIDE and never lets it win', () => {
    // A thin rim of ink around a large masked hole: OUTSIDE fills most of every window.
    const img = applyMask(image(41, 41, () => 4), { kind: 'rect', hole: { cx: 20.5, cy: 20.5, r: 17 } });
    const out = modeFilter(img, 4);
    for (let i = 0; i < img.data.length; i++) {
      expect(out.data[i] === OUTSIDE).toBe(img.data[i] === OUTSIDE);
      if (img.data[i] !== OUTSIDE) expect(out.data[i]).toBe(4);
    }
  });

  it('keeps the pixel on a tie, returns a copy for radius below 1, and is deterministic', () => {
    const half = image(20, 20, (x) => (x < 10 ? 0 : 1));
    expect(rows(modeFilter(half, 3))).toEqual(rows(half));
    const copy = modeFilter(half, 0.5);
    expect(copy.data).not.toBe(half.data);
    expect([...copy.data]).toEqual([...half.data]);
    const noisy = noise(48, 48, 6, 7);
    expect([...modeFilter(noisy, 2).data]).toEqual([...modeFilter(noisy, 2).data]);
  });

  it('matches a brute-force majority vote', () => {
    const img = applyMask(noise(31, 27, 4, 21), { kind: 'ellipse' });
    const radius = 2.5;
    const out = modeFilter(img, radius);
    for (let y = 0; y < img.height; y++) {
      for (let x = 0; x < img.width; x++) {
        const own = img.data[y * img.width + x]!;
        if (own === OUTSIDE) {
          expect(out.data[y * img.width + x]).toBe(OUTSIDE);
          continue;
        }
        const votes = new Map<number, number>();
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (dx * dx + dy * dy > radius * radius) continue;
            const xx = x + dx;
            const yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= img.width || yy >= img.height) continue;
            const l = img.data[yy * img.width + xx]!;
            if (l !== OUTSIDE) votes.set(l, (votes.get(l) ?? 0) + 1);
          }
        }
        let best = own;
        for (const [l, n] of [...votes].sort((a, b) => a[0] - b[0])) if (n > votes.get(best)!) best = l;
        expect(out.data[y * img.width + x]).toBe(best);
      }
    }
  });
});

describe('mergeSpecks', () => {
  it('gives a speck to the neighbour with the longest shared border', () => {
    // The 2 touches label 0 along one edge and label 1 along three.
    const img = fromRows(['00000', '00110', '00210', '00110', '00000']);
    expect(rows(mergeSpecks(img, 2))).toEqual(['00000', '00110', '00110', '00110', '00000']);
    // Three edges against 0, one against 1.
    const other = fromRows(['0011', '0211', '0011']);
    expect(rows(mergeSpecks(other, 2))).toEqual(['0011', '0011', '0011']);
    // Two edges against each: the tie goes to the lower label.
    const tie = fromRows(['011', '021', '001']);
    expect(rows(mergeSpecks(tie, 2))).toEqual(['011', '001', '001']);
  });

  it('never merges into OUTSIDE and leaves OUTSIDE alone', () => {
    const img = fromRows(['#####', '#2#00', '###00', '1#000']);
    const out = mergeSpecks(img, 5);
    // The 2 and the 1 have no neighbour except OUTSIDE and the frame: they stay.
    expect(rows(out)).toEqual(rows(img));
    const beside = fromRows(['##0000', '#20000', '##0000']);
    expect(rows(mergeSpecks(beside, 3))).toEqual(['##0000', '#00000', '##0000']);
  });

  it('absorbs chains of specks until none is left that could be', () => {
    const img = fromRows(['0000000', '0123450', '0000000']);
    const out = mergeSpecks(img, 3);
    expect(labelCounts(out)[0]).toBe(21);
    for (const [seed, minArea] of [[3, 4], [4, 12], [5, 40]] as const) {
      const noisy = applyMask(noise(64, 48, 5, seed), { kind: 'ellipse', hole: { cx: 20, cy: 20, r: 6 } });
      const merged = mergeSpecks(noisy, minArea);
      expect(mergeableSpecks(merged, minArea)).toBe(0);
      expect(nonOutside(merged)).toBe(nonOutside(noisy));
      for (let i = 0; i < noisy.data.length; i++) expect(merged.data[i] === OUTSIDE).toBe(noisy.data[i] === OUTSIDE);
    }
  });

  it('leaves an image without specks unchanged and does not touch its input', () => {
    const img = blobs(96, 96, 4, 6, 12);
    const before = img.data.slice();
    const out = mergeSpecks(img, 2);
    expect([...img.data]).toEqual([...before]);
    expect(mergeableSpecks(out, 2)).toBe(0);
    expect(rows(mergeSpecks(img, 0))).toEqual(rows(img));
  });

  it('a whole image smaller than minArea stays as it is', () => {
    const img = fromRows(['00', '00']);
    expect(rows(mergeSpecks(img, 100))).toEqual(['00', '00']);
  });
});
