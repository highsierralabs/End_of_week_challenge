// Tests for writing the length into a MediaRecorder WebM file. The files here are built by hand
// with the same element layout the recorder writes (EBML header, a Segment of unknown size, an
// Info without Duration, Tracks, then Clusters), plus the variants the patch must handle or refuse.

import { describe, expect, it } from 'vitest';
import { encodeSize, patchWebmDuration, readVint, webmDurationMs, withWebmDuration } from '../../../src/ui/export/webm';

const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];

function size(n: number, long = false): number[] {
  if (!long && n < 127) return [0x80 | n];
  return Array.from(encodeSize(n, 8)!);
}
function el(id: number[], data: number[], opts: { long?: boolean; unknown?: boolean } = {}): number[] {
  return [...id, ...(opts.unknown ? UNKNOWN : size(data.length, opts.long)), ...data];
}
const ascii = (s: string): number[] => Array.from(s, (c) => c.charCodeAt(0));

const EBML = el([0x1a, 0x45, 0xdf, 0xa3], el([0x42, 0x82], ascii('webm')));
const TRACKS = el([0x16, 0x54, 0xae, 0x6b], el([0xae], [1, 2, 3, 4, 5]));
const CLUSTER = el([0x1f, 0x43, 0xb6, 0x75], [0xe7, 0x81, 0x00, 0xa3, 0x84, 9, 9, 9, 9], { unknown: true });

function info(opts: { scale?: number[]; duration?: number[]; pad?: number; long?: boolean } = {}): number[] {
  const children = [
    ...el([0x2a, 0xd7, 0xb1], opts.scale ?? [0x0f, 0x42, 0x40]),
    ...el([0x4d, 0x80], ascii('Chrome')),
    ...el([0x57, 0x41], ascii('Chrome')),
    ...(opts.duration ? el([0x44, 0x89], opts.duration) : []),
    ...(opts.pad ? el([0xec], new Array<number>(opts.pad).fill(0)) : []),
  ];
  return el([0x15, 0x49, 0xa9, 0x66], children, { long: opts.long });
}

function file(segmentBody: number[], knownSegment = false): Uint8Array<ArrayBuffer> {
  return new Uint8Array([...EBML, ...el([0x18, 0x53, 0x80, 0x67], segmentBody, knownSegment ? { long: true } : { unknown: true })]);
}

function endsWith(a: Uint8Array, tail: number[]): boolean {
  return tail.every((b, i) => a[a.length - tail.length + i] === b);
}

describe('vints', () => {
  it('round-trip sizes at every length and refuse what does not fit', () => {
    for (const [v, len] of [[0, 1], [126, 1], [127, 2], [5000, 2], [16382, 2], [1 << 20, 4], [2 ** 40, 8]] as const) {
      const bytes = encodeSize(v, len)!;
      expect(bytes.length).toBe(len);
      const r = readVint(bytes, 0)!;
      expect(r.value).toBe(v);
      expect(r.length).toBe(len);
      expect(r.unknown).toBe(false);
    }
    expect(encodeSize(127, 1)).toBeNull();
    expect(encodeSize(-1, 2)).toBeNull();
    expect(readVint(new Uint8Array(UNKNOWN), 0)!.unknown).toBe(true);
    expect(readVint(new Uint8Array([0x00]), 0)).toBeNull();
    expect(readVint(new Uint8Array([0x40]), 0)).toBeNull();
  });
});

