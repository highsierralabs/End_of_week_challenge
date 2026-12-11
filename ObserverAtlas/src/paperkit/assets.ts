import fell from '@fontsource/im-fell-english/files/im-fell-english-latin-400-normal.woff2?url';
import book from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff2?url';
import { PLANETS } from '../contracts.ts';
import type { PrintAssets } from './plates.ts';

const ornaments = ['zephyr', 'pegasus', 'telescope', 'armillary'];
const worlds = [...PLANETS.map((p) => p.toLowerCase()), 'sun'];
let pending: Promise<PrintAssets> | undefined;

function toData(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not embed a typeface.'));
    reader.readAsDataURL(blob);
  });
}

async function localResponse(url: string): Promise<Response> {
  const reply = await fetch(url);
  if (!reply.ok) throw new Error('A local print resource is unavailable.');
  return reply;
}

/** A transparent PNG in each SVG keeps the plates usable in print software
 * with older embedded-image support. Pixels are limited to the printed size. */
async function engraveImage(key: string): Promise<[string, string]> {
  const image = new Image();
  image.src = './art/' + key + '.webp';
  await image.decode();
  const size = ornaments.includes(key) ? 320 : key === 'sun' ? 224 : 160;
  const factor = size / Math.max(image.naturalWidth, image.naturalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * factor));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * factor));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The print studio could not engrave this image.');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return [key, canvas.toDataURL('image/png')];
}

export function collectPrintAssets(): Promise<PrintAssets> {
  if (!pending) {
    pending = Promise.all([
      Promise.all([...worlds, ...ornaments].map(engraveImage)),
      Promise.all([fell, book].map(async (url) => toData(await (await localResponse(url)).blob()))),
      Promise.all(
        ['im-fell-english', 'eb-garamond'].map(async (name) =>
          (await localResponse('./credits/' + name + '.txt')).text(),
        ),
      ),
    ]).then(([images, fonts, licenses]) => ({
      images: Object.fromEntries(images),
      display: fonts[0],
      book: fonts[1],
      licenses: licenses.join('\n\n'),
    }));
    pending = pending.catch((e) => {
      pending = undefined;
      throw e;
    });
  }
  return pending;
}
