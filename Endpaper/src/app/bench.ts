// The bench: the bath and everything done to it. It owns the piece (the list of gestures), the
// operations worked out from it, the animations that bring a gesture onto the water, and the
// sheet being laid, lifted and shown.

import {
  TRAY_MARGIN, STROKE_STEP, combOp, combSpan, dropletsOf, expandGesture, parsePiece, resamplePath, round4, roundGesture,
  serializePiece, strokeSpan,
  strokeStepOps, tintOf,
  type CombGesture, type Gesture, type Lay, type Piece, type Sheet, type StrokeGesture,
} from '../core/gestures';
import { COMB_DONE, type DropOp, type Op, type SwirlOp } from '../core/ops';
import { INK_CLEAR, clonePalette, oklch } from '../core/inks';
import { type Palette, type Rgb } from '../core/types';
import { type ToolKind } from '../core/recipes';
import { Renderer, type BenchView } from '../gl/renderer';
import { type AudioEngine, type InkTone } from '../audio/api';

interface Anim {
  /** Index of the operation being animated. */
  index: number;
  t0: number;
  dur: number;
  /** Set the operation's state for eased progress u in 0..1. */
  apply(u: number): void;
  /** Held open by the visitor's finger: does not finish by itself. */
  held?: boolean;
}

interface Arrival {
  time: number;
  op: Op;
  grow: number;
  ripple: number;
}

/** A stroke being drawn out over time by the performer. */
interface Walk {
  gesture: StrokeGesture;
  pts: number[];
  next: number;
  t0: number;
  speed: number;
  id: number;
}

export interface Sprite {
  kind: ToolKind;
  x: number;
  y: number;
  angle: number;
  /** Length of a comb or rake bar, in sheet units. */
  span: number;
  spacing: number;
  /** 0..1, for small motions (a tap, a twirl). */
  phase: number;
  alpha: number;
}

export type Mode = 'bath' | 'laying' | 'lifting' | 'print';

const easeOut = (u: number): number => 1 - Math.pow(1 - u, 3);
/** Seconds a touch takes to give a drop its first spread, and a curl its first turn. */
const TAP_DROP = 0.3;
const TAP_SWIRL = 0.45;
const easeInOut = (u: number): number => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);

export class Bench {
  readonly renderer: Renderer;
  readonly audio: AudioEngine;
  piece: Piece;
  readonly ops: Op[] = [];
  /** Index in `ops` where each gesture's operations begin. */
  private starts: number[] = [];
  /** Gesture counts at which the visitor's actions began: one undo goes back to the last. */
  private marks: number[] = [];
  private redo: Gesture[][] = [];
  private anims: Anim[] = [];
  private arrivals: Arrival[] = [];
  private walk: Walk | null = null;
  private strokeId = 1;
  clock = 0;
  private lastTouch = -10;
  private ripples = new Float32Array(32);
  private rippleNext = 0;
  sprite: Sprite | null = null;
  private spriteUntil = 0;

  view: BenchView = { x: 0, y: 0, scale: 100 };
  mode: Mode = 'bath';
  private modeT0 = 0;
  private printTex: WebGLTexture | null = null;
  private printLong = 1024;
  /** 1 while the colour is on the bath, near 0 once the sheet has taken it. */
  private ghost = 1;
  /** Where the finished print is shown: centre and half size in canvas px. */
  printRect = { cx: 0, cy: 0, hw: 100, hh: 100 };
  private dirty = true;
  onChange: (() => void) | null = null;
  onMode: ((m: Mode) => void) | null = null;

  bench: Rgb = [52, 40, 31];
  size: Rgb = [214, 205, 186];

  constructor(canvas: HTMLCanvasElement, audio: AudioEngine, sheet: Sheet, palette: Palette, maxLabelSide: number) {
    this.renderer = new Renderer(canvas, { maxLabelSide });
    this.audio = audio;
    this.piece = { v: 1, sheet, palette: clonePalette(palette), gestures: [] };
    this.renderer.setSheet(sheet);
    this.renderer.setPalette(this.piece.palette);
    this.renderer.setOps(this.ops);
    this.renderer.onRestored = () => {
      // Every texture went with the old context: the print is made again from the operations.
      this.printTex = null;
      this.refine = null;
      if (this.mode === 'print' || this.mode === 'lifting') {
        this.printTex = this.renderer.quickPrint(this.printLong);
        if (this.mode === 'print') this.startRefine();
      }
      this.dirty = true;
    };
    this.pushPalette();
  }

  // ---- the piece -------------------------------------------------------------------------

