// The star file: the format round-trips, bad files are refused in plain words, and the file that
// ships holds the stars it should, where the catalogue puts them (plans/T05-sky.md, Checks).
import { existsSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  BV_WHEN_UNKNOWN,
  STAR_BYTES,
  STAR_FIXED_HEADER_BYTES,
  STAR_FORMAT_COMPACT,
  STAR_FORMAT_VERSION,
  encodeStars,
  encodeStarsCompact,
  findStar,
  parseStars,
  quantizeDec,
  quantizeRa,
  type StarRecord,
} from '../../../src/render/sky/catalog';
import { createRng } from '../../../src/contracts/math';
import { STAR_NAMES } from '../../../src/render/sky/names';

const DEG = Math.PI / 180;
const ARCSEC = DEG / 3600;

/** The angle between two places on the sky, radians, from the chord (good for small angles). */
function separation(ra1: number, dec1: number, ra2: number, dec2: number): number {
  const a = [Math.cos(dec1) * Math.cos(ra1), Math.cos(dec1) * Math.sin(ra1), Math.sin(dec1)];
  const b = [Math.cos(dec2) * Math.cos(ra2), Math.cos(dec2) * Math.sin(ra2), Math.sin(dec2)];
  return 2 * Math.asin(Math.min(1, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!) / 2));
}

function synthetic(n: number): StarRecord[] {
  const rng = createRng(20261204);
  const stars: StarRecord[] = [];
  for (let i = 0; i < n; i++) {
    stars.push({
      id: Math.floor(rng.next() * 120000),
      raDeg: rng.next() * 360,
      decDeg: Math.asin(2 * rng.next() - 1) / DEG,
      vmag: -1.5 + rng.next() * 8,
      bv: i % 7 === 0 ? null : -0.3 + rng.next() * 2.2,
    });
  }
  return stars;
}

describe('star file format', () => {
  it('round-trips a synthetic catalogue within its stated resolution', () => {
    const stars = synthetic(500);
    const credit = 'Synthetic stars for a test. No source.';
    const bytes = encodeStars({ epoch: 2000, magLimit: 6.5, credit, stars });
    expect(bytes.byteLength).toBe(STAR_FIXED_HEADER_BYTES + credit.length + stars.length * STAR_BYTES);
    const back = parseStars(bytes);
    expect(back.count).toBe(stars.length);
    expect(back.version).toBe(STAR_FORMAT_VERSION);
    expect(back.epoch).toBe(2000);
    expect(back.magLimit).toBe(6.5);
    expect(back.credit).toBe(credit);
    let worst = 0;
    for (let i = 0; i < stars.length; i++) {
      const s = stars[i]!;
      worst = Math.max(worst, separation(back.ra[i]!, back.dec[i]!, s.raDeg * DEG, s.decDeg * DEG));
      expect(back.id[i]).toBe(s.id);
      expect(Math.abs(back.vmag[i]! - s.vmag)).toBeLessThanOrEqual(0.0005 + 1e-12);
      if (s.bv === null) {
        expect(back.bvKnown[i]).toBe(0);
        expect(back.bv[i]).toBe(BV_WHEN_UNKNOWN);
      } else {
        expect(back.bvKnown[i]).toBe(1);
        expect(Math.abs(back.bv[i]! - s.bv)).toBeLessThanOrEqual(0.0005 + 1e-12);
      }
    }
    // Half a step of 360 degrees / 2^24 in right ascension and of 180 degrees / (2^24 - 1) in
    // declination: 0.039 and 0.019 arcseconds, 0.043 together.
    console.log(`worst position error after a round trip: ${(worst / ARCSEC).toFixed(4)} arcseconds`);
    expect(worst).toBeLessThan(0.05 * ARCSEC);
  });

  it('encodes the same input to the same bytes, and parses an ArrayBuffer or a view into one', () => {
    const stars = synthetic(40);
    const a = encodeStars({ epoch: 2000, magLimit: 6.5, credit: 'x', stars });
    const b = encodeStars({ epoch: 2000, magLimit: 6.5, credit: 'x', stars });
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    const padded = new Uint8Array(a.byteLength + 10);
    padded.set(a, 5);
    expect(parseStars(padded.subarray(5, 5 + a.byteLength)).count).toBe(40);
    expect(parseStars(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength) as ArrayBuffer).count).toBe(40);
  });

  it('wraps right ascension and keeps the poles', () => {
    expect(quantizeRa(360)).toBe(0);
    expect(quantizeRa(-90)).toBe(quantizeRa(270));
    expect(quantizeRa(359.99999999)).toBe(0);
    const back = parseStars(encodeStars({ epoch: 2000, magLimit: 6.5, credit: '', stars: [
      { id: 1, raDeg: 10, decDeg: 90, vmag: 1, bv: 0 },
      { id: 2, raDeg: 10, decDeg: -90, vmag: 1, bv: 0 },
    ] }));
    expect(back.dec[0]).toBeCloseTo(Math.PI / 2, 12);
    expect(back.dec[1]).toBeCloseTo(-Math.PI / 2, 12);
    expect(quantizeDec(-90)).toBe(0);
    expect(quantizeDec(90)).toBe(0xffffff);
  });

  it('refuses what is not a star file, saying why', () => {
    const good = encodeStars({ epoch: 2000, magLimit: 6.5, credit: 'c', stars: synthetic(3) });
    expect(() => parseStars(new Uint8Array(4))).toThrow(/too short/);
    const wrongMagic = good.slice();
    wrongMagic[0] = 0x58;
    expect(() => parseStars(wrongMagic)).toThrow(/not a star file/);
    const wrongVersion = good.slice();
    wrongVersion[8] = 99;
    expect(() => parseStars(wrongVersion)).toThrow(/version 99/);
    expect(() => parseStars(good.subarray(0, good.byteLength - 1))).toThrow(/bytes for 3 stars/);
    const wrongHeader = good.slice();
    wrongHeader[10] = 200;
    expect(() => parseStars(wrongHeader)).toThrow(/do not add up/);
  });

  it('refuses to encode what the format cannot hold', () => {
    const star: StarRecord = { id: 1, raDeg: 0, decDeg: 0, vmag: 0, bv: 0 };
    const spec = { epoch: 2000, magLimit: 6.5, credit: '' };
    expect(() => encodeStars({ ...spec, stars: [{ ...star, id: 0x1000000 }] })).toThrow(RangeError);
    expect(() => encodeStars({ ...spec, stars: [{ ...star, vmag: Number.NaN }] })).toThrow(RangeError);
    expect(() => encodeStars({ ...spec, stars: [{ ...star, vmag: 40 }] })).toThrow(RangeError);
    expect(() => encodeStars({ ...spec, stars: [{ ...star, bv: 32.767 }] })).toThrow(RangeError);
    expect(() => encodeStars({ ...spec, credit: 'caf' + String.fromCharCode(0xe9), stars: [star] })).toThrow(/ASCII/);
  });
});

