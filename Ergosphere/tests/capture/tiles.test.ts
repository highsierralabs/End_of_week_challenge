// Tiles of a photo (plan T32): they cover the photo once, their margins stay inside it, and the
// window arithmetic gives every pixel of a tile the ray of the same pixel of the whole picture.
import { describe, expect, it } from 'vitest';
import { placeTile, planTiles, windowView } from '../../src/capture/tiles';

describe('planTiles', () => {
  for (const [w, h, side, margin] of [
    [7680, 4320, 2048, 160],
    [3840, 2160, 1024, 128],
    [1000, 3000, 512, 64],
    [17, 9, 2048, 160],
  ] as const) {
    it(`covers ${w} x ${h} exactly once with tiles of at most ${side}`, () => {
      const plan = planTiles(w, h, side, margin);
      const hits = new Uint8Array(w * h);
      for (const t of plan.tiles) {
        expect(t.drawWidth).toBeLessThanOrEqual(side);
        expect(t.drawHeight).toBeLessThanOrEqual(side);
        expect(t.drawX).toBeGreaterThanOrEqual(0);
        expect(t.drawY).toBeGreaterThanOrEqual(0);
        expect(t.drawX + t.drawWidth).toBeLessThanOrEqual(w);
        expect(t.drawY + t.drawHeight).toBeLessThanOrEqual(h);
        // The core sits inside the drawn window, with the full margin wherever the photo allows it.
        expect(t.x - t.drawX).toBe(Math.min(margin, t.x));
        expect(t.y - t.drawY).toBe(Math.min(margin, t.y));
        for (let y = t.y; y < t.y + t.height; y++) for (let x = t.x; x < t.x + t.width; x++) hits[y * w + x]!++;
      }
      expect(hits.every((n) => n === 1)).toBe(true);
      // Bands are rows of tiles of one height, in order.
      for (let b = 0; b < plan.bands; b++) {
        const band = plan.tiles.filter((t) => t.band === b);
        expect(new Set(band.map((t) => t.y)).size).toBe(1);
        expect(new Set(band.map((t) => t.height)).size).toBe(1);
      }
    });
  }

  it('cuts an 8K photo into 15 tiles of 2048 with a 160 px margin', () => {
    expect(planTiles(7680, 4320, 2048, 160).tiles.length).toBe(15);
  });
});

describe('windowView', () => {
  // The camera contract (src/contracts/render.ts, CameraState.tetrad): a pixel at normalised
  // offsets (x, y) looks along forward + x tan(fovX/2) right + y tan(fovY/2) up, with
  // tan(fovX/2) = aspect tan(fovY/2). The lens stage forms x, y as
  // (gl_FragCoord + jitter) / resolution * 2 - 1 (src/render/lens/lens.glsl.ts, main).
  const dir = (fx: number, fy: number, w: number, h: number, fovY: number): [number, number] => {
    const t = Math.tan(fovY / 2);
    return [(fx / w * 2 - 1) * (w / h) * t, (fy / h * 2 - 1) * t];
  };

  it('gives each tile pixel the ray of the whole picture pixel it stands for', () => {
    const W = 7680;
    const H = 4320;
    const fovY = 0.9;
    let worst = 0;
    for (const t of planTiles(W, H, 2048, 160).tiles) {
      const v = windowView(W, H, fovY, t.drawX, t.drawY, t.drawWidth, t.drawHeight);
      for (const [q, r] of [[0, 0], [t.drawWidth - 1, 0], [0, t.drawHeight - 1], [t.drawWidth - 1, t.drawHeight - 1], [313, 77]] as const) {
        // Tile pixel (q, r), GL: from the window's bottom-left corner.
        const [ax, ay] = dir(q + 0.5 + v.shiftX, r + 0.5 + v.shiftY, t.drawWidth, t.drawHeight, v.fovY);
        const X = t.drawX + q;
        const Ygl = H - (t.drawY + t.drawHeight) + r;
        const [bx, by] = dir(X + 0.5, Ygl + 0.5, W, H, fovY);
        worst = Math.max(worst, Math.abs(ax - bx), Math.abs(ay - by));
      }
    }
    expect(worst).toBeLessThan(1e-12);
  });

  it('puts a rasterized point of the whole picture on the right tile pixel through the viewport', () => {
    const W = 3840;
    const H = 2160;
    const t = planTiles(W, H, 1024, 128).tiles[7]!;
    const v = windowView(W, H, 1, t.drawX, t.drawY, t.drawWidth, t.drawHeight);
    // A point at whole-picture pixel (px, py) (GL) has NDC px / W * 2 - 1; the viewport maps it to
    // (ndc + 1) / 2 * W + viewportX in the tile's framebuffer.
    const px = t.drawX + 10.25;
    const py = H - (t.drawY + t.drawHeight) + 20.5;
    const ndcX = px / W * 2 - 1;
    const ndcY = py / H * 2 - 1;
    expect((ndcX + 1) / 2 * W + v.viewportX).toBeCloseTo(10.25, 9);
    expect((ndcY + 1) / 2 * H + v.viewportY).toBeCloseTo(20.5, 9);
  });

  it('keeps the field of view of a window that is the whole picture', () => {
    const v = windowView(1920, 1080, 0.8, 0, 0, 1920, 1080);
    expect(v.fovY).toBeCloseTo(0.8, 12);
    expect(v.shiftX).toBe(0);
    expect(v.shiftY).toBe(0);
  });
});

describe('placeTile', () => {
  it('copies the core of a tile into its band as RGB', () => {
    const plan = planTiles(40, 30, 24, 4);
    const W = 40;
    const t = plan.tiles.find((x) => x.band === 1 && x.x > 0)!;
    const bandH = t.height;
    const band = new Uint8Array(W * bandH * 3);
    const rgba = new Uint8ClampedArray(t.drawWidth * t.drawHeight * 4);
    // Each texel holds its photo coordinates.
    for (let r = 0; r < t.drawHeight; r++) for (let c = 0; c < t.drawWidth; c++) {
      const i = (r * t.drawWidth + c) * 4;
      rgba[i] = t.drawX + c;
      rgba[i + 1] = t.drawY + r;
      rgba[i + 2] = 7;
      rgba[i + 3] = 255;
    }
    placeTile(t, rgba, band, W, t.y);
    for (let r = 0; r < t.height; r++) for (let c = t.x; c < t.x + t.width; c++) {
      const j = (r * W + c) * 3;
      expect([band[j], band[j + 1], band[j + 2]]).toEqual([c, t.y + r, 7]);
    }
  });
});
