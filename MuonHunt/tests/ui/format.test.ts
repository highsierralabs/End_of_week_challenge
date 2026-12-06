import { describe, expect, it } from 'vitest';
import {
  azimuthWords, chancePercent, compassWord, confidence, count, directionWords, edgeLabel, eastOf, height, int,
  meters, northOf, plural, signed,
} from '../../src/ui/format';

describe('numbers', () => {
  it('groups thousands and says millions as words', () => {
    expect(int(1234567.4)).toBe('1,234,567');
    expect(count(999999)).toBe('999,999');
    expect(count(4_100_000)).toBe('4.1 million');
    expect(count(295_000_000)).toBe('295 million');
  });

  it('writes meters with sensible digits and a real minus sign', () => {
    expect(meters(3.24)).toBe('3.2 m');
    expect(meters(2)).toBe('2 m');
    expect(meters(46.4)).toBe('46 m');
    expect(meters(-12)).toBe('−12 m');
    expect(meters(0)).toBe('0 m');
  });

  it('signs a number and drops decimals past a hundred', () => {
    expect(signed(5.34)).toBe('+5.3');
    expect(signed(-5.34)).toBe('−5.3');
    expect(signed(0)).toBe('0.0');
    expect(signed(-0.02)).toBe('0.0');
    expect(signed(154.7)).toBe('+155');
    expect(signed(0.126, 2)).toBe('+0.13');
  });

  it('pluralizes', () => {
    expect(plural(1, 'day')).toBe('1 day');
    expect(plural(7, 'day')).toBe('7 days');
    expect(plural(1200, 'muon')).toBe('1,200 muons');
  });

  it('never rounds the size of chance away to zero', () => {
    expect(chancePercent(0.0001)).toEqual({ text: '< 0.01', digits: 2 });
    expect(chancePercent(0.03)).toEqual({ text: '0.03', digits: 2 });
    expect(chancePercent(0.4)).toEqual({ text: '0.4', digits: 1 });
  });
});

describe('directions', () => {
  // x east, y up, z south
  it('names compass points from a horizontal vector', () => {
    expect(compassWord(0, -1)).toBe('north');
    expect(compassWord(1, 0)).toBe('east');
    expect(compassWord(0, 1)).toBe('south');
    expect(compassWord(-1, 0)).toBe('west');
    expect(compassWord(1, -1)).toBe('northeast');
    expect(compassWord(-1, 1)).toBe('southwest');
  });

  it('reads an azimuth from +x toward +z', () => {
    expect(azimuthWords(0)).toBe('east');
    expect(azimuthWords(90)).toBe('south');
    expect(azimuthWords(180)).toBe('west');
    expect(azimuthWords(270)).toBe('north');
  });

  it('labels the edge of a picture by where it looks', () => {
    expect(edgeLabel([0, 0, -1])).toBe('N');
    expect(edgeLabel([-1, 0, 0])).toBe('W');
    expect(edgeLabel([0, 1, 0])).toBe('up');
    expect(edgeLabel([0, -0.9, 0.1])).toBe('down');
  });

  it('describes a direction in plain words', () => {
    expect(directionWords([0, 1, 0])).toBe('straight up');
    const d = Math.SQRT1_2;
    expect(directionWords([0, d, -d])).toBe('toward north, 45° above the horizon');
    expect(directionWords([1, -0.3, 0])).toContain('below the horizon');
  });
});

describe('positions', () => {
  it('reads east and north of the middle, and height above ground', () => {
    expect(eastOf(4.3)).toBe('4.3 m east');
    expect(eastOf(-13)).toBe('13.0 m west');
    expect(northOf(2.8)).toBe('2.8 m north');
    expect(northOf(-7)).toBe('7.0 m south');
    expect(eastOf(0)).toContain('middle');
    // a marker placed by hand reads to a tenth of a meter
    expect(height(9)).toBe('9.0 m above ground');
    expect(height(18.25)).toBe('18.3 m above ground');
    expect(height(-3)).toBe('3.0 m below ground');
  });

  it('puts north where the field book does: north is minus z', () => {
    // a marker at z = -3 reads "3 m north" when the slider shows -z
    const z = -3;
    expect(northOf(-z)).toBe('3.0 m north');
  });
});

describe('confidence', () => {
  it('turns sigma into words, with the 4 sigma line where the game puts it', () => {
    expect(confidence(-2).word).toContain('say no');
    expect(confidence(1).strength).toBe('weak');
    expect(confidence(3.9).strength).toBe('hint');
    expect(confidence(4).strength).toBe('strong');
    expect(confidence(9).word).toContain('very strong');
  });
});
