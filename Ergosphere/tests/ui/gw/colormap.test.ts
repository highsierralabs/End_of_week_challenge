// The spectrogram's colour map (plan T27): lightness rises at every entry and in nearly even
// steps, so amplitude reads as brightness for any visitor and in greyscale.
//
// The one thing to know before changing anything: lightness is measured here independently of
// how the map was built, by CIE 1976 L* of the sRGB colour (IEC 61966-2-1 decoding, the sRGB
// luminance weights 0.2126, 0.7152, 0.0722, and L* = 116 (Y)^(1/3) - 16 above 0.008856).
import { describe, expect, it } from 'vitest';
import { COLORMAP_SIZE, colormapTable, encodeSrgb, oklabToLinearSrgb } from '../../../src/ui/gw/colormap';

const decode = (v: number) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
function lightness(r: number, g: number, b: number): number {
  const Y = 0.2126 * decode(r / 255) + 0.7152 * decode(g / 255) + 0.0722 * decode(b / 255);
  return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
}

describe('the colour map', () => {
  it('turns OKLab white into sRGB white', () => {
    const w = oklabToLinearSrgb(1, 0, 0);
    for (const c of w) expect(c).toBeCloseTo(1, 6);
    expect(encodeSrgb(1)).toBeCloseTo(1, 12);
    expect(encodeSrgb(0)).toBe(0);
  });

  it('rises in lightness at every entry, in nearly even steps, from dark to bright', () => {
    const t = colormapTable();
    expect(t.length).toBe(4 * COLORMAP_SIZE);
    const L: number[] = [];
    for (let i = 0; i < COLORMAP_SIZE; i++) L.push(lightness(t[4 * i]!, t[4 * i + 1]!, t[4 * i + 2]!));
    // Compare steps over 16 entries, so that rounding to bytes does not dominate.
    const steps: number[] = [];
    for (let i = 16; i < COLORMAP_SIZE; i += 16) steps.push(L[i]! - L[i - 16]!);
    console.log(`colour map: L* from ${L[0]!.toFixed(1)} to ${L[COLORMAP_SIZE - 1]!.toFixed(1)}; steps of 16 entries ${Math.min(...steps).toFixed(2)} to ${Math.max(...steps).toFixed(2)}`);
    expect(L[0]!).toBeLessThan(10);
    expect(L[COLORMAP_SIZE - 1]!).toBeGreaterThan(92);
    for (const s of steps) expect(s).toBeGreaterThan(0);
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(1.6);
    for (let i = 4; i < COLORMAP_SIZE; i += 4) expect(L[i]!).toBeGreaterThan(L[i - 4]!);
  });
});
