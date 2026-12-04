// ClipPreview: the tiny picture of a clip's notes in a song cell or a clip choice, one SVG path
// in the current hue. Paths are cached per clip object (clips are immutable, so a new clip is a
// new key) and per section length, so re-rendering the grid recomputes nothing that did not change.
//
// Before changing it: the box is 100 by 32 units stretched to the cell; previewPath in grid.ts
// draws in those units.

import { type Clip, type InstrumentKind } from '../../contracts';
import { previewPath } from './grid';

const cache = new WeakMap<Clip, Map<string, string>>();

export const PREVIEW_W = 100;
export const PREVIEW_H = 32;

export function clipPath(clip: Clip, kind: InstrumentKind, sectionBars: number): string {
  let byLength = cache.get(clip);
  if (!byLength) {
    byLength = new Map();
    cache.set(clip, byLength);
  }
  const key = `${kind}:${sectionBars}`;
  let d = byLength.get(key);
  if (d === undefined) {
    d = previewPath(clip.notes, kind, clip.bars, sectionBars, PREVIEW_W, PREVIEW_H);
    byLength.set(key, d);
  }
  return d;
}

export function ClipPreview({ clip, kind, bars, class: cls }: { clip: Clip; kind: InstrumentKind; bars: number; class?: string }) {
  return (
    <svg class={cls} viewBox={`0 0 ${PREVIEW_W} ${PREVIEW_H}`} preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={clipPath(clip, kind, bars)} />
    </svg>
  );
}
