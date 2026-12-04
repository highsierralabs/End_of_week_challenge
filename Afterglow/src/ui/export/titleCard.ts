// The title card drawn into the first seconds of an exported video: the song's title and "made
// with Afterglow" in the studio's display type, over a soft shade, with a glowing rule. It is
// drawn on the 2D canvas the recorder captures, on top of the scene copied in each frame.
//
// Before changing: colours and fonts come from the theme's tokens (read once when the card is
// made), so the video matches the studio; nothing here may be a literal colour.

import { readToken } from '../kit';
import { titleCardAlpha, titleCardLayout } from './video';

export interface TitleCard {
  draw(ctx: CanvasRenderingContext2D, seconds: number): void;
}

/** Fit `text` into `maxWidth` at the context's current font, ending in an ellipsis if cut. */
function fit(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(`${text.slice(0, mid).trimEnd()}…`).width <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${text.slice(0, lo).trimEnd()}…`;
}

export function createTitleCard(title: string, width: number, height: number): TitleCard {
  const l = titleCardLayout(width, height);
  const display = readToken('--font-display') || 'sans-serif';
  const text = readToken('--text');
  const dim = readToken('--text-dim');
  const accent = readToken('--accent');
  const glow = readToken('--accent-glow');
  const shade = readToken('--scrim');
  const name = title.trim() || 'Untitled';
  const maxText = width - l.x * 2;

  return {
    draw(ctx, seconds) {
      const a = titleCardAlpha(seconds);
      if (a <= 0) return;
      ctx.save();
      ctx.globalAlpha = a;
      // A shade rising from the bottom edge, so the type reads over any scene.
      const top = l.y - l.titlePx - l.gap * 3 - l.subPx;
      const g = ctx.createLinearGradient(0, top, 0, height);
      g.addColorStop(0, 'transparent');
      g.addColorStop(1, shade);
      ctx.fillStyle = g;
      ctx.fillRect(0, top, width, height - top);

      // The rule grows from the left as the card fades in.
      const ruleY = l.y - l.titlePx - l.gap;
      const grow = Math.min(1, seconds / 0.8);
      ctx.shadowColor = glow;
      ctx.shadowBlur = l.rule * 6;
      ctx.fillStyle = accent;
      ctx.fillRect(l.x, ruleY, Math.round(l.titlePx * 2.2 * grow), l.rule);

      ctx.shadowBlur = l.titlePx * 0.35;
      ctx.fillStyle = text;
      ctx.textBaseline = 'alphabetic';
      ctx.font = `600 ${l.titlePx}px ${display}`;
      ctx.fillText(fit(ctx, name, maxText), l.x, l.y);

      ctx.shadowBlur = 0;
      ctx.fillStyle = dim;
      ctx.font = `600 ${l.subPx}px ${display}`;
      const spaced = ctx as CanvasRenderingContext2D & { letterSpacing?: string };
      if ('letterSpacing' in spaced) spaced.letterSpacing = `${Math.round(l.subPx * 0.18)}px`;
      ctx.fillText('MADE WITH AFTERGLOW', l.x, l.y + l.gap + l.subPx);
      ctx.restore();
    },
  };
}