describe('the compact star file format (version 2, QA rev)', () => {
  it('round-trips a synthetic catalogue within its stated resolution, sorted by right ascension', () => {
    const stars = synthetic(2000).map((s, i) => ({ ...s, id: 1 + i * 37 }));
    const credit = 'Synthetic stars for a test. No source.';
    const bytes = encodeStarsCompact({ epoch: 2000, magLimit: 7.5, credit, stars });
    expect(bytes.byteLength).toBe(STAR_FIXED_HEADER_BYTES + credit.length + stars.length * STAR_BYTES);
    const back = parseStars(bytes);
    expect(back.version).toBe(STAR_FORMAT_COMPACT);
    expect(back.count).toBe(stars.length);
    expect(back.magLimit).toBe(7.5);
    expect(back.credit).toBe(credit);
    let worst = 0;
    for (let i = 0; i < back.count; i++) {
      if (i > 0) expect(back.ra[i]!).toBeGreaterThanOrEqual(back.ra[i - 1]!);
      const s = stars.find((x) => x.id === back.id[i])!;
      expect(s, `id ${back.id[i]}`).toBeDefined();
      worst = Math.max(worst, separation(back.ra[i]!, back.dec[i]!, s.raDeg * DEG, s.decDeg * DEG));
      // Magnitudes and colours to a hundredth (the catalogue gives V to two decimals).
      expect(Math.abs(back.vmag[i]! - s.vmag)).toBeLessThanOrEqual(0.005 + 1e-12);
      if (s.bv === null) expect(back.bvKnown[i]).toBe(0);
      else expect(Math.abs(back.bv[i]! - s.bv)).toBeLessThanOrEqual(0.005 + 1e-12);
    }
    // Half a step of 360 degrees / 2^22 and of 180 degrees / (2^21 - 1): 0.15 arcseconds each, 0.22 together.
    console.log(`compact: worst position error after a round trip ${(worst / ARCSEC).toFixed(3)} arcseconds`);
    expect(worst).toBeLessThan(0.25 * ARCSEC);
  });

  it('keeps every catalogue number, also far apart and out of order', () => {
    const stars: StarRecord[] = [
      { id: 0xffffff, raDeg: 10, decDeg: 0, vmag: 7, bv: 0.5 },
      { id: 1, raDeg: 20, decDeg: 0, vmag: 7, bv: null },
      { id: 500000, raDeg: 359.9, decDeg: -89.9, vmag: -1, bv: 1.8 },
    ];
    const back = parseStars(encodeStarsCompact({ epoch: 2000, magLimit: 8, credit: '', stars }));
    expect([...back.id]).toEqual([0xffffff, 1, 500000]);
  });
});

