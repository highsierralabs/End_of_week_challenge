// The stars as points (plan T05 rev 3): the lookup table finds every star that can light a
// direction, a star drawn from it holds its flux, the cap per bin drops nothing from the
// catalogue that ships, and the bins agree with the cube's own face rule.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { parseStars } from '../../../src/render/sky/catalog';
import { dirToCube } from '../../../src/render/sky/cubemap';
import { STAR_POINT_BIN_MAX, STAR_POINT_GRID, STAR_POINT_REACH, buildStarPoints, startStarPoints, starPointBin, starPointSigmaOk, starPoints } from '../../../src/render/sky/points';
import { buildStarAttributes, starRadiance } from '../../../src/render/sky/splat';

const bright = buildStarAttributes(parseStars(readFileSync(new URL('../../../public/data/stars.bin', import.meta.url))));
const faint = buildStarAttributes(parseStars(gunzipSync(readFileSync(new URL('../../../public/data/stars-faint.bin.gz', import.meta.url)))));
const table = buildStarPoints([bright, faint]);

/** Every star's radiance at (x, y, z), by brute force over the whole catalogue. */
function bruteForce(x: number, y: number, z: number, sigma: number): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (const s of [bright, faint]) {
    for (let i = 0; i < s.count; i++) {
      const dx = x - s.dir[3 * i]!;
      const dy = y - s.dir[3 * i + 1]!;
      const dz = z - s.dir[3 * i + 2]!;
      const r = starRadiance(dx * dx + dy * dy + dz * dz, sigma);
      if (r === 0) continue;
      out[0] += r * s.flux[3 * i]!;
      out[1] += r * s.flux[3 * i + 1]!;
      out[2] += r * s.flux[3 * i + 2]!;
    }
  }
  return out;
}

describe('the point table of the stars that ship', () => {
  it('lists every star, with no bin over the cap', () => {
    console.log(`point table: ${bright.count + faint.count} stars, ${table.entryCount} entries, fullest bin ${table.binMax}, dropped ${table.dropped}, ${(table.index.byteLength + table.entries.byteLength) / 1e6} MB`);
    expect(table.dropped).toBe(0);
    expect(table.binMax).toBeLessThanOrEqual(STAR_POINT_BIN_MAX);
    expect(table.entryCount).toBeGreaterThanOrEqual(bright.count + faint.count);
  });

  it('gives what a sum over the whole catalogue gives, near stars and across face edges', () => {
    const sigma = STAR_POINT_REACH / 4;
    let worst = 0;
    let checked = 0;
    // Directions a little off real stars (where the answer is not zero), including stars near a
    // face's edge or corner.
    for (let i = 0; i < bright.count; i += 37) {
      const x0 = bright.dir[3 * i]!;
      const y0 = bright.dir[3 * i + 1]!;
      const z0 = bright.dir[3 * i + 2]!;
      for (const [a, b] of [[0, 0], [0.7, 0.4], [-0.9, 0.2], [0.1, -0.95]] as const) {
        const x = x0 + a * 2 * sigma;
        const y = y0 + b * 2 * sigma;
        const z = z0 - (a + b) * sigma;
        const n = Math.hypot(x, y, z);
        const got = starPoints(table, x / n, y / n, z / n, sigma);
        const want = bruteForce(x / n, y / n, z / n, sigma);
        const scale = Math.max(want[0] + want[1] + want[2], 1e-30);
        worst = Math.max(worst, Math.abs(got[0] + got[1] + got[2] - (want[0] + want[1] + want[2])) / scale);
        checked++;
      }
    }
    console.log(`point table against brute force: ${checked} directions, worst relative difference ${worst.toExponential(2)}`);
    expect(worst).toBeLessThan(1e-6);
  });

  it('holds a star\'s flux at any width the table can draw', () => {
    // Sirius-like: the brightest star of the file, integrated on a fine grid on its tangent plane.
    let best = 0;
    for (let i = 1; i < bright.count; i++) if (bright.flux[3 * i + 1]! > bright.flux[3 * best + 1]!) best = i;
    const s = [bright.dir[3 * best]!, bright.dir[3 * best + 1]!, bright.dir[3 * best + 2]!];
    const ref = Math.abs(s[2]!) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const e1 = [ref[1]! * s[2]! - ref[2]! * s[1]!, ref[2]! * s[0]! - ref[0]! * s[2]!, ref[0]! * s[1]! - ref[1]! * s[0]!];
    const n1 = Math.hypot(e1[0]!, e1[1]!, e1[2]!);
    const u = e1.map((v) => v / n1);
    const w = [s[1]! * u[2]! - s[2]! * u[1]!, s[2]! * u[0]! - s[0]! * u[2]!, s[0]! * u[1]! - s[1]! * u[0]!];
    for (const sigma of [2e-4, 6e-4, STAR_POINT_REACH / 4]) {
      expect(starPointSigmaOk(sigma)).toBe(true);
      const step = sigma / 8;
      const reach = 4.2 * sigma;
      let sum = 0;
      let others = 0;
      for (let a = -reach; a <= reach; a += step) {
        for (let b = -reach; b <= reach; b += step) {
          const d = [0, 1, 2].map((k) => s[k]! + a * u[k]! + b * w[k]!);
          const n = Math.hypot(d[0]!, d[1]!, d[2]!);
          // The tangent plane's area element, projected onto the sphere: 1 / n^3.
          const da = (step * step) / (n * n * n);
          sum += starPoints(table, d[0]! / n, d[1]! / n, d[2]! / n, sigma)[1] * da;
          others += bruteForce(d[0]! / n, d[1]! / n, d[2]! / n, sigma)[1] * da;
        }
      }
      const flux = bright.flux[3 * best + 1]!;
      console.log(`flux held at sigma ${sigma}: ${(sum / flux).toFixed(5)} of the star's (with neighbours ${(others / flux).toFixed(5)})`);
      expect(Math.abs(sum - others) / others).toBeLessThan(1e-6);
      expect(sum / flux).toBeGreaterThan(0.99);
      expect(sum / flux).toBeLessThan(1.02);
    }
  });
});

