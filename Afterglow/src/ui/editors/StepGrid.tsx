// The step grid for drum clips: one row per drum lane (kick at the top), one column per 16th.
// Tap lights a step, tap again for an accent, a third time clears it; drag paints or erases (the
// first cell decides); press and hold or Shift-click cycles soft, normal, accent; right-click
// erases. Row labels play their drum. Arrow keys move a cursor; Enter (and Space, when focus came
// by keyboard: after a click Space plays the song, keys.ts) toggles, 1, 2, 3
// set the velocity, Delete clears.
//
// Before changing it: a stroke draws from a local draft and commits once on release, so a gesture
// is one undo step however long the finger rests (drum.ts says why). The canvas is redrawn only on
// request(); the playhead is a DOM line moved by transform from the frame loop, which also asks
// for a redraw only when the playing step changes (lit pads under it glow). `touch-action: none`
// on the canvas keeps a one-finger drag from scrolling the page; two fingers page the grid
// (sideways) or scroll the page (up and down), handled here. A stroke whose clip changed under
// it (an Undo by keyboard mid-drag) is dropped, not committed, and its hold timer dies with the
// stroke, a change of clip, or the editor (commit.ts and timers.ts say why). Every page change
// takes the keyboard cursor onto the page shown. While the song plays this clip the frame loop
// turns the page with the playhead (drum.ts followPage), except after a page turned by hand; the
// page bar sits above the lanes, sticky, so it is never under the fold.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { type TargetedKeyboardEvent, type TargetedPointerEvent } from 'preact';
import { DRUM_LANES, DRUM_LANE_LABELS, STEPS_PER_BAR, STEPS_PER_BEAT, TICKS_PER_STEP, type Note } from '../../contracts';
import { IconButton, Toggle, toast } from '../kit';
import { useAudition } from './audition';
import { REFUSED, commitNotes, roomFor, sameNotes } from './commit';
import { isKeyboardFocus, spaceOwner } from './keys';
import {
  VELOCITY, VELOCITY_LABELS, applyChanges, canFold, cellVelocity, cycleStroke, endStroke, extendStroke, setCell,
  followPage, startStroke, stepOnPage, stepsPerPage, velocityLevel, visibleLanes, type Stroke,
} from './drum';
import { createHoldTimers } from './timers';
import { roundRect, scrollAncestor, useCoarse, useFrameLoop, usePalette, useSurface, withAlpha } from './surface';
import { clipPlayhead, clipTicks } from './time';
import { type GridProps } from './types';
import './editors.css';

const RULER = 22;
const GAP = 12;
const HOLD_MS = 480;

function laneName(lane: number): string {
  const id = DRUM_LANES[lane];
  return id ? DRUM_LANE_LABELS[id] : `Lane ${lane + 1}`;
}

function stepName(step: number): string {
  return `bar ${Math.floor(step / STEPS_PER_BAR) + 1}, step ${(step % STEPS_PER_BAR) + 1}`;
}

function cellText(lane: number, step: number, v: number | null): string {
  return `${laneName(lane)}, ${stepName(step)}: ${v === null ? 'off' : VELOCITY_LABELS[velocityLevel(v)]}`;
}

