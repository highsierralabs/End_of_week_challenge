// PURPOSE: Build public/data/stars.bin and public/data/stars-faint.bin, the star files the sky is
//          drawn from (plan T05), out of the Hipparcos main catalogue (ESA 1997; CDS catalogue
//          I/239, file hip_main.dat). Keeps the stars of Johnson V magnitude 6.5 or brighter
//          (stars.bin, format version 1, brightest first) and those fainter than 6.5 down to
//          FAINT_LIMIT (stars-faint.bin.gz, the compact version 2 gzipped, fetched after the first picture)
//          that have a position, moves each from the catalogue's epoch J1991.25 to J2000.0 with
//          its own proper motion, and writes position, magnitude, B-V colour and Hipparcos number
//          in the formats of src/render/sky/catalog.ts. Run by hand when the format or the cut changes; it is not
//          part of the build. The raw catalogue (53 MB) is NOT kept in the repository: only
//          its address, checksum and terms are, in data-src/stars/SOURCE.md.
//          The catalogue is licensed CC BY-NC 3.0 IGO (credit: ESA). The credit, the licence
//          and the list of changes are written into the header of the output file.
// USAGE:   node scripts/build-stars.mjs                    read shots/stars-src/hip_main.dat
//          node scripts/build-stars.mjs --fetch            download it there first (53 MB)
//          node scripts/build-stars.mjs --in <file>        read the catalogue from another place
//          node scripts/build-stars.mjs --out <file>       write somewhere else than public/data/stars.bin
//          node scripts/build-stars.mjs --out-faint <file> write the faint stars somewhere else than public/data/stars-faint.bin.gz
//          node scripts/build-stars.mjs --faint-limit <V>  the faintest magnitude of that file (default 7.5)
//          node scripts/build-stars.mjs --any-checksum     do not stop when the catalogue's SHA-256 is not the recorded one
// OUTPUT:  ASCII lines with the counts and the SHA-256 of what was read and written; exit 0,
//          or 1 with a reason. The same input gives the same bytes.
// VERSION HISTORY:
//   1.0  2026-12-04  Initial release.
//   1.1  2026-12-05  Also writes stars-faint.bin.gz: V above 6.5 to 7.5, compact format, gzipped (QA rev).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { encodeStars, encodeStarsCompact, parseStars } from '../src/render/sky/catalog.ts';

const root = join(import.meta.dirname, '..');

/** Where the catalogue was fetched from on 2026-12-04, and what it hashed to (data-src/stars/SOURCE.md). */
const SOURCE_URL = 'https://vizier.cfa.harvard.edu/ftp/cats/I/239/hip_main.dat';
const SOURCE_SHA256 = '58ceabb104d647160d9437ce6e513a02a036bb4ad9f8879a5a22fd52943616e0';

const MAG_LIMIT = 6.5;
/** The faintest star of the second file. Hipparcos is complete to about V 7.9 + 1.1 sin|b| (ESA 1997, volume 1, section 1.1), so the cut leaves out few stars it could have had. */
const FAINT_LIMIT = Number(argValue(process.argv.slice(2), '--faint-limit') ?? 7.5);
/** Julian years from the catalogue's epoch, J1991.25, to J2000.0. */
const YEARS_TO_J2000 = 2000.0 - 1991.25;
const DEG = Math.PI / 180;
const MAS = DEG / 3600 / 1000;

/** The words that must travel with the data: ESA's credit line, the licence, and what was changed. */
export const CREDIT =
  'Credit: ESA. Star positions, magnitudes and colours are from the Hipparcos Catalogue (ESA 1997, ESA SP-1200; CDS catalogue I/239), ' +
  'licensed under CC BY-NC 3.0 IGO, https://creativecommons.org/licenses/by-nc/3.0/igo/ . ' +
  'Changed for Ergosphere: only stars of Johnson V magnitude 6.5 or brighter; positions moved from epoch J1991.25 to J2000.0 ' +
  'with the catalogue proper motions; values rounded. This file is not covered by the MIT licence of the repository it is in.';

/** The same words for the file of fainter stars. */
export const CREDIT_FAINT =
  'Credit: ESA. Star positions, magnitudes and colours are from the Hipparcos Catalogue (ESA 1997, ESA SP-1200; CDS catalogue I/239), ' +
  'licensed under CC BY-NC 3.0 IGO, https://creativecommons.org/licenses/by-nc/3.0/igo/ . ' +
  `Changed for Ergosphere: only stars of Johnson V magnitude fainter than 6.5, down to ${FAINT_LIMIT.toFixed(1)}; positions moved from epoch J1991.25 to J2000.0 ` +
  'with the catalogue proper motions; values rounded. This file is not covered by the MIT licence of the repository it is in.';

