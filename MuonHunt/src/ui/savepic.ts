// "Save picture": the radiograph on screen, as a PNG to keep or share. Large and crisp (every square
// is a hard-edged block, never smoothed), with a header strip that says what it is (the game, the
// level or the lab, the telescope, the days and muons counted, the mode), the colour legend, and a
// footer with the address of the game. It is made in a canvas the page never shows and handed to the
// browser as a download: no dialog, no clipboard.
import type { DetectorImage, ImageMode, Peak, Placement } from '../contracts';
import { detectorFrame } from '../geometry';
import { count, edgeLabel, plural } from './format';
import { drawRadiograph, gradientStops, legendLabels, peakLabels, rgb } from './pixels';
import { crossBox, drawTruth, truthKeyItems, type Truth } from './truth';
import { FOUR_SIGMA_SHORT } from './words';

/** the address printed in the footer */
export const SITE_URL = 'highsierralabs.github.io/End_of_week_challenge/muon-hunt';

/** one square of the picture is this many pixels at least (a 32 by 32 picture comes out 1024 wide) */
const PICTURE_PX = 1024;
const MARGIN = 48;
const HEADER = 196;
const LEGEND = 156;
const FOOTER = 78;
export const PICTURE_WIDTH = PICTURE_PX + 2 * MARGIN;
export const PICTURE_HEIGHT = HEADER + PICTURE_PX + LEGEND + FOOTER;

const MODE_WORDS: Record<ImageMode, string> = {
  sigma: `Counted minus expected, in σ. ${FOUR_SIGMA_SHORT}`,
  counts: 'Muons that reached the telescope from each direction. Brighter: more got through.',
  expected: 'What the known structure alone would give in the same time.',
  thickness: 'How much rock the counts suggest in each direction.',
};
const MODE_NAMES: Record<ImageMode, string> = { sigma: 'Excess', counts: 'Counted', expected: 'Expected', thickness: 'Rock depth' };

export interface PictureSpec {
  image: DetectorImage;
  placement: Placement;
  mode: ImageMode;
  density: number;
  rock: string;
  peaks: Peak[];
  /** after the dig: where the hidden things were (drawn on the picture) */
  truth: Truth | null;
  /** "The test block", "The lab", "Challenge: Where is my room?" */
  title: string;
  /** the name of the place, if the title is not it */
  place: string | null;
  /** the telescope's spot, "Trench, middle" */
  spot: string;
}

/** `muon-hunt-test-block-day7.png`; a telescope's letter follows when there is more than one. */
export function pictureFileName(levelId: string, days: number, telescope: string | null): string {
  const slug = levelId.startsWith('challenge-')
    ? 'challenge'
    : levelId.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'picture';
  const letter = telescope ? `-${telescope.toLowerCase().replace(/[^a-z0-9]+/g, '')}` : '';
  return `muon-hunt-${slug}-day${Math.max(0, Math.round(days))}${letter}.png`;
}

type Ctx = CanvasRenderingContext2D;

function pill(ctx: Ctx, text: string, x: number, y: number, size: number): void {
  ctx.font = `600 ${size}px system-ui, sans-serif`;
  const width = ctx.measureText(text).width + size;
  ctx.fillStyle = 'rgba(14,10,18,0.86)';
  ctx.fillRect(x - width / 2, y - size * 0.8, width, size * 1.6);
  ctx.fillStyle = '#fff6e4';
  ctx.textAlign = 'center';
  ctx.fillText(text, x, y + 1);
}

