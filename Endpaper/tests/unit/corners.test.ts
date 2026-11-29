import { describe, expect, it } from 'vitest';
import { crossings, uncross } from '../../src/core/corners';
import { makeRng } from '../../src/core/rng';
import { BARE, OUTSIDE, type LabelImage } from '../../src/core/types';

const image = (rows: string[]): LabelImage => {
  const width = rows[0]!.length;
  const data = new Uint8Array(width * rows.length);
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    data[y * width + x] = ch === '#' ? OUTSIDE : ch === '.' ? BARE : Number(ch);
  }));
  return { width, height: rows.length, data };
};

describe('corners where four shapes meet', () => {
  it('are counted', () => {
    expect(crossings(image(['01', '10']))).toBe(1);
    expect(crossings(image(['01', '23']))).toBe(1);
    expect(crossings(image(['0#', '#0']))).toBe(1);
    expect(crossings(image(['00', '11']))).toBe(0);
    expect(crossings(image(['01', '11']))).toBe(0);
    expect(crossings(image(['0']))).toBe(0);
  });

  it('are opened by moving one pixel', () => {
    for (const rows of [['01', '10'], ['01', '23'], ['0.', '.0'], ['0101', '1010', '0101']]) {
      const out = uncross(image(rows));
      expect(out.left).toBe(0);
      expect(crossings(out.image)).toBe(0);
      expect(out.changed).toBeGreaterThan(0);
    }
  });

  it('never invent a label, and take a pixel out only where the outside is on both sides of it', () => {
    const a = uncross(image(['0#', '#0']));
    expect(crossings(a.image)).toBe(0);
    // One of the two ink pixels has gone to the outside; the mask itself has lost nothing.
    expect([...a.image.data].filter((v) => v === 0)).toHaveLength(1);
    expect([...a.image.data].filter((v) => v === OUTSIDE)).toHaveLength(3);
    const b = uncross(image(['01', '10']));
    expect(new Set(b.image.data)).toEqual(new Set([0, 1]));
  });

  it('leave an image without such corners exactly as it was', () => {
    const img = image(['0011', '0011', '2233', '2233'].map((r) => r.replace(/3/g, '2')));
    const out = uncross(img);
    expect(out.changed).toBe(0);
    expect([...out.image.data]).toEqual([...img.data]);
  });

  it('clear a noisy picture in a few passes, changing a small share of it', () => {
    const rng = makeRng(9);
    const w = 160;
    const h = 120;
    const data = new Uint8Array(w * h);
    // Blobs of six inks, with a round mask: plenty of corners to open.
    const seeds = Array.from({ length: 180 }, () => ({ x: rng.range(0, w), y: rng.range(0, h), l: rng.int(6) }));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const outside = ((x - w / 2) / (w / 2)) ** 2 + ((y - h / 2) / (h / 2)) ** 2 > 1;
        let best = 0;
        let bd = Infinity;
        for (const s of seeds) {
          const dd = (s.x - x) ** 2 + (s.y - y) ** 2 + rng.range(0, 40);
          if (dd < bd) { bd = dd; best = s.l; }
        }
        data[y * w + x] = outside ? OUTSIDE : best;
      }
    }
    const img: LabelImage = { width: w, height: h, data };
    expect(crossings(img)).toBeGreaterThan(50);
    const out = uncross(img);
    expect(out.left).toBe(0);
    expect(crossings(out.image)).toBe(0);
    let differ = 0;
    for (let i = 0; i < data.length; i++) if (out.image.data[i] !== data[i]) differ++;
    expect(differ).toBeLessThan(0.2 * w * h);
    // The mask only ever shrinks.
    for (let i = 0; i < data.length; i++) if (data[i] === OUTSIDE) expect(out.image.data[i]).toBe(OUTSIDE);
  });
});