function argValue(args, name) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

/** A fixed-width field of hip_main.dat by its 1-based byte range in the catalogue's ReadMe. */
function field(line, from, to) {
  return line.slice(from - 1, to).trim();
}

function numberOrNull(text) {
  if (text === '') return null;
  const x = Number(text);
  return Number.isFinite(x) ? x : null;
}

/**
 * A position moved along a great circle by its proper motion. `pmRa` is the catalogue's
 * mu_alpha * cos(delta) and `pmDec` mu_delta, in milliarcseconds a year. Radial velocity and
 * parallax are left out: over 8.75 years they move no star of this cut by a thousandth of an
 * arcsecond on the sky.
 */
function propagate(raDeg, decDeg, pmRa, pmDec, years) {
  const a = raDeg * DEG;
  const d = decDeg * DEG;
  const p = [Math.cos(d) * Math.cos(a), Math.cos(d) * Math.sin(a), Math.sin(d)];
  const east = [-Math.sin(a), Math.cos(a), 0];
  const north = [-Math.sin(d) * Math.cos(a), -Math.sin(d) * Math.sin(a), Math.cos(d)];
  const de = pmRa * MAS * years;
  const dn = pmDec * MAS * years;
  const q = [p[0] + east[0] * de + north[0] * dn, p[1] + east[1] * de + north[1] * dn, p[2] + east[2] * de + north[2] * dn];
  const n = Math.hypot(q[0], q[1], q[2]);
  let ra = Math.atan2(q[1], q[0]) / DEG;
  if (ra < 0) ra += 360;
  return { raDeg: ra, decDeg: Math.asin(Math.min(Math.max(q[2] / n, -1), 1)) / DEG };
}

/** "hh mm ss.ss" and "+dd mm ss.s" to degrees, or null when either does not parse. */
function sexagesimal(raText, decText) {
  const r = /^(\d+) (\d+) (\d+(?:\.\d+)?)$/.exec(raText);
  const d = /^([+-])(\d+) (\d+) (\d+(?:\.\d+)?)$/.exec(decText);
  if (!r || !d) return null;
  const raDeg = (Number(r[1]) + Number(r[2]) / 60 + Number(r[3]) / 3600) * 15;
  const decDeg = (d[1] === '-' ? -1 : 1) * (Number(d[2]) + Number(d[3]) / 60 + Number(d[4]) / 3600);
  return { raDeg, decDeg };
}

