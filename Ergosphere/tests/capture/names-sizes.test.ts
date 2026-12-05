// File names, sizes offered, the clip's codec and fit, and the embed flag (plan T32).
import { describe, expect, it } from 'vitest';
import { clipBitrate, coverRect, pickClipType } from '../../src/capture/clip';
import { embedCode, readEmbed, withEmbed } from '../../src/capture/embed';
import { clipFileName, photoFileName, slug, timeTag } from '../../src/capture/names';
import { clipSizes, photoSizes } from '../../src/capture/sizes';

describe('names', () => {
  const date = new Date(2026, 11, 5, 14, 2, 33);
  it('makes safe file names with the scene and the time', () => {
    const name = photoFileName('TON 618', 3.2 * 86_400, date, 7680, 4320);
    expect(name).toBe('ergosphere-ton-618-t+3.2d-20261205-140233-7680x4320.png');
    expect(name).toMatch(/^[a-z0-9.+-]+$/);
    expect(clipFileName('GW150914', 0.2, date)).toBe('ergosphere-gw150914-t+200ms-20261205-140233.webm');
  });
  it('folds names that are not plain ASCII', () => {
    expect(slug('M87*')).toBe('m87-star');
    expect(slug('Sagittarius A*')).toBe('sagittarius-a-star');
    expect(slug('Étoile / ⚫ test')).toBe('etoile-test');
    expect(slug('***')).toBe('star-star-star');
    expect(slug('')).toBe('scene');
    expect(slug('x'.repeat(200)).length).toBeLessThanOrEqual(60);
  });
  it('writes time tags', () => {
    expect(timeTag(0)).toBe('t+0s');
    expect(timeTag(Number.NaN)).toBe('t+0s');
    expect(timeTag(45)).toBe('t+45s');
    expect(timeTag(7200)).toBe('t+2h');
    expect(timeTag(3e15)).toBe('t+9.5e7y');
  });
});

describe('photoSizes', () => {
  const desktop = { maxTextureSize: 16384, memoryGb: 8, coarse: false, tiled: true };
  it('keeps the view shape and offers 8K on a desktop', () => {
    const sizes = photoSizes(1440, 900, desktop);
    const eight = sizes.find((s) => s.id === '8k')!;
    expect([eight.width, eight.height, eight.available]).toEqual([7680, 4800, true]);
    expect(sizes[0]).toMatchObject({ id: 'screen', width: 1440, height: 900, available: true });
  });
  it('takes the long side of a tall view', () => {
    const four = photoSizes(1080, 2400, desktop).find((s) => s.id === '4k')!;
    expect([four.width, four.height]).toEqual([1728, 3840]);
  });
  it('withholds 8K from a phone that does not say it has the memory, or whose GPU is too small', () => {
    expect(photoSizes(1080, 2400, { maxTextureSize: 16384, memoryGb: null, coarse: true, tiled: true }).find((s) => s.id === '8k')!.available).toBe(false);
    expect(photoSizes(1080, 2400, { maxTextureSize: 16384, memoryGb: 8, coarse: true, tiled: true }).find((s) => s.id === '8k')!.available).toBe(true);
    const small = photoSizes(1920, 1080, { maxTextureSize: 4096, memoryGb: 8, coarse: false, tiled: true });
    expect(small.find((s) => s.id === '8k')!.available).toBe(false);
    expect(small.find((s) => s.id === '4k')!.available).toBe(true);
  });
  it('offers nothing over 4096 px when the pipeline cannot draw tiles', () => {
    const sizes = photoSizes(1920, 1080, { ...desktop, tiled: false });
    expect(sizes.find((s) => s.id === '4k')!.available).toBe(true);
    expect(sizes.find((s) => s.id === '8k')!.available).toBe(false);
  });
});

describe('clips', () => {
  it('picks VP9, then VP8, then any WebM, or none', () => {
    expect(pickClipType(true, () => true)).toBe('video/webm;codecs=vp9,opus');
    expect(pickClipType(false, (t) => t !== 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp8');
    expect(pickClipType(false, (t) => t === 'video/webm')).toBe('video/webm');
    expect(pickClipType(true, () => false)).toBeNull();
    expect(pickClipType(true, () => { throw new Error('no'); })).toBeNull();
  });
  it('fits by cover without stretching', () => {
    const r = coverRect(1440, 900, 1080, 1080);
    expect(r).toEqual({ x: 270, y: 0, width: 900, height: 900 });
    const tall = coverRect(1000, 1000, 1920, 1080);
    expect(tall.width).toBe(1000);
    expect(tall.height).toBeCloseTo(562.5, 9);
    expect(tall.y).toBeCloseTo(218.75, 9);
  });
  it('offers even sizes and a bitrate within bounds', () => {
    for (const c of clipSizes(1441, 901)) {
      expect(c.width % 2).toBe(0);
      expect(c.height % 2).toBe(0);
    }
    expect(clipBitrate(1920, 1080, 30)).toBe(6_220_800);
    expect(clipBitrate(100, 100, 30)).toBe(4e6);
    expect(clipBitrate(7680, 4320, 60)).toBe(40e6);
  });
});

describe('embed', () => {
  it('reads the flag', () => {
    expect(readEmbed('?embed=1')).toEqual({ controls: false });
    expect(readEmbed('?s=abc&embed=play')).toEqual({ controls: true });
    expect(readEmbed('?embed')).toEqual({ controls: false });
    expect(readEmbed('?embed=0')).toBeNull();
    expect(readEmbed('')).toBeNull();
  });
  it('sets and removes the flag without touching the rest of the address', () => {
    const href = 'https://example.org/ergosphere/?tier=phone#scene=abc';
    const on = withEmbed(href, true);
    expect(on).toBe('https://example.org/ergosphere/?tier=phone&embed=1#scene=abc');
    expect(withEmbed(on, false)).toBe(href);
  });
  it('escapes the embed code', () => {
    const code = embedCode('https://example.org/e/?a="b"', 'A <scene> & "more"');
    expect(code).toContain('src="https://example.org/e/?a=%22b%22&amp;embed=1"');
    expect(code).toContain('title="A &lt;scene&gt; &amp; &quot;more&quot;"');
  });
});