/** Paint the whole picture into `ctx`, which belongs to a canvas PICTURE_WIDTH by PICTURE_HEIGHT. */
export function renderPicture(ctx: Ctx, spec: PictureSpec): void {
  const { image, placement, mode, density, rock } = spec;
  const W = PICTURE_WIDTH;
  const H = PICTURE_HEIGHT;
  ctx.save();
  ctx.fillStyle = '#16111e';
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // the header strip
  ctx.fillStyle = '#1f1729';
  ctx.fillRect(0, 0, W, HEADER - 12);
  ctx.fillStyle = '#d9a45b';
  ctx.fillRect(0, HEADER - 12, W, 3);
  ctx.fillStyle = '#fff2d8';
  ctx.font = '700 54px Georgia, "Iowan Old Style", serif';
  ctx.fillText('Muon Hunt', MARGIN, 72);
  ctx.fillStyle = '#d9a45b';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.fillText(spec.place ? `${spec.title} · ${spec.place}` : spec.title, MARGIN, 112);
  ctx.fillStyle = '#f3e6cc';
  ctx.font = '500 24px system-ui, sans-serif';
  ctx.fillText(`Telescope ${placement.id}, ${spec.spot} · ${plural(image.days, 'day')} · ${count(image.total)} muons counted`, MARGIN, 148);
  ctx.fillStyle = 'rgba(243,230,204,0.72)';
  ctx.font = '400 20px system-ui, sans-serif';
  ctx.fillText(`${MODE_NAMES[mode]} picture. ${MODE_WORDS[mode]}`, MARGIN, 178);

  // the radiograph itself: blocks, rings, outlines and patches as on the page
  ctx.save();
  ctx.translate(MARGIN, HEADER);
  // nothing of the picture or the outlines may reach the header or the legend: the square is a clip
  ctx.beginPath();
  ctx.rect(0, 0, PICTURE_PX, PICTURE_PX);
  ctx.clip();
  const ratio = PICTURE_PX / 480;
  const avoid = spec.truth ? crossBox(spec.truth, PICTURE_PX, image.uMax, ratio) : [];
  drawRadiograph(ctx, PICTURE_PX, image, { mode, density, detail: true, peaks: spec.peaks, ratio, avoid });
  if (spec.truth) {
    // the patch labels were laid out by the same rule as on the page: the outlines leave them be
    ctx.font = `600 ${12 * ratio}px system-ui, sans-serif`;
    const labels = mode === 'sigma'
      ? peakLabels((t) => ctx.measureText(t).width, PICTURE_PX, image.uMax, spec.peaks, ratio, avoid)
      : [];
    drawTruth(ctx, PICTURE_PX, image.uMax, spec.truth, ratio, labels);
  }
  // which way each edge looks, as the page's N, E, S, W
  const frame = detectorFrame(placement);
  const flip = (v: [number, number, number]): [number, number, number] => [-v[0], -v[1], -v[2]];
  ctx.fillStyle = '#fff6e4';
  pill(ctx, edgeLabel(frame.w), PICTURE_PX / 2, 28, 22);
  pill(ctx, edgeLabel(flip(frame.w)), PICTURE_PX / 2, PICTURE_PX - 28, 22);
  pill(ctx, edgeLabel(flip(frame.r)), 30, PICTURE_PX / 2, 22);
  pill(ctx, edgeLabel(frame.r), PICTURE_PX - 30, PICTURE_PX / 2, 22);
  ctx.restore();
  ctx.strokeStyle = 'rgba(217,164,91,0.7)';
  ctx.lineWidth = 3;
  ctx.strokeRect(MARGIN - 1.5, HEADER - 1.5, PICTURE_PX + 3, PICTURE_PX + 3);

  // the legend: the colour bar and what its ends mean
  const barY = HEADER + PICTURE_PX + 26;
  const gradient = ctx.createLinearGradient(MARGIN, 0, MARGIN + PICTURE_PX, 0);
  gradientStops(mode).forEach((color, i, all) => gradient.addColorStop(i / (all.length - 1), rgb(color)));
  ctx.fillStyle = gradient;
  ctx.fillRect(MARGIN, barY, PICTURE_PX, 22);
  const [low, middle, high] = legendLabels(image, mode, density, rock);
  ctx.fillStyle = '#f3e6cc';
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(low, MARGIN, barY + 48);
  ctx.textAlign = 'center';
  ctx.fillText(middle, MARGIN + PICTURE_PX / 2, barY + 48);
  ctx.textAlign = 'right';
  ctx.fillText(high, MARGIN + PICTURE_PX, barY + 48);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(243,230,204,0.72)';
  ctx.font = '400 19px system-ui, sans-serif';
  // the keys list only what is drawn: the marks of the Excess picture, and, after a dig, the outlines
  if (mode === 'sigma') ctx.fillText('ring: more muons than expected · slash: fewer · outline: past 4σ', MARGIN, barY + 82);
  if (spec.truth) {
    const words: Record<string, string> = { target: 'long dashes', other: 'short dashes', cross: 'cross', inside: '' };
    const text = truthKeyItems(spec.truth)
      .map((item) => (words[item.kind] ? `${words[item.kind]}: ${item.text}` : item.text))
      .join(' · ');
    ctx.fillText(text || "what was hidden lies outside this telescope's view", MARGIN, barY + (mode === 'sigma' ? 112 : 82));
  }

  // the footer
  ctx.fillStyle = '#d9a45b';
  ctx.fillRect(0, H - FOOTER, W, 3);
  ctx.fillStyle = '#f3e6cc';
  ctx.font = '600 24px system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(SITE_URL, MARGIN, H - 28);
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(243,230,204,0.6)';
  ctx.font = '400 19px system-ui, sans-serif';
  ctx.fillText('A game of looking through stone', W - MARGIN, H - 28);
  ctx.restore();
}

/** How long a saved picture's address stays valid (ms): iOS Safari can be slow to read it. */
export const URL_LIFETIME_MS = 60_000;

/** The parts of the page that saving needs; tests give their own. */
export interface SaveEnv {
  createCanvas(width: number, height: number): HTMLCanvasElement;
  download(blob: Blob, name: string): void;
}

export const pageEnv: SaveEnv = {
  createCanvas(width, height) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return canvas;
  },
  download(blob, name) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = name;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    // The browser reads the data some time after the click. Desktop browsers are quick, but iOS Safari opens the
    // picture in its own viewer or sheet and can take far longer than two seconds: the address is let go after a
    // minute, or when the page is left, whichever comes first.
    const release = (): void => {
      clearTimeout(timer);
      globalThis.removeEventListener?.('pagehide', release);
      URL.revokeObjectURL(url);
    };
    const timer = setTimeout(release, URL_LIFETIME_MS);
    globalThis.addEventListener?.('pagehide', release);
  },
};

/** Make the picture and hand it to the browser as `name`. Resolves true once it was handed over. */
export function savePicture(spec: PictureSpec, name: string, env: SaveEnv = pageEnv): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const canvas = env.createCanvas(PICTURE_WIDTH, PICTURE_HEIGHT);
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(false);
        return;
      }
      renderPicture(ctx, spec);
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        env.download(blob, name);
        resolve(true);
      }, 'image/png');
    } catch {
      resolve(false);
    }
  });
}
