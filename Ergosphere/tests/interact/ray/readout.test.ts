// The ray tool's read-out (plan T20 Rev 5): angles in the sky's usual notation, and when the
// palette points at the photon sub-rings.
import { describe, expect, it } from 'vitest';
import { circledIn, decText, degreesText, isSubring, raText, rayLines } from '../../../src/interact/ray/readout';
import { tracePixel } from '../../../src/interact/ray/trace';
import { cameraAt, tonHole } from './helpers';

describe('the ray read-out', () => {
  it('writes right ascension in hours and declination in degrees and minutes', () => {
    // Betelgeuse, J2000: RA 5h 55m 10.3s, Dec +7 deg 24' 25" (Hipparcos; the star file's own position).
    const ra = ((5 + 55 / 60 + 10.3 / 3600) * Math.PI) / 12;
    const dec = ((7 + 24 / 60 + 25 / 3600) * Math.PI) / 180;
    expect(raText(ra)).toBe('5h 55m 10s');
    expect(decText(dec)).toBe('+7° 24′');
    expect(decText(-dec)).toBe('−7° 24′');
    expect(raText(2 * Math.PI - 1e-9)).toBe('0h 00m 00s');
    expect(degreesText(Math.PI * 2.5)).toBe('450°');
  });

  it('points at the sub-rings only for light that escaped after going round, and says so for light that circled and fell in', () => {
    const hole = tonHole();
    const cam = cameraAt(hole, 60, (75 * Math.PI) / 180, (40 * Math.PI) / 180);
    const direct = tracePixel(cam, 320, 100, 640, 400, [hole], []);
    const shadow = tracePixel(cam, 320, 200, 640, 400, [hole], []);
    const wound = tracePixel(cam, 283.8020954 - 0.01, 200, 640, 400, [hole], []);
    expect(isSubring(direct)).toBe(false);
    expect(isSubring(shadow)).toBe(false);
    expect(isSubring(wound)).toBe(true);
    expect(circledIn(direct)).toBe(false);
    const ctx = { length: (x: number) => `${x.toExponential(2)} sim`, nameOf: () => 'TON 618', stars: null };
    const lines = rayLines(3, wound, ctx);
    expect(lines[0]).toMatch(/^Ray 3\. From /);
    expect(lines.join(' ')).toMatch(/image order n = \d+ \(half-orbits\)/);
    expect(rayLines(1, shadow, ctx)[0]).toMatch(/horizon: no light comes from there/);
  });
});
