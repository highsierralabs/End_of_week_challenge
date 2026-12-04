// The step grid's logic: velocity levels and their cycles, which lanes are shown, how a clip is
// paged on a narrow screen, and the stroke: one press-drag-release that paints or erases steps.
//
// Before changing it: a stroke never touches the store. It collects changes per cell over the
// notes as they were when the press began, the view draws `applyChanges(base, changes)` while
// the finger moves, and the release commits that once, so a gesture is exactly one undo step.
// A step is the 16th a note starts in (floor(t / 6)); a note that starts between steps still
// lights its step and goes away with it. Pure, tested in Node.

import { DRUM_LANES, LANE_CLAP, LANE_HAT_CLOSED, LANE_HAT_OPEN, LANE_KICK, LANE_SNARE, TICKS_PER_STEP, type Note } from '../../contracts';

export const VELOCITY = { soft: 60, normal: 100, accent: 120 } as const;
export type VelocityLevel = keyof typeof VELOCITY;
export const VELOCITY_LABELS: Readonly<Record<VelocityLevel, string>> = { soft: 'soft', normal: 'normal', accent: 'accent' };

/** 110 and above is an accent (song.ts); below 80 reads as soft. */
export function velocityLevel(v: number): VelocityLevel {
  return v >= 110 ? 'accent' : v < 80 ? 'soft' : 'normal';
}

/** Press and hold, Shift-click: soft, normal, accent, soft again. */
export function cycleVelocity(v: number): number {
  const level = velocityLevel(v);
  return level === 'soft' ? VELOCITY.normal : level === 'normal' ? VELOCITY.accent : VELOCITY.soft;
}

/** A tap on a lit step: a normal hit becomes an accent; an accent or a soft hit is cleared. */
export function tapVelocity(v: number): number | null {
  return velocityLevel(v) === 'normal' ? VELOCITY.accent : null;
}

/** Lanes that stay visible when a phone folds the empty ones away. */
export const CORE_LANES: readonly number[] = [LANE_KICK, LANE_SNARE, LANE_CLAP, LANE_HAT_CLOSED, LANE_HAT_OPEN];

/**
 * The lanes to show, top to bottom. Kick at the top, as the lane list and most step sequencers
 * order them. Folded: the core lanes plus every lane a clip of the track uses.
 */
export function visibleLanes(clips: readonly { notes: readonly Note[] }[], showAll: boolean): number[] {
  if (showAll) return DRUM_LANES.map((_, i) => i);
  const used = new Set(CORE_LANES);
  for (const c of clips) for (const n of c.notes) used.add(n.p);
  return [...used].filter((l) => l >= 0 && l < DRUM_LANES.length).sort((a, b) => a - b);
}

/** True when folding would hide at least one lane. */
export function canFold(clips: readonly { notes: readonly Note[] }[]): boolean {
  return visibleLanes(clips, false).length < DRUM_LANES.length;
}

/**
 * How many steps one page shows: the whole clip when it fits at `minCell` px a step, else the
 * largest of 64, 32, 16 or 8 that fits (never fewer than 8).
 */
export function stepsPerPage(totalSteps: number, width: number, minCell: number): number {
  if (totalSteps * minCell <= width) return totalSteps;
  for (const n of [64, 32, 16, 8]) if (n < totalSteps && n * minCell <= width) return n;
  return Math.min(8, totalSteps);
}

export function cellKey(lane: number, step: number): number {
  return lane * 4096 + step;
}
export function cellOf(key: number): { lane: number; step: number } {
  return { lane: Math.floor(key / 4096), step: key % 4096 };
}

export function stepOf(n: Note): number {
  return Math.floor(n.t / TICKS_PER_STEP);
}

/** The velocity of the hit in a cell (the loudest if several start in it), or null. */
export function cellVelocity(notes: readonly Note[], lane: number, step: number): number | null {
  let v: number | null = null;
  for (const n of notes) if (n.p === lane && stepOf(n) === step) v = Math.max(v ?? 0, n.v);
  return v;
}

