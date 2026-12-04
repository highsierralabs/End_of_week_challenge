// advanceViz and applyAnalyser: beat and phases follow the engine, impulses fire on drum note-ons
// and decay, notes age and cap at 32, chordRoot follows the section's chords, everything in range.
import { describe, expect, it } from 'vitest';
import { type FromEngine, type VizFrame } from '../../src/contracts';
import { MAX_NOTES, SPECTRUM_BANDS, WAVE_SAMPLES, advanceViz, applyAnalyser, chordRootAt, createVizState } from '../../src/audio/vizFrame';
import { createEngine } from '../../src/dsp/engine';
import { REGISTRY } from '../../src/dsp/registry';
import { testSong } from './fixtures';

type Frame = Extract<FromEngine, { type: 'frame' }>;

function frame(songTick: number, section: number, tick: number, noteOns: [number, number, number][] = [], peaks = [0, 0, 0], playing = true): Frame {
  return { type: 'frame', pos: { playing, section, tick, songTick }, peaks, master: [0.5, 0.5], reduction: 0, duck: 1, noteOns };
}

function inRange(f: VizFrame): void {
  for (const k of ['beatPhase', 'barPhase', 'progress', 'kick', 'snare', 'hat', 'level', 'low'] as const) {
    expect(f[k]).toBeGreaterThanOrEqual(0);
    expect(f[k]).toBeLessThanOrEqual(1);
  }
  expect(f.beatPhase).toBeLessThan(1);
  expect(f.barPhase).toBeLessThan(1);
  for (const v of f.levels) expect(v >= 0 && v <= 1).toBe(true);
  for (const v of f.spectrum) expect(v >= 0 && v <= 1).toBe(true);
  for (const v of f.wave) expect(v >= -1 && v <= 1).toBe(true);
  expect(f.chordRoot >= 0 && f.chordRoot < 12).toBe(true);
  expect(f.notes.length).toBeLessThanOrEqual(MAX_NOTES);
}

describe('advanceViz', () => {
  it('reads beat, phases, section and progress from the position', () => {
    const song = testSong();
    const s = createVizState(5);
    const f = advanceViz(s, frame(36, 0, 36), song, 0.02);
    expect(f.time).toBeCloseTo(5.02, 9);
    expect(f.playing).toBe(true);
    expect(f.bpm).toBe(120);
    expect(f.beat).toBe(1.5);
    expect(f.beatPhase).toBe(0.5);
    expect(f.barPhase).toBeCloseTo(36 / 96, 12);
    expect(f.sectionCount).toBe(2);
    expect(f.progress).toBeCloseTo(36 / 288, 12);
    expect(f.roles).toEqual(['drums', 'bass', 'arp']);
    expect(f.keyRoot).toBe(9);
    expect(f.palette).toBe(2);
    // A later position given directly (the host's interpolated positionNow) wins over the frame's.
    const g = advanceViz(s, null, song, 0.01, { playing: true, section: 1, tick: 12, songTick: 204 });
    expect(g).toBe(f);
    expect(g.section).toBe(1);
    expect(g.beat).toBe(8.5);
    inRange(g);
  });

  it('beat holds while stopped', () => {
    const song = testSong();
    const s = createVizState();
    advanceViz(s, frame(50, 0, 50), song, 0.01);
    const f = advanceViz(s, frame(50, 0, 50, [], [0, 0, 0], false), song, 0.5);
    expect(f.playing).toBe(false);
    expect(f.beat).toBeCloseTo(50 / 24, 12);
    advanceViz(s, null, song, 2);
    expect(f.beat).toBeCloseTo(50 / 24, 12);
  });

  it('fires impulses on drum lanes 0, 1/2 and 4/5 and lets them decay within their times', () => {
    const song = testSong();
    const s = createVizState();
    const f = advanceViz(s, frame(0, 0, 0, [[0, 0, 1]]), song, 0.01);
    expect(f.kick).toBe(1);
    expect(f.snare).toBe(0);
    advanceViz(s, frame(1, 0, 1, [[0, 2, 0.5], [0, 5, 0.4]]), song, 0);
    expect(f.snare).toBe(1);
    expect(f.hat).toBe(1);
    // A melodic note on lane-like pitches must not count as a drum.
    advanceViz(s, frame(2, 0, 2, [[1, 0, 1]]), song, 0);
    advanceViz(s, null, song, 0.1);
    expect(f.kick).toBeGreaterThan(0.1);
    expect(f.hat).toBeLessThan(f.snare);
    advanceViz(s, null, song, 0.06); // 160 ms: the hat is gone
    expect(f.hat).toBe(0);
    expect(f.kick).toBeGreaterThan(0);
    advanceViz(s, null, song, 0.15); // 310 ms: so is the kick
    expect(f.kick).toBe(0);
    expect(f.snare).toBe(0);
    inRange(f);
  });

  it('lists melodic notes newest first, ages them and keeps at most 32', () => {
    const song = testSong();
    const s = createVizState();
    let f = advanceViz(s, frame(0, 0, 0, [[1, 45, 0.8], [0, 0, 1]]), song, 0);
    expect(f.notes).toEqual([{ role: 'bass', pitch: 45, velocity: 0.8, age: 0 }]);
    f = advanceViz(s, null, song, 0.25);
    expect(f.notes[0]!.age).toBeCloseTo(0.25, 12);
    const notes = f.notes;
    for (let i = 0; i < 40; i++) advanceViz(s, frame(i, 0, i, [[2, 60 + (i % 12), 0.5]]), song, 0.01);
    expect(f.notes).toBe(notes);
    expect(f.notes.length).toBe(32);
    expect(f.notes[0]!.pitch).toBe(60 + (39 % 12));
    expect(f.notes[0]!.role).toBe('arp');
    for (let i = 1; i < f.notes.length; i++) expect(f.notes[i]!.age).toBeGreaterThanOrEqual(f.notes[i - 1]!.age);
    advanceViz(s, null, song, 9);
    expect(f.notes.length).toBe(0);
  });

  it('chordRoot follows the chords of the section under the playhead, else the key', () => {
    const song = testSong();
    expect(chordRootAt(song, 0, 0)).toBe(9);
    expect(chordRootAt(song, 0, 95.9)).toBe(9);
    expect(chordRootAt(song, 0, 96)).toBe(5);
    expect(chordRootAt(song, 1, 10)).toBe(0);
    const s = createVizState();
    expect(advanceViz(s, frame(100, 0, 100), song, 0).chordRoot).toBe(5);
    expect(advanceViz(s, frame(200, 1, 8), song, 0).chordRoot).toBe(0);
    const bare = { ...song, sections: song.sections.map((x) => ({ ...x, chords: [] })) };
    expect(advanceViz(s, frame(200, 1, 8), bare, 0).chordRoot).toBe(9);
  });

  it('levels rise with peaks and fall back when frames stop', () => {
    const song = testSong();
    const s = createVizState();
    const f = advanceViz(s, frame(0, 0, 0, [], [1, 0.1, 0]), song, 0);
    advanceViz(s, null, song, 0.1);
    expect(f.levels[0]).toBeGreaterThan(0.9);
    expect(f.levels[1]).toBeGreaterThan(0.4);
    expect(f.levels[1]).toBeLessThan(0.6);
    expect(f.levels[2]).toBe(0);
    for (let i = 0; i < 100; i++) advanceViz(s, null, song, 0.02);
    expect(f.levels[0]).toBeLessThan(0.01);
    inRange(f);
  });

  it('stays in range on a whole engine run, frame by frame', () => {
    const song = testSong({ swing: 0.25 });
    const e = createEngine(48000, REGISTRY);
    e.handle({ type: 'song', song });
    e.handle({ type: 'play' });
    const s = createVizState();
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    let kicks = 0;
    let lastBeat = -1;
    for (let n = 0; n < (7 * 48000) / 128; n++) {
      e.process(l, r);
      for (const m of e.drain()) {
        if (m.type !== 'frame') continue;
        const before = s.frame.kick;
        const f = advanceViz(s, m, song, 1024 / 48000);
        if (f.kick === 1 && before < 1) kicks++;
        inRange(f);
        if (f.section === 0 && lastBeat >= 0 && f.beat < lastBeat) expect(f.beat).toBeLessThan(1); // only the wrap goes back
        lastBeat = f.beat;
      }
    }
    // Seven seconds at 120 bpm hold 14 beats with a kick each.
    expect(kicks).toBeGreaterThanOrEqual(13);
    expect(kicks).toBeLessThanOrEqual(15);
  });
});

