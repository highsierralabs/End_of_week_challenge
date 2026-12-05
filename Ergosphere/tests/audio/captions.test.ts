// The sound's captions (src/audio/captions.ts): the pitch shift in words, rate-limited, and the
// other things the sound tells (plan T28; architecture.md section 8: captions carry everything
// the sound does).
import { describe, expect, it } from 'vitest';
import { Captioner, OVERTONE_SAY, WEAK_HOLD_S, aboutSeconds, factorWords, gainWords, overtoneWords, shiftPhrase } from '../../src/audio/captions';
import { type SoundStatus } from '../../src/audio/protocol';

const st = (shift: number, strain = 1e-21): SoundStatus => ({ type: 'status', shift, heardHz: 2, outHz: 2 * Math.pow(2, shift), level: 0.1, strain, gain: 0.25 / strain, state: 'playing' });

describe('captions', () => {
  it('say the shift in words', () => {
    expect(shiftPhrase(0, 1)).toBe('true pitch');
    expect(shiftPhrase(6, 0.02)).toBe('pitch raised 2^6 times (64 times)');
    expect(shiftPhrase(-3, 1000)).toBe('pitch lowered 2^3 times (8 times)');
    expect(factorWords(15)).toBe('32,768');
    expect(factorWords(32)).toBe('about 4.3 billion');
    expect(aboutSeconds(3.2)).toBe('about 3 s');
    expect(aboutSeconds(300)).toBe('about 5 minutes');
  });

  it('announce a shift once it has settled, not every report', () => {
    const c = new Captioner();
    const out: (string | null)[] = [];
    for (let i = 0; i < 30; i++) out.push(c.status(st(4), 0.05, i * 0.1));
    const said = out.filter((x) => x !== null);
    expect(said).toEqual(['Chirp: pitch raised 2^4 times (16 times), heard at about 32 Hz. Made audible: a strain of about 1e-21, amplified about 2.5 x 10^20 times before your volume.']);
    for (let i = 30; i < 60; i++) out.push(c.status(st(5), 0.05, i * 0.1));
    expect(out.filter((x) => x !== null).length).toBe(2);
  });

  it('tell when the waves are too weak to hear, once they have stayed so (Rev 3)', () => {
    const c = new Captioner();
    expect(c.status(st(30, 1e-31), 1, 0)).toBeNull();
    expect(c.status(st(30, 1e-31), 1, WEAK_HOLD_S + 0.1)).toMatch(/too weak to hear \(strain about 1e-31\)/);
  });

  it('do not call a scene too weak when its wave dies away after being heard (Rev 3)', () => {
    // GW150914: 5e-22 through the inspiral, then the ringdown fades to 6e-26 after the merger.
    const c = new Captioner();
    const said: (string | null)[] = [];
    for (let i = 0; i < 40; i++) said.push(c.status(st(7, 5e-22), 0.02, i * 0.1));
    for (let i = 40; i < 100; i++) said.push(c.status(st(7, 6e-26), 0.02, i * 0.1));
    expect(said.some((x) => x !== null && /too weak/.test(x))).toBe(false);
  });

  it('say an amplification in plain words', () => {
    expect(gainWords(4.6e20)).toBe('about 4.6 x 10^20 times');
    expect(gainWords(9.96e20)).toBe('about 1.0 x 10^21 times');
    expect(gainWords(12)).toBe('about 12 times');
    expect(gainWords(0)).toBe('by an unknown factor');
  });

  it('name an unequal pair\'s overtone once it is strong enough to hear, once a scene (Rev 5)', () => {
    const c = new Captioner();
    expect(c.status({ ...st(6), overtone: 0.05 }, 0.05, 0)).toMatch(/^Chirp: pitch raised/);
    expect(c.status({ ...st(6), overtone: 0.05 }, 0.05, 0.1)).toBeNull();
    const said = c.status({ ...st(6), overtone: 0.21, lowVoice: 0.04 }, 0.05, 0.2);
    expect(said).toBe('Chirp: a second voice a fifth above the main one, at one and a half times its pitch, is the overtone an unequal pair sends out, now about 20 percent as strong.');
    expect(c.status({ ...st(6), overtone: 0.3 }, 0.05, 0.3)).toBeNull();
    expect(overtoneWords(0.12, 0.11)).toContain('A third voice, an octave below the main one, is the (2,1) wave, about 10 percent as strong.');
    c.reset();
    // Never before the pitch is told, and not for an equal pair (no overtone reported).
    expect(c.status({ ...st(6), overtone: 0 }, 0.05, 1)).toMatch(/^Chirp: pitch raised/);
    expect(c.status({ ...st(6), overtone: 0 }, 0.05, 1.1)).toBeNull();
    expect(OVERTONE_SAY).toBe(0.1);
  });
});