  /**
   * The bath as it was before it was last cleared, kept so that one Undo brings it back: a
   * bath a visitor has worked on is never thrown away by a single press.
   */
  private shelved: Piece | null = null;
  /**
   * Whether the bath is the visitor's own work. A paper the show is making is not, until the
   * visitor does something to it; only the visitor's own bath is ever put by, so the show
   * cannot push it off the shelf.
   */
  private mine = true;

  /**
   * Start again with a clean bath. Unless told not to, a bath of the visitor's own is put by,
   * and Undo on the clean bath brings it back. `mine` says whose the new bath is.
   */
  reset(sheet: Sheet, palette: Palette, shelve = true, mine = true): void {
    this.cancelMotion();
    if (shelve && this.mine && this.piece.gestures.length > 0) this.shelved = parsePiece(serializePiece(this.piece));
    this.mine = mine;
    this.piece = { v: 1, sheet, palette: clonePalette(palette), gestures: [] };
    this.ops.length = 0;
    this.starts = [];
    this.marks = [];
    this.redo = [];
    this.leavePrint();
    this.renderer.setSheet(sheet);
    this.renderer.setPalette(this.piece.palette);
    this.renderer.setOps(this.ops);
    this.renderer.setLay(null);
    this.pushPalette();
    this.touch();
    this.changed();
  }

  /** Replace the piece with a saved one, applied at once. */
  load(piece: Piece, shelve = true): void {
    this.reset(piece.sheet, piece.palette, shelve);
    for (const g of piece.gestures) this.apply(g);
    this.marks = [];
    if (piece.lay) this.setLay(piece.lay);
    this.changed();
  }

  /** How the sheet will be (or was) laid: rocked, or with null, still. */
  setLay(lay: Lay | null): void {
    const { lay: _old, ...rest } = this.piece;
    this.piece = lay ? { ...rest, lay } : rest;
    this.renderer.setLay(lay);
    this.refreshPrint();
    this.revision++;
    this.dirty = true;
  }

  setPalette(palette: Palette): void {
    // A drop still under the finger becomes a gesture first, so that its ink is counted.
    this.release();
    // A set with fewer inks than the paper uses keeps the paper's own for the rest: an ink that
    // is on the bath never goes missing.
    let most = -1;
    for (const g of this.piece.gestures) {
      const k = (g as { ink?: number }).ink;
      if (k !== undefined && k !== INK_CLEAR && k > most) most = k;
    }
    const next = clonePalette(palette);
    if (most >= next.inks.length) {
      const inks = [...next.inks, ...this.piece.palette.inks.slice(next.inks.length, most + 1)];
      this.piece = { ...this.piece, palette: { paper: next.paper, inks } };
    } else {
      this.piece = { ...this.piece, palette: next };
    }
    this.renderer.setPalette(this.piece.palette);
    this.pushPalette();
    this.refreshPrint();
    this.revision++;
    this.dirty = true;
    this.changed();
  }

  private pushPalette(): void {
    this.audio.setPalette(this.piece.palette.inks.map((_, i) => this.tone(i)));
  }

  tone(ink: number): InkTone {
    const rgb = ink === INK_CLEAR ? this.piece.palette.paper : this.piece.palette.inks[ink]?.rgb ?? [128, 128, 128];
    const c = oklch(rgb);
    return { index: ink === INK_CLEAR ? 15 : ink, hue: c.h, light: Math.min(1, Math.max(0, c.l)), chroma: Math.min(1, c.c / 0.3) };
  }

  private changed(): void {
    this.dirty = true;
    this.onChange?.();
  }

  private touch(): void {
    this.lastTouch = this.clock;
    this.dirty = true;
    this.revision++;
  }

  /** Goes up whenever the paper would print differently: a job tracing it can tell it changed. */
  revision = 0;

  get gestureCount(): number {
    return this.piece.gestures.length;
  }

  get canUndo(): boolean {
    return this.piece.gestures.length > 0 || this.shelved !== null;
  }

  /** True when Undo would bring back a bath that was cleared, not take back a gesture. */
  get undoRestores(): boolean {
    return this.piece.gestures.length === 0 && this.shelved !== null;
  }

  get canRedo(): boolean {
    return this.redo.length > 0;
  }

  /** Call before the gestures of one action by the visitor, so undo takes them back together. */
  mark(): void {
    this.settleMotion();
    this.mine = true;
    if (this.marks[this.marks.length - 1] !== this.piece.gestures.length) this.marks.push(this.piece.gestures.length);
    this.redo = [];
  }