describe('applyAnalyser', () => {
  it('maps a tone to its band, finds the waveform, and keeps everything in range', () => {
    const rate = 48000;
    const bins = 1024;
    const freq = new Float32Array(bins).fill(-120);
    const hz = 440;
    const bin = Math.round(hz / (rate / 2048));
    freq[bin] = -12;
    freq[bin + 1] = -20;
    const time = new Float32Array(2048);
    for (let i = 0; i < time.length; i++) time[i] = 0.5 * Math.sin((2 * Math.PI * hz * i) / rate + 1);
    const s = createVizState();
    for (let i = 0; i < 30; i++) applyAnalyser(s, freq, time, rate, 1 / 60);
    const f = s.frame;
    expect(f.spectrum.length).toBe(SPECTRUM_BANDS);
    expect(f.wave.length).toBe(WAVE_SAMPLES);
    const band = Math.floor((Math.log(hz / 30) / Math.log(16000 / 30)) * SPECTRUM_BANDS);
    let loudest = 0;
    for (let k = 1; k < SPECTRUM_BANDS; k++) if (f.spectrum[k]! > f.spectrum[loudest]!) loudest = k;
    expect(Math.abs(loudest - band)).toBeLessThanOrEqual(1);
    expect(f.spectrum[0]).toBe(0);
    // The waveform starts at a rising zero crossing.
    expect(Math.abs(f.wave[0]!)).toBeLessThan(0.05);
    expect(f.wave[1]).toBeGreaterThan(f.wave[0]!);
    expect(f.level).toBeGreaterThan(0.8);
    expect(f.low).toBe(0);
    inRange(f);
    // Silence brings it all down.
    freq.fill(-Infinity);
    time.fill(0);
    for (let i = 0; i < 120; i++) applyAnalyser(s, freq, time, rate, 1 / 60);
    expect(f.level).toBeLessThan(0.01);
    expect(Math.max(...f.spectrum)).toBeLessThan(0.01);
    inRange(f);
  });
});
