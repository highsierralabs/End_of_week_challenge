// Which photo and clip sizes a device is offered (plan T32). Pure, tested in Node.
//
// The one thing to know before changing anything: a photo is drawn in tiles, so its size is not
// limited by the largest texture but by two other things. The rasterized stages draw a tile with a
// viewport as large as the whole photo, which may not exceed the GPU's limit (taken as the largest
// texture side, which no GPU here reports above its viewport limit), and the page must hold one
// band of the photo plus the PNG while it is written. On a phone 8K is offered only when the
// browser says the device has the memory; where it does not say, only a desktop gets it.

export interface PhotoSize {
  readonly id: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
  /** False when this device should not try it; `reason` says why, in a visitor's words. */
  readonly available: boolean;
  readonly reason: string;
}

export interface DeviceLimits {
  readonly maxTextureSize: number;
  /** `navigator.deviceMemory` in gigabytes, or null where the browser does not tell. */
  readonly memoryGb: number | null;
  /** True on a touch-first device. */
  readonly coarse: boolean;
  /** True when the pipeline can draw a window of a larger picture (T06 Rev 6); else one capture is the whole photo. */
  readonly tiled: boolean;
}

/** Widths of the named sizes, on the photo's long side. */
const NAMED: readonly (readonly [string, string, number])[] = [
  ['hd', 'Full HD', 1920],
  ['4k', '4K', 3840],
  ['8k', '8K', 7680],
];

/** Longest side a photo may have when drawn in one capture, not in tiles (about 16 megapixels at 16:9). */
export const SINGLE_CAPTURE_MAX_SIDE = 4096;

/** Gigabytes of memory below which a phone is not offered 8K. */
const PHONE_8K_MEMORY_GB = 6;

/** The photo sizes for a view of `viewWidth` x `viewHeight` pixels, keeping its shape. */
export function photoSizes(viewWidth: number, viewHeight: number, limits: DeviceLimits): PhotoSize[] {
  const vw = Math.max(1, Math.round(viewWidth));
  const vh = Math.max(1, Math.round(viewHeight));
  const landscape = vw >= vh;
  const sized = (long: number): { width: number; height: number } => {
    const short = Math.max(1, Math.round((long * (landscape ? vh : vw)) / (landscape ? vw : vh)));
    return landscape ? { width: long, height: short } : { width: short, height: long };
  };
  const out: PhotoSize[] = [{ id: 'screen', label: `As on screen (${vw} x ${vh})`, width: vw, height: vh, available: true, reason: '' }];
  for (const [id, name, long] of NAMED) {
    const { width, height } = sized(long);
    let reason = '';
    const side = Math.max(width, height);
    if (side > limits.maxTextureSize) reason = `This graphics chip draws pictures up to ${limits.maxTextureSize} pixels across.`;
    else if (!limits.tiled && side > SINGLE_CAPTURE_MAX_SIDE) reason = 'This build cannot draw a photo in tiles yet, and this size is too large in one piece.';
    else if (id === '8k' && limits.coarse && (limits.memoryGb === null || limits.memoryGb < PHONE_8K_MEMORY_GB)) reason = 'This device may not have the memory for an 8K photo.';
    else if (id === '8k' && limits.memoryGb !== null && limits.memoryGb < 4) reason = 'This device may not have the memory for an 8K photo.';
    out.push({ id, label: `${name} (${width} x ${height})`, width, height, available: reason === '', reason });
  }
  return out;
}

export interface ClipSize {
  readonly id: string;
  readonly label: string;
  readonly width: number;
  readonly height: number;
}

/** Clip sizes: the picture's own, and the usual video shapes, each even (video encoders want that). */
export function clipSizes(viewWidth: number, viewHeight: number): ClipSize[] {
  const even = (n: number): number => Math.max(2, 2 * Math.round(n / 2));
  const vw = even(viewWidth);
  const vh = even(viewHeight);
  return [
    { id: 'screen', label: `As on screen (${vw} x ${vh})`, width: vw, height: vh },
    { id: '720p', label: 'Wide, 1280 x 720', width: 1280, height: 720 },
    { id: '1080p', label: 'Wide, 1920 x 1080', width: 1920, height: 1080 },
    { id: 'square', label: 'Square, 1080 x 1080', width: 1080, height: 1080 },
    { id: 'tall', label: 'Tall, 1080 x 1920', width: 1080, height: 1920 },
  ];
}
