// Determinism and the offline render: the same messages give the same samples on two engines and
// for any buffer size, and renderSong is exactly the song plus its tail.

import { describe, expect, it } from 'vitest';
import { type DspRegistry, type ToEngine, songTicks } from '../../../src/contracts';
import { Engine, renderSong } from '../../../src/dsp/engine';
import { REGISTRY } from '../../../src/dsp/registry';
import { busySong, clip, hits, note, run, section, song, testKit, track } from './helpers';

const SR = 48000;

/** Render with messages sent at given sample positions (which must fall on call boundaries). */
function script(registry: DspRegistry, total: number, block: number, at: [number, ToEngine][]): Float32Array[] {
  const e = new Engine(SR, registry);
  const left = new Float32Array(total);
  const right = new Float32Array(total);
  let k = 0;
  for (let pos = 0; pos < total; pos += block) {
    while (k < at.length && at[k]![0] <= pos) e.handle(at[k++]![1]);
    const end = Math.min(total, pos + block);
    e.process(left.subarray(pos, end), right.subarray(pos, end));
    e.drain();
  }
  return [left, right];
}

function sameBits(a: Float32Array, b: Float32Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

describe('engine: determinism', () => {
  const s = busySong();
  const edited = { ...s, tracks: s.tracks.map((t, i) => (i === 2 ? { ...t, mix: { ...t.mix, gain: -3 } } : t)) };
  const messages: [number, ToEngine][] = [
    [0, { type: 'song', song: s }],
    [0, { type: 'play' }],
    [8192, { type: 'param', target: 't-lead', id: 'mix.pan', value: -0.7 }],
    [16384, { type: 'song', song: edited }],
    [24576, { type: 'noteOn', trackId: 't-keys', pitch: 72, velocity: 0.9 }],
    [32768, { type: 'noteOff', trackId: 't-keys', pitch: 72 }],
  ];
  const total = SR * 3;

  it('gives bit-identical output on two engines', () => {
    const [l1, r1] = script(REGISTRY, total, 128, messages);
    const [l2, r2] = script(REGISTRY, total, 128, messages);
    expect(hits(l1!, 0.01).length).toBeGreaterThan(1000);
    expect(sameBits(l1!, l2!) && sameBits(r1!, r2!)).toBe(true);
  });

  it('gives the same output for 128-frame and 4096-frame buffers', () => {
    const [l1, r1] = script(REGISTRY, total, 128, messages);
    const [l2, r2] = script(REGISTRY, total, 4096, messages);
    expect(sameBits(l1!, l2!) && sameBits(r1!, r2!)).toBe(true);
  });

  it('gives the same output for odd buffer sizes', () => {
    const start = messages.slice(0, 2);
    const [l1] = script(REGISTRY, total, 128, start);
    for (const block of [1000, 77, 1]) {
      const [l2] = script(REGISTRY, block === 1 ? 20000 : total, block, start);
      expect(sameBits(l1!.subarray(0, l2!.length), l2!)).toBe(true);
    }
  });

  it('never writes NaN and stays within the clipper', () => {
    const [l, r] = script(REGISTRY, total, 128, messages);
    for (let i = 0; i < l!.length; i++) {
      expect(Number.isFinite(l![i]!) && Math.abs(l![i]!) <= 1).toBe(true);
      expect(Number.isFinite(r![i]!) && Math.abs(r![i]!) <= 1).toBe(true);
    }
  });
});

describe('engine: renderSong', () => {
  it('is the song length plus the tail, the same as playing it once, with progress to 1', () => {
    const kit = testKit();
    const s = song(
      [track('d', 'drums', [clip('c', 1, [note(0, 1, 1), note(48, 1, 2)])])],
      [section('a', 2, { d: 'c' }), section('b', 1, { d: 'c' })],
    );
    const progress: number[] = [];
    const out = renderSong(s, kit.registry, { sampleRate: SR, tail: 1, onProgress: (f) => progress.push(f) });
    expect(out.sampleRate).toBe(SR);
    expect(out.left.length).toBe(songTicks(s) * 1000 + SR);
    expect(out.right.length).toBe(out.left.length);
    expect(progress.at(-1)).toBe(1);
    expect(progress.length).toBeGreaterThan(20);
    expect(progress.length).toBeLessThanOrEqual(51);
    for (let i = 1; i < progress.length; i++) expect(progress[i]!).toBeGreaterThan(progress[i - 1]!);
    expect(hits(out.left, 0.5)).toEqual([0, 48000, 96000, 144000, 192000, 240000]);
    // The same as a live engine told to play once.
    const kit2 = testKit();
    const e = new Engine(SR, kit2.registry);
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play', once: true });
    const live = run(e, out.left.length, 128);
    expect(sameBits(live.left, out.left)).toBe(true);
    expect(live.messages.filter((m) => m.type === 'ended').length).toBe(1);
  });

  it('renders one section looped, and defaults the tail to 4 s', () => {
    const kit = testKit();
    const s = song(
      [track('d', 'drums', [clip('x', 1, [note(0, 1, 1)]), clip('y', 1, [note(0, 1, 2), note(24, 1, 2)])])],
      [section('a', 1, { d: 'x' }), section('b', 1, { d: 'y' })],
    );
    const out = renderSong(s, kit.registry, { sampleRate: SR, section: 1, loops: 3 });
    expect(out.left.length).toBe(3 * 96000 + 4 * SR);
    expect(kit.instruments[0]!.ons().map((e) => [e.at, e.pitch])).toEqual([
      [0, 2],
      [24000, 2],
      [96000, 2],
      [120000, 2],
      [192000, 2],
      [216000, 2],
    ]);
  });

  it('renders the busy song with the placeholder registry at 44.1 kHz', () => {
    const s = busySong();
    const out = renderSong(s, REGISTRY, { sampleRate: 44100, tail: 0.5 });
    const spt = (44100 * 60) / (s.bpm * 24);
    // Changed in Revision 2 (review finding 26): each section's fractional end is carried into the
    // next, so the song lasts the whole song's ticks in samples, rounded up once (1255729 here),
    // not the sum of each section rounded up (1255730).
    const expected = Math.ceil(songTicks(s) * spt - 1e-7) + 22050;
    expect(out.left.length).toBe(expected);
    let peak = 0;
    for (const v of out.left) peak = Math.max(peak, Math.abs(v));
    expect(peak).toBeGreaterThan(0.05);
    expect(peak).toBeLessThanOrEqual(1);
  });
});