/** The width of an element, kept up to date. */
export function useWidth(ref: { current: HTMLElement | null }): number {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setW(Math.round(el.getBoundingClientRect().width));
    const ro = new ResizeObserver((entries) => {
      const e = entries[0];
      if (e) setW(Math.round(e.contentRect.width));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return w;
}

export function StepGrid({ store, song, track, clip, sectionId, preview, positionNow }: GridProps) {
  const coarse = useCoarse();
  const palette = usePalette(track.role);
  const audition = useAudition(store, track.id);
  const root = useRef<HTMLDivElement>(null);
  const gridEl = useRef<HTMLDivElement>(null);
  const line = useRef<HTMLDivElement>(null);
  const width = useWidth(root);
  const narrow = width > 0 && width < 600;
  const [showAll, setShowAll] = useState(false);
  const foldable = narrow && canFold(track.clips);
  const lanes = useMemo(() => visibleLanes(track.clips, !foldable || showAll), [track.clips, foldable, showAll]);
  const labelW = narrow ? 76 : 104;
  const gridW = Math.max(0, width - labelW);
  const total = clip.bars * STEPS_PER_BAR;
  // A block is one strip of steps under a ruler. When fewer than 16 steps fit across (a phone),
  // two half-bar blocks are stacked so a whole bar is in view at once.
  const perBlock = stepsPerPage(total, gridW, coarse ? 36 : 16);
  const blocks = perBlock >= STEPS_PER_BAR ? 1 : Math.max(1, Math.min(Math.ceil(total / perBlock), Math.floor(STEPS_PER_BAR / perBlock)));
  const perPage = perBlock * blocks;
  const pages = Math.max(1, Math.ceil(total / perPage));
  const [page, setPage] = useState(0);
  const pageNow = Math.min(page, pages - 1);
  // True after the visitor turned the page by hand while the song plays: the grid stops following
  // the playhead until it reaches the page shown or playback stops (drum.ts followPage).
  const held = useRef(false);
  const first = pageNow * perPage;
  const cellW = gridW > 0 ? gridW / perBlock : 0;
  // Rows grow with wide cells on a large screen, so a one-bar clip has pads, not slivers.
  const rowH = coarse ? 44 : Math.max(28, Math.min(40, Math.round(cellW * 0.5)));
  const blockH = RULER + lanes.length * rowH;
  const [cursor, setCursor] = useState({ lane: 0, step: 0 });
  const [focused, setFocused] = useState(false);
  // Whether Space is the grid's: decided when focus arrives, from keyboard focus and whether the
  // grid's own pointer press caused it (keys.ts says why); a pointer press makes it the page's.
  const keyFocus = useRef(false);
  const focusingByPointer = useRef(false);
  const [said, setSaid] = useState('');

  // Keep the cursor on a visible lane and inside the clip.
  const cursorLane = lanes.includes(cursor.lane) ? cursor.lane : lanes[0] ?? 0;
  const cursorStep = Math.min(cursor.step, total - 1);

  const stroke = useRef<{ s: Stroke; base: readonly Note[]; pointer: number } | null>(null);
  const holds = useMemo(createHoldTimers, []);
  const draft = useRef<Note[] | null>(null);
  const playing = useRef<number | null>(null);
  const touches = useRef(new Map<number, { x: number; y: number }>());
  const twoFinger = useRef<{ x: number; y: number; paged: boolean } | null>(null);

  const st = useRef({ clip, lanes, first, perPage, perBlock, blocks, blockH, cellW, rowH, cursorLane, cursorStep, focused, palette, total, coarse, pageNow, pages });
  st.current = { clip, lanes, first, perPage, perBlock, blocks, blockH, cellW, rowH, cursorLane, cursorStep, focused, palette, total, coarse, pageNow, pages };

  const surface = useSurface((ctx, w, h) => {
    const s = st.current;
    const p = s.palette;
    const notes = draft.current ?? s.clip.notes;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = p.s1;
    ctx.fillRect(0, 0, w, h);
    if (s.cellW <= 0) return;
    // For browser checks: the geometry as drawn (read by scripts, never by the app).
    (ctx.canvas as HTMLCanvasElement & { __grid?: unknown }).__grid = { first: s.first, perBlock: s.perBlock, blocks: s.blocks, blockH: s.blockH, gap: GAP, ruler: RULER, cellW: s.cellW, rowH: s.rowH, lanes: s.lanes };
    // Velocities by cell, for the cells on this page.
    const byCell = new Map<number, number>();
    for (const n of notes) {
      const step = Math.floor(n.t / TICKS_PER_STEP);
      if (step < s.first || step >= s.first + s.perPage) continue;
      const k = n.p * 4096 + step;
      byCell.set(k, Math.max(byCell.get(k) ?? 0, n.v));
    }
    for (let b = 0; b < s.blocks; b++) {
      const bf = s.first + b * s.perBlock;
      if (bf >= s.total) break;
      ctx.save();
      ctx.translate(0, b * (s.blockH + GAP));
      drawBlock(ctx, w, s.blockH, bf, byCell);
      ctx.restore();
    }
  });

  function drawBlock(ctx: CanvasRenderingContext2D, w: number, h: number, bf: number, byCell: Map<number, number>) {
    const s = st.current;
    const p = s.palette;
    const cw = s.cellW;
    // Ruler: bar numbers and beat ticks.
    ctx.font = `600 10px ${p.fontDisplay}`;
    ctx.textBaseline = 'middle';
    for (let i = 0; i < s.perBlock; i++) {
      const step = bf + i;
      if (step >= s.total) break;
      const x = i * cw;
      if (step % STEPS_PER_BAR === 0) {
        ctx.fillStyle = p.text;
        ctx.fillText(String(step / STEPS_PER_BAR + 1), x + 4, RULER / 2);
      } else if (step % STEPS_PER_BEAT === 0) {
        ctx.fillStyle = p.textFaint;
        ctx.fillText(`${Math.floor(step / STEPS_PER_BAR) + 1}.${(step % STEPS_PER_BAR) / STEPS_PER_BEAT + 1}`, x + 4, RULER / 2);
      }
    }
    ctx.fillStyle = p.rule;
    ctx.fillRect(0, RULER - 1, w, 1);
    const inset = s.coarse ? 3 : 2;
    const playStep = playing.current;
    s.lanes.forEach((lane, row) => {
      const y = RULER + row * s.rowH;
      if (lane === s.cursorLane) {
        ctx.fillStyle = withAlpha(p.hue, 0.06);
        ctx.fillRect(0, y, w, s.rowH);
      }
      for (let i = 0; i < s.perBlock; i++) {
        const step = bf + i;
        if (step >= s.total) break;
        const x = i * cw;
        const beat = Math.floor((step % STEPS_PER_BAR) / STEPS_PER_BEAT);
        const v = byCell.get(lane * 4096 + step);
        const px = x + inset;
        const py = y + inset;
        const pw = cw - inset * 2;
        const ph = s.rowH - inset * 2;
        const live = playStep === step;
        if (v === undefined) {
          roundRect(ctx, px, py, pw, ph, 3);
          ctx.fillStyle = live ? p.s4 : beat % 2 === 0 ? p.s3 : p.s2;
          ctx.fill();
          continue;
        }
        const level = velocityLevel(v);
        ctx.save();
        if (level === 'accent' || live) {
          ctx.shadowColor = p.hueGlow;
          ctx.shadowBlur = live ? 14 : 9;
        }
        roundRect(ctx, px, py, pw, ph, 3);
        ctx.fillStyle = level === 'soft' ? withAlpha(p.hue, live ? 0.55 : 0.38) : level === 'normal' ? withAlpha(p.hue, live ? 1 : 0.82) : p.hue;
        ctx.fill();
        ctx.restore();
        if (level === 'soft') {
          // A soft hit is a half-lit pad: the lower half solid.
          roundRect(ctx, px, py + ph * 0.55, pw, ph * 0.45, 3);
          ctx.fillStyle = withAlpha(p.hue, 0.75);
          ctx.fill();
        } else if (level === 'accent') {
          // An accent carries a bright bar along its top edge.
          ctx.fillStyle = p.text;
          ctx.fillRect(px + 3, py + 3, Math.max(2, pw - 6), 2);
        }
      }
    });
    // Beat and bar rules between the pads.
    for (let i = 1; i < s.perBlock; i++) {
      const step = bf + i;
      if (step % STEPS_PER_BEAT !== 0 || step >= s.total) continue;
      ctx.fillStyle = step % STEPS_PER_BAR === 0 ? p.ruleBright : p.rule;
      ctx.fillRect(Math.round(i * cw) - (step % STEPS_PER_BAR === 0 ? 1 : 0.5), step % STEPS_PER_BAR === 0 ? 0 : RULER, step % STEPS_PER_BAR === 0 ? 2 : 1, h);
    }
    // The keyboard cursor.
    if (s.focused) {
      const row = s.lanes.indexOf(s.cursorLane);
      const i = s.cursorStep - bf;
      if (row >= 0 && i >= 0 && i < s.perBlock) {
        ctx.strokeStyle = p.focus;
        ctx.lineWidth = 2;
        roundRect(ctx, i * cw + 1, RULER + row * s.rowH + 1, cw - 2, s.rowH - 2, 4);
        ctx.stroke();
      }
    }
  }

  // Redraw whenever what is drawn changed.
  useEffect(surface.request, [clip, lanes, first, perPage, perBlock, blocks, cellW, rowH, cursorLane, cursorStep, focused, palette, surface.request]);

  // The playhead: a line moved by transform, and a redraw when the playing step changes.
  useFrameLoop(positionNow ? () => {
    const s = st.current;
    const tick = clipPlayhead(positionNow(), song, track.id, clip.id, clipTicks(s.clip));
    const step = tick === null ? null : Math.floor(tick / TICKS_PER_STEP);
    if (step !== playing.current) {
      playing.current = step;
      surface.request();
    }
    // Turn the page with the playhead, as a sequencer does; never under a stroke in progress.
    if (!stroke.current) {
      const f = followPage({ page: s.pageNow, held: held.current }, step, s.perPage, s.pages);
      held.current = f.held;
      if (f.page !== s.pageNow) {
        setPage(f.page);
        return;
      }
    }
    const el = line.current;
    if (!el) return;
    const rel = tick === null ? -1 : tick / TICKS_PER_STEP - s.first;
    if (tick === null || rel < 0 || rel >= s.perPage) {
      if (el.style.opacity !== '0') el.style.opacity = '0';
    } else {
      const b = Math.floor(rel / s.perBlock);
      const x = (rel - b * s.perBlock) * s.cellW;
      el.style.opacity = '1';
      el.style.top = `${b * (s.blockH + GAP) + RULER}px`;
      el.style.height = `${s.blockH - RULER}px`;
      el.style.transform = `translateX(${x.toFixed(1)}px)`;
    }
  } : null);

  useEffect(() => {
    // A different clip: start at its first page; drop any half-done stroke and its hold.
    holds.clear();
    setPage(0);
    held.current = false;
    draft.current = null;
    stroke.current = null;
  }, [clip.id]);

  // Leaving the editor: nothing a gesture started may fire afterwards (a repeating audition).
  useEffect(() => () => {
    holds.dispose();
    stroke.current = null;
    draft.current = null;
  }, [holds]);

  // The clip's notes changed under a stroke (an Undo by keyboard, another view): drop the stroke,
  // because committing it would write back the notes it started from.
  useEffect(() => {
    const cur = stroke.current;
    if (!cur || sameNotes(cur.base, clip.notes)) return;
    holds.clear();
    stroke.current = null;
    show(null);
    say(REFUSED.stale);
  }, [clip.notes]);

  // Whatever moved the page (a page button, a swipe, a narrower editor, a shorter clip), the
  // keyboard cursor stays on the page shown.
  useEffect(() => {
    if (cursorStep >= first && cursorStep < first + perPage) return;
    setCursor((c) => ({ lane: c.lane, step: stepOnPage(cursorStep, pageNow, perPage, total) }));
  }, [first, perPage, total]);

  // On a phone the page buttons scroll sideways in one row: keep the current one in view as the
  // page turns (with the playhead or by hand).
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const nav = navRef.current;
    const btn = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !btn || nav.scrollWidth <= nav.clientWidth) return;
    const left = btn.offsetLeft - nav.offsetLeft;
    if (left < nav.scrollLeft || left + btn.offsetWidth > nav.scrollLeft + nav.clientWidth) {
      nav.scrollLeft = Math.max(0, left - (nav.clientWidth - btn.offsetWidth) / 2);
    }
  }, [pageNow, pages, narrow]);

  const say = (text: string) => setSaid(text);

  /** One undo step, if the clip still holds `base` and the result fits; else say why not. */
  function commit(base: readonly Note[], notes: Note[], label: string): boolean {
    const r = commitNotes(store, track.id, clip.id, base, notes, label);
    if (r === 'done') return true;
    say(REFUSED[r]);
    toast(REFUSED[r], { tone: 'warn' });
    return false;
  }

  /** Show page `p` (turned by hand), and take the keyboard cursor to the same place on it. */
  function goPage(p: number) {
    const to = Math.max(0, Math.min(pages - 1, p));
    held.current = true;
    setPage(to);
    setCursor({ lane: cursorLane, step: stepOnPage(cursorStep, to, perPage, total) });
  }

  function cellAt(e: { clientX: number; clientY: number }, clamp: boolean): { lane: number; step: number } | null {
    const c = surface.canvasRef.current;
    if (!c || cellW <= 0) return null;
    const r = c.getBoundingClientRect();
    const x = e.clientX - r.left;
    const yAll = e.clientY - r.top;
    let b = Math.floor(yAll / (blockH + GAP));
    if (!clamp && (b < 0 || b >= blocks)) return null;
    b = Math.max(0, Math.min(blocks - 1, b));
    const y = yAll - b * (blockH + GAP) - RULER;
    let i = Math.floor(x / cellW);
    let row = Math.floor(y / rowH);
    if (!clamp && (y < 0 || i < 0 || i >= perBlock || row < 0 || row >= lanes.length)) return null;
    i = Math.max(0, Math.min(perBlock - 1, i));
    row = Math.max(0, Math.min(lanes.length - 1, row));
    const step = first + b * perBlock + i;
    if (step >= total) return clamp ? { lane: lanes[row]!, step: total - 1 } : null;
    return { lane: lanes[row]!, step };
  }

  function clearHold() {
    holds.clear();
  }

  function show(notes: Note[] | null) {
    draft.current = notes;
    surface.request();
  }

  function onDown(e: TargetedPointerEvent<HTMLCanvasElement>) {
    keyFocus.current = false;
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.current.size >= 2) {
        // A second finger: this is a page or scroll gesture, not a stroke. Drop the stroke.
        clearHold();
        stroke.current = null;
        show(null);
        const pts = [...touches.current.values()];
        twoFinger.current = { x: (pts[0]!.x + pts[1]!.x) / 2, y: (pts[0]!.y + pts[1]!.y) / 2, paged: false };
        return;
      }
    }
    if (e.button !== 0 && e.button !== 2) return;
    const cell = cellAt(e, false);
    if (!cell) return;
    e.preventDefault();
    // The focus event fires inside focus(): marked, it counts as pointer focus (keys.ts).
    focusingByPointer.current = true;
    try {
      gridEl.current?.focus({ preventScroll: true });
    } finally {
      focusingByPointer.current = false;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const base = clip.notes;
    const lit = cellVelocity(base, cell.lane, cell.step) !== null;
    if (!lit && e.button === 0 && !roomFor(clip, base.length + 1)) {
      // A full clip takes no new hit: say so now rather than after the drag.
      say(REFUSED.full);
      toast(REFUSED.full, { tone: 'warn' });
      return;
    }
    let s = startStroke(base, cell.lane, cell.step, { erase: e.button === 2, lanes });
    if (e.shiftKey && e.button === 0 && lit) s = cycleStroke(s, base);
    const mine = { s, base, pointer: e.pointerId };
    stroke.current = mine;
    setCursor(cell);
    show(applyChanges(base, s.changes));
    if (preview && s.mode === 'paint') audition.blip(cell.lane, VELOCITY.normal);
    if (e.button === 0 && !e.shiftKey) {
      const holdTick = () => {
        const cur = stroke.current;
        if (cur !== mine || cur.s.moved) return;
        cur.s = cycleStroke(cur.s, cur.base);
        const notes = applyChanges(cur.base, cur.s.changes);
        show(notes);
        const v = cellVelocity(notes, cell.lane, cell.step);
        if (v !== null) {
          say(cellText(cell.lane, cell.step, v));
          if (preview) audition.blip(cell.lane, v);
        }
        holds.set(holdTick, HOLD_MS + 120);
      };
      holds.set(holdTick, HOLD_MS);
    }
  }

  function onMove(e: TargetedPointerEvent<HTMLCanvasElement>) {
    if (e.pointerType === 'touch' && touches.current.has(e.pointerId)) {
      touches.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const tf = twoFinger.current;
      if (tf && touches.current.size >= 2) {
        const pts = [...touches.current.values()];
        const mx = (pts[0]!.x + pts[1]!.x) / 2;
        const my = (pts[0]!.y + pts[1]!.y) / 2;
        const dx = mx - tf.x;
        const dy = my - tf.y;
        if (!tf.paged && Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5 && pages > 1) {
          tf.paged = true;
          goPage(pageNow + (dx < 0 ? 1 : -1));
        } else if (!tf.paged && Math.abs(dy) > 2) {
          scrollAncestor(gridEl.current ?? e.currentTarget, 0, -dy);
          tf.y = my;
        }
        return;
      }
    }
    const cur = stroke.current;
    if (!cur || cur.pointer !== e.pointerId) return;
    const cell = cellAt(e, true);
    if (!cell || (cell.lane === cur.s.last.lane && cell.step === cur.s.last.step)) return;
    clearHold();
    const before = cur.s.changes;
    cur.s = extendStroke(cur.s, cur.base, cell.lane, cell.step);
    show(applyChanges(cur.base, cur.s.changes));
    setCursor(cell);
    if (preview && cur.s.mode === 'paint' && cur.s.changes.size > before.size) audition.blip(cell.lane, VELOCITY.normal, 120);
  }

  function onUp(e: TargetedPointerEvent<HTMLCanvasElement>) {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) twoFinger.current = null;
    const cur = stroke.current;
    if (!cur || cur.pointer !== e.pointerId) return;
    clearHold();
    stroke.current = null;
    const changes = endStroke(cur.s, cur.base);
    const notes = applyChanges(cur.base, changes);
    show(null);
    const label = cur.s.moved ? (cur.s.mode === 'paint' ? 'Paint steps' : 'Erase steps') : 'Change step';
    if (!commit(cur.base, notes, label)) return;
    const { lane, step } = cur.s.start;
    if (!cur.s.moved) {
      const v = cellVelocity(notes, lane, step);
      say(cellText(lane, step, v));
      if (preview && v !== null && cur.s.startLit && !cur.s.cycled) audition.blip(lane, v);
    } else {
      say(`${cur.s.mode === 'paint' ? 'Painted' : 'Erased'} ${[...changes.keys()].length} steps`);
    }
  }

  function onCancel(e: TargetedPointerEvent<HTMLCanvasElement>) {
    touches.current.delete(e.pointerId);
    if (touches.current.size < 2) twoFinger.current = null;
    if (stroke.current?.pointer === e.pointerId) {
      clearHold();
      stroke.current = null;
      show(null);
    }
  }

  function moveCursor(lane: number, step: number) {
    const s = Math.max(0, Math.min(total - 1, step));
    setCursor({ lane, step: s });
    const p = Math.floor(s / perPage);
    if (p !== pageNow) {
      held.current = true;
      setPage(p);
    }
  }

  function setAt(v: number | null) {
    const notes = setCell(clip.notes, cursorLane, cursorStep, v);
    if (!commit(clip.notes, notes, v === null ? 'Clear step' : 'Change step')) return;
    say(cellText(cursorLane, cursorStep, v));
    if (preview && v !== null) audition.blip(cursorLane, v);
  }

  function onKey(e: TargetedKeyboardEvent<HTMLDivElement>) {
    const row = Math.max(0, lanes.indexOf(cursorLane));
    const v = cellVelocity(clip.notes, cursorLane, cursorStep);
    const handled = (() => {
      switch (e.key) {
        case 'ArrowRight': moveCursor(cursorLane, cursorStep + (e.shiftKey ? STEPS_PER_BEAT : 1)); return true;
        case 'ArrowLeft': moveCursor(cursorLane, cursorStep - (e.shiftKey ? STEPS_PER_BEAT : 1)); return true;
        case 'ArrowUp': moveCursor(lanes[Math.max(0, row - 1)]!, cursorStep); return true;
        case 'ArrowDown': moveCursor(lanes[Math.min(lanes.length - 1, row + 1)]!, cursorStep); return true;
        case 'Home': moveCursor(cursorLane, e.ctrlKey ? 0 : first); return true;
        case 'End': moveCursor(cursorLane, e.ctrlKey ? total - 1 : Math.min(total, first + perPage) - 1); return true;
        case 'PageDown': moveCursor(cursorLane, cursorStep + perPage); return true;
        case 'PageUp': moveCursor(cursorLane, cursorStep - perPage); return true;
        case ' ':
          // Space is the grid's only with keyboard focus; after a click it plays the song (keys.ts).
          if (!keyFocus.current) return false;
          setAt(v === null ? VELOCITY.normal : null);
          return true;
        case 'Enter': setAt(v === null ? VELOCITY.normal : null); return true;
        case '1': setAt(VELOCITY.soft); return true;
        case '2': setAt(VELOCITY.normal); return true;
        case '3': setAt(VELOCITY.accent); return true;
        case 'Delete':
        case 'Backspace': if (v !== null) setAt(null); return true;
        default: return false;
      }
    })();
    if (handled) e.preventDefault();
  }

  // Row labels: press plays the drum and selects the row; arrows move between labels.
  const labelsRef = useRef<HTMLDivElement>(null);
  function onLabelKey(e: TargetedKeyboardEvent<HTMLDivElement>) {
    const row = Math.max(0, lanes.indexOf(cursorLane));
    const to = e.key === 'ArrowDown' ? row + 1 : e.key === 'ArrowUp' ? row - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? lanes.length - 1 : null;
    if (to === null) return;
    e.preventDefault();
    const i = Math.max(0, Math.min(lanes.length - 1, to));
    setCursor({ lane: lanes[i]!, step: cursorStep });
    labelsRef.current?.querySelector('.ag-sg__lblock')?.querySelectorAll<HTMLButtonElement>('button')[i]?.focus();
  }

  const canvasH = blocks * blockH + (blocks - 1) * GAP;
  const empty = clip.notes.length === 0;
  const cellId = `${clip.id}-cell`;
  const activeV = cellVelocity(clip.notes, cursorLane, cursorStep);
  const pageLabel = (i: number) => {
    const a = i * perPage;
    const b = Math.min(total, a + perPage) - 1;
    if (perPage >= STEPS_PER_BAR) {
      const ba = a / STEPS_PER_BAR + 1;
      const bb = Math.floor(b / STEPS_PER_BAR) + 1;
      return { short: ba === bb ? `${ba}` : `${ba}-${bb}`, long: ba === bb ? `Bar ${ba}` : `Bars ${ba} to ${bb}` };
    }
    const bar = Math.floor(a / STEPS_PER_BAR) + 1;
    const half = (a % STEPS_PER_BAR) / perPage;
    const letter = String.fromCharCode(65 + half);
    return { short: `${bar}${letter}`, long: `Bar ${bar}, steps ${(a % STEPS_PER_BAR) + 1} to ${(b % STEPS_PER_BAR) + 1}` };
  };
  const pageHasNotes = (i: number) => clip.notes.some((n) => {
    const s = Math.floor(n.t / TICKS_PER_STEP);
    return s >= i * perPage && s < (i + 1) * perPage;
  });

  return (
    <div class="ag-sg" ref={root} data-role={track.role} data-section={sectionId}>
      {(pages > 1 || !narrow) && (
        <div class={narrow ? 'ag-sg__top ag-sg__top--narrow' : 'ag-sg__top'}>
          {pages > 1 && (
            <nav class="ag-sg__pages" ref={navRef} aria-label="Pages of the clip">
              <IconButton icon="chevronLeft" label="Previous page" size="sm" variant="ghost" disabled={pageNow === 0} onClick={() => goPage(pageNow - 1)} />
              {Array.from({ length: pages }, (_, i) => {
                const l = pageLabel(i);
                return (
                  <button
                    type="button"
                    key={i}
                    class="ag-sg__page"
                    aria-label={l.long}
                    aria-current={i === pageNow ? 'page' : undefined}
                    data-notes={pageHasNotes(i) ? '' : undefined}
                    onClick={() => goPage(i)}
                  >
                    {l.short}
                  </button>
                );
              })}
              <IconButton icon="chevronRight" label="Next page" size="sm" variant="ghost" disabled={pageNow >= pages - 1} onClick={() => goPage(pageNow + 1)} />
            </nav>
          )}
          {!narrow && (
            <p class="ag-ed__hint">
              {coarse
                ? 'Tap: hit, accent, clear. Hold: soft, normal, accent. Drag to paint. Two fingers: page.'
                : 'Click: hit, accent, clear. Shift-click or hold: soft, normal, accent. Drag to paint, right-drag to erase.'}
            </p>
          )}
        </div>
      )}
      <div class="ag-sg__body" style={{ gridTemplateColumns: `${labelW}px minmax(0, 1fr)` }}>
        <div class="ag-sg__labels" ref={labelsRef} onKeyDown={onLabelKey}>
          {Array.from({ length: blocks }, (_, b) => (
            <div key={b} class="ag-sg__lblock" style={{ paddingTop: `${RULER + (b ? GAP : 0)}px` }} aria-hidden={b > 0 ? 'true' : undefined}>
              {lanes.map((lane) => (
                <button
                  type="button"
                  key={lane}
                  class="ag-sg__lane"
                  style={{ height: `${rowH}px` }}
                  aria-label={`Play ${laneName(lane).toLowerCase()}`}
                  aria-pressed={lane === cursorLane}
                  tabIndex={b === 0 && lane === cursorLane ? 0 : -1}
                  onPointerDown={(e) => {
                    if (e.button !== 0) return;
                    setCursor({ lane, step: cursorStep });
                    audition.hold(lane, VELOCITY.normal);
                  }}
                  onPointerUp={() => audition.release(lane)}
                  onPointerLeave={() => audition.release(lane)}
                  onPointerCancel={() => audition.release(lane)}
                  onClick={(e) => {
                    if (e.detail === 0) {
                      setCursor({ lane, step: cursorStep });
                      audition.blip(lane, VELOCITY.normal);
                    }
                  }}
                >
                  <span class="ag-sg__lane-led" aria-hidden="true" />
                  <span class="ag-sg__lane-text">{laneName(lane)}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        <div
          class="ag-sg__grid"
          ref={gridEl}
          role="grid"
          tabIndex={0}
          aria-label={`Steps of ${clip.name}. Arrow keys move, Space toggles, 1 2 3 set soft, normal, accent, Delete clears.`}
          aria-rowcount={lanes.length}
          aria-colcount={total}
          aria-activedescendant={cellId}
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
            class="ag-sg__canvas ag-drag"
            style={{ height: `${canvasH}px` }}
            aria-hidden="true"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onCancel}
            onLostPointerCapture={onCancel}
            onContextMenu={(e) => e.preventDefault()}
          />
          <div ref={line} class="ag-ed__playhead ag-sg__playhead" style={{ opacity: 0 }} aria-hidden="true" />
          {empty && (
            <div class="ag-ed__empty" style={{ top: `${RULER}px` }} aria-hidden="true">
              <b>{coarse ? 'Tap a step to start a beat' : 'Click a step to start a beat'}</b>
              <span>{coarse ? 'Tap again for an accent. Drag to paint a row.' : 'Click again for an accent. Drag to paint a row.'}</span>
            </div>
          )}
          <div role="row" aria-rowindex={lanes.indexOf(cursorLane) + 1} class="ag-visually-hidden">
            <div role="gridcell" id={cellId} aria-colindex={cursorStep + 1} aria-selected={activeV !== null}>
              {cellText(cursorLane, cursorStep, activeV)}
            </div>
          </div>
        </div>
      </div>
      {narrow && (
        <div class="ag-sg__foot">
          {foldable && (
            <Toggle size="sm" checked={showAll} onChange={setShowAll} label="All lanes" title="Show the lanes no clip of this track uses" />
          )}
          <p class="ag-ed__hint">
            {coarse
              ? 'Tap: hit, accent, clear. Hold: soft, normal, accent. Drag to paint. Two fingers: page.'
              : 'Click: hit, accent, clear. Shift-click or hold: soft, normal, accent. Drag to paint, right-drag to erase.'}
          </p>
        </div>
      )}
      <div class="ag-visually-hidden" aria-live="polite">{said}</div>
    </div>
  );
}
