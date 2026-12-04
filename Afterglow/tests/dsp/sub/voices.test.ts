// Voice handling: mono and legato, glide, unison width, voice stealing (plan T02, Checks 6 to 8).
// Before changing anything here, know that pitch is read from zero crossings of a single sine
// oscillator with the filter open, which is exact enough for glide and note-stack checks and
// does not need long FFT windows.

import { describe, expect, it } from 'vitest';
import { bandLevelDb } from '../../../src/dsp/core';
import { SR, STILL, Tape, cents, correlation, make, midiHz, peakOf, zeroCrossHz } from './helpers';

const SINE = { ...STILL, 'level.osc2': 0, 'osc1.shape': 3, 'filter.cutoff': 18000, 'filter.env': 0, 'filter.key': 0, 'filter.drive': 0, 'filter.res': 0 };

describe('mono', () => {
  it('overlapping notes do not add voices', () => {
    const s = make({ ...SINE, 'voice.mode': 1 });
    s.noteOn(60, 1);
    const t = new Tape(1).run(s, 0.2);
    s.noteOn(64, 1);
    t.run(s, 0.2);
    s.noteOn(67, 1);
    t.run(s, 0.2);
    expect(s.activeVoices()).toBe(1);
  });

  it('with legato on the second note does not retrigger the envelope; with it off it does', () => {
    const level = (legato: number): number => {
      const s = make({ ...SINE, 'voice.mode': 1, 'voice.legato': legato, 'aenv.a': 0.01, 'aenv.d': 0.1, 'aenv.s': 0.3 });
      s.noteOn(69, 1);
      const t = new Tape(1).run(s, 0.6);
      const sustain = peakOf(t.slice(0.5, 0.6));
      s.noteOn(76, 1);
      t.run(s, 0.4);
      return peakOf(t.slice(0.6, 0.65)) / sustain;
    };
    expect(level(1)).toBeLessThan(1.1);
    expect(level(0)).toBeGreaterThan(2);
  });

  it('releasing the second note returns to the first', () => {
    const s = make({ ...SINE, 'voice.mode': 1 });
    s.noteOn(57, 1);
    const t = new Tape(1.5).run(s, 0.5);
    s.noteOn(64, 1);
    t.run(s, 0.5);
    expect(Math.abs(cents(zeroCrossHz(t.slice(0.7, 1)), midiHz(64)))).toBeLessThan(5);
    s.noteOff(64);
    t.run(s, 0.5);
    expect(Math.abs(cents(zeroCrossHz(t.slice(1.2, 1.5)), midiHz(57)))).toBeLessThan(5);
    expect(s.activeVoices()).toBe(1);
    // Letting go of a note that is not sounding changes nothing; the last one releases.
    s.noteOff(60);
    expect(s.activeVoices()).toBe(1);
  });

  it('glides over the set time', () => {
    const glide = 0.2;
    const s = make({ ...SINE, 'voice.mode': 1, 'voice.glide': glide });
    s.noteOn(57, 1);
    const t = new Tape(1).run(s, 0.5);
    s.noteOn(69, 1);
    t.run(s, 0.5);
    // Halfway through, the pitch is near halfway (in semitones); after the glide time it is there.
    const mid = 12 * Math.log2(zeroCrossHz(t.slice(0.5 + glide / 2 - 0.01, 0.5 + glide / 2 + 0.01)) / midiHz(57));
    expect(mid).toBeGreaterThan(4.5);
    expect(mid).toBeLessThan(7.5);
    const early = zeroCrossHz(t.slice(0.5, 0.52));
    expect(early).toBeLessThan(midiHz(60));
    expect(Math.abs(cents(zeroCrossHz(t.slice(0.5 + glide + 0.01, 1)), 440))).toBeLessThan(5);
  });

  it('with legato on, a detached note starts at its own pitch without gliding', () => {
    const s = make({ ...SINE, 'voice.mode': 1, 'voice.glide': 0.3 });
    s.noteOn(57, 1);
    const t = new Tape(1).run(s, 0.3);
    s.noteOff(57);
    t.run(s, 0.1);
    s.noteOn(69, 1);
    t.run(s, 0.6);
    expect(Math.abs(cents(zeroCrossHz(t.slice(0.41, 0.46)), 440))).toBeLessThan(5);
  });
});

