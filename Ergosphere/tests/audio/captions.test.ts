// The sound's captions (src/audio/captions.ts): the pitch shift in words, rate-limited, and the
// other things the sound tells (plan T28; architecture.md section 8: captions carry everything
// the sound does).
import { describe, expect, it } from 'vitest';
import { Captioner, aboutSeconds, factorWords, shiftPhrase } from '../../src/audio/captions';
import { type SoundStatus } from '../../src/audio/protocol';

const st = (shift: number, strain = 1e-21): SoundStatus => ({ type: 'status', shift, heardHz: 2, outHz: 2 * Math.pow(2, shift), level: 0.1, strain, state: 'playing' });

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
    expect(said).toEqual(['Chirp: pitch raised 2^4 times (16 times), heard at about 32 Hz.']);
    for (let i = 30; i < 60; i++) out.push(c.status(st(5), 0.05, i * 0.1));
    expect(out.filter((x) => x !== null).length).toBe(2);
  });

  it('tell when the waves are too weak to hear', () => {
    const c = new Captioner();
    expect(c.status(st(30, 1e-31), 1, 0)).toMatch(/too weak to hear \(strain about 1e-31\)/);
  });
});
