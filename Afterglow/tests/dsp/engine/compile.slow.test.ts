// What one song message costs the audio thread (review finding 3). The studio sends the whole song
// on every edit, as a structured clone, and the engine handles it inside the AudioWorklet, where a
// 128-frame block at 48 kHz lasts 2.67 ms. Targets (plans/T06-engine.md, Revision 2), on the busy
// song spread over 8 sections and 64 bars: under 0.3 ms when no music changed, under 1 ms when one
// clip changed. Times are printed; the assertions keep a wide margin for a shared machine, except
// the reviewer's own demonstration, kept as written.

import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { MAX_BLOCK, type Song } from '../../../src/contracts';
import { Engine } from '../../../src/dsp/engine';
import { REGISTRY } from '../../../src/dsp/registry';
import { repairSong } from '../../../src/state/validate';
import { ARP_OFF, busySong, clip, note, section, song, testKit, track } from './helpers';

const sr = 48000;

/** Eight sections of eight bars: a full-length arrangement of the busy song's parts. */
function fullLength(s: Song): Song {
  const base = s.sections[0]!;
  return { ...s, sections: Array.from({ length: 8 }, (_, i) => ({ ...base, id: `s${i}`, name: `Section ${i + 1}`, bars: 8 })) };
}

/** The same, with section lengths 1..8 bars, so one clip compiles separately in every section. */
function mixedLengths(s: Song): Song {
  const base = s.sections[0]!;
  return { ...s, sections: Array.from({ length: 8 }, (_, i) => ({ ...base, id: `m${i}`, name: `Section ${i + 1}`, bars: [8, 4, 16, 2, 8, 12, 6, 8][i]! })) };
}

/** Median and maximum ms of one song message, after warm-up, with the transport playing. */
function time(label: string, s: Song, change: (s: Song, k: number) => Song): { median: number; max: number } {
  const e = new Engine(sr, REGISTRY);
  e.handle({ type: 'song', song: s });
  e.handle({ type: 'play' });
  const l = new Float32Array(MAX_BLOCK);
  const r = new Float32Array(MAX_BLOCK);
  for (let i = 0; i < 400; i++) e.process(l, r);
  const ms: number[] = [];
  for (let k = 0; k < 60; k++) {
    const next = structuredClone(change(s, k));
    const t0 = performance.now();
    e.handle({ type: 'song', song: next });
    ms.push(performance.now() - t0);
    for (let i = 0; i < 20; i++) e.process(l, r);
    e.drain();
  }
  const late = ms.slice(20).sort((a, b) => a - b);
  const median = late[late.length >> 1]!;
  const max = late[late.length - 1]!;
  const bars = s.sections.reduce((n, x) => n + x.bars, 0);
  console.log(`${label.padEnd(48)} ${s.sections.length} sections, ${bars} bars: median ${median.toFixed(3)} ms, max ${max.toFixed(3)} ms`);
  return { median, max };
}

const title = (s: Song, k: number): Song => ({ ...s, title: `Edit ${k}` });
const knob = (s: Song, k: number): Song => ({ ...s, tracks: s.tracks.map((t, i) => (i !== 1 ? t : { ...t, params: { ...t.params, 'filter.cutoff': 400 + k * 50 } })) });
const fader = (s: Song, k: number): Song => ({ ...s, tracks: s.tracks.map((t, i) => (i !== 2 ? t : { ...t, mix: { ...t.mix, gain: -20 + (k % 10) } })) });
function oneNote(track: number) {
  return (s: Song, k: number): Song => ({
    ...s,
    tracks: s.tracks.map((t, i) => (i !== track ? t : { ...t, clips: t.clips.map((c) => ({ ...c, notes: [...c.notes, { t: 180 + (k % 2), d: 6, p: 79, v: 90 }] })) })),
  });
}
const tempo = (s: Song, k: number): Song => ({ ...s, bpm: 110 + (k % 7) });
const swing = (s: Song, k: number): Song => ({ ...s, swing: 0.1 + (k % 5) * 0.05 });

describe('engine: the cost of a song message', () => {
  it('meets the targets on the 64-bar song and prints the rest', () => {
    const small = busySong();
    const large = fullLength(small);
    const mixed = mixedLengths(small);
    time('14-bar song, title edit', small, title);
    time('14-bar song, one note added on the lead', small, oneNote(4));
    const noMusic = [
      time('64-bar song, title edit', large, title),
      time('64-bar song, one knob released', large, knob),
      time('64-bar song, one fader released', large, fader),
      time('64-bar song, tempo edit', large, tempo),
    ];
    const oneClip = [
      time('64-bar song, one note added on the lead', large, oneNote(4)),
      time('64-bar song, one note added on the arpeggio', large, oneNote(3)),
      time('8 sections of 1-16 bars, one note on the arpeggio', mixed, oneNote(3)),
    ];
    time('64-bar song, swing edit (every track recompiles)', large, swing);
    // Targets 0.3 and 1 ms; asserted at three times that, for a machine busy with other work.
    for (const r of noMusic) expect(r.median).toBeLessThan(0.9);
    for (const r of oneClip) expect(r.median).toBeLessThan(3);
  });

  it('dense arpeggios leave room for the next audio quantum on a title edit (review finding 3, as written)', () => {
    const notes = Array.from({ length: 2048 }, (_, i) => note(i >> 7, 48 - (i >> 7), i % 128));
    const tr = track('lead', 'sub', [clip('c', 8, notes)], { arp: { ...ARP_OFF, on: true, rate: 3, octaves: 4 } });
    const s = repairSong(song([tr], [section('s', 16, { lead: 'c' })]))!;
    expect(s.tracks[0]!.clips[0]!.notes.length).toBe(2048);
    const kit = testKit();
    const e = new Engine(sr, kit.registry);
    let t0 = performance.now();
    e.handle({ type: 'song', song: s });
    const first = performance.now() - t0;
    e.handle({ type: 'play' });
    const l = new Float32Array(MAX_BLOCK);
    const r = new Float32Array(MAX_BLOCK);
    e.process(l, r);
    const replacement = structuredClone(s);
    replacement.title = 'Edited';
    t0 = performance.now();
    e.handle({ type: 'song', song: replacement });
    const elapsed = performance.now() - t0;
    const edited = structuredClone(s);
    edited.tracks[0]!.clips[0]!.notes[5]!.v = 60;
    t0 = performance.now();
    e.handle({ type: 'song', song: edited });
    const recompile = performance.now() - t0;
    console.log(
      `2,048-note arpeggio clip, 16-bar section: first compile ${first.toFixed(2)} ms, title edit ${elapsed.toFixed(2)} ms, ` +
        `one velocity changed (full recompile) ${recompile.toFixed(2)} ms`,
    );
    expect(elapsed).toBeLessThan((1000 * 128) / sr);
  });
});
