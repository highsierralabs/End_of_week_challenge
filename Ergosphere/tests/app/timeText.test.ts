// The time bar's words.
import { describe, expect, it } from 'vitest';
import { SHORTFALL, durationText, elapsedText, shortfallText, warpText } from '../../src/app/timeText';
import { DAY_S, YEAR_S } from '../../src/contracts/units';

describe('durationText', () => {
  it('picks a unit a person would', () => {
    expect(durationText(2.5e-6)).toBe('2.5 microseconds');
    expect(durationText(0.25)).toBe('250 milliseconds');
    expect(durationText(45)).toBe('45 seconds');
    expect(durationText(600)).toBe('10 minutes');
    expect(durationText(3 * 3600)).toBe('3 hours');
    expect(durationText(3.2 * DAY_S)).toBe('3.2 days');
    expect(durationText(12 * YEAR_S)).toBe('12 years');
    expect(durationText(4.5e6 * YEAR_S)).toBe('4.5 million years');
    expect(durationText(2e10 * YEAR_S)).toBe('20 billion years');
  });

  it('uses the singular when the number shown is one', () => {
    expect(durationText(1)).toBe('1 second');
    expect(durationText(1.0004)).toBe('1 second');
    expect(durationText(1e-3)).toBe('1 millisecond');
    expect(durationText(1e-6)).toBe('1 microsecond');
  });

  it('rounds to the digits asked for and never prints an exponent for ordinary sizes', () => {
    expect(durationText(58.4 * DAY_S, 2)).toBe('58 days');
    expect(durationText(123.456, 4)).toBe('2.058 minutes');
    expect(durationText(25_000 * YEAR_S)).toBe('25 thousand years');
  });

  it('copes with zero, tiny and unusable times', () => {
    expect(durationText(0)).toBe('0 seconds');
    expect(durationText(1e-12)).toBe('0.000001 microseconds');
    expect(durationText(NaN)).toBe('an unknown time');
    expect(durationText(Infinity)).toBe('an unknown time');
  });
});

describe('warpText', () => {
  it('reads as "1 second = ..."', () => {
    expect(warpText(3.2 * DAY_S)).toBe('1 second = 3.2 days');
    expect(warpText(1e-3)).toBe('1 second = 1 millisecond');
    expect(warpText(1e9)).toBe('1 second = 32 years');
    expect(warpText(1e-6)).toBe('1 second = 1 microsecond');
  });

  it('says real time at a warp of one', () => {
    expect(warpText(1)).toBe('Real time');
  });

  it('does not print nonsense for a warp that is not one', () => {
    expect(warpText(0)).toBe('Time is stopped');
    expect(warpText(NaN)).toBe('Time is stopped');
  });
});

describe('shortfallText', () => {
  it('is silent while the simulation keeps up, is paused, or is not limited', () => {
    expect(shortfallText(100, 100, 'none', false)).toBeNull();
    expect(shortfallText(100, 100 * (1 - SHORTFALL / 2), 'cpu', false)).toBeNull();
    expect(shortfallText(100, 10, 'cpu', true)).toBeNull();
    expect(shortfallText(100, 0, 'paused', false)).toBeNull();
    expect(shortfallText(100, 10, 'none', false)).toBeNull();
  });

  it('says what is reached and why', () => {
    expect(shortfallText(DAY_S, 3600, 'cpu', false)).toBe('Reaching about 60 minutes per second: the orbits need small steps');
    expect(shortfallText(DAY_S, 3600, 'fluid', false)).toBe('Reaching about 60 minutes per second: the gas needs small steps');
  });
});

describe('elapsedText', () => {
  it('never shows a negative time', () => {
    expect(elapsedText(-5)).toBe('0 seconds');
    expect(elapsedText(142 * DAY_S)).toBe('142 days');
  });
});
