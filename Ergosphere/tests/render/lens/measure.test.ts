// The shadow measurement on pictures made here, where the answer is known.
import { describe, expect, it } from 'vitest';
import { measureShadow, pixelsPerM } from '../../../src/render/lens/measure';

/** A lit picture with a dark ellipse, as 8-bit RGBA. */
function picture(width: number, height: number, cx: number, cy: number, rx: number, ry: number, lit = 200): Uint8ClampedArray {
  const data = new Uint8ClampedArray(4 * width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (x + 0.5 - cx) / rx;
      const dy = (y + 0.5 - cy) / ry;
      const v = dx * dx + dy * dy < 1 ? 0 : lit;
      data.set([v, v, v, 255], 4 * (y * width + x));
    }
  }
  return data;
}

describe('measureShadow', () => {
  it('finds a round shadow: its size to a pixel, its diameter from the area to a tenth, its centre to a hundredth', () => {
    const m = measureShadow(picture(256, 200, 130.3, 96.7, 41.5, 41.5), 256, 200);
    expect(m.found).toBe(true);
    expect(m.clipped).toBe(false);
    expect(Math.abs(m.width - 83)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.height - 83)).toBeLessThanOrEqual(1);
    expect(m.diameter).toBeCloseTo(83, 0);
    expect(Math.abs(m.diameter - 83)).toBeLessThan(0.15);
    expect(m.centerX).toBeCloseTo(130.3, 1);
    expect(m.centerY).toBeCloseTo(96.7, 1);
    expect(m.maxX - m.minX).toBe(m.width);
    expect(m.maxY - m.minY).toBe(m.height);
  });

  it('reports width and height separately for a flattened shadow', () => {
    const m = measureShadow(picture(300, 300, 150, 150, 60, 35), 300, 300);
    expect(Math.abs(m.width - 120)).toBeLessThanOrEqual(1);
    expect(Math.abs(m.height - 70)).toBeLessThanOrEqual(1);
    expect(m.area).toBeGreaterThan(Math.PI * 60 * 35 * 0.98);
    expect(m.area).toBeLessThan(Math.PI * 60 * 35 * 1.02);
  });

  it('takes the region at the seed and ignores other dark regions', () => {
    const data = picture(200, 100, 50, 50, 20, 20);
    // A second dark patch that does not touch the first.
    for (let y = 30; y < 70; y++) for (let x = 140; x < 190; x++) data.set([0, 0, 0, 255], 4 * (y * 200 + x));
    const left = measureShadow(data, 200, 100, { seedX: 50, seedY: 50 });
    expect(Math.abs(left.width - 40)).toBeLessThanOrEqual(1);
    const right = measureShadow(data, 200, 100, { seedX: 165, seedY: 50 });
    expect(right.width).toBe(50);
    expect(right.height).toBe(40);
    expect(right.area).toBe(2000);
  });

  it('searches near the seed, and says so when there is nothing dark there', () => {
    const data = picture(200, 200, 100, 100, 10, 10);
    expect(measureShadow(data, 200, 200, { seedX: 100 + 14, seedY: 100 }).found).toBe(true);
    expect(measureShadow(data, 200, 200, { seedX: 20, seedY: 20, search: 5 }).found).toBe(false);
    expect(measureShadow(picture(64, 64, 32, 32, 0.1, 0.1), 64, 64).found).toBe(false);
  });

  it('flags a shadow that runs off the picture', () => {
    expect(measureShadow(picture(100, 100, 50, 50, 80, 30), 100, 100).clipped).toBe(true);
  });

  it('reads float pictures with their own threshold and treats values that are not numbers as lit', () => {
    const data = new Float32Array(4 * 32 * 32).fill(1);
    for (let y = 10; y < 20; y++) for (let x = 12; x < 22; x++) data.fill(0, 4 * (y * 32 + x), 4 * (y * 32 + x) + 3);
    data[4 * (15 * 32 + 16)] = Number.NaN;
    const m = measureShadow(data, 32, 32, { seedX: 14, seedY: 12 });
    expect(m.area).toBe(99);
    expect(m.width).toBe(10);
  });

  it('refuses a picture that is too short for its size', () => {
    expect(measureShadow(new Uint8ClampedArray(16), 10, 10).found).toBe(false);
    expect(measureShadow(new Uint8ClampedArray(0), 0, 0).found).toBe(false);
  });
});

describe('pixelsPerM', () => {
  it('is the picture height over the height of the view at the hole, at the centre', () => {
    // From 1,000 M with the view 16 M tall at the hole, in 512 rows: 32 pixels per M.
    const fovY = 2 * Math.atan(8 / 1000);
    expect(pixelsPerM(1000, fovY, 512)).toBeCloseTo(32, 9);
    expect(pixelsPerM(0, fovY, 512)).toBe(0);
  });
});