/** Changes per cell: a velocity to set (adding the hit if the cell is empty) or null to clear. */
export type CellChanges = ReadonlyMap<number, number | null>;

export function applyChanges(base: readonly Note[], changes: CellChanges): Note[] {
  if (!changes.size) return base.slice();
  const out: Note[] = [];
  const seen = new Set<number>();
  for (const n of base) {
    const key = cellKey(n.p, stepOf(n));
    if (!changes.has(key)) {
      out.push(n);
      continue;
    }
    const v = changes.get(key);
    if (v === null || v === undefined) continue;
    out.push(n.v === v ? n : { ...n, v });
    seen.add(key);
  }
  for (const [key, v] of changes) {
    if (v === null || seen.has(key)) continue;
    const { lane, step } = cellOf(key);
    out.push({ t: step * TICKS_PER_STEP, d: TICKS_PER_STEP, p: lane, v });
  }
  return out.sort((a, b) => a.t - b.t || a.p - b.p);
}

/** The cells on a straight line between two cells, both ends included (a fast drag skips none). */
export function cellsBetween(a: { lane: number; step: number }, b: { lane: number; step: number }): { lane: number; step: number }[] {
  const out: { lane: number; step: number }[] = [];
  const dx = Math.abs(b.step - a.step);
  const dy = Math.abs(b.lane - a.lane);
  const n = Math.max(dx, dy);
  for (let i = 0; i <= n; i++) {
    const f = n === 0 ? 0 : i / n;
    out.push({ lane: Math.round(a.lane + (b.lane - a.lane) * f), step: Math.round(a.step + (b.step - a.step) * f) });
  }
  return out;
}

export interface Stroke {
  /** Paint lights steps, erase clears them; decided by the first cell (or a right button). */
  mode: 'paint' | 'erase';
  start: { lane: number; step: number };
  last: { lane: number; step: number };
  /** The first cell was lit before the press: a release without moving is a tap on it. */
  startLit: boolean;
  /** Erase forced by the right mouse button: the first cell clears at once. */
  forced: boolean;
  moved: boolean;
  /** A hold or Shift-click already changed the first cell's velocity; the release does no tap. */
  cycled: boolean;
  changes: Map<number, number | null>;
  /**
   * The lanes on screen, top to bottom. A drag between two rows paints only the rows it crosses
   * on screen, so a lane folded away between them is never touched.
   */
  lanes: readonly number[];
}

/** Every lane, in screen order: what a stroke assumes when it is not told which are shown. */
const ALL_LANES: readonly number[] = DRUM_LANES.map((_, i) => i);

/** Begin a stroke on a cell. An empty cell is lit at once (the visitor sees it under the finger). */
export function startStroke(
  base: readonly Note[], lane: number, step: number,
  opts: { erase?: boolean; velocity?: number; lanes?: readonly number[] } = {},
): Stroke {
  const v = cellVelocity(base, lane, step);
  const startLit = v !== null;
  const forced = !!opts.erase;
  const mode = forced || startLit ? 'erase' : 'paint';
  const changes = new Map<number, number | null>();
  if (mode === 'paint') changes.set(cellKey(lane, step), opts.velocity ?? VELOCITY.normal);
  else if (forced && startLit) changes.set(cellKey(lane, step), null);
  const lanes = opts.lanes?.length ? opts.lanes.slice() : ALL_LANES;
  return { mode, start: { lane, step }, last: { lane, step }, startLit, forced, moved: false, cycled: false, changes, lanes };
}

/**
 * Carry the stroke to another cell, through every cell in between on screen: the line is drawn
 * over row positions in `stroke.lanes` and each row it crosses is mapped back to its lane.
 */
