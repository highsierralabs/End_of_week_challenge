// The piano roll's logic: the view (scroll and zoom) and its coordinate maps, hit-testing notes
// with room for a finger, and every edit a gesture or a key makes: add, move, resize, select by
// marquee, duplicate, delete, velocity. Each edit returns new notes and the new selection.
//
// Before changing it: the store sorts and de-duplicates notes after every edit, so indices do not
// survive an edit. The selection is therefore a set of note keys (noteKey), and every function
// here returns notes already in the store's order so its keys match what the store will hold.
// Drags are computed from the notes as they were when the press began (never incrementally), so
// snapping and clamping cannot drift. Pure, tested in Node.

import { type Note, type SongKey } from '../../contracts';
import { clampShift, pitchSteps, shiftPitch, type RowModel } from './rows';
import { snapRound } from './time';

export function noteKey(n: Note): string {
  return `${n.t}:${n.p}:${n.d}:${n.v}`;
}

/** Sort and de-duplicate as the store does (src/state normalize: by time, then pitch). */
export function normalizeNotes(notes: readonly Note[]): Note[] {
  const seen = new Set<string>();
  const out: Note[] = [];
  for (const n of notes) {
    const k = noteKey(n);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(n);
  }
  return out.sort((a, b) => a.t - b.t || a.p - b.p);
}

export function selectedIndices(notes: readonly Note[], selection: ReadonlySet<string>): number[] {
  const out: number[] = [];
  notes.forEach((n, i) => selection.has(noteKey(n)) && out.push(i));
  return out;
}

export interface Edit {
  notes: Note[];
  selection: Set<string>;
}

function result(all: Note[], chosen: readonly Note[]): Edit {
  return { notes: normalizeNotes(all), selection: new Set(chosen.map(noteKey)) };
}

// ---------------------------------------------------------------------------------------------
// The view.

/** Scroll and zoom of the roll: the tick at the left edge, pixels per tick, top row, row height. */
export interface RollView {
  tick0: number;
  pxPerTick: number;
  row0: number;
  rowH: number;
}

export const tickToX = (v: RollView, t: number) => (t - v.tick0) * v.pxPerTick;
export const xToTick = (v: RollView, x: number) => v.tick0 + x / v.pxPerTick;
export const rowToY = (v: RollView, r: number) => (r - v.row0) * v.rowH;
export const yToRow = (v: RollView, y: number) => v.row0 + y / v.rowH;

/** Zoom time around the pixel `x`, keeping the tick under it in place. */
export function zoomTime(v: RollView, factor: number, x: number, min: number, max: number): RollView {
  const at = xToTick(v, x);
  const pxPerTick = Math.max(min, Math.min(max, v.pxPerTick * factor));
  return { ...v, pxPerTick, tick0: at - x / pxPerTick };
}

/** Keep the view inside the clip (with a little room past the end) and inside the rows. */
export function clampView(v: RollView, width: number, height: number, clipLen: number, rowCount: number): RollView {
  const spanTicks = width / v.pxPerTick;
  const maxTick = Math.max(0, clipLen - spanTicks);
  const spanRows = height / v.rowH;
  const maxRow = Math.max(0, rowCount - spanRows);
  return { ...v, tick0: Math.max(0, Math.min(maxTick, v.tick0)), row0: Math.max(0, Math.min(maxRow, v.row0)) };
}

// ---------------------------------------------------------------------------------------------
// Hit-testing.

/** Notes narrower than this (px) have no grip inside them: a drag anywhere inside moves them. */
export const SHORT_NOTE_PX = 14;

/**
 * How far the resize grip reaches inside a note `width` px wide, from its right edge: never more
 * than the right third, and nothing at all for a short note, which is resized only from the grip
 * past its end (4 px with a mouse, 14 with a finger). Otherwise a 1/16 note (9 px at the desk's
 * zoom) could only be resized when grabbed in the middle, never moved.
 */