describe('starPointBin', () => {
  it('follows the cube\'s face rule', () => {
    let seed = 7;
    const rnd = (): number => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647 - 0.5;
    };
    for (let k = 0; k < 2000; k++) {
      const v: [number, number, number] = [rnd(), rnd(), rnd()];
      const bin = starPointBin(...v);
      const place = dirToCube(v);
      const g = STAR_POINT_GRID;
      expect(Math.floor(bin / (g * g))).toBe(place.face);
      expect(bin % g).toBe(Math.min(Math.floor(place.s * g), g - 1));
      expect(Math.floor((bin % (g * g)) / g)).toBe(Math.min(Math.floor(place.t * g), g - 1));
    }
  });
});

// Rev 5 (backlog D4): the table is built in slices between frames after the first picture.
describe('the table built a slice at a time', () => {
  it('is the same table as the one built in one go, however small the slices', () => {
    const builder = startStarPoints([bright, faint]);
    expect(() => builder.result()).toThrow();
    let slices = 0;
    // A deadline already past: every call does the least it can (one look at the clock's worth).
    while (!builder.step(-Infinity)) slices++;
    const sliced = builder.result();
    expect(slices).toBeGreaterThan(10);
    expect(sliced.entryCount).toBe(table.entryCount);
    expect(sliced.binMax).toBe(table.binMax);
    expect(sliced.dropped).toBe(table.dropped);
    expect(sliced.indexRows).toBe(table.indexRows);
    expect(sliced.entryRows).toBe(table.entryRows);
    expect(Buffer.from(sliced.index.buffer).equals(Buffer.from(table.index.buffer))).toBe(true);
    expect(Buffer.from(sliced.entries.buffer).equals(Buffer.from(table.entries.buffer))).toBe(true);
  });
});
