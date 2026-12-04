// Transport: section order, looping one section, wrapping, play once, stop, frames, and replacing
// the song while it plays.

import { describe, expect, it } from 'vitest';
import { type Song } from '../../../src/contracts';
import { Engine } from '../../../src/dsp/engine';
import { clip, frames, hits, mix, note, run, section, song, testKit, track } from './helpers';

const SR = 48000; // at 120 bpm one tick is exactly 1000 samples, one bar 96000

/** Three sections of 1, 2 and 1 bars; the drum track hits lane 1, 2, 3 on beat one of each bar. */
function threeSections(): Song {
  return song(
    [track('d', 'drums', [clip('x', 1, [note(0, 1, 1)]), clip('y', 1, [note(0, 1, 2)]), clip('z', 1, [note(0, 1, 3)])])],
    [section('s0', 1, { d: 'x' }), section('s1', 2, { d: 'y' }), section('s2', 1, { d: 'z' })],
  );
}

function hitsOf(kit: ReturnType<typeof testKit>): [number, number][] {
  return kit.instruments[0]!.ons().map((e) => [e.at, e.pitch]);
}

describe('engine: transport', () => {
  it('plays the sections in order and wraps to the top at the end', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'play' });
    run(e, 96000 * 6 + 10);
    expect(hitsOf(kit)).toEqual([
      [0, 1],
      [96000, 2],
      [192000, 2],
      [288000, 3],
      [384000, 1],
      [480000, 2],
      [576000, 2],
    ]);
  });

  it('loops one section', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'loop', section: 2 });
    e.handle({ type: 'play', section: 2 });
    run(e, 96000 * 3 + 10);
    expect(hitsOf(kit)).toEqual([
      [0, 3],
      [96000, 3],
      [192000, 3],
      [288000, 3],
    ]);
  });

  it('a loop set while playing takes effect at the end of the current section', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'play' });
    e.handle({ type: 'loop', section: 0 });
    run(e, 96000 * 2 + 10);
    expect(hitsOf(kit)).toEqual([
      [0, 1],
      [96000, 1],
      [192000, 1],
    ]);
  });

  it('starts from a section and tick, and reports the position', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'play', section: 1, tick: 48 });
    const { messages } = run(e, 96000 * 2);
    expect(hitsOf(kit)[0]).toEqual([48000, 2]);
    const f = frames(messages);
    expect(f[0]!.pos).toMatchObject({ playing: true, section: 1 });
    expect(f[0]!.pos.tick).toBeCloseTo(48 + 128 / 1000, 9);
    expect(f[0]!.pos.songTick).toBeCloseTo(96 + 48 + 128 / 1000, 9);
    // A frame at least every 1024 samples while playing.
    expect(f.length).toBeGreaterThanOrEqual(Math.floor((96000 * 2) / 1024));
    const last = f.at(-1)!;
    expect(last.pos.section).toBe(2);
  });

  it('plays once: stops at the end, posts ended, plays nothing more', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'play', once: true });
    const { messages } = run(e, 96000 * 6);
    expect(hitsOf(kit).length).toBe(4);
    expect(messages.filter((m) => m.type === 'ended').length).toBe(1);
    const after = frames(messages).at(-1)!;
    expect(after.pos.playing).toBe(false);
    expect(after.pos.section).toBe(2);
    expect(after.pos.tick).toBe(96);
    // allNotesOff on the boundary sample: the end of the song.
    expect(kit.instruments[0]!.events.find((x) => x.kind === 'allOff')!.at).toBe(384000);
  });

  it('stop releases every note, keeps the position, and frames stop once silent', () => {
    const kit = testKit({ sub: 'impulse' });
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: song([track('l', 'sub', [clip('c', 1, [note(0, 96, 60)])])], [section('a', 1, { l: 'c' })]) });
    e.handle({ type: 'play' });
    run(e, 30000);
    e.handle({ type: 'stop' });
    const { messages } = run(e, 30000);
    const inst = kit.instruments[0]!;
    expect(inst.events.filter((x) => x.kind === 'allOff').map((x) => x.at)).toEqual([30080]);
    const f = frames(messages);
    expect(f[0]!.pos.playing).toBe(false);
    expect(f[0]!.pos.tick).toBeCloseTo(30.08, 9);
    expect(f.length).toBeLessThanOrEqual(2);
  });

  it('panic resets every instrument and stops', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: threeSections() });
    e.handle({ type: 'play' });
    run(e, 1000);
    e.handle({ type: 'panic' });
    run(e, 96000 * 2);
    expect(kit.instruments[0]!.events.some((x) => x.kind === 'reset')).toBe(true);
    expect(hitsOf(kit).length).toBe(1);
  });
});