/** Read the catalogue text and return the kept stars with the counts of what was dropped. */
export function selectStars(text, magLimit = MAG_LIMIT, brighterThan = -Infinity) {
  const counts = { rows: 0, noPosition: 0, coarsePosition: 0, noMagnitude: 0, tooFaint: 0, noProperMotion: 0, noColour: 0, kept: 0 };
  const stars = [];
  for (const line of text.split('\n')) {
    if (line.length < 104 || line[0] !== 'H') continue;
    counts.rows++;
    // Byte ranges from the ReadMe of I/239, "Byte-by-byte Description of file: hip_main.dat".
    const id = numberOrNull(field(line, 9, 14));
    const vmag = numberOrNull(field(line, 42, 46));
    const ra = numberOrNull(field(line, 52, 63));
    const dec = numberOrNull(field(line, 65, 76));
    const pmRa = numberOrNull(field(line, 88, 95));
    const pmDec = numberOrNull(field(line, 97, 104));
    const bv = numberOrNull(field(line, 246, 251));
    if (id === null) continue;
    if (vmag === null) { counts.noMagnitude++; continue; }
    if (vmag > magLimit) { counts.tooFaint++; continue; }
    if (vmag <= brighterThan) continue;
    let pos;
    if (ra === null || dec === null) {
      // No astrometric solution (263 rows of the catalogue, a few of them bright close pairs such
      // as Xi Ursae Majoris). The identification fields H3 and H4 still give the place to 0.1
      // arcseconds at J1991.25; with no proper motion to apply the star is a few arcseconds off
      // by J2000, a small part of a texel. Better than a hole in a constellation.
      pos = sexagesimal(field(line, 18, 28), field(line, 30, 40));
      if (pos === null) { counts.noPosition++; continue; }
      counts.coarsePosition++;
    } else if (pmRa === null || pmDec === null) {
      pos = { raDeg: ra, decDeg: dec };
      counts.noProperMotion++;
    } else pos = propagate(ra, dec, pmRa, pmDec, YEARS_TO_J2000);
    if (bv === null) counts.noColour++;
    stars.push({ id, raDeg: pos.raDeg, decDeg: pos.decDeg, vmag, bv });
  }
  // Brightest first, then by number: a fixed order whatever order the catalogue file is in.
  stars.sort((a, b) => a.vmag - b.vmag || a.id - b.id);
  counts.kept = stars.length;
  return { stars, counts };
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function main() {
  const args = process.argv.slice(2);
  const input = argValue(args, '--in') ?? join(root, 'shots', 'stars-src', 'hip_main.dat');
  const output = argValue(args, '--out') ?? join(root, 'public', 'data', 'stars.bin');
  const outputFaint = argValue(args, '--out-faint') ?? join(root, 'public', 'data', 'stars-faint.bin.gz');

  if (args.includes('--fetch')) {
    console.log(`fetching ${SOURCE_URL}`);
    const response = await fetch(SOURCE_URL);
    if (!response.ok) { console.log(`FAIL the archive answered ${response.status}`); return 1; }
    mkdirSync(dirname(input), { recursive: true });
    writeFileSync(input, Buffer.from(await response.arrayBuffer()));
  }
  if (!existsSync(input)) {
    console.log(`FAIL no catalogue at ${input}: run with --fetch, or give --in <file> (see data-src/stars/SOURCE.md)`);
    return 1;
  }
  const raw = readFileSync(input);
  const rawHash = sha256(raw);
  console.log(`catalogue: ${raw.length} bytes, sha256 ${rawHash}`);
  if (rawHash !== SOURCE_SHA256) {
    console.log(`the recorded sha256 is ${SOURCE_SHA256}`);
    if (!args.includes('--any-checksum')) { console.log('FAIL this is not the file that was recorded; --any-checksum builds from it anyway'); return 1; }
  }

  // The catalogue is ASCII; latin1 maps each byte to one character, so byte ranges are character ranges.
  const { stars, counts } = selectStars(raw.toString('latin1'));
  console.log(`rows ${counts.rows}: no magnitude ${counts.noMagnitude}, fainter than ${MAG_LIMIT} ${counts.tooFaint}, no position at all ${counts.noPosition}, kept ${counts.kept}`);
  console.log(`of the kept: position from fields H3 and H4 only ${counts.coarsePosition} and without proper motion ${counts.noProperMotion} (both left at J1991.25), without B-V ${counts.noColour} (drawn near white)`);

  const bytes = encodeStars({ epoch: 2000.0, magLimit: MAG_LIMIT, credit: CREDIT, stars });
  // Read it back before writing: a file the page cannot parse must not be written.
  const back = parseStars(bytes);
  if (back.count !== stars.length) { console.log('FAIL the file does not read back'); return 1; }
  mkdirSync(dirname(output), { recursive: true });
  writeFileSync(output, bytes);
  console.log(`wrote ${bytes.length} bytes, ${back.count} stars, magnitudes ${back.vmag[0]} to ${back.vmag[back.count - 1]}, sha256 ${sha256(bytes)}`);

  const faint = selectStars(raw.toString('latin1'), FAINT_LIMIT, MAG_LIMIT);
  console.log(`faint file: kept ${faint.counts.kept} with ${MAG_LIMIT} < V <= ${FAINT_LIMIT}; position from H3 and H4 only ${faint.counts.coarsePosition}, without proper motion ${faint.counts.noProperMotion}, without B-V ${faint.counts.noColour}`);
  const faintBytes = encodeStarsCompact({ epoch: 2000.0, magLimit: FAINT_LIMIT, credit: CREDIT_FAINT, stars: faint.stars });
  const faintBack = parseStars(faintBytes);
  if (faintBack.count !== faint.stars.length) { console.log('FAIL the faint file does not read back'); return 1; }
  // Gzipped here, not by the web server: a static host sends a .bin file as it is, and the page
  // unpacks this one itself (DecompressionStream). Level 9; the same input gives the same bytes.
  const packed = gzipSync(faintBytes, { level: 9 });
  writeFileSync(outputFaint, packed);
  console.log(`wrote ${packed.length} bytes (${faintBytes.length} unpacked), ${faintBack.count} stars, sha256 ${sha256(packed)}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(await main());
