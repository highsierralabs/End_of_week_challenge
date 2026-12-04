// Which body a click on the picture means, and which names fit beside their bodies without
// lying on top of each other (plan T14). Pure: both work on the places plan T16's
// `labelAnchors` gives, which are where bodies are DRAWN (their lensed images), not where they
// are.
//
// The one thing to know before changing anything: places arrive in device pixels from the
// bottom left and as fractions from the top left; this file uses the fractions, turned into CSS
// pixels by the canvas's CSS size, because a click and a label are both in CSS pixels. A body
// smaller than a finger is still easy to hit: its target is never smaller than `PICK_MIN_PX`.

/** The part of a label anchor (src/render/overlays/anchors.ts) this file reads. */
export interface Place {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  /** Fractions of the picture's width and height from the top left. */
  readonly x: number;
  readonly y: number;
  /** Radius of the body's picture in device pixels. */
  readonly radiusPx: number;
  readonly distance: number;
  readonly onScreen: boolean;
}

/** The least radius of a body's target, CSS pixels: a mouse, then a finger. */
export const PICK_MIN_PX = 14;
export const PICK_MIN_TOUCH_PX = 24;

/**
 * The id of the body a press at (x, y) CSS pixels means, or null for empty sky. Among the
 * bodies whose target holds the point, the one whose centre is nearest in units of its own
 * target wins, so a planet in front of a hole's shadow can be picked off it.
 */
export function pickBody(places: readonly Place[], x: number, y: number, cssWidth: number, cssHeight: number, pixelRatio: number, touch = false): string | null {
  const least = touch ? PICK_MIN_TOUCH_PX : PICK_MIN_PX;
  let best: string | null = null;
  let bestScore = Infinity;
  for (const p of places) {
    if (!p.onScreen) continue;
    const drawn = p.radiusPx / (pixelRatio > 0 ? pixelRatio : 1);
    const reach = Math.max(drawn, least);
    const d = Math.hypot(p.x * cssWidth - x, p.y * cssHeight - y);
    if (!(d <= reach)) continue;
    // Small things first: inside a big shadow, the little target near the pointer is what was meant.
    const score = d / reach + (drawn > least ? 0.5 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = p.id;
    }
  }
  return best;
}

export interface PlacedLabel {
  readonly id: string;
  readonly name: string;
  /** Left and top of the text box, CSS pixels. */
  readonly left: number;
  readonly top: number;
  readonly selected: boolean;
}

/** A label as this file fills it in: the entries of the list handed back are reused from frame to frame. */
type Slot = { -readonly [K in keyof PlacedLabel]: PlacedLabel[K] };

/** Most names shown at once: beyond this a picture is a word cloud. */
export const MAX_LABELS = 24;
/** Rough width of one character and height of a line of label text, CSS pixels. */
export const LABEL_CHAR_PX = 6.6;
export const LABEL_LINE_PX = 16;
/** Gap between a body's edge and its name. */
export const LABEL_GAP_PX = 6;

const RANK: Readonly<Record<string, number>> = { blackhole: 0, star: 1, planet: 2, cloud: 3, probe: 4 };

const order: Place[] = [];
let chosen: string | null = null;
const byRank = (a: Place, b: Place): number => {
  const sa = a.id === chosen ? -1 : RANK[a.kind] ?? 9;
  const sb = b.id === chosen ? -1 : RANK[b.kind] ?? 9;
  return sa - sb || a.distance - b.distance;
};

/**
 * The names to draw: the selected body's first, then holes, stars, planets, nearest first; a
 * name that would overlap one already placed is left out, and so is one that would leave the
 * picture. `out` and its entries are reused, so a call in the frame loop makes no garbage once
 * the list has grown to its size: use what it returns before calling again.
 */
export function placeLabels(places: readonly Place[], selection: string | null, cssWidth: number, cssHeight: number, pixelRatio: number, out: PlacedLabel[] = []): PlacedLabel[] {
  order.length = 0;
  for (const p of places) if (p.onScreen && p.name !== '') order.push(p);
  chosen = selection;
  order.sort(byRank);
  const slots = out as Slot[];
  let count = 0;
  const ratio = pixelRatio > 0 ? pixelRatio : 1;
  for (const p of order) {
    if (count >= MAX_LABELS) break;
    const width = p.name.length * LABEL_CHAR_PX + 8;
    const r = Math.min(p.radiusPx / ratio, Math.min(cssWidth, cssHeight) * 0.5);
    let left = p.x * cssWidth + r * 0.72 + LABEL_GAP_PX;
    const top = p.y * cssHeight - r * 0.72 - LABEL_LINE_PX - LABEL_GAP_PX * 0.5;
    // Near the right edge the name goes to the body's left.
    if (left + width > cssWidth - 4) left = p.x * cssWidth - r * 0.72 - LABEL_GAP_PX - width;
    if (left < 4 || top < 4 || top + LABEL_LINE_PX > cssHeight - 4) continue;
    let clash = false;
    for (let i = 0; i < count; i++) {
      const q = slots[i]!;
      const qWidth = q.name.length * LABEL_CHAR_PX + 8;
      if (left < q.left + qWidth && q.left < left + width && top < q.top + LABEL_LINE_PX && q.top < top + LABEL_LINE_PX) {
        clash = true;
        break;
      }
    }
    if (clash) continue;
    let slot = slots[count];
    if (!slot) {
      slot = { id: '', name: '', left: 0, top: 0, selected: false };
      slots[count] = slot;
    }
    slot.id = p.id;
    slot.name = p.name;
    slot.left = left;
    slot.top = top;
    slot.selected = p.id === selection;
    count++;
  }
  // The places are the caller's, and may be reused by it: hold none of them between calls.
  order.length = 0;
  slots.length = count;
  return out;
}