  /** Take back the last action, or bring back a bath that was cleared. Says which it did. */
  undo(): 'undone' | 'restored' | 'nothing' {
    if (this.mode !== 'bath') return 'nothing';
    // A drop or curl still under the finger is an action too: it becomes one, then is taken back.
    this.cancelMotion();
    if (!this.canUndo) return 'nothing';
    if (this.piece.gestures.length === 0) {
      const back = this.shelved;
      this.shelved = null;
      if (!back) return 'nothing';
      this.load(back, false);
      this.mine = true;
      return 'restored';
    }
    let to = this.marks.pop();
    while (to !== undefined && to >= this.piece.gestures.length) to = this.marks.pop();
    to ??= this.piece.gestures.length - 1;
    this.redo.push(this.piece.gestures.splice(to));
    this.ops.length = this.starts[to] ?? 0;
    this.starts.length = to;
    this.renderer.changed(this.ops.length);
    this.touch();
    this.changed();
    return 'undone';
  }

  redoLast(): void {
    if (this.mode !== 'bath') return;
    const gs = this.redo.pop();
    if (!gs) return;
    this.marks.push(this.piece.gestures.length);
    for (const g of gs) this.apply(g);
    this.changed();
  }

  /** Add a gesture with no animation. */
  apply(g: Gesture): void {
    this.settleMotion();
    g = roundGesture(g);
    this.starts.push(this.ops.length);
    this.piece.gestures.push(g);
    const from = this.ops.length;
    this.ops.push(...expandGesture(g, this.piece.sheet));
    this.renderer.changed(from);
    this.touch();
  }

  // ---- gestures brought onto the water over time ------------------------------------------

