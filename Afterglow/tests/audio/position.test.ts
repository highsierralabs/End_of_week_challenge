// carryPosition against the real engine: carried forward from one engine frame by the samples
// between frames, the position must land where the engine's next frame says it is, through swing,
// section changes, a looped section and the wrap at the end of the song.
import { describe, expect, it } from 'vitest';
import { type FromEngine, type Position, swingTick } from '../../src/contracts';
import { carryPosition, songTiming, unswing } from '../../src/audio/position';
import { createEngine, unswingTick } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { testSong } from './fixtures';

type Frame = Extract<FromEngine, { type: 'frame' }>;

/** Run the engine in 128-frame blocks and stamp each frame with the samples rendered so far. */
function framesOf(song: ReturnType<typeof testSong>, rate: number, seconds: number, setup: (e: ReturnType<typeof createEngine>) => void): { at: number; f: Frame }[] {
  const e = createEngine(rate, REGISTRY);
  e.handle({ type: 'song', song });
  setup(e);
  const l = new Float32Array(128);
  const r = new Float32Array(128);
  const out: { at: number; f: Frame }[] = [];
  let at = 0;
  for (let n = 0; n < (seconds * rate) / 128; n++) {
    e.process(l, r);
    at += 128;
    for (const m of e.drain()) if (m.type === 'frame') out.push({ at, f: m });
  }
  return out;
}

function check(song: ReturnType<typeof testSong>, rate: number, loop: number | null, once: boolean, frames: { at: number; f: Frame }[]): number {
  const t = songTiming(song);
  const out: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
  let compared = 0;
  for (let i = 0; i + 1 < frames.length; i++) {
    const a = frames[i]!;
    const b = frames[i + 1]!;
    if (!a.f.pos.playing || !b.f.pos.playing) continue;
    carryPosition(a.f.pos, (b.at - a.at) / rate, t, loop, once, out);
    expect(out.section).toBe(b.f.pos.section);
    // The engine starts each section on a whole sample, so a boundary may sit up to one sample late.
    const oneSample = (t.bpm * 24) / 60 / rate;
    expect(Math.abs(out.tick - b.f.pos.tick)).toBeLessThanOrEqual(oneSample);
    expect(Math.abs(out.songTick - b.f.pos.songTick)).toBeLessThanOrEqual(oneSample);
    compared++;
  }
  return compared;
}

describe('carryPosition', () => {
  it('unswing is the engine inverse of swingTick', () => {
    for (const swing of [0, 0.2, 1 / 3, 0.5]) {
      for (let t = 0; t < 48; t += 0.37) {
        expect(unswing(swingTick(t, swing), swing)).toBeCloseTo(t, 9);
        expect(unswing(t, swing)).toBeCloseTo(unswingTick(t, swing), 12);
      }
    }
  });

  it('follows the engine through sections and the wrap at the end (48 kHz, straight)', () => {
    const song = testSong();
    const frames = framesOf(song, 48000, 9, (e) => e.handle({ type: 'play' }));
    // Three bars at 120 bpm are 6 s: nine seconds cross both section changes and the wrap.
    expect(new Set(frames.map((f) => f.f.pos.section)).size).toBe(2);
    expect(check(song, 48000, null, false, frames)).toBeGreaterThan(300);
  });

  it('follows the engine with swing at 44.1 kHz and an odd tempo', () => {
    const song = testSong({ swing: 1 / 3, bpm: 97 });
    const frames = framesOf(song, 44100, 8, (e) => e.handle({ type: 'play', section: 0, tick: 30 }));
    expect(check(song, 44100, null, false, frames)).toBeGreaterThan(300);
  });

  it('follows a looped section', () => {
    const song = testSong();
    const frames = framesOf(song, 48000, 7, (e) => {
      e.handle({ type: 'loop', section: 1 });
      e.handle({ type: 'play', section: 1 });
    });
    expect(frames.every((f) => f.f.pos.section === 1)).toBe(true);
    expect(check(song, 48000, 1, false, frames)).toBeGreaterThan(300);
  });

  it('stops at the end of a song played once', () => {
    const song = testSong();
    const t = songTiming(song);
    const out: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
    carryPosition({ playing: true, section: 1, tick: 90, songTick: 282 }, 10, t, null, true, out);
    expect(out).toEqual({ playing: true, section: 1, tick: 96, songTick: 288 });
    carryPosition({ playing: true, section: 1, tick: 90, songTick: 282 }, 0.25, t, null, false, out);
    expect(out.section).toBe(0);
    expect(out.tick).toBeCloseTo(6, 9);
  });

  it('a play once goes through the song past a selected loop, as the engine does (engine review finding 10)', () => {
    const song = testSong();
    const frames = framesOf(song, 48000, 7, (e) => {
      e.handle({ type: 'loop', section: 0 });
      e.handle({ type: 'play', section: 0, once: true });
    });
    // The engine leaves the looped section 0 for section 1 and then stops at the end.
    expect(frames.some((f) => f.f.pos.playing && f.f.pos.section === 1)).toBe(true);
    expect(check(song, 48000, 0, true, frames)).toBeGreaterThan(200);
    const t = songTiming(song);
    const out: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
    carryPosition({ playing: true, section: 0, tick: 190, songTick: 190 }, 0.1, t, 0, true, out);
    expect(out.section).toBe(1);
    expect(out.tick).toBeCloseTo(2.8, 9);
    carryPosition({ playing: true, section: 1, tick: 90, songTick: 282 }, 10, t, 0, true, out);
    expect(out).toEqual({ playing: true, section: 1, tick: 96, songTick: 288 });
    // Without once the loop still holds.
    carryPosition({ playing: true, section: 0, tick: 190, songTick: 190 }, 0.1, t, 0, false, out);
    expect(out.section).toBe(0);
  });

  it('never goes before the top of the section and leaves a stopped position alone', () => {
    const t = songTiming(testSong());
    const out: Position = { playing: false, section: 0, tick: 0, songTick: 0 };
    carryPosition({ playing: true, section: 1, tick: 3, songTick: 195 }, -1, t, null, false, out);
    expect(out).toEqual({ playing: true, section: 1, tick: 0, songTick: 192 });
    carryPosition({ playing: false, section: 1, tick: 3, songTick: 195 }, 5, t, null, false, out);
    expect(out).toEqual({ playing: false, section: 1, tick: 3, songTick: 195 });
  });
});
