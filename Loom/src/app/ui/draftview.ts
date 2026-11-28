// The draft, drawn the way weavers write it on squared paper: the threading across the top (shaft
// 1 on the bottom row), the tie-up at the top right, the treadling down the right, and the
// drawdown, the picture of the cloth, in the middle. Every square can be clicked.

import { ends, picks } from '../../core/draft';
import { type Model } from '../model';

export type Region = 'warpColor' | 'threading' | 'tieup' | 'treadling' | 'liftplan' | 'weftColor' | 'drawdown';
export interface Hit { region: Region; col: number; row: number }

const INK = '#27231f';
const PAPER = '#fbf8f1';
const GRID = 'rgba(60, 50, 40, 0.16)';
const GRID_BOLD = 'rgba(60, 50, 40, 0.42)';
const NEXT = '#b5482f';

export class DraftView {
  readonly canvas = document.createElement('canvas');
  cell = 7;
  colour = true;
  /** Picks drawn (at least the treadling, at most this many). */
  maxRows = 1200;
  /** First end shown, and the width available: only the ends that fit are drawn, so the tie-up and treadling stay in view. */
  e0 = 0;
  maxWidth = 100000;
  shownEnds = 0;
  onHover: (h: Hit | null, x: number, y: number) => void = () => {};
  /** An edit: `first` is true for the square a press began on (a second click there empties it). */
  onEdit: (h: Hit, ev: PointerEvent, first: boolean) => void = () => {};
  private dragging: { start: Hit; last: Hit } | null = null;
  private touch: { x: number; y: number; h: Hit } | null = null;
  private layout = { E: 0, P: 0, S: 0, T: 0, x0: 0, yThread: 0, yDown: 0, xRight: 0, xWeft: 0, w: 0, h: 0, lift: false };

