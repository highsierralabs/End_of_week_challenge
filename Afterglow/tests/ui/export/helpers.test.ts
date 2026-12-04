// Tests for the export dialog's pure helpers: lengths and sizes of exports, how they are written
// for a visitor, the video sizes and file extensions, and the title card's timing and layout.

import { describe, expect, it } from 'vitest';
import { type Song } from '../../../src/contracts';
import { emptySong, newSection } from '../../../src/state';
import { fileNameFor } from '../../../src/audio/download';
import {
  aboutTime, clampLoops, formatBytes, formatCount, formatTime, rangeSeconds, sectionSeconds, songSeconds, wavBytes, wavSeconds,
} from '../../../src/ui/export/format';
import {
  TITLE_CARD_SECONDS, VIDEO_SIZES, titleCardAlpha, titleCardLayout, videoBytes, videoExtension, videoSize,
} from '../../../src/ui/export/video';

function song(bpm: number, bars: number[]): Song {
  const s = emptySong('Test');
  return { ...s, bpm, sections: bars.map((b, i) => ({ ...newSection(`S${i}`, b), bars: b })) };
}

describe('song lengths', () => {
  it('counts bars at the tempo', () => {
    // 8 bars of 4 beats at 120 bpm: 16 s.
    expect(songSeconds(song(120, [4, 4]))).toBeCloseTo(16, 9);
    expect(songSeconds(song(90, [2]))).toBeCloseTo(8 * 60 / 90, 9);
    expect(sectionSeconds(song(120, [4, 2]), 1)).toBeCloseTo(4, 9);
    expect(sectionSeconds(song(120, [4]), 3)).toBe(0);
  });
  it('ignores swing and clamps a broken tempo', () => {
    expect(songSeconds({ ...song(120, [4]), swing: 0.5 })).toBeCloseTo(8, 9);
    expect(songSeconds({ ...song(120, [4]), bpm: Number.NaN })).toBeCloseTo(8, 9);
    expect(songSeconds({ ...song(120, [4]), bpm: 1000 })).toBeCloseTo(8 * 120 / 200, 9);
  });
  it('measures ranges and WAVs with their tail', () => {
    const s = song(120, [4, 2]);
    expect(rangeSeconds(s, { kind: 'song' })).toBeCloseTo(12, 9);
    expect(rangeSeconds(s, { kind: 'section', section: 1, loops: 3 })).toBeCloseTo(12, 9);
    expect(wavSeconds(s, { kind: 'song' })).toBeCloseTo(16, 9);
    expect(wavSeconds(s, { kind: 'section', section: 0, loops: 2 }, 0)).toBeCloseTo(16, 9);
    expect(wavBytes(1)).toBe(44 + 48000 * 4);
    expect(wavBytes(-3)).toBe(44);
  });
  it('clamps loop counts', () => {
    expect(clampLoops(0)).toBe(1);
    expect(clampLoops(2.4)).toBe(2);
    expect(clampLoops(99)).toBe(16);
    expect(clampLoops(Number.NaN)).toBe(1);
  });
});

describe('formatting', () => {
  it('writes times', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(7.4)).toBe('0:07');
    expect(formatTime(59.6)).toBe('1:00');
    expect(formatTime(134)).toBe('2:14');
    expect(formatTime(3723)).toBe('1:02:03');
    expect(formatTime(-5)).toBe('0:00');
    expect(formatTime(Number.NaN)).toBe('0:00');
  });
  it('writes spoken estimates', () => {
    expect(aboutTime(2)).toBe('a few seconds');
    expect(aboutTime(18)).toBe('about 20 seconds');
    expect(aboutTime(62)).toBe('about a minute');
    expect(aboutTime(134)).toBe('about 2 minutes');
    expect(aboutTime(152)).toBe('about 2.5 minutes');
  });
  it('writes sizes and counts', () => {
    expect(formatBytes(980)).toBe('980 bytes');
    expect(formatBytes(842_100)).toBe('842 KB');
    expect(formatBytes(3_456_000)).toBe('3.5 MB');
    expect(formatBytes(12_345_678)).toBe('12 MB');
    expect(formatCount(0)).toBe('0');
    expect(formatCount(999)).toBe('999');
    expect(formatCount(1840)).toBe('1,840');
    expect(formatCount(1234567)).toBe('1,234,567');
    expect(formatCount(-1500)).toBe('-1,500');
  });
  it('makes safe file names from titles (the audio host helper the dialog uses)', () => {
    expect(fileNameFor('Night drive', 'wav')).toBe('night-drive.wav');
    expect(fileNameFor('Café / là-bas?', 'afterglow.json')).toBe('cafe-la-bas.afterglow.json');
    expect(fileNameFor('   ', 'webm')).toBe('afterglow.webm');
    expect(fileNameFor('x'.repeat(200), 'mp4').length).toBe(64);
  });
});

describe('video sizes', () => {
  it('are even, distinct and findable', () => {
    const ids = new Set(VIDEO_SIZES.map((s) => s.id));
    expect(ids.size).toBe(VIDEO_SIZES.length);
    for (const s of VIDEO_SIZES) {
      expect(s.width % 2).toBe(0);
      expect(s.height % 2).toBe(0);
      expect(s.width * s.height).toBeLessThanOrEqual(1920 * 1080);
      expect(videoSize(s.id)).toBe(s);
    }
    expect(videoSize('nope').id).toBe('720p');
    expect(videoSize('vertical').height).toBeGreaterThan(videoSize('vertical').width);
  });
  it('names the extension from the MIME type in use', () => {
    expect(videoExtension('video/webm;codecs=vp9,opus')).toBe('webm');
    expect(videoExtension('video/mp4;codecs=avc1,mp4a')).toBe('mp4');
    expect(videoExtension('VIDEO/MP4')).toBe('mp4');
    expect(videoExtension('')).toBe('webm');
  });
  it('estimates the file size from the bit rates', () => {
    expect(videoBytes(videoSize('720p'), 10)).toBe(Math.round((6_000_000 + 192_000) / 8 * 10));
    expect(videoBytes(videoSize('720p'), -1)).toBe(0);
  });
});

describe('title card', () => {
  it('fades in, holds and fades out within its seconds', () => {
    expect(titleCardAlpha(-0.1)).toBe(0);
    expect(titleCardAlpha(0)).toBe(0);
    expect(titleCardAlpha(0.2)).toBeCloseTo(0.5, 9);
    expect(titleCardAlpha(1.5)).toBe(1);
    expect(titleCardAlpha(TITLE_CARD_SECONDS - 0.4)).toBeCloseTo(0.5, 9);
    expect(titleCardAlpha(TITLE_CARD_SECONDS)).toBe(0);
    expect(titleCardAlpha(Number.NaN)).toBe(0);
  });
  it('scales with the shorter side and stays inside the frame', () => {
    for (const s of VIDEO_SIZES) {
      const l = titleCardLayout(s.width, s.height);
      expect(l.x).toBeGreaterThan(0);
      expect(l.y).toBeLessThan(s.height);
      expect(l.y - l.titlePx - l.gap * 2).toBeGreaterThan(0);
      expect(l.titlePx).toBeGreaterThan(l.subPx);
    }
    expect(titleCardLayout(1920, 1080).titlePx).toBe(titleCardLayout(1080, 1920).titlePx);
  });
});
