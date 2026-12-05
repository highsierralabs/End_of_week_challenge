// PURPOSE: Smoke check (build-out, plan T32, proposed there under "Smoke check proposed for T17"):
//          the photo and clip panel saves real files. A 4K photo of TON 618 (a tiled capture):
//          its file name, its decoded size, and its brightness against the canvas's. Then a 3 s
//          clip of GW150914: a WebM file of more than 100 kB that a <video> plays for more than
//          2.5 s.
// USAGE:   run by scripts/smoke.mjs; alone with `node scripts/smoke.mjs --only capture`.
//          Skipped while the page has no 'capture' panel.
// OUTPUT:  the files' names and sizes, the photo's and the canvas's mean brightness, the clip's length.
// VERSION HISTORY:
//   1.0  2026-12-05  Initial release (plan T17 Rev 3).
//
// The one thing to know before changing anything: the files are taken as a visitor gets them,
// through the browser's downloads, so the check opens its own window with downloads allowed
// (Playwright's `acceptDownloads`) and watches that window's errors itself. The brightness
// compared is the mean of each pixel's brightest channel over the whole picture; the photo holds
// the screen's exposure (T32), so the two agree to a few percent when nothing is wrong, and a
// misplaced or doubled layer, a black tile or a lost exposure moves it by far more.
import { inflateSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { captureFrame } from '../image.mjs';
import { SIZES, clearPicture, openPage, showPanel, until } from '../harness.mjs';

/** The panel's title, as its rail button names it ("Show Photo and clip"). */
const PANEL = 'Photo and clip';
/** How long the 4K photo may take: 2.2 s on the development machine (plan T32), 60 s here. */
const PHOTO_MS = 60_000;
/** A 3 s clip, plus its start and its saving. */
const CLIP_MS = 30_000;
/** The photo's brightness may differ from the canvas's by this fraction (plan T32's proposal). */
const BRIGHTNESS_TOLERANCE = 0.15;
const PHOTO_NAME = /^ergosphere-ton-618-t\+.*-3840x(\d+)\.png$/;

/** Mean over the pixels of the brightest of the colour channels, 0 to 255. `channels` is 3 or 4. */
export function meanPeak(data, channels) {
  let sum = 0;
  const n = Math.floor(data.length / channels);
  for (let i = 0; i < n; i++) {
    const o = i * channels;
    sum += Math.max(data[o], data[o + 1], data[o + 2]);
  }
  return n > 0 ? sum / n : 0;
}

/**
 * Decode an 8-bit, non-interlaced PNG of colour type 2 (RGB) or 6 (RGBA): IHDR, the IDAT chunks
 * joined and inflated, each row unfiltered (PNG specification, ISO/IEC 15948, sections 11.2.2 and 9).
 */
export function decodePng(bytes) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!sig.every((b, i) => bytes[i] === b)) throw new Error('not a PNG file');
  let width = 0;
  let height = 0;
  let channels = 0;
  const idat = [];
  for (let at = 8; at + 8 <= bytes.length;) {
    const length = bytes.readUInt32BE(at);
    const type = bytes.toString('latin1', at + 4, at + 8);
    const data = bytes.subarray(at + 8, at + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      const depth = data[8];
      const colour = data[9];
      if (depth !== 8 || (colour !== 2 && colour !== 6) || data[12] !== 0) throw new Error(`a PNG this check does not read (depth ${depth}, colour type ${colour}, interlace ${data[12]})`);
      channels = colour === 6 ? 4 : 3;
    } else if (type === 'IDAT') idat.push(data);
    else if (type === 'IEND') break;
    at += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  if (raw.length !== height * (stride + 1)) throw new Error(`the image data has ${raw.length} bytes, not ${height * (stride + 1)}`);
  const out = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= channels ? out[o + x - channels] : 0;
      const b = y > 0 ? out[o - stride + x] : 0;
      const c = x >= channels && y > 0 ? out[o - stride + x - channels] : 0;
      let v = row[x];
      if (filter === 1) v += a;
      else if (filter === 2) v += b;
      else if (filter === 3) v += (a + b) >> 1;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      } else if (filter !== 0) throw new Error(`row ${y} has filter ${filter}`);
      out[o + x] = v & 255;
    }
  }
  return { width, height, channels, data: out };
}

/** One of the panel's sections ("Photo", "Clip") by its heading. */
const section = (page, title) => page.locator('.eg-capture .ek-section').filter({ has: page.getByRole('heading', { name: title, exact: true }) }).first();

