// WAV files: the engine's float samples to a 16-bit stereo PCM file (export), and back (tests and
// the dev page's checks).
//
// Before changing: the dither noise comes from a fixed-seed generator, not Math.random, so one
// song always exports to the same bytes. Keep it that way: a visitor who exports twice should get
// two identical files, and the tests compare bytes.

/** What the RIFF header of a PCM WAV file says. */
export interface WavHeader {
  sampleRate: number;
  channels: number;
  bitsPerSample: number;
  /** Byte offset of the first sample. */
  dataOffset: number;
  dataBytes: number;
  /** Sample frames (one sample per channel each). */
  frames: number;
}

const HEADER_BYTES = 44;

/**
 * Encode two channels as a 16-bit PCM WAV: clipped to -1..1, then quantized with triangular (TPDF)
 * dither of +-1 LSB. The shorter channel sets the length.
 */
export function encodeWav(left: Float32Array, right: Float32Array, sampleRate: number): ArrayBuffer {
  const frames = Math.min(left.length, right.length);
  const dataBytes = frames * 4;
  const buf = new ArrayBuffer(HEADER_BYTES + dataBytes);
  const v = new DataView(buf);
  const rate = Math.max(1, Math.round(sampleRate));
  writeAscii(v, 0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  writeAscii(v, 8, 'WAVE');
  writeAscii(v, 12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 2, true); // channels
  v.setUint32(24, rate, true);
  v.setUint32(28, rate * 4, true); // byte rate
  v.setUint16(32, 4, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  writeAscii(v, 36, 'data');
  v.setUint32(40, dataBytes, true);

  // Interleaved samples, written through an Int16Array view (WAV is little-endian, and so is every
  // platform that runs a browser; a DataView per sample is several times slower).
  const out = new Int16Array(buf, HEADER_BYTES, frames * 2);
  let seed = 0x9e3779b9 | 0;
  const rand = (): number => {
    // xorshift32, uniform in [0, 1).
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  for (let i = 0; i < frames; i++) {
    out[i * 2] = quantize(left[i]!, rand() - rand());
    out[i * 2 + 1] = quantize(right[i]!, rand() - rand());
  }
  return buf;
}

function quantize(x: number, dither: number): number {
  let s = Number.isFinite(x) ? x : 0;
  if (s > 1) s = 1;
  else if (s < -1) s = -1;
  const q = Math.round(s * 32767 + dither);
  return q > 32767 ? 32767 : q < -32768 ? -32768 : q;
}

function writeAscii(v: DataView, at: number, text: string): void {
  for (let i = 0; i < text.length; i++) v.setUint8(at + i, text.charCodeAt(i));
}

function readAscii(v: DataView, at: number, n: number): string {
  let s = '';
  for (let i = 0; i < n; i++) s += String.fromCharCode(v.getUint8(at + i));
  return s;
}

/** Read the header of a PCM WAV file, walking its chunks. Throws on anything else. */
export function decodeWavHeader(buf: ArrayBuffer): WavHeader {
  const v = new DataView(buf);
  if (buf.byteLength < 12 || readAscii(v, 0, 4) !== 'RIFF' || readAscii(v, 8, 4) !== 'WAVE') throw new Error('Not a WAV file');
  let at = 12;
  let fmt: { channels: number; sampleRate: number; bits: number } | null = null;
  while (at + 8 <= buf.byteLength) {
    const id = readAscii(v, at, 4);
    const size = v.getUint32(at + 4, true);
    const body = at + 8;
    if (id === 'fmt ') {
      if (v.getUint16(body, true) !== 1) throw new Error('Not PCM');
      fmt = { channels: v.getUint16(body + 2, true), sampleRate: v.getUint32(body + 4, true), bits: v.getUint16(body + 14, true) };
    } else if (id === 'data') {
      if (!fmt) throw new Error('data before fmt');
      const dataBytes = Math.min(size, buf.byteLength - body);
      const frameBytes = fmt.channels * (fmt.bits / 8);
      return { sampleRate: fmt.sampleRate, channels: fmt.channels, bitsPerSample: fmt.bits, dataOffset: body, dataBytes, frames: Math.floor(dataBytes / frameBytes) };
    }
    at = body + size + (size & 1);
  }
  throw new Error('No data chunk');
}

/** Decode a 16-bit stereo PCM WAV to floats (sample / 32767, the inverse of the encoder). */
export function decodeWav(buf: ArrayBuffer): { sampleRate: number; left: Float32Array; right: Float32Array } {
  const h = decodeWavHeader(buf);
  if (h.channels !== 2 || h.bitsPerSample !== 16) throw new Error('Only 16-bit stereo is decoded');
  const v = new DataView(buf, h.dataOffset, h.frames * 4);
  const left = new Float32Array(h.frames);
  const right = new Float32Array(h.frames);
  for (let i = 0; i < h.frames; i++) {
    left[i] = v.getInt16(i * 4, true) / 32767;
    right[i] = v.getInt16(i * 4 + 2, true) / 32767;
  }
  return { sampleRate: h.sampleRate, left, right };
}