describe('patchWebmDuration', () => {
  it('adds a Duration to the Info of a recorder-style file and keeps everything after it', () => {
    const src = file([...info(), ...TRACKS, ...CLUSTER]);
    expect(webmDurationMs(src)).toBeNull();
    const out = patchWebmDuration(src, 18_250)!;
    expect(out).not.toBeNull();
    expect(out.length).toBe(src.length + 11);
    expect(webmDurationMs(out)).toBeCloseTo(18_250, 6);
    expect(endsWith(out, [...TRACKS, ...CLUSTER])).toBe(true);
    // The source is not modified.
    expect(webmDurationMs(src)).toBeNull();
  });

  it('grows an Info size that no longer fits its one-byte length', () => {
    // 120 bytes of Info data plus the 11-byte Duration pass the 126-byte limit of a 1-byte size.
    const body = info({ pad: 120 - 29 });
    const src = file([...body, ...TRACKS, ...CLUSTER]);
    expect(readVint(src, EBML.length + 4 + 8 + 4)!.length).toBe(1);
    const out = patchWebmDuration(src, 1234)!;
    expect(out.length).toBe(src.length + 11 + 7);
    expect(webmDurationMs(out)).toBeCloseTo(1234, 6);
    expect(endsWith(out, [...TRACKS, ...CLUSTER])).toBe(true);
  });

  it('keeps an eight-byte Info size at eight bytes', () => {
    const src = file([...info({ long: true }), ...TRACKS, ...CLUSTER]);
    const out = patchWebmDuration(src, 5000)!;
    expect(out.length).toBe(src.length + 11);
    expect(webmDurationMs(out)).toBeCloseTo(5000, 6);
  });

  it('updates a Segment of known size', () => {
    const body = [...info(), ...TRACKS, ...CLUSTER.slice(0, 4), ...size(9, true), ...CLUSTER.slice(12)];
    const src = file(body, true);
    const segSizeAt = EBML.length + 4;
    const before = readVint(src, segSizeAt)!.value;
    const out = patchWebmDuration(src, 777)!;
    expect(readVint(out, segSizeAt)!.value).toBe(before + 11);
    expect(webmDurationMs(out)).toBeCloseTo(777, 6);
  });

  it('overwrites an existing Duration in place', () => {
    const zero = [0, 0, 0, 0, 0, 0, 0, 0];
    const src = file([...info({ duration: zero }), ...TRACKS, ...CLUSTER]);
    expect(webmDurationMs(src)).toBe(0);
    const out = patchWebmDuration(src, 42_000)!;
    expect(out.length).toBe(src.length);
    expect(webmDurationMs(out)).toBeCloseTo(42_000, 6);
  });

  it('writes Duration in the file\'s own TimecodeScale', () => {
    // A scale of 1000 ns: Duration counts microseconds.
    const src = file([...info({ scale: [0x03, 0xe8] }), ...TRACKS, ...CLUSTER]);
    const out = patchWebmDuration(src, 2500)!;
    expect(webmDurationMs(out)).toBeCloseTo(2500, 6);
    const view = new DataView(out.buffer);
    const durAt = out.length - TRACKS.length - CLUSTER.length - 8;
    expect(view.getFloat64(durAt)).toBeCloseTo(2_500_000, 3);
  });

  it('refuses files it does not understand', () => {
    const seekHead = el([0x11, 0x4d, 0x9b, 0x74], [1, 2, 3]);
    expect(patchWebmDuration(file([...seekHead, ...info(), ...TRACKS, ...CLUSTER]), 1000)).toBeNull();
    expect(patchWebmDuration(file([...CLUSTER]), 1000)).toBeNull();
    expect(patchWebmDuration(new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70]), 1000)).toBeNull();
    expect(patchWebmDuration(new Uint8Array(0), 1000)).toBeNull();
    const src = file([...info(), ...TRACKS, ...CLUSTER]);
    expect(patchWebmDuration(src.subarray(0, EBML.length + 20), 1000)).toBeNull();
    expect(patchWebmDuration(src, 0)).toBeNull();
    expect(patchWebmDuration(src, Number.NaN)).toBeNull();
  });

  // Review finding B21 (ui-review-b): the walk stopped at Info, so a seek table between Info and
  // the first Cluster was moved past without being seen, and its offset then pointed short.
  it('a pre-cluster seek table prevents duration insertion after Info (review B21)', () => {
    // SeekPosition is segment-relative: Info (5 bytes) + SeekHead (19) = Cluster at offset 24.
    const head = Uint8Array.from([
      0x1a, 0x45, 0xdf, 0xa3, 0x80, 0x18, 0x53, 0x80, 0x67, 0xff,
      0x15, 0x49, 0xa9, 0x66, 0x80,
      0x11, 0x4d, 0x9b, 0x74, 0x8e,
      0x4d, 0xbb, 0x8b, 0x53, 0xab, 0x84, 0x1f, 0x43, 0xb6, 0x75, 0x53, 0xac, 0x81, 24,
      0x1f, 0x43, 0xb6, 0x75, 0x80,
    ]);
    const patched = patchWebmDuration(head, 1000);
    // Returning null makes the caller retain the original. Check where the actual pointer lands.
    const result = patched ?? head;
    const clusterAt = result.length - 5 - 10;
    const seekPosition = result[result.length - 6];
    expect(seekPosition).toBe(clusterAt);
  });

  it('leaves the file alone when Cues, an unknown size or the end of the head comes before the first Cluster', () => {
    const cues = el([0x1c, 0x53, 0xbb, 0x6b], [1, 2, 3]);
    expect(patchWebmDuration(file([...info(), ...cues, ...TRACKS, ...CLUSTER]), 1000)).toBeNull();
    const seekHead = el([0x11, 0x4d, 0x9b, 0x74], [1, 2, 3]);
    expect(patchWebmDuration(file([...info(), ...TRACKS, ...seekHead, ...CLUSTER]), 1000)).toBeNull();
    const openTracks = el([0x16, 0x54, 0xae, 0x6b], el([0xae], [1, 2, 3, 4, 5]), { unknown: true });
    expect(patchWebmDuration(file([...info(), ...openTracks, ...CLUSTER]), 1000)).toBeNull();
    // Info and Tracks whole, but the head stops before any Cluster.
    expect(patchWebmDuration(file([...info(), ...TRACKS]), 1000)).toBeNull();
    // The length can still be read from such a head.
    const zero = [0, 0, 0, 0, 0, 0, 0, 0];
    expect(webmDurationMs(file([...info({ duration: zero }), ...TRACKS]))).toBe(0);
  });
});

describe('withWebmDuration', () => {
  it('patches the head of a Blob and appends the rest unchanged', async () => {
    const tailBytes = new Uint8Array(100_000).map((_, i) => i % 251);
    const src = file([...info(), ...TRACKS, ...CLUSTER]);
    const blob = new Blob([src, tailBytes], { type: 'video/webm' });
    const out = await withWebmDuration(blob, 9000);
    expect(out.type).toBe('video/webm');
    expect(out.size).toBe(blob.size + 11);
    const bytes = new Uint8Array(await out.arrayBuffer());
    expect(webmDurationMs(bytes.subarray(0, 4096))).toBeCloseTo(9000, 6);
    expect(endsWith(bytes, Array.from(tailBytes.subarray(-500)))).toBe(true);
  });
  it('returns the same Blob when it cannot patch', async () => {
    const blob = new Blob([new Uint8Array([1, 2, 3])], { type: 'video/mp4' });
    expect(await withWebmDuration(blob, 9000)).toBe(blob);
  });
});