describe('engine: song replaced while playing', () => {
  function base(over: Partial<Song> = {}): Song {
    return song(
      [
        track('pad', 'sub', [clip('p', 4, [note(0, 384, 60)])], { mix: mix({ pan: 1 }) }),
        track('d', 'drums', [clip('k', 1, [note(0, 1, 1), note(48, 1, 2)])], { mix: mix({ pan: -1 }) }),
      ],
      [section('a', 4, { pad: 'p', d: 'k' })],
      over,
    );
  }

  it('keeps instruments and position, does not retrigger, and sets changed parameters', () => {
    const kit = testKit({ sub: 'dc', drums: 'impulse' });
    const e = new Engine(SR, kit.registry);
    const s = base();
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    run(e, 100000);
    const changed: Song = { ...s, tracks: [{ ...s.tracks[0]!, params: { tone: 0.9 } }, s.tracks[1]!] };
    e.handle({ type: 'song', song: changed });
    const { messages } = run(e, 100000);
    expect(kit.instruments.length).toBe(2);
    const pad = kit.instruments[0]!;
    expect(pad.ons().length).toBe(1);
    expect(pad.events.filter((x) => x.kind === 'param' && x.id === 'tone').map((x) => x.value)).toEqual([0.5, 0.9]);
    // Unchanged parameters are not set again.
    expect(pad.events.filter((x) => x.kind === 'param' && x.id === 'shape').length).toBe(1);
    // The drums go on where they were: bar 2 starts on sample 96000 + 96000.
    expect(kit.instruments[1]!.ons().map((x) => x.at)).toEqual([0, 48000, 96000, 144000, 192000]);
    // Frames keep their 1024-sample cadence from the play (128, 1152, ...): the first one after
    // the replacement is at sample 100480, tick 100.48 of section 0 (no jump, no restart).
    expect(frames(messages)[0]!.pos.tick).toBeCloseTo(100.48, 6);
  });

  // Changed in Revision 2 (review finding 8): the first version released every held note of a track
  // whose events changed, so the pad's 60 was cut at 100096. Now a note the new events still hold
  // at the playhead keeps sounding, and the edit adds the new note without retriggering the old one.
  it('keeps a sounding note through an edit elsewhere on its track and carries on without retriggering', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    const s = base();
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    run(e, 100000);
    const pad = s.tracks[0]!;
    const edited: Song = { ...s, tracks: [{ ...pad, clips: [clip('p', 4, [note(0, 384, 60), note(150, 10, 67)])] }, s.tracks[1]!] };
    e.handle({ type: 'song', song: edited });
    run(e, 100000);
    const ev = kit.instruments[0]!.events.filter((x) => x.kind === 'on' || x.kind === 'off').map((x) => [x.kind, x.pitch, x.at]);
    expect(ev).toEqual([
      ['on', 60, 0],
      ['on', 67, 150000],
      ['off', 67, 160000],
    ]);
  });

  it('a removed track falls silent without a click, and a changed kind gets a new instrument', () => {
    const kit = testKit({ sub: 'dc', drums: 'dc', fm: 'dc' });
    const e = new Engine(SR, kit.registry);
    const s = base();
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    run(e, 4096);
    e.handle({ type: 'song', song: { ...s, tracks: [s.tracks[0]!] } });
    const { left, right } = run(e, 4096);
    // Left was the drums (pan -1): it ramps to zero, sample to sample smaller than 1%.
    expect(left[0]!).toBeGreaterThan(0.9);
    expect(left[4095]!).toBeLessThan(1e-5);
    for (let i = 1; i < 4096; i++) expect(Math.abs(left[i]! - left[i - 1]!)).toBeLessThan(0.01);
    expect(right[4095]!).toBeCloseTo(1, 5);
    e.handle({ type: 'song', song: { ...s, tracks: [{ ...s.tracks[0]!, kind: 'fm' }] } });
    run(e, 4096);
    expect(kit.instruments.map((x) => x.kind)).toEqual(['sub', 'drums', 'fm']);
  });

  it('a tempo change keeps the musical position', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    const s = base();
    e.handle({ type: 'song', song: s });
    e.handle({ type: 'play' });
    run(e, 96000); // one bar at 120
    e.handle({ type: 'song', song: { ...s, bpm: 60 } });
    run(e, 96000 * 3);
    // At 60 bpm a tick is 2000 samples: the hit at tick 48 of bar 2 lands 96000 samples in.
    expect(kit.instruments[1]!.ons().map((x) => x.at)).toEqual([0, 48000, 96000, 192000, 288000]);
    expect(kit.instruments[1]!.events.filter((x) => x.kind === 'tempo').map((x) => x.value)).toEqual([120, 60]);
  });

  it('a hit on the live drums is heard', () => {
    const kit = testKit();
    const e = new Engine(SR, kit.registry);
    e.handle({ type: 'song', song: base() });
    e.handle({ type: 'noteOn', trackId: 'd', pitch: 3, velocity: 1 });
    const { left } = run(e, 256);
    expect(hits(left, 0.5)).toEqual([0]);
  });
});