export function extendStroke(stroke: Stroke, base: readonly Note[], lane: number, step: number): Stroke {
  if (lane === stroke.last.lane && step === stroke.last.step) return stroke;
  const changes = new Map(stroke.changes);
  const paintV = stroke.changes.get(cellKey(stroke.start.lane, stroke.start.step)) ?? VELOCITY.normal;
  const rowOf = (l: number) => stroke.lanes.indexOf(l);
  const from = rowOf(stroke.last.lane);
  const to = rowOf(lane);
  // A lane that is not on screen (it cannot come from the pointer) is reached directly.
  const cells = from < 0 || to < 0
    ? [{ lane, step }]
    : cellsBetween({ lane: from, step: stroke.last.step }, { lane: to, step }).map((c) => ({ lane: stroke.lanes[c.lane]!, step: c.step }));
  if (!stroke.moved && stroke.mode === 'erase') cells.unshift(stroke.start);
  for (const c of cells) {
    const key = cellKey(c.lane, c.step);
    const lit = cellVelocity(base, c.lane, c.step) !== null;
    if (stroke.mode === 'paint' && !lit && !changes.has(key)) changes.set(key, paintV);
    if (stroke.mode === 'erase' && lit) changes.set(key, null);
  }
  return { ...stroke, last: { lane, step }, moved: true, changes };
}

/** A hold, or a Shift-click: cycle the first cell's velocity (soft, normal, accent). */
export function cycleStroke(stroke: Stroke, base: readonly Note[]): Stroke {
  if (stroke.moved) return stroke;
  const key = cellKey(stroke.start.lane, stroke.start.step);
  const now = stroke.changes.has(key) ? stroke.changes.get(key) ?? null : cellVelocity(base, stroke.start.lane, stroke.start.step);
  const changes = new Map(stroke.changes);
  changes.set(key, now === null ? VELOCITY.normal : cycleVelocity(now));
  return { ...stroke, cycled: true, changes };
}

/** The release. A tap on a lit step that did not move or cycle applies the tap cycle. */
export function endStroke(stroke: Stroke, base: readonly Note[]): Map<number, number | null> {
  if (stroke.moved || stroke.cycled || stroke.forced || !stroke.startLit) return stroke.changes;
  const v = cellVelocity(base, stroke.start.lane, stroke.start.step)!;
  return new Map([[cellKey(stroke.start.lane, stroke.start.step), tapVelocity(v)]]);
}

/**
 * The cursor's step after the grid shows another page: the same place within the page, so a key
 * pressed next always acts on a cell the visitor can see.
 */
export function stepOnPage(step: number, page: number, perPage: number, total: number): number {
  if (perPage <= 0 || total <= 0) return 0;
  const first = page * perPage;
  if (step >= first && step < first + perPage) return Math.min(step, total - 1);
  const offset = ((step % perPage) + perPage) % perPage;
  return Math.max(0, Math.min(total - 1, first + offset));
}

/** Keyboard: set a cell to a velocity (adding it), or clear it with null. */
export function setCell(base: readonly Note[], lane: number, step: number, v: number | null): Note[] {
  return applyChanges(base, new Map([[cellKey(lane, step), v]]));
}

/** Which page the grid shows, and whether the visitor turned to it by hand. */
export interface PageFollow {
  page: number;
  held: boolean;
}

/**
 * The page to show while the song plays this clip: the page the playhead is on, as a sequencer
 * turns its pages. A page turned by hand (`held`) stays until the playhead enters the page shown
 * (then following resumes from there) or playback stops (`playStep` null), so a visitor can look
 * at or edit another page while the music goes on without the grid taking it away.
 */
export function followPage(cur: PageFollow, playStep: number | null, perPage: number, pages: number): PageFollow {
  if (playStep === null || perPage <= 0) return cur.held ? { page: cur.page, held: false } : cur;
  const at = Math.max(0, Math.min(pages - 1, Math.floor(playStep / perPage)));
  if (cur.held) return at === cur.page ? { page: cur.page, held: false } : cur;
  return at === cur.page ? cur : { page: at, held: false };
}
