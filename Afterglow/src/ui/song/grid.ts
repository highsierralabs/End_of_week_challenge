// Pure helpers behind the song grid: chord names for the section headers, keyboard movement
// through the cells, and the geometry of the tiny note preview drawn in each cell. No DOM here,
// so tests/ui/song/grid.test.ts runs them in Node.
//
// Before changing it: a cell shows what that track plays in that section, so its preview spans
// the section's length with the clip looped (cut when the section is shorter), exactly as the
// engine plays it (architecture section 4, "Song to events").

import {
  CHORD_SUFFIX, CLIP_BARS, DRUM_LANES, NOTE_NAMES, TICKS_PER_BAR,
  type ChordEvent, type InstrumentKind, type Note, type TrackRole,
} from '../../contracts';

/** What a visitor reads for each instrument. */
export const KIND_LABELS: Readonly<Record<InstrumentKind, string>> = {
  drums: 'Drum machine',
  sub: 'Subtractive synth',
  fm: 'FM synth',
};

/** Short names for tight places (a row header). */
export const KIND_SHORT: Readonly<Record<InstrumentKind, string>> = {
  drums: 'Drum machine',
  sub: 'Sub synth',
  fm: 'FM synth',
};

/** The instrument a new track of this role starts with (the same rule src/state applies). */
export function suggestedKind(role: TrackRole): InstrumentKind {
  return role === 'drums' ? 'drums' : role === 'keys' ? 'fm' : 'sub';
}

/** The clip length a new clip gets in a section of this many bars: the longest that fits, at most 4. */
export function newClipBars(sectionBars: number): number {
  let best: number = CLIP_BARS[0];
  for (const b of CLIP_BARS) if (b <= Math.min(4, sectionBars)) best = b;
  return best;
}

/** "Am", "F", "Cmaj7", "D#m7". */
export function chordName(c: Pick<ChordEvent, 'root' | 'quality'>): string {
  return `${NOTE_NAMES[((c.root % 12) + 12) % 12]}${CHORD_SUFFIX[c.quality]}`;
}

/** The section's progression as a short line: "Am F C G", repeats in a row merged, "..." past `max`. */
export function chordLine(chords: readonly ChordEvent[], max = 4): string {
  const names: string[] = [];
  for (const c of [...chords].sort((a, b) => a.at - b.at)) {
    const n = chordName(c);
    if (names[names.length - 1] !== n) names.push(n);
  }
  if (names.length <= max) return names.join(' ');
  return `${names.slice(0, max).join(' ')} ...`;
}

export interface Cell {
  row: number;
  col: number;
}

/**
 * Where an arrow key (or Home, End, Ctrl+Home, Ctrl+End) moves the selection in a grid of
 * `rows` by `cols` cells. Returns null for any other key; stops at the edges.
 */
export function moveCell(at: Cell, key: string, rows: number, cols: number, ctrl = false): Cell | null {
  if (rows <= 0 || cols <= 0) return null;
  const clampR = (r: number) => Math.min(rows - 1, Math.max(0, r));
  const clampC = (c: number) => Math.min(cols - 1, Math.max(0, c));
  switch (key) {
    case 'ArrowUp': return { row: clampR(at.row - 1), col: clampC(at.col) };
    case 'ArrowDown': return { row: clampR(at.row + 1), col: clampC(at.col) };
    case 'ArrowLeft': return { row: clampR(at.row), col: clampC(at.col - 1) };
    case 'ArrowRight': return { row: clampR(at.row), col: clampC(at.col + 1) };
    case 'Home': return ctrl ? { row: 0, col: 0 } : { row: clampR(at.row), col: 0 };
    case 'End': return ctrl ? { row: rows - 1, col: cols - 1 } : { row: clampR(at.row), col: cols - 1 };
    default: return null;
  }
}

/** Most rectangles a preview draws, spread evenly over the section; a dense clip is still legible at this. */
export const PREVIEW_MAX_RECTS = 640;

export interface PreviewRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * The rectangles of a cell's preview in a `width` by `height` box: time across (the whole
 * section, the clip looped), pitch up (drums: one row per lane, kick at the bottom). Melodic
 * clips are scaled to their own range, at least an octave tall, so a bass line and a lead both
 * fill their cells.
 */
export function previewRects(
  notes: readonly Note[],
  kind: InstrumentKind,
  clipBars: number,
  sectionBars: number,
  width: number,
  height: number,
): PreviewRect[] {
  const out: PreviewRect[] = [];
  const total = Math.max(1, sectionBars) * TICKS_PER_BAR;
  const loop = Math.max(1, clipBars) * TICKS_PER_BAR;
  if (notes.length === 0 || width <= 0 || height <= 0) return out;

  let rows: number;
  let rowOf: (p: number) => number;
  if (kind === 'drums') {
    rows = DRUM_LANES.length;
    rowOf = (p) => rows - 1 - Math.min(rows - 1, Math.max(0, p));
  } else {
    let lo = Infinity;
    let hi = -Infinity;
    for (const n of notes) {
      if (n.p < lo) lo = n.p;
      if (n.p > hi) hi = n.p;
    }
    const used = hi - lo + 1;
    const span = Math.max(12, used);
    // Centre a narrow range in its octave; the top row is the highest pitch drawn.
    const top = hi + Math.floor((span - used) / 2);
    rows = span;
    rowOf = (p) => Math.min(rows - 1, Math.max(0, top - p));
  }
  const rowH = height / rows;
  // At least a pixel tall where it fits, never taller than its row (which would leave the box).
  const h = Math.min(rowH, Math.max(1, rowH * 0.8));
  const minW = Math.max(0.6, width / total);

  // Every note start the cell plays, in time order: pass by pass, each pass the clip's notes by
  // start. When there are more than the budget, every k-th is drawn, so the budget is spread
  // over the whole section and its last bar is as visible as its first.
  const inLoop = notes.filter((n) => n.t < loop).sort((a, b) => a.t - b.t);
  const per = inLoop.length;
  if (per === 0) return out;
  const fullPasses = Math.floor(total / loop);
  const rest = total - fullPasses * loop;
  let partial = 0;
  while (partial < per && inLoop[partial]!.t < rest) partial++;
  const count = fullPasses * per + partial;
  const stride = Math.max(1, Math.ceil(count / PREVIEW_MAX_RECTS));
  for (let k = 0; k < count; k += stride) {
    const pass = Math.floor(k / per);
    const n = inLoop[k % per]!;
    const t = pass * loop + n.t;
    const d = Math.min(n.d, loop - n.t, total - t);
    out.push({
      x: (t / total) * width,
      y: rowOf(n.p) * rowH + (rowH - h) / 2,
      w: Math.max(minW, (d / total) * width - 0.4),
      h,
    });
  }
  return out;
}

/** The same rectangles as one SVG path, so a cell's preview is one element however many notes it has. */
export function previewPath(
  notes: readonly Note[],
  kind: InstrumentKind,
  clipBars: number,
  sectionBars: number,
  width: number,
  height: number,
): string {
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return previewRects(notes, kind, clipBars, sectionBars, width, height)
    .map((r) => `M${r2(r.x)} ${r2(r.y)}h${r2(r.w)}v${r2(r.h)}h${r2(-r.w)}z`)
    .join('');
}