/** The length of a video file as a <video> in the page reads it, seconds. A recorded WebM may say Infinity until it is sought to its end. */
async function videoSeconds(page, bytes, type) {
  return page.evaluate(async ([b64, mime]) => {
    const bin = atob(b64);
    const buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([buf], { type: mime }));
    const video = document.createElement('video');
    video.muted = true;
    video.preload = 'auto';
    try {
      await new Promise((resolve, reject) => { video.onloadedmetadata = resolve; video.onerror = () => reject(new Error('the video does not load')); video.src = url; });
      if (!Number.isFinite(video.duration)) {
        await new Promise((resolve) => { video.ontimeupdate = resolve; video.currentTime = 1e9; });
      }
      return { duration: video.duration, width: video.videoWidth, height: video.videoHeight };
    } finally {
      URL.revokeObjectURL(url);
    }
  }, [bytes.toString('base64'), type]);
}

export const check = {
  id: 'capture',
  where: ['desktop'],
  needs: ['capture'],
  async run(t) {
    const opened = await openPage(t.browser, t.base, { ...SIZES.desktop, acceptDownloads: true });
    const { page, errors } = opened;
    try {
      await page.evaluate(() => window.ergosphere.load('known-ton-618'));
      await page.evaluate(() => window.ergosphere.probe('settle'));
      await clearPicture(page);

      // The canvas's own picture, at the window's shape, before the panel covers anything.
      const canvas = await captureFrame(page, 480, 300);
      const canvasPeak = meanPeak(canvas.data, 4);

      await showPanel(page, PANEL);
      const photo = section(page, 'Photo');
      const size = photo.getByRole('combobox', { name: 'Size' });
      const offered = await size.locator('option[value="4k"]').evaluate((o) => !o.disabled).catch(() => false);
      if (!t.check(offered, 'the photo panel offers 4K here')) return;
      await size.selectOption('4k');
      const t0 = Date.now();
      const [shot] = await Promise.all([
        page.waitForEvent('download', { timeout: PHOTO_MS }),
        photo.getByRole('button', { name: 'Take photo', exact: true }).click(),
      ]);
      const name = shot.suggestedFilename();
      const file = await readFile(await shot.path());
      const photoMs = Date.now() - t0;
      const match = PHOTO_NAME.exec(name);
      t.check(match !== null, `the photo's file name says scene, time and size ("${name}")`);
      const png = decodePng(file);
      t.check(png.width === 3840 && match !== null && png.height === Number(match[1]), `the photo decodes to the size its name gives (${png.width} x ${png.height}, ${(file.length / 1e6).toFixed(2)} MB, ${(photoMs / 1000).toFixed(1)} s)`);
      const photoPeak = meanPeak(png.data, png.channels);
      const ratio = canvasPeak > 0 ? photoPeak / canvasPeak : 0;
      t.check(Math.abs(ratio - 1) <= BRIGHTNESS_TOLERANCE, `the photo is as bright as the canvas (mean brightest channel ${photoPeak.toFixed(1)} against ${canvasPeak.toFixed(1)}, ratio ${ratio.toFixed(3)}, allowed 1 +/- ${BRIGHTNESS_TOLERANCE})`);
      if (Math.abs(ratio - 1) > BRIGHTNESS_TOLERANCE) t.note(`canvas picture kept at ${t.save('capture-canvas', canvas)}`);

      // The clip: GW150914, 3 seconds, the panel's own settings otherwise.
      await page.evaluate(() => window.ergosphere.load('gw150914'));
      await page.evaluate(() => window.ergosphere.probe('settle'));
      await showPanel(page, PANEL);
      const clip = section(page, 'Clip');
      await clip.getByRole('combobox', { name: 'Length' }).selectOption('3');
      const record = clip.getByRole('button', { name: 'Record clip', exact: true });
      if (!t.check(await record.isEnabled(), 'this browser can record a clip')) return;
      const [video] = await Promise.all([
        page.waitForEvent('download', { timeout: CLIP_MS }),
        record.click(),
      ]);
      const clipName = video.suggestedFilename();
      const clipBytes = await readFile(await video.path());
      t.check(/^ergosphere-.*\.webm$/.test(clipName), `the clip is a WebM file ("${clipName}")`);
      t.check(clipBytes.length > 100_000, `the clip holds more than 100 kB (${(clipBytes.length / 1e3).toFixed(0)} kB)`);
      const played = await videoSeconds(page, clipBytes, 'video/webm');
      t.check(played.duration > 2.5 && Number.isFinite(played.duration), `the clip plays for more than 2.5 s (${played.duration.toFixed(2)} s, ${played.width} x ${played.height})`);
      // The panel's work leaves the window as it found it: no error raised on the way.
      await until(() => page.evaluate(() => document.documentElement.dataset.egPhoto === undefined), (x) => x, 10_000, 'the interface coming back after the clip');
      t.check(errors.length === 0, `taking the photo and the clip raises no page error${errors.length ? ` (${errors.slice(0, 2).join(' | ')})` : ''}`);
      t.check(opened.outside.length === 0, `the capture window stays inside the folder${opened.outside.length ? ` (${opened.outside[0]})` : ''}`);
    } finally {
      await opened.ctx.close();
    }
  },
};
