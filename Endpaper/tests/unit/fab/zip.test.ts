// The store-only ZIP writer: read back by a parser written here, and by Python's zipfile when a
// `python` is on PATH.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { crc32 } from '../../../src/core/fab/crc32';
import { ZIP_EPOCH, zipStore, zipStoreParts, type ZipEntry } from '../../../src/core/fab/zip';
import { prng } from './helpers';

/** CRC-32 bit by bit, with no table: independent of the implementation under test. */
function crcBitwise(data: Uint8Array): number {
  let c = 0xffffffff;
  for (const byte of data) {
    c ^= byte;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return (c ^ 0xffffffff) >>> 0;
}

interface Parsed {
  name: string;
  data: Uint8Array;
  crc: number;
  flags: number;
  method: number;
  time: number;
  date: number;
}

/** Walk the end record, the central directory and each local header, checking they agree. */
function parseZip(zip: Uint8Array): Parsed[] {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const end = zip.length - 22;
  expect(view.getUint32(end, true)).toBe(0x06054b50);
  expect(view.getUint16(end + 4, true)).toBe(0);
  expect(view.getUint16(end + 6, true)).toBe(0);
  const count = view.getUint16(end + 8, true);
  expect(view.getUint16(end + 10, true)).toBe(count);
  const centralSize = view.getUint32(end + 12, true);
  const centralOffset = view.getUint32(end + 16, true);
  expect(view.getUint16(end + 20, true)).toBe(0);
  expect(centralOffset + centralSize).toBe(end);

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const out: Parsed[] = [];
  let at = centralOffset;
  let expectedLocal = 0;
  for (let i = 0; i < count; i++) {
    expect(view.getUint32(at, true)).toBe(0x02014b50);
    const flags = view.getUint16(at + 8, true);
    const method = view.getUint16(at + 10, true);
    const time = view.getUint16(at + 12, true);
    const date = view.getUint16(at + 14, true);
    const crc = view.getUint32(at + 16, true);
    const packed = view.getUint32(at + 20, true);
    const size = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const extraLen = view.getUint16(at + 30, true);
    const commentLen = view.getUint16(at + 32, true);
    const local = view.getUint32(at + 42, true);
    const name = decoder.decode(zip.subarray(at + 46, at + 46 + nameLen));
    expect(packed).toBe(size);
    expect(local).toBe(expectedLocal);

    expect(view.getUint32(local, true)).toBe(0x04034b50);
    expect(view.getUint16(local + 6, true)).toBe(flags);
    expect(view.getUint16(local + 8, true)).toBe(method);
    expect(view.getUint16(local + 10, true)).toBe(time);
    expect(view.getUint16(local + 12, true)).toBe(date);
    expect(view.getUint32(local + 14, true)).toBe(crc);
    expect(view.getUint32(local + 18, true)).toBe(size);
    expect(view.getUint32(local + 22, true)).toBe(size);
    const localNameLen = view.getUint16(local + 26, true);
    const localExtraLen = view.getUint16(local + 28, true);
    expect(decoder.decode(zip.subarray(local + 30, local + 30 + localNameLen))).toBe(name);
    const start = local + 30 + localNameLen + localExtraLen;
    const data = zip.subarray(start, start + size);
    expect(crcBitwise(data)).toBe(crc);

    out.push({ name, data, crc, flags, method, time, date });
    expectedLocal = start + size;
    at += 46 + nameLen + extraLen + commentLen;
  }
  expect(at).toBe(end);
  expect(expectedLocal).toBe(centralOffset);
  return out;
}

function sampleFiles(): ZipEntry[] {
  const rnd = prng(42);
  const binary = new Uint8Array(70_000);
  for (let i = 0; i < binary.length; i++) binary[i] = Math.floor(rnd() * 256);
  return [
    { name: 'readme.txt', data: 'Endpaper: a marbled sheet.\n' },
    { name: 'svg/outline.svg', data: '<svg xmlns="http://www.w3.org/2000/svg"/>' },
    { name: 'stl/ink-0.stl', data: binary },
    { name: 'parts/墨流し ebru café.txt', data: 'suminagashi, ebru, café: ünïcödé' },
    { name: 'empty.bin', data: new Uint8Array(0) },
    { name: 'png/in-parts.png', data: [binary.subarray(0, 1000), new Uint8Array(0), binary.subarray(1000, 5000)] },
  ];
}

describe('crc32', () => {
  it('matches the check value and a bitwise implementation, whole or in parts', () => {
    const text = new TextEncoder().encode('123456789');
    expect(crc32(text)).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
    const rnd = prng(7);
    const data = new Uint8Array(10_000);
    for (let i = 0; i < data.length; i++) data[i] = Math.floor(rnd() * 256);
    expect(crc32(data)).toBe(crcBitwise(data));
    expect(crc32(data.subarray(3333), crc32(data.subarray(0, 3333)))).toBe(crcBitwise(data));
  });
});

describe('zipStore', () => {
  it('reads back: central directory, local headers and every CRC agree', () => {
    const files = sampleFiles();
    const zip = zipStore(files);
    const parsed = parseZip(zip);
    expect(parsed.map((f) => f.name)).toEqual(files.map((f) => f.name));
    const encoder = new TextEncoder();
    parsed.forEach((f, i) => {
      const src = files[i]!.data;
      const want = typeof src === 'string' ? encoder.encode(src)
        : src instanceof Uint8Array ? src
        : Uint8Array.from((src as readonly Uint8Array[]).flatMap((part) => [...part]));
      expect(f.data.length).toBe(want.length);
      expect(crcBitwise(f.data)).toBe(crcBitwise(want));
      expect(Buffer.from(f.data).equals(Buffer.from(want))).toBe(true);
      expect(f.method).toBe(0); // stored
      expect(f.flags).toBe(0x0800); // UTF-8 names
    });
  });

  it('is deterministic: a fixed timestamp unless one is given', () => {
    const files = sampleFiles();
    const a = zipStore(files);
    const b = zipStore(files);
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
    for (const f of parseZip(a)) {
      expect(f.time).toBe(0);
      expect(f.date).toBe((0 << 9) | (1 << 5) | 1); // 1980-01-01
    }
    expect(ZIP_EPOCH.toISOString()).toBe('1980-01-01T00:00:00.000Z');
    const when = new Date(Date.UTC(2026, 10, 28, 13, 37, 58));
    for (const f of parseZip(zipStore(files, when))) {
      expect(f.date).toBe(((2026 - 1980) << 9) | (11 << 5) | 28);
      expect(f.time).toBe((13 << 11) | (37 << 5) | 29);
    }
  });

  it('the parts form reuses the payload buffers and joins to the same bytes', () => {
    const files = sampleFiles();
    const parts = zipStoreParts(files);
    const binary = files[2]!.data as Uint8Array;
    expect(parts.some((part) => part === binary)).toBe(true);
    let total = 0;
    for (const part of parts) total += part.length;
    const joined = new Uint8Array(total);
    let at = 0;
    for (const part of parts) {
      joined.set(part, at);
      at += part.length;
    }
    expect(Buffer.from(joined).equals(Buffer.from(zipStore(files)))).toBe(true);
  });

  it('an empty archive is just the end record; bad input is refused', () => {
    const empty = zipStore([]);
    expect(empty.length).toBe(22);
    expect(parseZip(empty)).toEqual([]);
    expect(() => zipStore([{ name: 'a', data: '' }, { name: 'a', data: '' }])).toThrow(RangeError);
    expect(() => zipStore([{ name: '', data: '' }])).toThrow(RangeError);
    expect(() => zipStore([{ name: 'a', data: '' }], new Date(Date.UTC(1975, 0, 1)))).toThrow(RangeError);
  });

  const python = spawnSync('python', ['--version'], { encoding: 'utf8' });
  const hasPython = !python.error && python.status === 0;

  it.skipIf(!hasPython)('opens in an independent reader (Python zipfile)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'endpaper-zip-'));
    try {
      const files = sampleFiles();
      const zipPath = join(dir, 'kit.zip');
      const scriptPath = join(dir, 'check.py');
      writeFileSync(zipPath, zipStore(files, new Date(Date.UTC(2026, 10, 28, 13, 37, 58))));
      writeFileSync(scriptPath, [
        'import json, sys, zipfile, zlib',
        'z = zipfile.ZipFile(sys.argv[1])',
        'out = {"bad": z.testzip(), "files": []}',
        'for i in z.infolist():',
        '    out["files"].append({"name": i.filename, "size": i.file_size, "crc": i.CRC,',
        '        "method": i.compress_type, "date": list(i.date_time),',
        '        "data_crc": zlib.crc32(z.read(i.filename)) & 0xffffffff})',
        'sys.stdout.write(json.dumps(out))',
        '',
      ].join('\n'));
      const run = spawnSync('python', [scriptPath, zipPath], { encoding: 'utf8' });
      expect(run.stderr).toBe('');
      expect(run.status).toBe(0);
      const result = JSON.parse(run.stdout) as {
        bad: string | null;
        files: Array<{ name: string; size: number; crc: number; method: number; date: number[]; data_crc: number }>;
      };
      // testzip() returns the first member whose CRC fails, or None.
      expect(result.bad).toBeNull();
      expect(result.files.map((f) => f.name)).toEqual(files.map((f) => f.name));
      const ours = parseZip(zipStore(files));
      result.files.forEach((f, i) => {
        expect(f.size).toBe(ours[i]!.data.length);
        expect(f.crc).toBe(ours[i]!.crc);
        expect(f.data_crc).toBe(ours[i]!.crc);
        expect(f.method).toBe(0);
        expect(f.date).toEqual([2026, 11, 28, 13, 37, 58]);
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