  constructor(private model: Model) {
    this.canvas.className = 'draftcanvas';
    this.canvas.addEventListener('pointerdown', (ev) => {
      const h = this.hit(ev);
      if (!h) return;
      // A finger may be scrolling: edit on a tap, when it lifts without having moved.
      if (ev.pointerType === 'touch') { this.touch = { x: ev.clientX, y: ev.clientY, h }; return; }
      this.canvas.setPointerCapture(ev.pointerId);
      this.dragging = { start: h, last: h };
      this.onEdit(h, ev, true);
    });
    this.canvas.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'touch') this.onHover(this.hit(ev), ev.clientX, ev.clientY);
      if (this.touch && Math.hypot(ev.clientX - this.touch.x, ev.clientY - this.touch.y) > 8) this.touch = null;
      const d = this.dragging;
      if (!d) return;
      // Painting stays on the row or column it began on, even if the canvas moves under the pointer.
      const h = this.locked(ev, d.start);
      if (h && (h.col !== d.last.col || h.row !== d.last.row)) {
        d.last = h;
        this.onEdit(h, ev, false);
      }
    });
    this.canvas.addEventListener('pointerup', (ev) => {
      if (this.touch && ev.pointerType === 'touch') {
        const t = this.touch;
        this.touch = null;
        if (Math.hypot(ev.clientX - t.x, ev.clientY - t.y) <= 8) this.onEdit(t.h, ev, true);
      }
      this.dragging = null;
    });
    this.canvas.addEventListener('pointercancel', () => { this.dragging = null; this.touch = null; });
    this.canvas.addEventListener('pointerleave', () => this.onHover(null, 0, 0));
  }

  /** The square under the pointer within a drag's region, with the drag's row (threading, colours) or column (treadling) kept. */
  private locked(ev: { clientX: number; clientY: number }, start: Hit): Hit | null {
    const r = this.canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const L = this.layout, c = this.cell;
    const clampC = (v: number, n: number) => Math.max(0, Math.min(n - 1, v));
    switch (start.region) {
      case 'threading': return { region: 'threading', col: this.e0 + clampC(Math.floor((x - L.x0) / c), L.E), row: start.row };
      case 'warpColor': return { region: 'warpColor', col: this.e0 + clampC(Math.floor((x - L.x0) / c), L.E), row: 0 };
      case 'treadling': return { region: 'treadling', col: start.col, row: clampC(Math.floor((y - L.yDown) / c), L.P) };
      case 'weftColor': return { region: 'weftColor', col: 0, row: clampC(Math.floor((y - L.yDown) / c), L.P) };
      default: return null;
    }
  }

  private compute() {
    const d = this.model.draft;
    const c = this.cell;
    const lift = !!d.liftplan;
    const T = lift ? d.shafts : d.treadles;
    const pad = Math.max(16, c * 2.4);
    const fit = Math.floor((this.maxWidth - pad - c * (T + 2.5) - pad * 0.6) / c);
    const E = Math.max(1, Math.min(ends(d), Math.max(8, fit)));
    this.e0 = Math.max(0, Math.min(this.e0, ends(d) - E));
    this.shownEnds = E;
    const P = Math.min(picks(d), this.maxRows), S = d.shafts;
    const x0 = pad;
    const yThread = pad + c * 1.5;
    const yDown = yThread + S * c + c;
    const xRight = x0 + E * c + c;
    const xWeft = xRight + T * c + c * 0.5;
    const w = xWeft + c + pad * 0.6;
    const h = yDown + P * c + pad * 0.6;
    this.layout = { E, P, S, T, x0, yThread, yDown, xRight, xWeft, w, h, lift };
  }

  hit(ev: { clientX: number; clientY: number }): Hit | null {
    const r = this.canvas.getBoundingClientRect();
    const x = ev.clientX - r.left, y = ev.clientY - r.top;
    const L = this.layout, c = this.cell;
    const col = Math.floor((x - L.x0) / c);
    const tcol = Math.floor((x - L.xRight) / c);
    const rowT = Math.floor((y - L.yThread) / c);
    const rowD = Math.floor((y - L.yDown) / c);
    const warpRow = y >= L.yThread - c * 1.5 && y < L.yThread - c * 0.5;
    const e = col + this.e0;
    if (warpRow && col >= 0 && col < L.E) return { region: 'warpColor', col: e, row: 0 };
    if (rowT >= 0 && rowT < L.S) {
      const shaft = L.S - 1 - rowT;
      if (col >= 0 && col < L.E) return { region: 'threading', col: e, row: shaft };
      if (!L.lift && tcol >= 0 && tcol < L.T) return { region: 'tieup', col: tcol, row: shaft };
    }
    if (rowD >= 0 && rowD < L.P) {
      if (col >= 0 && col < L.E) return { region: 'drawdown', col: e, row: rowD };
      if (tcol >= 0 && tcol < L.T) return { region: L.lift ? 'liftplan' : 'treadling', col: tcol, row: rowD };
      if (x >= L.xWeft && x < L.xWeft + c) return { region: 'weftColor', col: 0, row: rowD };
    }
    return null;
  }

  draw() {
    this.compute();
    const L = this.layout, c = this.cell, d = this.model.draft;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = Math.ceil(L.w * dpr);
    this.canvas.height = Math.ceil(L.h * dpr);
    this.canvas.style.width = `${Math.ceil(L.w)}px`;
    this.canvas.style.height = `${Math.ceil(L.h)}px`;
    const g = this.canvas.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = PAPER;
    g.fillRect(0, 0, L.w, L.h);
    const a = this.model.analysis;
    const yarnCol = (i: number) => d.yarns[i]?.color ?? '#ccc';

    // Warp colours.
    const E0 = this.e0, EA = ends(d);
    for (let e = 0; e < L.E; e++) { g.fillStyle = yarnCol(d.warp[E0 + e]!); g.fillRect(L.x0 + e * c, L.yThread - c * 1.5, c, c); }
    // Weft colours.
    for (let p = 0; p < L.P; p++) { g.fillStyle = yarnCol(d.weft[p]!); g.fillRect(L.xWeft, L.yDown + p * c, c, c); }

    // Threading.
    g.fillStyle = INK;
    for (let e = 0; e < L.E; e++) {
      const s = d.threading[E0 + e]!;
      if (s >= 0) g.fillRect(L.x0 + e * c + 0.5, L.yThread + (L.S - 1 - s) * c + 0.5, c - 1, c - 1);
    }
    // Tie-up or liftplan, and treadling.
    if (!L.lift) {
      d.tieup.forEach((sh, t) => sh.forEach((s) => g.fillRect(L.xRight + t * c + 0.5, L.yThread + (L.S - 1 - s) * c + 0.5, c - 1, c - 1)));
      for (let p = 0; p < L.P; p++) for (const t of d.treadling[p]!) g.fillRect(L.xRight + t * c + 0.5, L.yDown + p * c + 0.5, c - 1, c - 1);
    } else {
      for (let p = 0; p < L.P; p++) for (const s of d.liftplan![p]!) g.fillRect(L.xRight + s * c + 0.5, L.yDown + p * c + 0.5, c - 1, c - 1);
    }
    // Drawdown.
    for (let p = 0; p < L.P; p++) {
      const row = p * EA;
      for (let e = 0; e < L.E; e++) {
        const ee = E0 + e;
        if (d.threading[ee]! < 0) continue;
        const up = a.dd[row + ee]!;
        g.fillStyle = this.colour ? yarnCol(up ? d.warp[ee]! : d.weft[p]!) : up ? INK : PAPER;
        g.fillRect(L.x0 + e * c, L.yDown + p * c, c, c);
      }
    }

    // Grids, bold every fourth line.
    const grid = (x: number, y: number, cols: number, rows: number) => {
      for (let i = 0; i <= cols; i++) {
        g.strokeStyle = i % 4 === 0 ? GRID_BOLD : GRID;
        g.beginPath(); g.moveTo(x + i * c + 0.5, y); g.lineTo(x + i * c + 0.5, y + rows * c); g.stroke();
      }
      for (let j = 0; j <= rows; j++) {
        g.strokeStyle = j % 4 === 0 ? GRID_BOLD : GRID;
        g.beginPath(); g.moveTo(x, y + j * c + 0.5); g.lineTo(x + cols * c, y + j * c + 0.5); g.stroke();
      }
    };
    g.lineWidth = 1;
    if (c >= 4) {
      grid(L.x0, L.yThread, L.E, L.S);
      grid(L.xRight, L.yThread, L.T, L.lift ? 0 : L.S);
      grid(L.xRight, L.yDown, L.T, L.P);
      if (!this.colour) grid(L.x0, L.yDown, L.E, L.P);
      else { g.strokeStyle = GRID_BOLD; g.strokeRect(L.x0 + 0.5, L.yDown + 0.5, L.E * c, L.P * c); }
    }

    // The next pick to weave, and the picks already woven this repeat.
    const next = this.model.next;
    if (next < L.P) {
      g.fillStyle = NEXT;
      const y = L.yDown + next * c + c / 2;
      g.beginPath(); g.moveTo(L.x0 - 3, y); g.lineTo(L.x0 - 3 - c, y - c * 0.6); g.lineTo(L.x0 - 3 - c, y + c * 0.6); g.closePath(); g.fill();
      g.strokeStyle = NEXT; g.lineWidth = 1.5;
      g.strokeRect(L.xRight - 0.5, L.yDown + next * c - 0.5, L.T * c + 1, c + 1);
      g.lineWidth = 1;
    }

    // Labels.
    g.fillStyle = 'rgba(40, 34, 28, 0.7)';
    g.font = `${Math.max(9, Math.min(12, c + 3))}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    for (let s = 0; s < L.S; s++) g.fillText(String(s + 1), L.x0 - 4, L.yThread + (L.S - 1 - s) * c + c / 2);
    g.textAlign = 'center';
    if (!L.lift) for (let t = 0; t < L.T; t++) if (c >= 6 || t % 2 === 0) g.fillText(String(t + 1), L.xRight + t * c + c / 2, L.yThread - c * 0.9);
  }

  /** Scroll position helpers for the tour: the pixel centre of a pick row. */
  rowCentre(p: number): number {
    return this.layout.yDown + p * this.cell + this.cell / 2;
  }
}
