// The marbler's tools, drawn over the bath on a 2D canvas: seen from straight above, as plain
// wooden things with a soft shadow. They show where the performer's hand is, and preview a comb
// pass the visitor is about to make.

import { type BenchView } from '../gl/renderer';
import { type Sprite } from './bench';

const WOOD = '#c8a676';
const WOOD_DARK = '#8d6a44';
const STEEL = '#d9d6cf';

export class Overlay {
  private readonly ctx: CanvasRenderingContext2D;
  private drawn = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(width: number, height: number): void {
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  }

  /** Draw the sprites, or clear the canvas if there are none and it is not already clear. */
  draw(view: BenchView, sprites: readonly Sprite[], hover: { x: number; y: number; r: number } | null): void {
    const g = this.ctx;
    if (!sprites.length && !hover && !this.drawn) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.drawn = sprites.length > 0 || hover !== null;
    const s = view.scale;
    if (hover) {
      g.beginPath();
      g.arc(view.x + hover.x * s, view.y + hover.y * s, Math.max(3, hover.r * s), 0, 2 * Math.PI);
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = Math.max(1, s * 0.0022);
      g.setLineDash([s * 0.008, s * 0.008]);
      g.stroke();
      g.setLineDash([]);
    }
    for (const sp of sprites) {
      g.save();
      g.globalAlpha = Math.max(0, Math.min(1, sp.alpha));
      g.translate(view.x + sp.x * s, view.y + sp.y * s);
      g.shadowColor = 'rgba(0,0,0,0.35)';
      g.shadowBlur = s * 0.02;
      g.shadowOffsetX = s * 0.01;
      g.shadowOffsetY = s * 0.016;
      switch (sp.kind) {
        case 'comb':
        case 'rake':
        case 'bouquet':
          this.bar(sp, s);
          break;
        case 'stylus':
          this.stylus(sp, s);
          break;
        case 'whisk':
        case 'brush':
          this.brush(sp, s, sp.kind === 'whisk');
          break;
        case 'dropper':
          this.brush(sp, s, false);
          break;
        case 'breath':
          break;
      }
      g.restore();
    }
  }

  /** A comb or rake: a bar across its direction of travel with its teeth showing. */
  private bar(sp: Sprite, s: number): void {
    const g = this.ctx;
    g.rotate(sp.angle);
    const half = 0.5 * sp.span * s + s * 0.03;
    const thick = s * (sp.kind === 'comb' ? 0.022 : 0.028);
    g.fillStyle = WOOD;
    g.beginPath();
    g.roundRect(-half, -thick / 2, 2 * half, thick, thick * 0.3);
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = WOOD_DARK;
    g.fillRect(-half, thick * 0.2, 2 * half, thick * 0.12);
    // Teeth: pins seen end on.
    const n = Math.max(1, Math.round(sp.span / sp.spacing));
    const r = Math.max(1, Math.min(thick * 0.16, sp.spacing * s * 0.3));
    g.fillStyle = STEEL;
    const rows = sp.kind === 'bouquet' ? 2 : 1;
    for (let row = 0; row < rows; row++) {
      const shift = row === 0 ? 0 : 0.5 * sp.spacing * s;
      const dy = rows === 2 ? (row === 0 ? -thick * 0.22 : thick * 0.22) : 0;
      for (let i = 0; i <= n; i++) {
        const x = (i - n / 2) * sp.spacing * s + shift;
        if (Math.abs(x) > half - r) continue;
        g.beginPath();
        g.arc(x, dy, r, 0, 2 * Math.PI);
        g.fill();
      }
    }
  }

  /** A stylus held at a slant: its tip is at the origin. */
  private stylus(sp: Sprite, s: number): void {
    const g = this.ctx;
    g.rotate(-0.9 + sp.phase * 2 * Math.PI);
    const len = s * 0.3;
    const w = s * 0.012;
    g.fillStyle = WOOD;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.12, -w * 0.5);
    g.lineTo(len, -w);
    g.lineTo(len, w);
    g.lineTo(len * 0.12, w * 0.5);
    g.closePath();
    g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = STEEL;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(len * 0.12, -w * 0.5);
    g.lineTo(len * 0.12, w * 0.5);
    g.closePath();
    g.fill();
  }

  /** A marbling brush: a bundle of straws bound to a stick, seen from above, shaken as it throws. */
  private brush(sp: Sprite, s: number, big: boolean): void {
    const g = this.ctx;
    const shake = Math.sin(sp.phase * 2 * Math.PI) * 0.12;
    g.rotate(-0.7 + shake);
    const len = s * (big ? 0.34 : 0.24);
    const w = s * (big ? 0.016 : 0.011);
    g.translate(big ? s * 0.03 : 0, big ? -s * 0.03 : 0);
    g.fillStyle = WOOD;
    g.beginPath();
    g.roundRect(len * 0.25, -w / 2, len * 0.75, w, w * 0.4);
    g.fill();
    g.fillStyle = '#d8c48a';
    g.beginPath();
    g.moveTo(len * 0.28, -w * 0.6);
    g.lineTo(0, -w * (big ? 2.4 : 1.2));
    g.lineTo(0, w * (big ? 2.4 : 1.2));
    g.lineTo(len * 0.28, w * 0.6);
    g.closePath();
    g.fill();
    g.shadowColor = 'transparent';
    g.strokeStyle = 'rgba(90,70,40,0.5)';
    g.lineWidth = Math.max(1, s * 0.0015);
    for (let i = -3; i <= 3; i++) {
      g.beginPath();
      g.moveTo(len * 0.28, i * w * 0.15);
      g.lineTo(0, i * w * (big ? 0.75 : 0.36));
      g.stroke();
    }
    g.fillStyle = WOOD_DARK;
    g.fillRect(len * 0.25, -w * 0.62, len * 0.05, w * 1.24);
  }
}
