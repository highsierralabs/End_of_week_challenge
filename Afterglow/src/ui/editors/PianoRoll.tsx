// The piano roll for melodic clips. Pitches run down the left (a keyboard strip that names the
// rows and plays them), time runs across; the section's chords sit in a lane along the top and
// light the rows that are tones of the chord above them; velocities stand in a lane along the
// bottom. With key lock on, only the key's notes are rows.
//
// Draw: tap or click an empty cell to add a note of the last-used length, drag to draw it out.
// Drag a note to move it, its right edge to resize; a selection moves together. Tap a note to
// select it, tap again (or double-click, or press Delete) to remove it; a long press removes it
// too, and on touch a Delete button appears over the selection. Shift-drag, or the Select tool,
// draws a marquee. Wheel scrolls, Ctrl+wheel zooms time; two fingers pan and pinch.
//
// Before changing it: gestures draw a draft and commit once on release (one undo step), and the
// selection is a set of note keys (roll.ts says why). The view (scroll and zoom) lives in a ref
// and is drawn by request(), not by signals, so scrolling never re-renders Preact; the playhead
// is a DOM line moved by transform. `touch-action: none` on the canvas: one finger edits, two
// fingers pan and zoom the roll, handled here. A gesture whose clip changed under it (an Undo by
// keyboard mid-drag) is dropped, not committed; a long press dies with its gesture, a change of
// clip, or the editor; a clip at its note cap takes no addition (commit.ts, timers.ts). Under key
// lock a row kept only to show an out-of-key note takes no new note (rows.ts canWrite). The view
// moves by itself only for a new clip, a key lock flip, or notes replaced from outside the roll
// (refit.ts); never for the roll's own edits.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type TargetedKeyboardEvent, type TargetedPointerEvent, type TargetedWheelEvent } from 'preact';
import { CHORD_SUFFIX, NOTE_NAMES, TICKS_PER_BAR, TICKS_PER_BEAT, TICKS_PER_STEP, pitchName, type Note } from '../../contracts';
import { findSection } from '../../state';
import { Button, toast } from '../kit';
import { useAudition } from './audition';
import { REFUSED, commitNotes, currentNotes, roomFor, sameNotes } from './commit';
import { VELOCITY } from './drum';
import { isKeyboardFocus, spaceOwner } from './keys';
import {
  addAt, addOnRow, clampCursorTick, clampVelocity, clampView, dragMove, dragResize, drawLength, duplicate, hitNote, marquee, moveBy,
  noteAtCell, noteKey, pinchView, removeAt, resizeBy, rowToY, selectedIndices, tickToX, velocityTo, xToTick, yToRow, zoomTime,
  type Edit, type Pinch, type RollView,
} from './roll';
import { buildRows, centrePitch, chordClasses, clampShift, pitchClass, pitchSteps, rowsPerOctave, shiftPitch, topRowFor, type RowModel } from './rows';
import { shouldRefit, visiblePitches } from './refit';
import { roundRect, useCoarse, useFrameLoop, usePalette, useSurface, withAlpha } from './surface';
import { DEFAULT_SNAP, clipPlayhead, clipTicks, lengthLabel, positionLabel, snapFloor, type SnapTicks } from './time';
import { createHoldTimers } from './timers';
import { type GridProps } from './types';
import './editors.css';

export type RollTool = 'draw' | 'select';

export interface PianoRollProps extends GridProps {
  /** Grid snap in ticks (default a 16th). */
  snap?: SnapTicks;
  /** What a drag on empty space does: draw a note, or draw a marquee. */
  tool?: RollTool;
}

const RULER_H = 18;
const CHORD_H = 20;
/** Said when key lock refuses a new note on a row kept only to show an out-of-key note. */
const LOCKED_ROW = 'Key lock is on: this row only shows a note that is out of key. New notes go on the key rows.';

type Gesture =
  | { kind: 'create'; pointer: number; base: readonly Note[]; t: number; p: number; v: number; len: number; moved: boolean; x: number; y: number }
  | { kind: 'move'; pointer: number; base: readonly Note[]; chosen: number[]; anchor: number; tick: number; row: number; wasSelected: boolean; moved: boolean; x: number; y: number; pitch: number }
  | { kind: 'resize'; pointer: number; base: readonly Note[]; chosen: number[]; anchor: number; tick: number; moved: boolean }
  | { kind: 'marquee'; pointer: number; base: readonly Note[]; t0: number; r0: number; t1: number; r1: number; add: ReadonlySet<string>; moved: boolean; x: number; y: number }
  | { kind: 'vel'; pointer: number; base: readonly Note[]; rel: number[] | null; y: number; painted: Map<number, number> }
  | { kind: 'keys'; pointer: number; pitch: number }
  | { kind: 'pinch'; start: RollView; a: Pinch };

function noteText(n: Note, rows: RowModel): string {
  const row = rows.rows[rows.indexOf(n.p)];
  return `${pitchName(n.p)}${row && !row.inKey ? ' (out of key)' : ''} at ${positionLabel(n.t)}, ${lengthLabel(n.d)}, velocity ${n.v}`;
}