  /**
   * Perform a gesture the way a hand would: droplets land one after another and spread, a comb
   * crosses the bath, a stylus travels its path. Returns how long it takes, in seconds.
   */
  play(g: Gesture, tool: ToolKind, tempo = 1): number {
    this.settleMotion();
    // The gesture is kept to the decimals it would be saved with, and performed from that.
    g = roundGesture(g);
    this.starts.push(this.ops.length);
    this.piece.gestures.push(g);
    this.touch();
    const sheet = this.piece.sheet;
    const now = this.clock;
    switch (g.kind) {
      case 'drop': {
        const [op] = expandGesture(g, sheet) as [DropOp];
        const grow = (0.28 + 2.2 * g.r) / tempo;
        this.land(op, grow, Math.min(1, g.r * 9));
        this.audio.drop({ x: this.ax(g.x), y: this.ay(g.y), r: this.al(g.r), ink: this.tone(g.ink) });
        this.showSprite(tool, g.x, g.y, 0, 0, 0, grow + 0.15);
        return grow;
      }
      case 'sprinkle':
      case 'scatter': {
        const drops = dropletsOf(g, sheet);
        const spread = (g.kind === 'scatter' ? 0.9 + drops.length / 500 : 0.25 + drops.length / 200) / tempo;
        drops.forEach((op, i) => {
          this.arrivals.push({ time: now + spread * (i / Math.max(1, drops.length)), op, grow: 0.1 + 2.5 * op.r, ripple: i % 9 === 0 ? 0.25 : 0 });
        });
        const cx = g.kind === 'scatter' ? sheet.w / 2 : g.x;
        const cy = g.kind === 'scatter' ? sheet.h / 2 : g.y;
        this.audio.sprinkle({ x: this.ax(cx), y: this.ay(cy), count: drops.length, spread, ink: this.tone(g.ink) });
        this.showSprite(tool, cx, cy, 0, 0, 0, spread + 0.2);
        return spread + 0.3;
      }
      case 'stroke': {
        const pts = [...g.path];
        if (pts.length < 4) return 0;
        let len = 0;
        for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i]! - pts[i - 2]!, pts[i + 1]! - pts[i - 1]!);
        const speed = 0.85 * tempo;
        const id = this.strokeId++;
        this.walk = { gesture: g, pts: resamplePath(g.path, strokeSpan(g.lambda)), next: 2, t0: now, speed, id };
        this.audio.strokeStart({ id, x: this.ax(pts[0]!), y: this.ay(pts[1]!), tines: g.tines * (g.doubleRow ? 2 : 1) });
        this.showSprite(tool, pts[0]!, pts[1]!, g.barAngle, (g.tines - 1) * g.spacing, g.spacing, len / speed + 0.2);
        return len / speed;
      }
      case 'comb': {
        const op = combOp(g, sheet);
        const span = combSpan(g, sheet);
        const dur = (span.to - span.from) / (0.95 * tempo);
        op.travel = span.from;
        this.ops.push(op);
        this.renderer.changed(this.ops.length - 1);
        const id = this.strokeId++;
        const lx = Math.cos(g.angle);
        const ly = Math.sin(g.angle);
        const mid = (g.tines - 1) * g.spacing / 2;
        // The bar is as long as the tray is wide, however many spare teeth the pass was given.
        const bar = Math.abs(ly) * sheet.w + Math.abs(lx) * sheet.h + 2 * TRAY_MARGIN;
        const at = (u: number): [number, number] => {
          const a = span.from + (span.to - span.from) * u;
          return [op.ax - ly * mid + lx * a, op.ay + lx * mid + ly * a];
        };
        const [sx, sy] = at(0);
        this.audio.strokeStart({ id, x: this.ax(sx), y: this.ay(sy), tines: Math.round(bar / g.spacing) });
        this.anims.push({
          index: this.ops.length - 1, t0: now, dur,
          apply: (u) => {
            op.travel = u >= 1 ? COMB_DONE : span.from + (span.to - span.from) * u;
            const [x, y] = at(u);
            if (this.sprite) { this.sprite.x = x; this.sprite.y = y; }
            if (u >= 1) this.audio.strokeEnd({ id });
            else this.audio.strokeMove({ id, x: this.ax(x), y: this.ay(y), speed: this.al((span.to - span.from) / dur) });
          },
        });
        this.showSprite(tool, sx, sy, g.angle + Math.PI / 2, bar, g.spacing, dur + 0.25);
        return dur;
      }
      case 'swirl': {
        const [op] = expandGesture(g, sheet);
        if (op?.kind !== 'swirl') return 0;
        const full = op.theta;
        const dur = (0.25 + Math.abs(full) / 14) / tempo;
        op.theta = 0;
        this.ops.push(op);
        this.renderer.changed(this.ops.length - 1);
        this.anims.push({ index: this.ops.length - 1, t0: now, dur, apply: (u) => { op.theta = full * easeInOut(u); if (this.sprite) this.sprite.phase = u; } });
        this.audio.swirl({ x: this.ax(g.x), y: this.ay(g.y), turns: Math.abs(full) / (2 * Math.PI), duration: dur });
        this.ripple(g.x, g.y, 0.3);
        this.showSprite(tool, g.x, g.y, 0, 0, 0, dur + 0.1);
        return dur;
      }
      case 'breath':
      case 'wave': {
        const [op] = expandGesture(g, sheet);
        if (!op || (op.kind !== 'noise' && op.kind !== 'wave')) return 0;
        const full = op.amp;
        const dur = 1.6 / tempo;
        op.amp = 0;
        this.ops.push(op);
        this.renderer.changed(this.ops.length - 1);
        this.anims.push({ index: this.ops.length - 1, t0: now, dur, apply: (u) => { op.amp = full * easeInOut(u); } });
        const id = this.strokeId++;
        this.audio.strokeStart({ id, x: 0.5, y: 0.5, tines: 3 });
        this.audio.strokeMove({ id, x: 0.5, y: 0.5, speed: 0.25 });
        this.arrivalsAfter(dur, () => this.audio.strokeEnd({ id }));
        return dur;
      }
    }
  }

  private after: { time: number; fn: () => void }[] = [];
  private arrivalsAfter(delay: number, fn: () => void): void {
    this.after.push({ time: this.clock + delay, fn });
  }

  /** A drop touches the water and spreads to its radius over `grow` seconds. */
  private land(op: DropOp, grow: number, ripple: number): void {
    const full = op.r;
    op.r = 0;
    this.ops.push(op);
    this.renderer.changed(this.ops.length - 1);
    this.anims.push({ index: this.ops.length - 1, t0: this.clock, dur: grow, apply: (u) => { op.r = full * easeOut(u); } });
    if (ripple > 0) this.ripple(op.x, op.y, ripple);
  }

  private ripple(x: number, y: number, strength: number): void {
    const i = this.rippleNext++ % 8;
    this.ripples.set([x, y, this.clock, strength], i * 4);
  }

  private showSprite(kind: ToolKind, x: number, y: number, angle: number, span: number, spacing: number, life: number): void {
    this.sprite = { kind, x, y, angle, span, spacing, phase: 0, alpha: 1 };
    this.spriteUntil = this.clock + life;
  }

  /** Bring everything in flight to its end at once (the next gesture is about to begin). */
  private settleMotion(): void {
    // Whatever is under the visitor's hand becomes a gesture first, so that the gestures stay
    // in the order their operations are in.
    this.release();
    this.endLive();
    for (const a of this.arrivals) {
      this.ops.push(a.op);
      this.renderer.changed(this.ops.length - 1);
    }
    this.arrivals = [];
    if (this.walk) {
      const w = this.walk;
      this.walk = null;
      this.walkTo(w, w.pts.length);
      this.audio.strokeEnd({ id: w.id });
    }
    for (const a of this.anims) {
      if (!a.held) a.apply(1);
    }
    const first = this.anims.reduce((m, a) => Math.min(m, a.index), this.ops.length);
    this.anims = this.anims.filter((a) => a.held);
    this.renderer.changed(first);
    for (const f of this.after) f.fn();
    this.after = [];
  }

  /** Drop everything in flight (the gestures it belonged to are being taken back). */
  private cancelMotion(): void {
    this.settleMotion();
    this.anims = [];
    this.sprite = null;
  }

  private walkTo(w: Walk, upto: number): void {
    const from = this.ops.length;
    while (w.next < upto && w.next + 1 < w.pts.length) {
      this.ops.push(...strokeStepOps(w.gesture, w.pts[w.next - 2]!, w.pts[w.next - 1]!, w.pts[w.next]!, w.pts[w.next + 1]!));
      w.next += 2;
    }
    if (this.ops.length > from) this.renderer.changed(from);
  }

  // ---- the visitor's own hands --------------------------------------------------------------

  private live: { gesture: StrokeGesture; path: number[]; id: number; lastT: number } | null = null;
  private held: { anim: Anim; op: DropOp | SwirlOp; t0: number; ink: number; base: number; dir: number } | null = null;

  /** A drop that keeps spreading for as long as it is held. */
  holdDrop(ink: number, x: number, y: number, base: number): void {
    this.mark();
    x = round4(x);
    y = round4(y);
    const op: DropOp = { kind: 'drop', ink, x, y, r: 0, tint: tintOf(x, y) };
    this.starts.push(this.ops.length);
    // The gesture is written when the finger lifts and the radius is known.
    this.ops.push(op);
    this.renderer.changed(this.ops.length - 1);
    const t0 = this.clock;
    const anim: Anim = {
      index: this.ops.length - 1, t0, dur: 1e9, held: true,
      apply: () => {
        const t = this.clock - t0;
        op.r = Math.min(0.4, base * easeOut(Math.min(1, t / TAP_DROP)) + Math.max(0, t - TAP_DROP) * 0.07);
      },
    };
    this.anims.push(anim);
    this.held = { anim, op, t0, ink, base, dir: 1 };
    this.ripple(x, y, Math.min(1, base * 9));
    this.audio.drop({ x: this.ax(x), y: this.ay(y), r: this.al(base), ink: this.tone(ink) });
    this.touch();
  }

  /** A stylus circled on the spot for as long as it is held. */
  holdSwirl(x: number, y: number, dir: number, lambda: number, ring: number): void {
    this.mark();
    const op: SwirlOp = { kind: 'swirl', x: round4(x), y: round4(y), theta: 0, lambda: round4(lambda), ring: round4(ring) };
    this.starts.push(this.ops.length);
    this.ops.push(op);
    this.renderer.changed(this.ops.length - 1);
    const t0 = this.clock;
    const anim: Anim = {
      index: this.ops.length - 1, t0, dur: 1e9, held: true,
      apply: () => {
        const t = this.clock - t0;
        // A tap gives one full turn; holding keeps turning at the same pace.
        const turns = t < TAP_SWIRL ? easeOut(t / TAP_SWIRL) : 1 + (t - TAP_SWIRL) * 1.1;
        op.theta = dir * 2 * Math.PI * Math.min(turns, 12);
      },
    };
    this.anims.push(anim);
    this.held = { anim, op, t0, ink: 0, base: 0, dir };
    this.ripple(x, y, 0.3);
    this.audio.swirl({ x: this.ax(x), y: this.ay(y), turns: 1, duration: TAP_SWIRL });
    this.touch();
  }

  /**
   * The finger lifts: the held drop or swirl becomes a gesture there and then. A touch too brief
   * to have had its whole first spread is written with that spread and plays the rest of it out,
   * so nothing done next can cut it short.
   */
  release(): void {
    const h = this.held;
    if (!h) return;
    this.held = null;
    h.anim.apply(0);
    this.anims = this.anims.filter((a) => a !== h.anim);
    const at = h.anim.index;
    const elapsed = this.clock - h.t0;
    let g: Gesture;
    let play: ((u: number) => void) | null = null;
    let remaining = 0;
    if (h.op.kind === 'drop') {
      const now = h.op.r;
      const final = round4(Math.max(now, h.base));
      g = { kind: 'drop', ink: h.ink, x: h.op.x, y: h.op.y, r: final };
      const [op] = expandGesture(g, this.piece.sheet) as [DropOp];
      this.ops[at] = op;
      if (final > now + 1e-6) {
        remaining = Math.max(0.05, TAP_DROP - elapsed);
        op.r = now;
        play = (u) => { op.r = u >= 1 ? final : now + (final - now) * easeOut(u); };
      }
    } else {
      const now = h.op.theta;
      const final = round4(Math.abs(now) < 2 * Math.PI ? h.dir * 2 * Math.PI : now);
      g = { kind: 'swirl', x: h.op.x, y: h.op.y, theta: final, lambda: h.op.lambda, ring: h.op.ring };
      const [op] = expandGesture(g, this.piece.sheet) as [SwirlOp];
      this.ops[at] = op;
      if (Math.abs(final - now) > 1e-6) {
        remaining = Math.max(0.05, TAP_SWIRL - elapsed);
        op.theta = now;
        play = (u) => { op.theta = u >= 1 ? final : now + (final - now) * easeOut(u); };
      }
    }
    this.piece.gestures.push(g);
    if (play) this.anims.push({ index: at, t0: this.clock, dur: remaining, apply: play });
    this.renderer.changed(at);
    this.touch();
    this.changed();
  }

  /** True while a drop or a curl is under the visitor's finger. */
  get holding(): boolean {
    return this.held !== null;
  }

  /** Begin drawing a stylus or rake through the bath. */
  strokeStart(g: Omit<StrokeGesture, 'path'>, x: number, y: number): void {
    this.mark();
    const gesture = roundGesture<StrokeGesture>({ ...g, path: [x, y] });
    const path = gesture.path as number[];
    this.starts.push(this.ops.length);
    this.piece.gestures.push(gesture);
    const id = this.strokeId++;
    this.live = { gesture, path, id, lastT: this.clock };
    this.audio.strokeStart({ id, x: this.ax(x), y: this.ay(y), tines: g.tines });
    this.touch();
  }

  strokeMove(x: number, y: number, final = false): void {
    const l = this.live;
    if (!l) return;
    const n0 = l.path.length;
    const ax = l.path[n0 - 2]!;
    const ay = l.path[n0 - 1]!;
    const d = Math.hypot(x - ax, y - ay);
    const step = STROKE_STEP * l.gesture.lambda;
    if (d < (final ? 0.1 : 0.45) * step) return;
    const n = Math.ceil(d / step);
    const from = this.ops.length;
    let px = ax;
    let py = ay;
    for (let k = 1; k <= n; k++) {
      // The path is kept to the four decimals it is saved with, and the operations are made
      // from the kept points, so the paper on screen is the paper a saved piece gives back.
      const qx = round4(ax + (x - ax) * k / n);
      const qy = round4(ay + (y - ay) * k / n);
      if (qx === px && qy === py) continue;
      l.path.push(qx, qy);
      this.ops.push(...strokeStepOps(l.gesture, px, py, qx, qy));
      px = qx; py = qy;
    }
    this.renderer.changed(from);
    const dt = Math.max(1e-3, this.clock - l.lastT);
    l.lastT = this.clock;
    this.audio.strokeMove({ id: l.id, x: this.ax(x), y: this.ay(y), speed: this.al(Math.min(4, d / dt)) });
    if (d > 0.05) this.ripple(x, y, 0.12);
    this.touch();
  }

  strokeEnd(x: number, y: number): void {
    if (!this.live) return;
    this.strokeMove(x, y, true);
    this.endLive();
    this.touch();
    this.changed();
  }

  /** Close the stroke being drawn, wherever it has got to. */
  private endLive(): void {
    const l = this.live;
    if (!l) return;
    this.live = null;
    this.audio.strokeEnd({ id: l.id });
    if (l.path.length < 4) {
      // A touch that never moved is not a stroke.
      this.piece.gestures.pop();
      this.starts.pop();
    }
  }

  get stroking(): boolean {
    return this.live !== null;
  }

  // ---- printing ------------------------------------------------------------------------------

  /** Lay the sheet on the bath. */
  layPaper(): void {
    if (this.mode !== 'bath') return;
    this.settleMotion();
    this.sprite = null;
    this.setMode('laying');
  }

  private setMode(m: Mode): void {
    this.mode = m;
    this.modeT0 = this.clock;
    this.dirty = true;
    this.onMode?.(m);
  }

  /** Go back to the bath as it was before the sheet went down. */
  leavePrint(): void {
    this.renderer.deleteTexture(this.printTex);
    this.printTex = null;
    this.refine = null;
    this.ghost = 1;
    if (this.mode !== 'bath') this.setMode('bath');
  }

  private refreshPrint(): void {
    if (this.mode !== 'print' && this.mode !== 'lifting') return;
    this.renderer.deleteTexture(this.printTex);
    this.printTex = this.renderer.quickPrint(this.printLong);
    this.refine = null;
    if (this.mode === 'print') this.startRefine();
  }

  /**
   * The print first shown is made from the labels on screen, which may still be rough. Behind
   * it the print is traced exactly, a few blocks a frame, and swapped in when it is whole.
   */
  private refine: { w: number; h: number; x: number; y: number; band: number; block: number; pixels: Uint8Array } | null = null;

  private startRefine(): void {
    const { width, height } = this.renderer.printSize(this.printLong);
    this.refine = { w: width, h: height, x: 0, y: 0, band: 0, block: 96 * 96, pixels: new Uint8Array(width * height * 4) };
  }

  private refineStep(): void {
    const r = this.refine;
    if (!r || this.renderer.isLost) return;
    const { w: sw, h: sh } = this.piece.sheet;
    const t0 = performance.now();
    while (r.y < r.h && performance.now() - t0 < 9) {
      if (r.x === 0) r.band = Math.min(r.h - r.y, Math.max(8, Math.min(256, Math.floor(Math.sqrt(r.block)))));
      const bw = Math.min(r.w - r.x, 2048, Math.max(8, Math.floor(r.block / r.band)));
      const t1 = performance.now();
      const px = this.renderer.tracePrint([r.x * sw / r.w, r.y * sh / r.h, bw * sw / r.w, r.band * sh / r.h], bw, r.band, { samples: 2, grain: 1 });
      const ms = performance.now() - t1;
      for (let j = 0; j < r.band; j++) r.pixels.set(px.subarray(j * bw * 4, (j + 1) * bw * 4), ((r.y + j) * r.w + r.x) * 4);
      if (ms > 12) r.block = Math.max(256, Math.floor(r.block * 0.6));
      else if (ms < 4) r.block = Math.min(512 * 512, Math.floor(r.block * 1.6));
      r.x += bw;
      if (r.x >= r.w) { r.x = 0; r.y += r.band; }
    }
    if (r.y >= r.h) {
      this.renderer.deleteTexture(this.printTex);
      this.printTex = this.renderer.uploadPrint(r.pixels, r.w, r.h);
      this.refine = null;
    }
    this.dirty = true;
  }

  /** Called when the print is shown at a new size: the texture follows. */
  setPrintResolution(longSidePx: number): void {
    const want = Math.min(4096, Math.max(512, Math.ceil(longSidePx / 256) * 256));
    if (want === this.printLong) return;
    this.printLong = want;
    this.refreshPrint();
  }

  // ---- the frame ------------------------------------------------------------------------------

  /** Tray-space point under a canvas pixel. */
  toTray(px: number, py: number): [number, number] {
    return [(px - this.view.x) / this.view.scale, (py - this.view.y) / this.view.scale];
  }

  /** True when the point is on the bath (inside the tray). */
  inTray(x: number, y: number): boolean {
    const { w, h } = this.piece.sheet;
    return x > -TRAY_MARGIN && y > -TRAY_MARGIN && x < w + TRAY_MARGIN && y < h + TRAY_MARGIN;
  }

  private ax(x: number): number {
    return Math.min(1, Math.max(0, (x + TRAY_MARGIN) / (this.piece.sheet.w + 2 * TRAY_MARGIN)));
  }

  /** A length in sheet units as the sound wants it: as a share of the tray's longer side. */
  private al(len: number): number {
    return len / (Math.max(this.piece.sheet.w, this.piece.sheet.h) + 2 * TRAY_MARGIN);
  }

  private ay(y: number): number {
    return Math.min(1, Math.max(0, (y + TRAY_MARGIN) / (this.piece.sheet.h + 2 * TRAY_MARGIN)));
  }

  /** True while anything on the bench is moving by itself. */
  get busy(): boolean {
    return this.anims.some((a) => !a.held) || this.arrivals.length > 0 || this.walk !== null || this.after.length > 0;
  }

  /** Whether the next frame would differ from the last. */
  get needsFrame(): boolean {
    if (this.dirty || this.anims.length > 0 || this.arrivals.length > 0 || this.walk || this.after.length > 0) return true;
    if (this.mode === 'laying' || this.mode === 'lifting' || this.refine) return true;
    if (!this.renderer.settled) return true;
    if (this.sprite) return true;
    for (let i = 0; i < 8; i++) {
      if (this.ripples[i * 4 + 3]! > 0 && this.clock - this.ripples[i * 4 + 2]! < 4.2) return true;
    }
    return false;
  }

  invalidate(): void {
    this.dirty = true;
  }

  /** Advance by dt seconds and draw. */
  frame(dt: number): void {
    this.clock += dt;
    const now = this.clock;

    // Droplets due to land.
    if (this.arrivals.length) {
      let n = 0;
      while (n < this.arrivals.length && this.arrivals[n]!.time <= now) n++;
      if (n > 0) {
        for (const a of this.arrivals.splice(0, n)) {
          if (a.op.kind === 'drop') {
            this.land(a.op, a.grow, a.ripple);
            if (this.sprite && this.sprite.kind === 'whisk') { this.sprite.x += (a.op.x - this.sprite.x) * 0.25; this.sprite.y += (a.op.y - this.sprite.y) * 0.25; this.sprite.phase = (this.sprite.phase + 0.37) % 1; }
          }
        }
        this.lastTouch = now;
      }
    }
    // A stroke being walked along its path.
    if (this.walk) {
      const w = this.walk;
      const total = w.pts.length;
      const step = STROKE_STEP * w.gesture.lambda;
      const upto = 2 + 2 * Math.floor((now - w.t0) * w.speed / step);
      this.walkTo(w, Math.min(upto + 2, total));
      const hx = w.pts[Math.min(w.next, total) - 2]!;
      const hy = w.pts[Math.min(w.next, total) - 1]!;
      if (this.sprite) { this.sprite.x = hx; this.sprite.y = hy; }
      this.audio.strokeMove({ id: w.id, x: this.ax(hx), y: this.ay(hy), speed: this.al(w.speed) });
      if (w.next >= total) {
        this.audio.strokeEnd({ id: w.id });
        this.walk = null;
        this.changed();
      }
      this.lastTouch = now;
    }
    // Operations in motion.
    let stable = this.ops.length;
    if (this.anims.length) {
      let first = this.ops.length;
      const keep: Anim[] = [];
      for (const a of this.anims) {
        const u = a.held ? 0 : Math.min(1, (now - a.t0) / a.dur);
        a.apply(u);
        first = Math.min(first, a.index);
        if (a.held || u < 1) { keep.push(a); stable = Math.min(stable, a.index); }
      }
      this.anims = keep;
      this.renderer.changed(first);
      this.lastTouch = now;
    }
    if (this.after.length) {
      const due = this.after.filter((f) => f.time <= now);
      this.after = this.after.filter((f) => f.time > now);
      for (const f of due) f.fn();
    }
    if (this.sprite && now > this.spriteUntil) {
      this.sprite.alpha -= dt * 4;
      if (this.sprite.alpha <= 0) this.sprite = null;
    }

    // The sheet.
    let lay = 0;
    let dim = 0;
    let sheetDraw: { turn: number; lift: number; u: number } | null = null;
    const t = now - this.modeT0;
    if (this.mode === 'laying') {
      const u = Math.min(1, t / 1.5);
      lay = easeInOut(u);
      this.audio.paperLay(u);
      if (u >= 1 && t > 1.9) {
        this.printTex = this.renderer.quickPrint(this.printLong);
        this.setMode('lifting');
      }
    } else if (this.mode === 'lifting') {
      const u = Math.min(1, t / 1.7);
      this.audio.paperLift(u);
      this.ghost = 1 - 0.93 * Math.min(1, u * 3);
      dim = easeInOut(Math.min(1, u * 1.4));
      sheetDraw = { turn: easeInOut(Math.min(1, Math.max(0, (u - 0.18) / 0.62))), lift: Math.sin(Math.PI * Math.min(1, u)) * 0.9 + 0.1 * u, u: easeInOut(u) };
      if (u >= 1) {
        this.setMode('print');
        this.audio.reveal();
        this.startRefine();
      }
    } else if (this.mode === 'print') {
      dim = 1;
      sheetDraw = { turn: 1, lift: 0.1, u: 1 };
      this.refineStep();
    }

    // While the sheet goes down nothing else is happening: the exact pass may use the time.
    const idle = !this.busy && !this.live && !this.held && now - this.lastTouch > 0.18 && this.mode !== 'lifting' && !this.refine;
    this.renderer.prepare(stable, idle, 28);
    const sp = this.sprite;
    this.renderer.drawBench({
      time: now, view: this.view, margin: TRAY_MARGIN, ripples: this.ripples, bench: this.bench, size: this.size,
      lay, ghost: this.ghost, dim,
      tool: sp && sp.span === 0 ? [sp.x, sp.y, 0.05, sp.alpha] : [0, 0, 1, 0],
    });
    if (sheetDraw && this.printTex) {
      // The sheet rises from where it lay on the bath to where the print is shown.
      const { w, h } = this.piece.sheet;
      const s = this.view.scale;
      const from = { cx: this.view.x + 0.5 * w * s, cy: this.view.y + 0.5 * h * s, hw: 0.5 * w * s, hh: 0.5 * h * s };
      const to = this.printRect;
      const k = sheetDraw.u;
      this.renderer.drawSheet({
        texture: this.printTex,
        cx: from.cx + (to.cx - from.cx) * k, cy: from.cy + (to.cy - from.cy) * k,
        hw: from.hw + (to.hw - from.hw) * k, hh: from.hh + (to.hh - from.hh) * k,
        turn: sheetDraw.turn, lift: sheetDraw.lift, alpha: 1,
      });
    }
    this.dirty = false;
  }

  /** The comb the visitor asked for with a swipe: a pass straight across in that direction. */
  playComb(g: CombGesture, tool: ToolKind): number {
    this.mark();
    const d = this.play(g, tool);
    this.changed();
    return d;
  }
}