describe('unison and spread', () => {
  it('unison widens: left and right decorrelate with spread up', () => {
    const s = make({ 'voice.mode': 2, 'voice.unison': 6, 'voice.detune': 25, 'voice.spread': 1 });
    s.noteOn(57, 1);
    const t = new Tape(1).run(s, 1);
    const c = correlation(t.slice(0.2, 1), t.slice(0.2, 1, true));
    expect(c).toBeLessThan(0.9);
    expect(s.activeVoices()).toBe(6);
  });

  it('left and right are identical with spread 0 and one voice', () => {
    const s = make({ 'voice.spread': 0 });
    s.noteOn(57, 1);
    const t = new Tape(1).run(s, 1);
    for (let i = 0; i < t.L.length; i++) if (t.L[i] !== t.R[i]) throw new Error(`differs at ${i}`);
    expect(peakOf(t.L)).toBeGreaterThan(0.1);
  });

  it('unison keeps about the level of a single voice', () => {
    const one = make({ ...STILL, 'voice.mode': 1 });
    one.noteOn(57, 1);
    const six = make({ ...STILL, 'voice.mode': 2, 'voice.unison': 6, 'voice.spread': 0 });
    six.noteOn(57, 1);
    const a = new Tape(1).run(one, 1);
    const b = new Tape(1).run(six, 1);
    const db = 20 * Math.log10(peakOf(b.L) / peakOf(a.L));
    expect(Math.abs(db)).toBeLessThan(6);
  });
});

describe('voice stealing', () => {
  it('20 fast notes on 8 voices make no sample-to-sample jump larger than 0.5', () => {
    // Sines and a loud output, so any unfaded cut would show as a jump near a full voice's size.
    const s = make({ ...SINE, 'osc2.shape': 3, 'level.osc2': 1, 'out.gain': 6, 'aenv.a': 0.002, 'aenv.r': 2 });
    const t = new Tape(1);
    const pitches = [48, 55, 60, 64, 67, 71, 72, 76, 50, 57, 62, 65, 69, 74, 53, 59, 66, 70, 73, 77];
    for (const p of pitches) {
      s.noteOn(p, 1);
      t.run(s, 0.015);
    }
    expect(s.activeVoices()).toBe(8);
    t.run(s, 0.4);
    let jump = 0;
    for (let i = 1; i < t.pos; i++) {
      jump = Math.max(jump, Math.abs(t.L[i]! - t.L[i - 1]!), Math.abs(t.R[i]! - t.R[i - 1]!));
    }
    expect(peakOf(t.L, t.R)).toBeGreaterThan(0.5);
    expect(jump).toBeLessThan(0.5);
  });

  it('steals the oldest released voice before a held one', () => {
    const s = make({ ...SINE, 'aenv.r': 5, 'voice.spread': 0 });
    const t = new Tape(2);
    for (let p = 60; p < 68; p++) {
      s.noteOn(p, 1);
      t.run(s, 0.01);
    }
    s.noteOff(63);
    t.run(s, 0.1);
    s.noteOn(80, 1);
    t.run(s, 0.6);
    // 63 was released (still ringing, release 5 s); the new note took its voice, not a held one.
    const x = t.slice(0.38, 0.78);
    const band = (p: number): number => bandLevelDb(x, SR, midiHz(p) - 4, midiHz(p) + 4);
    expect(band(80) - band(60)).toBeGreaterThan(-3);
    expect(band(60) - band(63)).toBeGreaterThan(25);
    for (const p of [60, 61, 62, 64, 65, 66, 67]) expect(band(p) - band(60), `pitch ${p}`).toBeGreaterThan(-3);
    expect(s.activeVoices()).toBe(8);
  });

  it('plays the same key again on the same voice', () => {
    const s = make(SINE);
    s.noteOn(60, 1);
    const t = new Tape(1).run(s, 0.1);
    s.noteOn(60, 1);
    t.run(s, 0.1);
    expect(s.activeVoices()).toBe(1);
  });
});
