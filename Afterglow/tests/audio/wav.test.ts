// encodeWav: header fields, length, clipping, determinism and a sine's round trip.
import { describe, expect, it } from 'vitest';
import { decodeWav, decodeWavHeader, encodeWav } from '../../src/audio/wav';

function ascii(buf: ArrayBuffer, at: number, n: number): string {
  return String.fromCharCode(...new Uint8Array(buf, at, n));
}

describe('encodeWav', () => {
  it('writes a 44-byte RIFF header for 16-bit stereo PCM', () => {
    const n = 1000;
    const buf = encodeWav(new Float32Array(n), new Float32Array(n), 48000);
    const v = new DataView(buf);
    expect(buf.byteLength).toBe(44 + n * 4);
    expect(ascii(buf, 0, 4)).toBe('RIFF');
    expect(v.getUint32(4, true)).toBe(36 + n * 4);
    expect(ascii(buf, 8, 4)).toBe('WAVE');
    expect(ascii(buf, 12, 4)).toBe('fmt ');
    expect(v.getUint32(16, true)).toBe(16);
    expect(v.getUint16(20, true)).toBe(1);
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(28, true)).toBe(48000 * 4);
    expect(v.getUint16(32, true)).toBe(4);
    expect(v.getUint16(34, true)).toBe(16);
    expect(ascii(buf, 36, 4)).toBe('data');
    expect(v.getUint32(40, true)).toBe(n * 4);
    const h = decodeWavHeader(buf);
    expect(h).toEqual({ sampleRate: 48000, channels: 2, bitsPerSample: 16, dataOffset: 44, dataBytes: n * 4, frames: n });
  });

  it('takes the shorter channel as the length and keeps any sample rate', () => {
    const buf = encodeWav(new Float32Array(300), new Float32Array(200), 44100);
    const h = decodeWavHeader(buf);
    expect(h.frames).toBe(200);
    expect(h.sampleRate).toBe(44100);
  });

  it('clips to -1..1 and turns NaN and Infinity into silence', () => {
    const l = new Float32Array([2, -3, Infinity, NaN, 1, -1]);
    const r = new Float32Array([-Infinity, 0.5, 0, 0, 1.0001, -1.5]);
    const { left, right } = decodeWav(encodeWav(l, r, 48000));
    const lsb = 1 / 32767;
    expect(left[0]).toBeGreaterThan(1 - 2 * lsb);
    expect(left[0]).toBeLessThanOrEqual(1);
    expect(left[1]).toBeLessThan(-1 + 2 * lsb);
    expect(Math.abs(left[2]!)).toBeLessThanOrEqual(lsb);
    expect(Math.abs(left[3]!)).toBeLessThanOrEqual(lsb);
    expect(Math.abs(right[0]!)).toBeLessThanOrEqual(lsb);
    expect(right[4]).toBeGreaterThan(1 - 2 * lsb);
    expect(right[5]).toBeLessThan(-1 + 2 * lsb);
  });

  it('round-trips a sine within 1 LSB plus the dither', () => {
    const n = 48000;
    const l = new Float32Array(n);
    const r = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      l[i] = 0.8 * Math.sin((2 * Math.PI * 440 * i) / 48000);
      r[i] = -0.5 * Math.sin((2 * Math.PI * 1000 * i) / 48000);
    }
    const out = decodeWav(encodeWav(l, r, 48000));
    let maxErr = 0;
    let sumErr = 0;
    for (let i = 0; i < n; i++) {
      const e = Math.abs(out.left[i]! - l[i]!) * 32767;
      const f = Math.abs(out.right[i]! - r[i]!) * 32767;
      maxErr = Math.max(maxErr, e, f);
      sumErr += out.left[i]! - l[i]!;
    }
    // Rounding is at most 0.5 LSB and triangular dither at most 1 LSB.
    expect(maxErr).toBeLessThanOrEqual(1.5 + 1e-6);
    // The dither has no DC: the mean error is a small fraction of an LSB.
    expect(Math.abs((sumErr / n) * 32767)).toBeLessThan(0.05);
  });

  it('gives the same bytes every time (seeded dither)', () => {
    const l = new Float32Array(500).map((_, i) => Math.sin(i / 7) * 0.3);
    const a = new Uint8Array(encodeWav(l, l, 48000));
    const b = new Uint8Array(encodeWav(l, l, 48000));
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true);
  });

  it('decodeWavHeader rejects what is not a WAV', () => {
    expect(() => decodeWavHeader(new ArrayBuffer(8))).toThrow();
    expect(() => decodeWavHeader(new TextEncoder().encode('RIFF....WAVEjunk').buffer as ArrayBuffer)).toThrow();
  });
});