const builtUrl = new URL('../../../public/data/stars.bin', import.meta.url);
const faintUrl = new URL('../../../public/data/stars-faint.bin.gz', import.meta.url);

describe('the file of fainter stars that ships (public/data/stars-faint.bin.gz, QA rev)', () => {
  it('exists, is gzipped, and holds the Hipparcos stars of V above 6.5 to 7.5', () => {
    expect(existsSync(faintUrl)).toBe(true);
    const packed = readFileSync(faintUrl);
    expect(packed[0]).toBe(0x1f);
    expect(packed[1]).toBe(0x8b);
    const c = parseStars(gunzipSync(packed));
    console.log(`stars-faint.bin.gz: ${packed.byteLength} bytes, ${c.count} stars`);
    // Counted by the build script on 2026-12-05 from hip_main.dat (sha256 58ceabb1...): 16,849.
    expect(c.count).toBeGreaterThan(16_000);
    expect(c.count).toBeLessThan(17_500);
    expect(packed.byteLength).toBeLessThan(130_000);
    expect(c.version).toBe(STAR_FORMAT_COMPACT);
    expect(c.magLimit).toBe(7.5);
    expect(c.credit).toContain('Credit: ESA');
    expect(c.credit).toContain('CC BY-NC 3.0 IGO');
    expect(c.credit).toMatch(/fainter than 6\.5, down to 7\.5/);
    for (let i = 0; i < c.count; i++) {
      expect(c.vmag[i]!).toBeGreaterThan(6.5);
      expect(c.vmag[i]!).toBeLessThanOrEqual(7.5);
    }
  });

  it('has no star that the bright file has', () => {
    const bright = parseStars(readFileSync(builtUrl));
    const faint = parseStars(gunzipSync(readFileSync(faintUrl)));
    const ids = new Set(bright.id);
    for (let i = 0; i < faint.count; i++) expect(ids.has(faint.id[i]!)).toBe(false);
  });
});