export function PianoRoll({ store, song, track, clip, sectionId, preview, positionNow, snap = DEFAULT_SNAP, tool = 'draw' }: PianoRollProps) {
  const coarse = useCoarse();
  const palette = usePalette(track.role);
  const audition = useAudition(store, track.id);
  const gridEl = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const clipLen = clipTicks(clip);
  const section = findSection(song, sectionId);
  const chords = useMemo(() => (section?.chords ?? []).filter((c) => c.at * TICKS_PER_STEP < clipLen), [section, clipLen]);
  const outOfKey = useMemo(() => clip.notes.map((n) => n.p), [clip.notes]);
  const rows = useMemo(() => buildRows(song.key, song.keyLock, outOfKey), [song.key, song.keyLock, outOfKey]);

  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [cursorState, setCursor] = useState({ t: 0, p: centrePitch(clip.notes, track.role) });
  // The cursor as used: never past the clip's end, even right after the clip was shortened.
  const cursor = { t: clampCursorTick(cursorState.t, clipLen, snap), p: cursorState.p };
  const [focused, setFocused] = useState(false);
  // Whether Space is the roll's: decided when focus arrives, from keyboard focus and whether the
  // roll's own pointer press caused it (keys.ts says why); a pointer press makes it the page's.
  const keyFocus = useRef(false);
  const focusingByPointer = useRef(false);
  const [touchUi, setTouchUi] = useState(false);
  const [said, setSaid] = useState('');

  const keysW = coarse ? 46 : 54;
  const head = RULER_H + (chords.length ? CHORD_H : 0);
  const velH = coarse ? 52 : 60;

  const view = useRef<RollView>({ tick0: 0, pxPerTick: 2, row0: 0, rowH: 18 });
  const viewFor = useRef('');
  // The notes this roll last wrote, so a refit can tell its own edits from a fill from outside.
  const ownNotes = useRef<readonly Note[] | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const draft = useRef<Edit | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const pressedKey = useRef<number | null>(null);
  const lastLen = useRef(TICKS_PER_STEP);
  const lastVel = useRef(VELOCITY.normal as number);
  const holds = useMemo(createHoldTimers, []);

  const st = useRef({ clip, rows, selection, cursor, focused, palette, chords, snap, keysW, head, velH, clipLen, coarse, touchUi, role: track.role, keyLock: song.keyLock });
  st.current = { clip, rows, selection, cursor, focused, palette, chords, snap, keysW, head, velH, clipLen, coarse, touchUi, role: track.role, keyLock: song.keyLock };

  /** The roll area's size in CSS px. */
  const area = (w: number, h: number) => ({ w: Math.max(1, w - st.current.keysW), h: Math.max(1, h - st.current.head - st.current.velH) });

  const limits = () => {
    const s = st.current;
    const a = area(surface.size.current.w, surface.size.current.h);
    return {
      minPx: Math.min(a.w / s.clipLen, 1),
      maxPx: 16,
      minRow: s.coarse ? 22 : 10,
      maxRow: s.coarse ? 64 : 40,
    };
  };

  function setView(v: RollView) {
    const s = st.current;
    const a = area(surface.size.current.w, surface.size.current.h);
    const l = limits();
    const z = { ...v, pxPerTick: Math.max(l.minPx, Math.min(l.maxPx, v.pxPerTick)), rowH: Math.max(l.minRow, Math.min(l.maxRow, v.rowH)) };
    view.current = clampView(z, a.w, a.h, s.clipLen, s.rows.rows.length);
    surface.request();
  }

  /** Fit the clip across (or a bar on a phone) and centre the notes, or the role's register. */
  function resetView(keepPitch?: number) {
    const s = st.current;
    const a = area(surface.size.current.w, surface.size.current.h);
    if (a.w <= 1 || a.h <= 1) return;
    let px = a.w / s.clipLen;
    const minStep = s.coarse ? 20 : 9;
    if (px * TICKS_PER_STEP < minStep) px = minStep / TICKS_PER_STEP;
    // A phone gets rows a finger can hit; a desk about two and a half octaves in view.
    const rowH = s.coarse
      ? (s.keyLock ? 40 : 34)
      : Math.max(16, Math.min(28, Math.round(a.h / (rowsPerOctave(s.rows) * 2.5))));
    const pitch = keepPitch ?? centrePitch(s.clip.notes, s.role);
    const row0 = topRowFor(s.rows, pitch, a.h / rowH);
    // Re-centring after key lock flips keeps the horizontal scroll and zoom.
    const keep = keepPitch !== undefined;
    setView({ tick0: keep ? view.current.tick0 : 0, pxPerTick: keep ? view.current.pxPerTick : px, row0, rowH });
  }

  const surface = useSurface((ctx, w, h) => draw(ctx, w, h), () => {
    // The first size for this clip fits the view; a later resize only keeps it in bounds.
    if (viewFor.current !== st.current.clip.id) {
      viewFor.current = st.current.clip.id;
      resetView();
    } else setView(view.current);
  });

  // A new clip: fit the view, drop the selection and any half-done gesture and its hold.
  const shownClip = useRef(clip.id);
  useEffect(() => {
    if (shownClip.current !== clip.id) {
      shownClip.current = clip.id;
      holds.clear();
      draft.current = null;
      gesture.current = null;
      setSelection(new Set());
      setCursor({ t: 0, p: centrePitch(clip.notes, track.role) });
    }
    if (viewFor.current === clip.id) return;
    if (surface.size.current.w > 0) {
      viewFor.current = clip.id;
      resetView();
    }
  }, [clip.id]);
  // The same clip's notes replaced from outside the roll ("Write this part", an Undo of it, a
  // transpose): fit the view again if the clip was empty or no new note is on a row in view. The
  // roll's own edits never move the view (refit.ts says why). The rows as they were drawn give
  // the pitches that were in view.
  const lastSeen = useRef({ id: clip.id, notes: clip.notes, rows });
  useEffect(() => {
    const prev = lastSeen.current;
    lastSeen.current = { id: clip.id, notes: clip.notes, rows };
    if (prev.id !== clip.id) {
      ownNotes.current = null;
      return;
    }
    if (prev.notes === clip.notes || viewFor.current !== clip.id || surface.size.current.w <= 0) return;
    const a = area(surface.size.current.w, surface.size.current.h);
    const visible = visiblePitches(prev.rows, view.current, a.h);
    if (shouldRefit({ before: prev.notes, after: clip.notes, own: ownNotes.current, visible })) resetView();
  }, [clip.id, clip.notes, rows]);
  // Key lock flipped: the rows changed; keep the pitch that was at the centre at the centre.
  const lockRef = useRef(song.keyLock);
  useEffect(() => {
    if (lockRef.current === song.keyLock) return;
    const old = buildRows(song.key, lockRef.current, outOfKey);
    lockRef.current = song.keyLock;
    const a = area(surface.size.current.w, surface.size.current.h);
    const v = view.current;
    resetView(old.pitchAt(v.row0 + a.h / v.rowH / 2));
  }, [song.keyLock]);

  // Leaving the editor: nothing a gesture started may fire afterwards (a delayed delete).
  useEffect(() => () => {
    holds.dispose();
    gesture.current = null;
    draft.current = null;
  }, [holds]);

  // The clip's notes changed under a gesture (an Undo by keyboard, another view): drop it, because
  // committing it would write back the notes it started from.
  useEffect(() => {
    const g = gesture.current;
    if (!g || !(g.kind === 'create' || g.kind === 'move' || g.kind === 'resize' || g.kind === 'vel')) return;
    if (sameNotes(g.base, clip.notes)) return;
    cancelGesture();
    setSaid(REFUSED.stale);
  }, [clip.notes]);

  // A shorter clip (or another grid): keep the cursor state and the view inside it.
  useEffect(() => {
    if (cursorState.t !== cursor.t) setCursor(cursor);
    if (surface.size.current.w > 0) setView(view.current);
  }, [clipLen, snap]);

  useEffect(surface.request, [clip, rows, selection, cursor.t, cursor.p, focused, palette, chords, snap, keysW, head, velH, touchUi, surface.request]);

  // -------------------------------------------------------------------------------------------
  // Drawing.

  function draw(ctx: CanvasRenderingContext2D, w: number, h: number) {
    const s = st.current;
    const p = s.palette;
    const v = view.current;
    const notes = draft.current?.notes ?? s.clip.notes;
    const sel = draft.current?.selection ?? s.selection;
    const rw = w - s.keysW;
    const rh = h - s.head - s.velH;
    const rowsList = s.rows.rows;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = p.s1;
    ctx.fillRect(0, 0, w, h);
    // For browser checks: the geometry as drawn (read by scripts, never by the app).
    (ctx.canvas as HTMLCanvasElement & { __roll?: unknown }).__roll = { view: { ...v }, keysW: s.keysW, head: s.head, velH: s.velH, rows: rowsList.map((r) => r.pitch) };

    const firstRow = Math.max(0, Math.floor(v.row0));
    const lastRow = Math.min(rowsList.length - 1, Math.ceil(v.row0 + rh / v.rowH));
    const t0 = Math.max(0, v.tick0);
    const t1 = Math.min(s.clipLen, xToTick(v, rw));

    // The roll.
    ctx.save();
    ctx.translate(s.keysW, s.head);
    ctx.beginPath();
    ctx.rect(0, 0, rw, rh);
    ctx.clip();
    for (let r = firstRow; r <= lastRow; r++) {
      const row = rowsList[r]!;
      const y = rowToY(v, r);
      // In-key rows are lifted a shade; out-of-key rows stay dark, so they read as dimmed.
      ctx.fillStyle = row.inKey ? p.s2 : p.s1;
      ctx.fillRect(0, y, rw, v.rowH);
    }
    // Chord tones under each chord: faint light on the rows that will sound settled.
    for (const c of s.chords) {
      const cx0 = tickToX(v, c.at * TICKS_PER_STEP);
      const cx1 = tickToX(v, Math.min(s.clipLen, (c.at + c.len) * TICKS_PER_STEP));
      if (cx1 < 0 || cx0 > rw) continue;
      const tones = chordClasses(c);
      ctx.fillStyle = withAlpha(p.hue, 0.1);
      for (let r = firstRow; r <= lastRow; r++) {
        if (tones.has(pitchClass(rowsList[r]!.pitch))) ctx.fillRect(cx0, rowToY(v, r), cx1 - cx0, v.rowH);
      }
    }
    // Row rules; a stronger rule under each tonic.
    for (let r = firstRow; r <= lastRow; r++) {
      const row = rowsList[r]!;
      const y = Math.round(rowToY(v, r + 1)) - 0.5;
      ctx.globalAlpha = row.tonic ? 1 : 0.4;
      ctx.fillStyle = row.tonic ? p.ruleStrong : p.rule;
      ctx.fillRect(0, y, rw, 1);
      ctx.globalAlpha = 1;
    }
    // Time rules: grid, beats, bars; past the clip's end is shaded.
    const gridPx = s.snap * v.pxPerTick;
    const startTick = Math.max(0, Math.floor(t0 / s.snap) * s.snap);
    for (let t = startTick; t <= t1; t += s.snap) {
      const x = Math.round(tickToX(v, t));
      if (t % TICKS_PER_BAR === 0) ctx.fillStyle = p.ruleBright;
      else if (t % TICKS_PER_BEAT === 0) ctx.fillStyle = p.ruleStrong;
      else if (gridPx >= 6) ctx.fillStyle = p.rule;
      else continue;
      ctx.fillRect(x - (t % TICKS_PER_BAR === 0 ? 1 : 0), 0, t % TICKS_PER_BAR === 0 ? 2 : 1, rh);
    }
    // Beats always ruled even when the grid is coarser (triplets).
    for (let t = Math.ceil(t0 / TICKS_PER_BEAT) * TICKS_PER_BEAT; t <= t1; t += TICKS_PER_BEAT) {
      if (t % s.snap === 0) continue;
      ctx.fillStyle = t % TICKS_PER_BAR === 0 ? p.ruleBright : p.ruleStrong;
      ctx.fillRect(Math.round(tickToX(v, t)), 0, 1, rh);
    }
    const endX = tickToX(v, s.clipLen);
    if (endX < rw) {
      ctx.fillStyle = p.scrim;
      ctx.fillRect(endX, 0, rw - endX, rh);
    }
    // Notes.
    ctx.font = `600 10px ${p.fontUi}`;
    ctx.textBaseline = 'middle';
    for (const n of notes) {
      const r = s.rows.indexOf(n.p);
      if (r < 0) continue;
      const x0 = tickToX(v, n.t);
      const x1 = tickToX(v, n.t + n.d);
      if (x1 < 0 || x0 > rw || r < firstRow - 1 || r > lastRow + 1) continue;
      const y = rowToY(v, r);
      const isSel = sel.has(noteKey(n));
      const nw = Math.max(2, x1 - x0 - 1);
      const inset = v.rowH > 16 ? 2 : 1;
      ctx.save();
      if (isSel) {
        ctx.shadowColor = p.hueGlow;
        ctx.shadowBlur = 10;
      }
      roundRect(ctx, x0 + 0.5, y + inset, nw, v.rowH - inset * 2, 3);
      ctx.fillStyle = withAlpha(p.hue, 0.38 + 0.62 * (n.v / 127));
      ctx.fill();
      ctx.restore();
      roundRect(ctx, x0 + 0.5, y + inset, nw, v.rowH - inset * 2, 3);
      ctx.lineWidth = isSel ? 2 : 1;
      ctx.strokeStyle = isSel ? p.text : p.hue;
      ctx.stroke();
      if (nw > 14) {
        // The resize grip: a short bar near the right edge.
        ctx.fillStyle = withAlpha(p.textOnHue, 0.55);
        ctx.fillRect(x0 + nw - 5, y + v.rowH * 0.3, 2, v.rowH * 0.4);
      }
      if (v.rowH >= 15 && nw >= 30) {
        ctx.fillStyle = p.textOnHue;
        ctx.fillText(pitchName(n.p), x0 + 5, y + v.rowH / 2 + 0.5);
      }
    }
    // Marquee.
    const g = gesture.current;
    if (g && g.kind === 'marquee' && g.moved) {
      const mx0 = tickToX(v, Math.min(g.t0, g.t1));
      const mx1 = tickToX(v, Math.max(g.t0, g.t1));
      const my0 = rowToY(v, Math.min(g.r0, g.r1));
      const my1 = rowToY(v, Math.max(g.r0, g.r1));
      ctx.fillStyle = withAlpha(p.focus, 0.08);
      ctx.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = p.focus;
      ctx.lineWidth = 1;
      ctx.strokeRect(mx0 + 0.5, my0 + 0.5, mx1 - mx0, my1 - my0);
      ctx.setLineDash([]);
    }
    // Keyboard cursor, when the roll has focus and nothing is selected.
    if (s.focused && sel.size === 0) {
      const r = s.rows.indexOf(s.cursor.p);
      if (r >= 0) {
        ctx.strokeStyle = p.focus;
        ctx.lineWidth = 2;
        ctx.strokeRect(tickToX(v, s.cursor.t) + 1, rowToY(v, r) + 1, Math.max(4, s.snap * v.pxPerTick - 2), v.rowH - 2);
      }
    }
    ctx.restore();

    // Keyboard strip.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, s.head, s.keysW, rh);
    ctx.clip();
    ctx.translate(0, s.head);
    ctx.font = `${v.rowH >= 22 ? 11 : 10}px ${p.fontUi}`;
    for (let r = firstRow; r <= lastRow; r++) {
      const row = rowsList[r]!;
      const y = rowToY(v, r);
      const pressed = pressedKey.current === row.pitch;
      ctx.fillStyle = pressed ? p.hue : s.keyLock ? (row.tonic ? p.s4 : p.s3) : row.black ? p.s1 : p.s4;
      ctx.fillRect(0, y + 0.5, s.keysW - 1, v.rowH - 1);
      if (row.tonic) {
        ctx.fillStyle = p.hue;
        ctx.fillRect(0, y + 1, 3, v.rowH - 2);
      }
      const showName = s.keyLock || row.tonic || pitchClass(row.pitch) === 0 || v.rowH >= 18;
      if (showName && v.rowH >= 10) {
        ctx.fillStyle = pressed ? p.textOnHue : row.inKey ? (row.tonic ? p.text : p.textDim) : p.textFaint;
        ctx.fillText(pitchName(row.pitch), 7, y + v.rowH / 2 + 0.5);
      }
    }
    ctx.restore();
    ctx.fillStyle = p.ruleStrong;
    ctx.fillRect(s.keysW - 1, s.head, 1, rh);

    // Header: chord lane and ruler.
    ctx.fillStyle = p.s1;
    ctx.fillRect(0, 0, w, s.head);
    ctx.save();
    ctx.beginPath();
    ctx.rect(s.keysW, 0, rw, s.head);
    ctx.clip();
    ctx.translate(s.keysW, 0);
    if (s.chords.length) {
      ctx.font = `600 11px ${p.fontUi}`;
      for (const c of s.chords) {
        const cx0 = tickToX(v, c.at * TICKS_PER_STEP);
        const cx1 = tickToX(v, Math.min(s.clipLen, (c.at + c.len) * TICKS_PER_STEP));
        if (cx1 < 0 || cx0 > rw) continue;
        roundRect(ctx, cx0 + 1, 2, cx1 - cx0 - 2, CHORD_H - 4, 3);
        ctx.fillStyle = p.s3;
        ctx.fill();
        ctx.strokeStyle = p.rule;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = p.text;
        ctx.fillText(`${NOTE_NAMES[c.root]}${CHORD_SUFFIX[c.quality]}`, Math.max(cx0, 0) + 6, CHORD_H / 2);
      }
    }
    const ry = s.head - RULER_H;
    ctx.font = `600 10px ${p.fontDisplay}`;
    const beatPx = TICKS_PER_BEAT * v.pxPerTick;
    for (let t = Math.floor(t0 / TICKS_PER_BEAT) * TICKS_PER_BEAT; t <= t1; t += TICKS_PER_BEAT) {
      const x = tickToX(v, t);
      if (t % TICKS_PER_BAR === 0) {
        ctx.fillStyle = p.text;
        ctx.fillText(String(t / TICKS_PER_BAR + 1), x + 4, ry + RULER_H / 2);
        ctx.fillStyle = p.ruleBright;
        ctx.fillRect(Math.round(x), ry + 3, 1, RULER_H - 3);
      } else if (beatPx >= 26) {
        ctx.fillStyle = p.textFaint;
        ctx.fillText(`${Math.floor(t / TICKS_PER_BAR) + 1}.${(t % TICKS_PER_BAR) / TICKS_PER_BEAT + 1}`, x + 4, ry + RULER_H / 2);
      }
    }
    ctx.restore();
    ctx.fillStyle = p.rule;
    ctx.fillRect(0, s.head - 1, w, 1);
    // Corner: the key.
    ctx.fillStyle = p.textFaint;
    ctx.font = `600 9px ${p.fontDisplay}`;
    ctx.fillText(s.keyLock ? 'IN KEY' : 'ALL', 6, s.head - RULER_H / 2);

    // Velocity lane.
    const vy = h - s.velH;
    ctx.fillStyle = p.s1;
    ctx.fillRect(0, vy, w, s.velH);
    ctx.fillStyle = p.ruleStrong;
    ctx.fillRect(0, vy, w, 1);
    ctx.fillStyle = p.textFaint;
    ctx.fillText('VEL', 6, vy + 12);
    ctx.save();
    ctx.beginPath();
    ctx.rect(s.keysW, vy + 1, rw, s.velH - 1);
    ctx.clip();
    ctx.translate(s.keysW, vy);
    const laneH = s.velH - 10;
    // A faint line at the normal velocity (100).
    ctx.fillStyle = p.rule;
    ctx.fillRect(0, 6 + laneH * (1 - 100 / 127), rw, 1);
    for (const n of notes) {
      const x0 = tickToX(v, n.t);
      if (x0 < -8 || x0 > rw + 8) continue;
      const isSel = sel.has(noteKey(n));
      const bh = Math.max(2, laneH * (n.v / 127));
      const bw = Math.max(3, Math.min(8, n.d * v.pxPerTick - 2));
      ctx.fillStyle = withAlpha(p.hue, isSel ? 1 : 0.55);
      ctx.fillRect(x0 + 1, 6 + laneH - bh, bw, bh);
      ctx.fillStyle = isSel ? p.text : p.hue;
      ctx.fillRect(x0 + 1, 6 + laneH - bh, Math.max(bw, 8), 2);
    }
    ctx.restore();
  }

  // -------------------------------------------------------------------------------------------
  // The playhead.

  useFrameLoop(positionNow ? () => {
    const el = line.current;
    if (!el) return;
    const s = st.current;
    const tick = clipPlayhead(positionNow(), song, track.id, clip.id, s.clipLen);
    const a = area(surface.size.current.w, surface.size.current.h);
    const x = tick === null ? -1 : tickToX(view.current, tick);
    if (tick === null || x < 0 || x > a.w) {
      if (el.style.opacity !== '0') el.style.opacity = '0';
    } else {
      el.style.opacity = '1';
      el.style.transform = `translateX(${(x + s.keysW).toFixed(1)}px)`;
    }
  } : null);

  // -------------------------------------------------------------------------------------------
  // Edits.

  /**
   * One undo step, if the clip still holds `base` (the notes the edit was computed from) and the
   * result fits under the note cap; otherwise nothing changes and the visitor is told why.
   */
  function commit(base: readonly Note[], edit: Edit, label: string, text?: string): boolean {
    const r = commitNotes(store, track.id, clip.id, base, edit.notes, label);
    if (r !== 'done') {
      setSaid(REFUSED[r]);
      toast(REFUSED[r], { tone: 'warn' });
      return false;
    }
    ownNotes.current = currentNotes(store, track.id, clip.id);
    setSelection(edit.selection);
    if (text) setSaid(text);
    return true;
  }

  function refuseFull(): void {
    setSaid(REFUSED.full);
    toast(REFUSED.full, { tone: 'warn' });
  }

  function refuseLockedRow(): void {
    setSaid(LOCKED_ROW);
    toast(LOCKED_ROW, { tone: 'warn' });
  }

  const chosenNow = () => selectedIndices(clip.notes, selection);

  // -------------------------------------------------------------------------------------------
  // Pointer.

  function local(e: { clientX: number; clientY: number }) {
    const r = surface.canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  function region(x: number, y: number): 'keys' | 'roll' | 'vel' | 'head' {
    const s = st.current;
    const h = surface.size.current.h;
    if (y < s.head) return 'head';
    if (y >= h - s.velH) return x >= s.keysW ? 'vel' : 'head';
    return x < s.keysW ? 'keys' : 'roll';
  }

  function show(edit: Edit | null) {
    draft.current = edit;
    surface.request();
  }

  function velAt(y: number): number {
    const s = st.current;
    const vy = surface.size.current.h - s.velH;
    const laneH = s.velH - 10;
    return clampVelocity(((vy + 6 + laneH - y) / laneH) * 127);
  }

  function notesAtX(notes: readonly Note[], rx: number): number[] {
    const v = view.current;
    const out: number[] = [];
    notes.forEach((n, i) => {
      const x0 = tickToX(v, n.t);
      const x1 = Math.max(x0 + 8, tickToX(v, n.t + n.d));
      if (rx >= x0 - 3 && rx <= Math.min(x1, x0 + 12)) out.push(i);
    });
    return out;
  }

  function pinchOf(): Pinch {
    const pts = [...touches.current.values()];
    const a = pts[0]!;
    const b = pts[1]!;
    const r = surface.canvasRef.current!.getBoundingClientRect();
    return {
      mid: { x: (a.x + b.x) / 2 - r.left - st.current.keysW, y: (a.y + b.y) / 2 - r.top - st.current.head },
      span: { x: Math.abs(a.x - b.x), y: Math.abs(a.y - b.y) },
    };
  }

  function cancelGesture() {
    const g = gesture.current;
    holds.clear();
    if (g?.kind === 'keys') {
      audition.release(g.pitch);
      pressedKey.current = null;
    }
    gesture.current = null;
    show(null);
  }

  function onDown(e: TargetedPointerEvent<HTMLCanvasElement>) {
    keyFocus.current = false;
    const touch = e.pointerType === 'touch';
    setTouchUi(touch);
    if (touch) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        cancelGesture();
        gesture.current = { kind: 'pinch', start: { ...view.current }, a: pinchOf() };
        return;
      }
    }
    if (e.button !== 0 && e.button !== 2) return;
    const { x, y } = local(e);
    const where = region(x, y);
    if (where === 'head') return;
    e.preventDefault();
    // The focus event fires inside focus(): marked, it counts as pointer focus (keys.ts).
    focusingByPointer.current = true;
    try {
      gridEl.current?.focus({ preventScroll: true });
    } finally {
      focusingByPointer.current = false;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const v = view.current;
    const s = st.current;
    const base = clip.notes;
    const rx = x - s.keysW;
    const ry = y - s.head;

    if (where === 'keys') {
      const pitch = rows.pitchAt(Math.floor(yToRow(v, ry)));
      gesture.current = { kind: 'keys', pointer: e.pointerId, pitch };
      pressedKey.current = pitch;
      audition.hold(pitch, lastVel.current);
      surface.request();
      return;
    }
    if (where === 'vel') {
      const at = notesAtX(base, rx);
      const chosen = selectedIndices(base, selection);
      const grabbedSel = at.some((i) => chosen.includes(i)) && chosen.length > 1;
      const g: Gesture = { kind: 'vel', pointer: e.pointerId, base, rel: grabbedSel ? chosen : null, y, painted: new Map() };
      gesture.current = g;
      velMove(g, rx, y);
      return;
    }
    // The roll.
    const tick = xToTick(v, rx);
    const rowF = yToRow(v, ry);
    const hit = hitNote(base, rows, v, rx, ry, touch);
    if (e.button === 2) {
      if (hit) commit(base, removeAt(base, [hit.index]), 'Delete note', `Deleted ${noteText(base[hit.index]!, rows)}`);
      return;
    }
    if (hit) {
      const n = base[hit.index]!;
      const k = noteKey(n);
      if (e.shiftKey) {
        const next = new Set(selection);
        if (next.has(k)) next.delete(k);
        else next.add(k);
        setSelection(next);
        return;
      }
      const wasSelected = selection.has(k);
      const keys = wasSelected ? selection : new Set([k]);
      const chosen = selectedIndices(base, keys);
      setSelection(keys);
      if (hit.part === 'end') {
        gesture.current = { kind: 'resize', pointer: e.pointerId, base, chosen, anchor: hit.index, tick, moved: false };
        return;
      }
      const g: Gesture = { kind: 'move', pointer: e.pointerId, base, chosen, anchor: hit.index, tick, row: rows.indexOf(n.p), wasSelected, moved: false, x, y, pitch: n.p };
      if (touch) {
        // A long press removes the note (or the selection it belongs to).
        holds.set(() => {
          if (gesture.current !== g || g.moved) return;
          gesture.current = null;
          const gone = wasSelected ? chosen : [hit.index];
          show(null);
          if (commit(base, removeAt(base, gone), 'Delete notes', gone.length === 1 ? `Deleted ${noteText(n, rows)}` : `Deleted ${gone.length} notes`)
            && typeof navigator.vibrate === 'function') navigator.vibrate(12);
        }, 550);
      }
      gesture.current = g;
      if (preview) audition.blip(n.p, n.v);
      return;
    }
    if (tool === 'select' || e.shiftKey) {
      gesture.current = { kind: 'marquee', pointer: e.pointerId, base, t0: tick, r0: rowF, t1: tick, r1: rowF, add: e.shiftKey ? selection : new Set(), moved: false, x, y };
      return;
    }
    const t = Math.max(0, Math.min(clipLen - 1, snapFloor(tick, snap)));
    const row = Math.floor(rowF);
    if (!rows.canWrite(row)) {
      refuseLockedRow();
      return;
    }
    if (!roomFor(clip, base.length + 1)) {
      refuseFull();
      return;
    }
    const pitch = rows.pitchAt(row);
    const len = Math.min(lastLen.current, clipLen - t);
    const g: Gesture = { kind: 'create', pointer: e.pointerId, base, t, p: pitch, v: lastVel.current, len, moved: false, x, y };
    gesture.current = g;
    setSelection(new Set());
    setCursor({ t, p: pitch });
    show({ ...addAt(base, t, pitch, len, g.v, clipLen), selection: new Set() });
    if (preview) audition.blip(pitch, g.v);
  }

  function velMove(g: Extract<Gesture, { kind: 'vel' }>, rx: number, y: number) {
    if (g.rel) {
      const laneH = st.current.velH - 10;
      const dv = Math.round(((g.y - y) / laneH) * 127);
      const notes = g.base.map((n, i) => (g.rel!.includes(i) ? { ...n, v: clampVelocity(n.v + dv) } : n));
      show({ notes, selection: new Set(g.rel.map((i) => noteKey(notes[i]!))) });
      return;
    }
    const value = velAt(y);
    for (const i of notesAtX(g.base, rx)) g.painted.set(i, value);
    const notes = g.base.map((n, i) => (g.painted.has(i) ? { ...n, v: g.painted.get(i)! } : n));
    show({ notes, selection: new Set([...g.painted.keys()].map((i) => noteKey(notes[i]!))) });
  }

  function onMove(e: TargetedPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (touches.current.size >= 2) setView(pinchView(g.start, g.a, pinchOf(), limits()));
      return;
    }
    if (g.pointer !== e.pointerId) return;
    const { x, y } = local(e);
    const s = st.current;
    const v = view.current;
    const rx = x - s.keysW;
    const ry = y - s.head;
    const tick = xToTick(v, rx);
    const slop = e.pointerType === 'touch' ? 8 : 3;
    switch (g.kind) {
      case 'keys': {
        const pitch = rows.pitchAt(Math.floor(yToRow(v, ry)));
        if (pitch !== g.pitch) {
          audition.release(g.pitch);
          audition.hold(pitch, lastVel.current);
          g.pitch = pitch;
          pressedKey.current = pitch;
          surface.request();
        }
        return;
      }
      case 'vel':
        velMove(g, rx, y);
        return;
      case 'create': {
        if (!g.moved && Math.hypot(x - g.x, y - g.y) < slop) return;
        g.moved = true;
        g.len = drawLength(g.t, tick, snap, clipLen);
        show({ ...addAt(g.base, g.t, g.p, g.len, g.v, clipLen), selection: new Set() });
        return;
      }
      case 'move': {
        if (!g.moved && Math.hypot(x - g.x, y - g.y) < slop) return;
        holds.clear();
        g.moved = true;
        const rowNow = Math.floor(yToRow(v, ry));
        const rowStart = Math.floor(yToRow(v, g.y - s.head));
        const target = rows.pitchAt(g.row + (rowNow - rowStart));
        const edit = dragMove(g.base, g.chosen, g.anchor, tick - g.tick, target, snap, clipLen, song.key, song.keyLock);
        show(edit);
        // The grabbed note's pitch after the group clamp: play it when it changes.
        const a = g.base[g.anchor]!;
        const steps = clampShift(g.chosen.map((i) => g.base[i]!.p), pitchSteps(a.p, target, song.key, song.keyLock), song.key, song.keyLock);
        const heard = shiftPitch(a.p, steps, song.key, song.keyLock);
        if (heard !== g.pitch) {
          if (preview) audition.blip(heard, a.v);
          g.pitch = heard;
        }
        return;
      }
      case 'resize': {
        g.moved = true;
        show(dragResize(g.base, g.chosen, g.anchor, tick - g.tick, snap, clipLen));
        return;
      }
      case 'marquee': {
        if (!g.moved && Math.hypot(x - g.x, y - g.y) < slop) return;
        g.moved = true;
        g.t1 = tick;
        g.r1 = yToRow(v, ry);
        const picked = marquee(g.base, rows, g.t0, g.t1, g.r0, g.r1).map((i) => noteKey(g.base[i]!));
        show({ notes: g.base.slice(), selection: new Set([...g.add, ...picked]) });
        return;
      }
    }
  }

  function onUp(e: TargetedPointerEvent<HTMLCanvasElement>) {
    touches.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (touches.current.size < 2) gesture.current = null;
      return;
    }
    if (g.pointer !== e.pointerId) return;
    gesture.current = null;
    const d = draft.current;
    draft.current = null;
    switch (g.kind) {
      case 'keys':
        audition.release(g.pitch);
        pressedKey.current = null;
        surface.request();
        return;
      case 'vel': {
        if (d) {
          const changed = d.notes.filter((n) => d.selection.has(noteKey(n)));
          const done = commit(g.base, { notes: d.notes, selection: g.rel ? d.selection : selection.size ? d.selection : new Set() }, 'Note velocity', changed.length ? `Velocity ${changed[0]!.v}` : undefined);
          if (done && changed[0]) lastVel.current = changed[0].v;
        }
        surface.request();
        return;
      }
      case 'create': {
        const edit = addAt(g.base, g.t, g.p, g.len, g.v, clipLen);
        if (commit(g.base, { notes: edit.notes, selection: new Set() }, 'Add note', `Added ${pitchName(g.p)} at ${positionLabel(g.t)}, ${lengthLabel(g.len)}`)) lastLen.current = g.len;
        else surface.request();
        return;
      }
      case 'move': {
        holds.clear();
        if (!g.moved) {
          surface.request();
          if (g.wasSelected) {
            const n = g.base[g.anchor]!;
            commit(g.base, removeAt(g.base, [g.anchor]), 'Delete note', `Deleted ${noteText(n, rows)}`);
          } else setSaid(`Selected ${noteText(g.base[g.anchor]!, rows)}`);
          return;
        }
        if (d && !commit(g.base, d, 'Move notes', `Moved ${d.selection.size} ${d.selection.size === 1 ? 'note' : 'notes'}`)) surface.request();
        return;
      }
      case 'resize': {
        if (d && g.moved) {
          const a = d.notes.find((n) => d.selection.has(noteKey(n)));
          if (commit(g.base, d, 'Resize notes', a ? `Length ${lengthLabel(a.d)}` : undefined) && a) lastLen.current = a.d;
          else surface.request();
        } else surface.request();
        return;
      }
      case 'marquee': {
        const next = g.moved && d ? d.selection : new Set<string>();
        setSelection(next);
        setSaid(next.size ? `${next.size} ${next.size === 1 ? 'note' : 'notes'} selected` : 'Selection cleared');
        surface.request();
        return;
      }
    }
  }

  function onCancel(e: TargetedPointerEvent<HTMLCanvasElement>) {
    touches.current.delete(e.pointerId);
    const g = gesture.current;
    if (!g) return;
    if (g.kind === 'pinch') {
      if (touches.current.size < 2) gesture.current = null;
      return;
    }
    if (g.pointer === e.pointerId) cancelGesture();
  }

  function onWheel(e: TargetedWheelEvent<HTMLCanvasElement>) {
    const scale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 200 : 1;
    const dx = e.deltaX * scale;
    const dy = e.deltaY * scale;
    const v = view.current;
    e.preventDefault();
    if (e.ctrlKey || e.metaKey) {
      const { x } = local(e);
      const l = limits();
      setView(zoomTime(v, Math.exp(-dy * 0.0015), x - st.current.keysW, l.minPx, l.maxPx));
    } else if (e.shiftKey) {
      setView({ ...v, tick0: v.tick0 + (dy || dx) / v.pxPerTick });
    } else {
      setView({ ...v, tick0: v.tick0 + dx / v.pxPerTick, row0: v.row0 + dy / v.rowH });
    }
  }
  // Preact adds wheel listeners as passive in some browsers; attach one that may cancel.
  const wheelRef = useRef(onWheel);
  wheelRef.current = onWheel;
  useEffect(() => {
    const c = surface.canvasRef.current;
    if (!c) return undefined;
    const h = (e: WheelEvent) => wheelRef.current(e as unknown as TargetedWheelEvent<HTMLCanvasElement>);
    c.addEventListener('wheel', h, { passive: false });
    return () => c.removeEventListener('wheel', h);
  }, []);

  // -------------------------------------------------------------------------------------------
  // Keyboard.

  function ensureVisible(t: number, p: number) {
    const v = view.current;
    const a = area(surface.size.current.w, surface.size.current.h);
    let { tick0, row0 } = v;
    const span = a.w / v.pxPerTick;
    if (t < tick0) tick0 = t;
    else if (t + snap > tick0 + span) tick0 = t + snap - span;
    const r = rows.nearest(p);
    const rowsVisible = a.h / v.rowH;
    if (r < row0) row0 = r;
    else if (r + 1 > row0 + rowsVisible) row0 = r + 1 - rowsVisible;
    if (tick0 !== v.tick0 || row0 !== v.row0) setView({ ...v, tick0, row0 });
  }

  function onKey(e: TargetedKeyboardEvent<HTMLDivElement>) {
    const mod = e.ctrlKey || e.metaKey;
    const chosen = chosenNow();
    const oct = rowsPerOctave(rows);
    const k = e.key;
    let handled = true;
    if (mod && (k === 'a' || k === 'A')) {
      setSelection(new Set(clip.notes.map(noteKey)));
      setSaid(`${clip.notes.length} notes selected`);
    } else if (mod && (k === 'd' || k === 'D')) {
      const edit = chosen.length ? duplicate(clip.notes, chosen, clipLen) : null;
      if (edit) commit(clip.notes, edit, 'Duplicate notes', `Duplicated ${chosen.length} ${chosen.length === 1 ? 'note' : 'notes'}`);
      else setSaid(chosen.length ? 'No room after the selection' : 'Nothing selected');
    } else if (chosen.length) {
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const dir = k === 'ArrowLeft' ? -1 : 1;
        const edit = e.altKey ? resizeBy(clip.notes, chosen, dir * snap, snap, clipLen) : moveBy(clip.notes, chosen, dir * (e.shiftKey ? TICKS_PER_BAR : snap), 0, clipLen, song.key, song.keyLock);
        if (!commit(clip.notes, edit, e.altKey ? 'Resize notes' : 'Move notes', e.altKey ? 'Resized' : `Moved ${e.shiftKey ? 'a bar' : 'a step'} ${dir < 0 ? 'earlier' : 'later'}`)) {
          e.preventDefault();
          return;
        }
        const first = edit.notes.find((n) => edit.selection.has(noteKey(n)));
        if (first) ensureVisible(first.t, first.p);
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        const dir = k === 'ArrowDown' ? -1 : 1;
        const edit = moveBy(clip.notes, chosen, 0, dir * (e.shiftKey ? oct : 1), clipLen, song.key, song.keyLock);
        const first = edit.notes.find((n) => edit.selection.has(noteKey(n)));
        if (commit(clip.notes, edit, 'Move notes', first ? `Now ${pitchName(first.p)}` : undefined) && first) {
          ensureVisible(first.t, first.p);
          if (preview) audition.blip(first.p, first.v);
        }
      } else if (k === 'Delete' || k === 'Backspace') {
        commit(clip.notes, removeAt(clip.notes, chosen), 'Delete notes', `Deleted ${chosen.length} ${chosen.length === 1 ? 'note' : 'notes'}`);
      } else if (k === 'Escape') {
        setSelection(new Set());
        setSaid('Selection cleared');
      } else if (k === '1' || k === '2' || k === '3') {
        const value = k === '1' ? VELOCITY.soft : k === '2' ? VELOCITY.normal : VELOCITY.accent;
        commit(clip.notes, velocityTo(clip.notes, chosen, value), 'Note velocity', `Velocity ${value}`);
      } else if (k === 'Enter') {
        setSelection(new Set());
        setSaid('Selection cleared');
      } else handled = false;
    } else {
      const r = rows.nearest(cursor.p);
      const at = noteAtCell(clip.notes, cursor.t, cursor.p, snap);
      const moveCursor = (t: number, p: number) => {
        const nt = Math.max(0, Math.min(clipLen - snap, t));
        setCursor({ t: nt, p });
        ensureVisible(nt, p);
      };
      if (k === 'ArrowLeft' || k === 'ArrowRight') {
        const dir = k === 'ArrowLeft' ? -1 : 1;
        moveCursor(snapFloor(cursor.t, snap) + dir * (e.shiftKey ? TICKS_PER_BAR : snap), cursor.p);
      } else if (k === 'ArrowUp' || k === 'ArrowDown') {
        const dir = k === 'ArrowUp' ? -1 : 1;
        const to = r + dir * (e.shiftKey ? oct : 1);
        const p = rows.pitchAt(to);
        moveCursor(cursor.t, p);
        // A preview offers the note Enter would add, so a row that takes none stays silent.
        if (preview && rows.canWrite(to)) audition.blip(p, lastVel.current);
      } else if (k === 'Home') moveCursor(0, cursor.p);
      else if (k === 'End') moveCursor(clipLen - snap, cursor.p);
      else if (k === 'Enter') {
        if (at >= 0) {
          setSelection(new Set([noteKey(clip.notes[at]!)]));
          setSaid(`Selected ${noteText(clip.notes[at]!, rows)}`);
        } else {
          const p = rows.pitchAt(r);
          const len = Math.min(lastLen.current, clipLen - cursor.t);
          const edit = addOnRow(clip.notes, rows, cursor.t, r, len, lastVel.current, clipLen);
          if (!edit) refuseLockedRow();
          else if (commit(clip.notes, { notes: edit.notes, selection: new Set() }, 'Add note', `Added ${pitchName(p)} at ${positionLabel(cursor.t)}`)) {
            if (preview) audition.blip(p, lastVel.current);
            moveCursor(cursor.t + len, p);
          }
        }
      } else if (k === ' ' && keyFocus.current) {
        // Space plays the row only with keyboard focus; after a click it plays the song (keys.ts).
        audition.blip(rows.pitchAt(r), lastVel.current, 300);
      } else if ((k === 'Delete' || k === 'Backspace') && at >= 0) {
        commit(clip.notes, removeAt(clip.notes, [at]), 'Delete note', `Deleted ${noteText(clip.notes[at]!, rows)}`);
      } else handled = false;
    }
    if (handled) e.preventDefault();
  }

  // -------------------------------------------------------------------------------------------
  // Render.

  const chosen = chosenNow();
  const cursorRow = rows.nearest(cursor.p);
  const cursorPitch = rows.pitchAt(cursorRow);
  const at = noteAtCell(clip.notes, cursor.t, cursorPitch, snap);
  const cellId = `${clip.id}-rollcell`;
  const cellText = chosen.length
    ? chosen.length === 1
      ? `Selected: ${noteText(clip.notes[chosen[0]!]!, rows)}`
      : `${chosen.length} notes selected`
    : `${pitchName(cursorPitch)}${rows.rows[cursorRow]?.inKey ? '' : ' (out of key)'}, ${positionLabel(cursor.t)}: ${at >= 0 ? `note, ${lengthLabel(clip.notes[at]!.d)}, velocity ${clip.notes[at]!.v}` : 'empty'}`;
  const empty = clip.notes.length === 0;

  return (
    <div class="ag-pr" data-role={track.role}>
      <div
        class="ag-pr__grid"
        ref={gridEl}
        role="grid"
        tabIndex={0}
        aria-label={`Piano roll of ${clip.name}${song.keyLock ? ', key lock on' : ''}. Arrows move, Enter adds or selects, Delete removes, Escape deselects, Control A selects all, Control D duplicates.`}
        aria-rowcount={rows.rows.length}
        aria-colcount={Math.ceil(clipLen / snap)}
        aria-activedescendant={cellId}
        aria-multiselectable="true"
        onKeyDown={onKey}
        onFocus={(e) => {
          keyFocus.current = spaceOwner({
            focusVisible: isKeyboardFocus(e.currentTarget),
            byOwnPointer: focusingByPointer.current,
          }) === 'editor';
          setFocused(true);
        }}
        onBlur={() => {
          keyFocus.current = false;
          setFocused(false);
        }}
      >
        <canvas
          ref={surface.canvasRef}
          class="ag-pr__canvas ag-drag"
          aria-hidden="true"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onCancel}
          onLostPointerCapture={onCancel}
          onContextMenu={(e) => e.preventDefault()}
        />
        <div ref={line} class="ag-ed__playhead" style={{ top: `${head}px`, bottom: `${velH}px`, opacity: 0 }} aria-hidden="true" />
        {empty && (
          <div class="ag-ed__empty" style={{ top: `${head}px`, bottom: `${velH}px`, left: `${keysW}px` }} aria-hidden="true">
            <b>{coarse ? 'Tap the grid to write a note' : 'Click the grid to write a note'}</b>
            <span>{song.keyLock ? 'Key lock is on: every row is in key.' : 'Dim rows are outside the key.'} Drag to draw it longer.</span>
          </div>
        )}
        <div role="row" aria-rowindex={cursorRow + 1} class="ag-visually-hidden">
          <div role="gridcell" id={cellId} aria-colindex={Math.floor(cursor.t / snap) + 1} aria-selected={chosen.length > 0 || at >= 0}>
            {cellText}
          </div>
        </div>
      </div>
      <div class="ag-pr__foot">
        {chosen.length > 0 ? (
          <>
            <span class="ag-pr__count">{chosen.length === 1 ? '1 note selected' : `${chosen.length} notes selected`}</span>
            <Button
              size="sm"
              variant="solid"
              tone="danger"
              icon="trash"
              onClick={() => commit(clip.notes, removeAt(clip.notes, chosen), 'Delete notes', `Deleted ${chosen.length} ${chosen.length === 1 ? 'note' : 'notes'}`)}
            >
              Delete
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { setSelection(new Set()); setSaid('Selection cleared'); }}>Deselect</Button>
            {!touchUi && <p class="ag-ed__hint">Arrows move, Shift for an octave or a bar, Alt to resize. Ctrl+D duplicates.</p>}
          </>
        ) : (
          <p class="ag-ed__hint">
            {coarse
              ? 'Tap to add, tap a note to select, again to remove. Hold to remove. Two fingers pan and zoom.'
              : 'Click to add, drag to draw. Drag a note to move, its edge to resize. Shift-drag selects. Ctrl+wheel zooms.'}
          </p>
        )}
      </div>
      <div class="ag-visually-hidden" aria-live="polite">{said}</div>
    </div>
  );
}