export function gripInside(width: number, touch: boolean): number {
  if (!(width >= SHORT_NOTE_PX)) return 0;
  return Math.min(touch ? 14 : 7, width / 3);
}

export interface Hit {
  index: number;
  /** 'end' is the resize handle at the right edge. */
  part: 'body' | 'end';
}

/**
 * The note under (x, y), in roll pixels. With `touch` a finger gets slop around every note and
 * a resize handle that reaches past a short note's end; the nearest candidate wins, and on a tie
 * the later note (drawn on top).
 */
export function hitNote(notes: readonly Note[], rows: RowModel, v: RollView, x: number, y: number, touch: boolean): Hit | null {
  const slopX = touch ? 10 : 2;
  const slopY = touch ? Math.max(0, Math.min(8, (44 - v.rowH) / 2)) : 0;
  let best: Hit | null = null;
  let bestDist = Infinity;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    const row = rows.indexOf(n.p);
    if (row < 0) continue;
    const x0 = tickToX(v, n.t);
    const x1 = tickToX(v, n.t + n.d);
    const y0 = rowToY(v, row);
    const y1 = y0 + v.rowH;
    const handleOut = touch ? 14 : 4;
    if (x < x0 - slopX || x > x1 + Math.max(slopX, handleOut) || y < y0 - slopY || y > y1 + slopY) continue;
    const dx = x < x0 ? x0 - x : x > x1 ? x - x1 : 0;
    const dy = y < y0 ? y0 - y : y > y1 ? y - y1 : 0;
    const dist = dx + dy;
    if (dist > bestDist) continue;
    const part = x >= x1 - gripInside(x1 - x0, touch) ? 'end' : 'body';
    best = { index: i, part };
    bestDist = dist;
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Edits.

/** A new note at the snapped cell, `len` long (cut at the clip's end). */
export function addAt(notes: readonly Note[], t: number, p: number, len: number, v: number, clipLen: number): Edit {
  const start = Math.max(0, Math.min(clipLen - 1, Math.round(t)));
  const note: Note = { t: start, p, d: Math.max(1, Math.min(clipLen - start, Math.round(len))), v };
  return result([...notes, note], [note]);
}

/**
 * A new note on a row, or null when the row takes no new notes (under key lock, a row kept only
 * to show an out-of-key note the clip already holds).
 */
export function addOnRow(notes: readonly Note[], rows: RowModel, t: number, row: number, len: number, v: number, clipLen: number): Edit | null {
  if (!rows.canWrite(row)) return null;
  return addAt(notes, t, rows.pitchAt(row), len, v, clipLen);
}

/**
 * The keyboard cursor kept inside the clip: on a grid line, no later than the last whole grid
 * step. A clip that was shortened, or a grid that changed, must not leave it past the end.
 */
export function clampCursorTick(t: number, clipLen: number, grid: number): number {
  const last = Math.max(0, Math.floor((clipLen - 1) / grid) * grid);
  return Math.max(0, Math.min(last, Math.floor(t / grid + 1e-9) * grid));
}

/**
 * Drawing out a new note: its length follows the pointer, at least one grid step, and before the
 * pointer moves it keeps the last-used length.
 */
export function drawLength(start: number, pointerTick: number, grid: number, clipLen: number): number {
  const end = Math.max(start + grid, snapRound(pointerTick, grid));
  return Math.max(1, Math.min(clipLen - start, end - start));
}

/**
 * Move the chosen notes by ticks and by pitch steps (scale degrees when locked), clamped as a group.
 * With `replace`, a moved note that lands on an unmoved note of the same pitch and start takes its
 * place (a drop); without it (the arrow keys) the two stack, so arrows can pass through a note.
 */
export function moveBy(notes: readonly Note[], chosen: readonly number[], dTicks: number, dSteps: number, clipLen: number, key: SongKey, keyLock: boolean, replace = false): Edit {
  const set = new Set(chosen);
  let dt = Math.round(dTicks);
  for (const i of set) {
    const n = notes[i];
    if (n) dt = Math.max(-n.t, Math.min(dt, clipLen - n.t - n.d));
  }
  const pitches = [...set].map((i) => notes[i]?.p).filter((p): p is number => p !== undefined);
  const steps = clampShift(pitches, dSteps, key, keyLock);
  const moved: Note[] = [];
  const all = notes.map((n, i) => {
    if (!set.has(i)) return n;
    const m = { ...n, t: n.t + dt, p: shiftPitch(n.p, steps, key, keyLock) };
    moved.push(m);
    return m;
  });
  // A drop onto an unmoved note of the same pitch and start replaces it, so a drag never leaves two
  // notes stacked where one is heard and seen (one undo brings it back).
  const landed = new Set(moved.map((m) => m.t * 128 + m.p));
  const kept = replace ? all.filter((n, i) => set.has(i) || !landed.has(n.t * 128 + n.p)) : all;
  return result(kept, moved);
}

/**
 * A move drag. The grabbed note's start snaps to the grid (the others keep their offsets from
 * it), and its pitch goes to the row under the pointer; with key lock that is counted in scale
 * degrees, so a chord moves up the scale and stays in key.
 */
export function dragMove(base: readonly Note[], chosen: readonly number[], anchor: number, dTicksRaw: number, targetPitch: number, grid: number, clipLen: number, key: SongKey, keyLock: boolean): Edit {
  const a = base[anchor];
  if (!a) return result(base.slice(), []);
  const dt = snapRound(a.t + dTicksRaw, grid) - a.t;
  const steps = pitchSteps(a.p, targetPitch, key, keyLock);
  return moveBy(base, chosen, dt, steps, clipLen, key, keyLock, true);
}

/**
 * A resize drag: the grabbed note's end snaps to the grid and every chosen note changes length
 * by the same amount. No note gets shorter than one grid step (or its own length if that was
 * shorter) and never shorter than one tick, nor runs past the clip's end.
 */
export function dragResize(base: readonly Note[], chosen: readonly number[], anchor: number, dTicksRaw: number, grid: number, clipLen: number): Edit {
  const a = base[anchor];
  if (!a) return result(base.slice(), []);
  const end = snapRound(a.t + a.d + dTicksRaw, grid);
  return resizeBy(base, chosen, end - (a.t + a.d), grid, clipLen);
}

export function resizeBy(base: readonly Note[], chosen: readonly number[], dd: number, grid: number, clipLen: number): Edit {
  const set = new Set(chosen);
  const changed: Note[] = [];
  const all = base.map((n, i) => {
    if (!set.has(i)) return n;
    const min = Math.max(1, Math.min(grid, n.d));
    const m = { ...n, d: Math.max(min, Math.min(clipLen - n.t, Math.round(n.d + dd))) };
    changed.push(m);
    return m;
  });
  return result(all, changed);
}

/** The notes a marquee covers, in ticks and (fractional) rows; any overlap counts. */
export function marquee(notes: readonly Note[], rows: RowModel, tA: number, tB: number, rA: number, rB: number): number[] {
  const t0 = Math.min(tA, tB);
  const t1 = Math.max(tA, tB);
  const r0 = Math.min(rA, rB);
  const r1 = Math.max(rA, rB);
  const out: number[] = [];
  notes.forEach((n, i) => {
    const r = rows.indexOf(n.p);
    if (r < 0) return;
    if (n.t < t1 && n.t + n.d > t0 && r < r1 && r + 1 > r0) out.push(i);
  });
  return out;
}

export function removeAt(notes: readonly Note[], chosen: readonly number[]): Edit {
  const set = new Set(chosen);
  return result(notes.filter((_, i) => !set.has(i)), []);
}

/**
 * Ctrl+D: copies of the chosen notes right after them (shifted by the span from the first start
 * to the last end). Copies that would start past the clip's end are dropped and the rest are cut
 * to fit. Null when nothing would fit.
 */
export function duplicate(notes: readonly Note[], chosen: readonly number[], clipLen: number): Edit | null {
  const picked = chosen.map((i) => notes[i]).filter((n): n is Note => !!n);
  if (!picked.length) return null;
  const start = Math.min(...picked.map((n) => n.t));
  const end = Math.max(...picked.map((n) => n.t + n.d));
  const span = end - start;
  const copies = picked
    .map((n) => ({ ...n, t: n.t + span }))
    .filter((n) => n.t < clipLen)
    .map((n) => ({ ...n, d: Math.min(n.d, clipLen - n.t) }));
  if (!copies.length) return null;
  return result([...notes, ...copies], copies);
}

export function clampVelocity(v: number): number {
  return Math.max(1, Math.min(127, Math.round(v)));
}

/** Set (absolute) or shift (relative) the velocity of the chosen notes. */
export function velocityTo(notes: readonly Note[], chosen: readonly number[], v: number): Edit {
  const set = new Set(chosen);
  const changed: Note[] = [];
  const all = notes.map((n, i) => {
    if (!set.has(i)) return n;
    const m = { ...n, v: clampVelocity(v) };
    changed.push(m);
    return m;
  });
  return result(all, changed);
}

export function velocityBy(notes: readonly Note[], chosen: readonly number[], dv: number): Edit {
  const set = new Set(chosen);
  const changed: Note[] = [];
  const all = notes.map((n, i) => {
    if (!set.has(i)) return n;
    const m = { ...n, v: clampVelocity(n.v + dv) };
    changed.push(m);
    return m;
  });
  return result(all, changed);
}

/** Transpose every note of a clip by scale steps (locked) or semitones; null if any would leave 0..127. */
export function transposeAll(notes: readonly Note[], steps: number, key: SongKey, keyLock: boolean): Note[] | null {
  const ok = clampShift(notes.map((n) => n.p), steps, key, keyLock);
  if (ok !== steps) return null;
  return normalizeNotes(notes.map((n) => ({ ...n, p: shiftPitch(n.p, steps, key, keyLock) })));
}

/** The index of the note starting at (t, p), or of one sounding there, preferring an exact start. */
export function noteAtCell(notes: readonly Note[], t: number, p: number, grid: number): number {
  let sounding = -1;
  for (let i = 0; i < notes.length; i++) {
    const n = notes[i]!;
    if (n.p !== p) continue;
    if (n.t >= t && n.t < t + grid) return i;
    if (n.t < t && n.t + n.d > t && sounding < 0) sounding = i;
  }
  return sounding;
}

/** The touch tool or Shift decides what a drag on empty space does. */
export type EmptyDrag = 'draw' | 'select';

/** A two-finger gesture: pan by the midpoint, zoom by the spread along each axis. */
export interface Pinch {
  mid: { x: number; y: number };
  span: { x: number; y: number };
}

export function pinchView(start: RollView, a: Pinch, b: Pinch, limits: { minPx: number; maxPx: number; minRow: number; maxRow: number }): RollView {
  const sx = a.span.x > 40 && b.span.x > 1 ? b.span.x / a.span.x : 1;
  const sy = a.span.y > 40 && b.span.y > 1 ? b.span.y / a.span.y : 1;
  const pxPerTick = Math.max(limits.minPx, Math.min(limits.maxPx, start.pxPerTick * sx));
  const rowH = Math.max(limits.minRow, Math.min(limits.maxRow, start.rowH * sy));
  // The tick and row under the starting midpoint stay under the moving midpoint.
  const tick = xToTick(start, a.mid.x);
  const row = yToRow(start, a.mid.y);
  return { pxPerTick, rowH, tick0: tick - b.mid.x / pxPerTick, row0: row - b.mid.y / rowH };
}