describe('the star file that ships (public/data/stars.bin)', () => {
  // The file is built by hand (scripts/build-stars.mjs) and committed. A checkout without it has
  // no sky; this fails rather than skips, so that cannot go unnoticed.
  it('exists', () => {
    expect(existsSync(builtUrl)).toBe(true);
  });

  const built = existsSync(builtUrl) ? parseStars(readFileSync(builtUrl)) : null;

  it('is under 150 kB and holds the naked-eye stars of the Hipparcos Catalogue', () => {
    expect(built).not.toBeNull();
    const size = readFileSync(builtUrl).byteLength;
    console.log(`stars.bin: ${size} bytes, ${built!.count} stars`);
    expect(size).toBeLessThan(150_000);
    // The plan was written for the Yale catalogue (9,110 entries, some fainter than 6.5). The
    // Hipparcos Catalogue cut at V <= 6.5 has 8,874 (hip_main.dat, sha256 58ceabb1..., counted
    // by the build script on 2026-12-04). A band, so a rebuilt file with a slightly different
    // cut still passes but a truncated or doubled one does not.
    expect(built!.count).toBeGreaterThanOrEqual(8_700);
    expect(built!.count).toBeLessThanOrEqual(9_110);
    expect(built!.epoch).toBe(2000);
    expect(built!.magLimit).toBe(6.5);
  });

  it('carries its credit and licence inside the file', () => {
    // ESA's terms (cosmos.esa.int/web/hipparcos/catalogues, read 2026-12-04): CC BY-NC 3.0 IGO,
    // acknowledging ESA with "Credit: ESA".
    expect(built!.credit).toContain('Credit: ESA');
    expect(built!.credit).toContain('CC BY-NC 3.0 IGO');
    expect(built!.credit).toContain('https://creativecommons.org/licenses/by-nc/3.0/igo/');
    expect(built!.credit).toContain('Hipparcos Catalogue (ESA 1997');
    expect(built!.credit).toMatch(/Changed for Ergosphere/);
  });

  it('is sorted brightest first, with every value in range and no star twice', () => {
    const c = built!;
    const seen = new Set<number>();
    for (let i = 0; i < c.count; i++) {
      if (i > 0) expect(c.vmag[i]!).toBeGreaterThanOrEqual(c.vmag[i - 1]!);
      expect(c.vmag[i]!).toBeLessThanOrEqual(6.5);
      expect(c.ra[i]!).toBeGreaterThanOrEqual(0);
      expect(c.ra[i]!).toBeLessThan(2 * Math.PI);
      expect(Math.abs(c.dec[i]!)).toBeLessThanOrEqual(Math.PI / 2);
      expect(c.bv[i]!).toBeGreaterThan(-0.5);
      expect(c.bv[i]!).toBeLessThan(6);
      expect(seen.has(c.id[i]!)).toBe(false);
      seen.add(c.id[i]!);
    }
  });

  // Reference values: the rows of hip_main.dat (ESA 1997, CDS I/239) for each star, fields H8
  // and H9 (right ascension and declination in degrees, ICRS, epoch J1991.25), H12 and H13
  // (proper motion mu_alpha cos(delta) and mu_delta, milliarcseconds a year), H5 (Johnson V)
  // and H37 (B-V). Read from the file on 2026-12-04.
  const reference = [
    { name: 'Sirius', hip: 32349, ra: 101.28854105, dec: -16.71314306, pmRa: -546.01, pmDec: -1223.08, v: -1.44, bv: 0.009 },
    { name: 'Canopus', hip: 30438, ra: 95.98787763, dec: -52.69571799, pmRa: 19.99, pmDec: 23.67, v: -0.62, bv: 0.164 },
    { name: 'Vega', hip: 91262, ra: 279.23410832, dec: 38.78299311, pmRa: 201.02, pmDec: 287.46, v: 0.03, bv: -0.001 },
  ];

  it.each(reference)('has $name at its catalogue position moved to J2000, to an arcsecond, and its magnitude to 0.01', (star) => {
    const c = built!;
    const i = findStar(c, star.hip);
    expect(i).toBeGreaterThanOrEqual(0);
    // Epoch J1991.25 to J2000.0 is 8.75 Julian years. To first order in the motion, which over
    // this span is good to a few thousandths of an arcsecond even for Sirius:
    const years = 2000.0 - 1991.25;
    const dec = star.dec + (star.pmDec * years) / 3.6e6;
    const ra = star.ra + (star.pmRa * years) / 3.6e6 / Math.cos(star.dec * DEG);
    const off = separation(c.ra[i]!, c.dec[i]!, ra * DEG, dec * DEG) / ARCSEC;
    console.log(`${star.name}: ${off.toFixed(3)} arcseconds from the catalogue position at J2000, V ${c.vmag[i]}, B-V ${c.bv[i]}`);
    expect(off).toBeLessThan(1);
    expect(off).toBeLessThan(0.1);
    expect(Math.abs(c.vmag[i]! - star.v)).toBeLessThanOrEqual(0.01);
    expect(Math.abs(c.bv[i]! - star.bv)).toBeLessThanOrEqual(0.001);
  });

  it('moved Sirius from where the catalogue has it in 1991 (the proper motion was applied)', () => {
    const c = built!;
    const i = findStar(c, 32349);
    // Sirius drifts 1.34 arcseconds a year (H12, H13 above): 11.7 arcseconds in 8.75 years.
    const moved = separation(c.ra[i]!, c.dec[i]!, 101.28854105 * DEG, -16.71314306 * DEG) / ARCSEC;
    expect(moved).toBeGreaterThan(11);
    expect(moved).toBeLessThan(12.5);
  });

  it('has every named star, and a name for each of its twenty brightest', () => {
    const c = built!;
    const named = new Set<number>();
    for (const s of STAR_NAMES) {
      expect(findStar(c, s.hip), `${s.name} (HIP ${s.hip})`).toBeGreaterThanOrEqual(0);
      expect(named.has(s.hip)).toBe(false);
      named.add(s.hip);
    }
    for (let i = 0; i < 20; i++) expect(named.has(c.id[i]!), `star ${i + 1}, HIP ${c.id[i]}`).toBe(true);
    // Two spot checks of a name against a place known without the catalogue: Polaris is within
    // a degree of the north celestial pole, and Betelgeuse is redder than Rigel.
    const polaris = findStar(c, STAR_NAMES.find((s) => s.name === 'Polaris')!.hip);
    expect(c.dec[polaris]! / DEG).toBeGreaterThan(89);
    const betelgeuse = findStar(c, STAR_NAMES.find((s) => s.name === 'Betelgeuse')!.hip);
    const rigel = findStar(c, STAR_NAMES.find((s) => s.name === 'Rigel')!.hip);
    expect(c.bv[betelgeuse]!).toBeGreaterThan(c.bv[rigel]! + 1);
  });

  it('has the brightest star first and keeps close pairs the satellite could not solve', () => {
    const c = built!;
    expect(c.id[0]).toBe(32349);
    // Xi Ursae Majoris (HIP 55203, V 3.79) has no astrometric solution in the catalogue; the
    // build places it from the identification fields H3 and H4 (11h 18m 11.24s, +31 31 50.8).
    const i = findStar(c, 55203);
    expect(i).toBeGreaterThanOrEqual(0);
    const ra = (11 + 18 / 60 + 11.24 / 3600) * 15 * DEG;
    const dec = (31 + 31 / 60 + 50.8 / 3600) * DEG;
    expect(separation(c.ra[i]!, c.dec[i]!, ra, dec) / ARCSEC).toBeLessThan(0.2);
  });
});
