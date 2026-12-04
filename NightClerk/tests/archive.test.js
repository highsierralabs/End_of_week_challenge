import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {markAt} from '../src/field-guide/archive/archive.js';

// Durable primary-source provenance. These hashes identify the specific plate
// behind the reader even if NIST replaces its downloadable file again.
const provenance = {
  "literature_grounding": {
    "mode": "correctness",
    "date_utc": "2026-12-04",
    "claim": "WWV transmitted seconds markers in an ordinary 60-second minute with DUT1 zero",
    "tools": ["NIST primary website", "local original-image inspection", "SHA-256", "Pillow pixel comparison"],
    "queries": [
      "site:nist.gov WWV second pulses 29 59 800 milliseconds 1500 Hz DUT1 double ticks UTC minute leap second NIST",
      "site:nist.gov copyright images credited NIST public domain web images re-use NIST photo gallery",
      "site:nist.gov WWV \"29th\" \"59th\" omitted seconds pulse identifier half minute audio marks"
    ],
    "sources": {
      "record": "https://www.nist.gov/image/wwv-broadcast-format",
      "credit": "NIST · WWV broadcast format · Illustration · record upload date September 23, 2019",
      "image": "https://www.nist.gov/sites/default/files/images/2024/06/24/wwv_wheel_3_new.jpg",
      "specification": "https://www.nist.gov/pml/time-and-frequency-division/time-distribution/radio-station-wwv/wwv-and-wwvh-digital-time-code",
      "sections": "Standard Time Intervals; UT1 Time Corrections. Page created May 28, 2015, updated September 3, 2024.",
      "rights": "https://www.nist.gov/copyrights-disclaimers"
    },
    "compared": "The four notes at the lower right of the published wheel and the two NIST specification sections. Exact discrete duration, frequency and omission positions. DUT1 zero gives no doubled ticks.",
    "outcome": "confirmed",
    "detail": "The 5 ms ordinary WWV tick uses 1000 Hz. Minute and hour openings last 800 ms at 1000 and 1500 Hz respectively. Seconds 29 and 59 omit the tick. The wheel also identifies the first-hour exception to the separate 440 Hz tone; that background tone is outside this reader.",
    "residual_gaps": "The archive metadata dates its page upload, not this file's production. No present program schedule, received waveform, leap second, or live DUT1 value is inferred.",
    "reuse": "The record credits NIST and displays no third-party copyright notice. NIST permits copying unmarked web material and requests credit. U.S. government illustration.",
    "asset": {
      "original": "JPEG, 656 × 498 RGB, 187326 bytes",
      "original_sha256": "fd43a9718d55b2c7dee26cdeba1d1cc8c293f7c4d6c1a529d3c979ef49cfb673",
      "transformation": "Decode original JPEG with Pillow 10.4.0, encode RGB into lossless WebP (libwebp 1.4.0, method 6, quality 100). No crop, resize, redrawing or overlays. Every decoded RGB pixel compared equal.",
      "shipped_bytes": 159176,
      "shipped_sha256": "3d9c1f5b68c4fa2559f3b11049081b32d0778a3c86af192d2fc958384057c07d"
    }
  }
};

test('WWV minute and hour use distinct opening tones, two omitted ticks and 57 ordinary ticks',()=>{
  for (let minute=0; minute<60; minute++) {
    const marks=Array.from({length:60},(_,s)=>markAt(minute,s));
    assert.deepEqual(marks[0],{kind:minute===0?'hour':'minute',ms:800,hz:minute===0?1500:1000});
    const omissions=marks.flatMap((m,s)=>m.hz===null?[s]:[]);
    assert.deepEqual(omissions,[29,59]);
    assert.ok(omissions.every(s=>marks[s].ms===0 && marks[s].kind==='gap'));
    const ticks=marks.filter(m=>m.kind==='tick');
    assert.equal(ticks.length,57);
    assert.ok(ticks.every(m=>m.ms===5 && m.hz===1000));
  }
  for (const pos of [[0,60],[-1,0],[60,1],[0,1.5]]) assert.throws(()=>markAt(...pos),RangeError);
});

test('the shipped NIST wheel matches the reviewed, pixel-preserving conversion',async()=>{
  const bytes=await readFile(new URL('../src/field-guide/archive/wwv-wheel.webp',import.meta.url));
  const {asset}=provenance.literature_grounding;
  assert.equal(bytes.length,asset.shipped_bytes);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.shipped_sha256);
});
