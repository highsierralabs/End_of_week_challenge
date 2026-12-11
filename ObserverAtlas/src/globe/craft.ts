import { field } from '../register-map/geometry.ts';
import { figures } from '../register/figures.ts';
import { frame, vector } from './geometry.ts';
import type { Frame, Vec } from './geometry.ts';

type Ctx = CanvasRenderingContext2D;
const tau = 2 * Math.PI;
export interface Engraving {
  symbol: string;
  centre: Vec;
  east: Vec;
  north: Vec;
  width: number;
  gilt: HTMLCanvasElement;
  colour: HTMLImageElement;
}
export async function loadEngravings(signal: AbortSignal, accept: (v: Engraving) => void) {
  await Promise.allSettled(
    figures.map(async ([symbol]) => {
      const source = new Image();
      source.src = './figures/' + symbol + '.webp';
      await source.decode();
      if (signal.aborted) return;
      const tile = document.createElement('canvas');
      tile.width = tile.height = 220;
      const ctx = tile.getContext('2d')!;
      ctx.drawImage(source, 0, 0, 220, 220);
      const ink = ctx.getImageData(0, 0, 220, 220),
        p = ink.data;
      for (let i = 0; i < p.length; i += 4) {
        const value = 0.23 * p[i] + 0.62 * p[i + 1] + 0.15 * p[i + 2];
        const wash = Math.min(1, Math.max(0, (245 - value) / 210));
        const red = Math.max(0, (p[i] - p[i + 1]) / 155);
        p[i] = 221 + 26 * red;
        p[i + 1] = 192 - 46 * red;
        p[i + 2] = 142 - 40 * red;
        p[i + 3] = Math.round(255 * Math.pow(wash, 0.77));
      }
      ctx.putImageData(ink, 0, 0);
      const f = field(symbol)!,
        basis = frame(f.centre, 'outside');
      const width = Math.min(0.78, Math.max(0.38, f.radius * 1.44));
      if (!signal.aborted)
        accept({
          symbol,
          centre: vector(f.centre),
          east: basis.east,
          north: basis.north,
          width,
          gilt: tile,
          colour: source,
        });
    }),
  );
}
export function drawEngravings(
  c: Ctx,
  all: readonly Engraving[],
  f: Frame,
  cx: number,
  cy: number,
  r: number,
  symbol: string,
) {
  for (const art of all) {
    const p = f.project(art.centre);
    if (p.z <= 0.035) continue;
    const e = f.project(art.east),
      n = f.project(art.north),
      scale = r * art.width;
    // A small engraved vignette has a local east/north tangent plane. Its foreshortening follows that plane.
    const outside = f.hand === 1;
    c.save();
    c.globalAlpha =
      Math.min(1, (p.z - 0.035) * 4) *
      (outside ? (art.symbol === symbol ? 0.85 : 0.68) : art.symbol === symbol ? 0.5 : 0.3);
    if (outside) c.globalCompositeOperation = 'multiply';
    c.transform(e.x * scale, e.y * scale, -n.x * scale, -n.y * scale, cx + r * p.x, cy + r * p.y);
    c.drawImage(outside ? art.colour : art.gilt, -0.5, -0.5, 1, 1);
    c.restore();
  }
}
function gradient(c: Ctx, x0: number, x1: number, colors: readonly (readonly [number, string])[]) {
  const g = c.createLinearGradient(x0, 0, x1, 0);
  for (const [s, color] of colors) g.addColorStop(s, color);
  return g;
}
const brass = [
  [0, '#5b492b'],
  [0.12, '#8e703c'],
  [0.26, '#e2c780'],
  [0.37, '#fcdfa2'],
  [0.49, '#b49a60'],
  [0.7, '#806037'],
  [0.89, '#b49356'],
  [1, '#59482e'],
] as const;
const wood = [
  [0, '#30291f'],
  [0.13, '#56412b'],
  [0.32, '#967750'],
  [0.5, '#6a5035'],
  [0.8, '#3d3427'],
  [0.94, '#5d4930'],
  [1, '#332a20'],
] as const;
function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, ink: string, w: number) {
  c.strokeStyle = ink;
  c.lineWidth = w;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
}
export function board(c: Ctx, w: number, h: number) {
  const paper = c.createRadialGradient(
    w * 0.42,
    h * 0.26,
    0,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  paper.addColorStop(0, '#f7ecd3');
  paper.addColorStop(0.67, '#e9dabb');
  paper.addColorStop(1, '#c9b48d');
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  // Engraver's ruled corners sit clear of the mounted sphere.
  const m = Math.min(w, h) * 0.028,
    length = Math.min(w * 0.11, 42);
  c.strokeStyle = '#a18b63';
  c.lineWidth = 0.7;
  c.strokeRect(m, m, w - 2 * m, h - 2 * m);
  for (const [x, y, sx, sy] of [
    [m, m, 1, 1],
    [w - m, m, -1, 1],
    [m, h - m, 1, -1],
    [w - m, h - m, -1, -1],
  ]) {
    c.save();
    c.translate(x, y);
    c.scale(sx, sy);
    c.strokeStyle = '#8a7046';
    c.lineWidth = 0.8;
    c.beginPath();
    c.moveTo(0, length);
    c.lineTo(0, 0);
    c.lineTo(length, 0);
    c.moveTo(4, length * 0.75);
    c.lineTo(4, 4);
    c.lineTo(length * 0.75, 4);
    c.moveTo(7, 17);
    c.bezierCurveTo(17, 15, 18, 9, 21, 7);
    c.bezierCurveTo(15, 7, 9, 10, 7, 17);
    c.moveTo(7, 7);
    c.lineTo(24, 24);
    c.stroke();
    c.beginPath();
    c.arc(24, 24, 1.8, 0, tau);
    c.fillStyle = '#92754a';
    c.fill();
    c.restore();
  }
}
function turned(c: Ctx, ys: readonly (readonly [number, number])[], g: CanvasGradient) {
  c.beginPath();
  for (const [i, [y, r]] of ys.entries()) {
    if (!i) c.moveTo(-r, y);
    else c.lineTo(-r, y);
  }
  for (const [y, r] of [...ys].reverse()) c.lineTo(r, y);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.strokeStyle = '#5a4832';
  c.lineWidth = 0.005;
  c.stroke();
  for (const [i, [y, r]] of ys.entries())
    if (i % 2 === 0) {
      line(c, -r, y, r, y, '#d5b780aa', 0.006);
    }
}
export function cradle(c: Ctx, cx: number, cy: number, r: number) {
  c.save();
  c.translate(cx, cy);
  c.scale(r, r);
  // Elliptical foot, turned walnut baluster and two gilt cheeks support the graduated circle.
  const shadow = c.createRadialGradient(0, 0, 0.03, 0, 0, 0.68);
  shadow.addColorStop(0, '#53422b7a');
  shadow.addColorStop(1, '#53422b00');
  c.save();
  c.translate(0.08, 1.305);
  c.scale(1, 0.1);
  c.fillStyle = shadow;
  c.fillRect(-0.7, -0.7, 1.4, 1.4);
  c.restore();
  const br = gradient(c, -0.26, 0.26, brass),
    walnut = gradient(c, -0.21, 0.21, wood);
  for (const sign of [-1, 1]) {
    c.save();
    c.scale(sign, 1);
    c.beginPath();
    c.moveTo(0.89, 0.465);
    c.bezierCurveTo(0.93, 0.66, 0.85, 0.75, 0.74, 0.79);
    c.bezierCurveTo(0.56, 0.86, 0.44, 1.009, 0.425, 1.178);
    c.lineTo(0.405, 1.254);
    c.lineTo(0.456, 1.268);
    c.bezierCurveTo(0.488, 1.018, 0.57, 0.937, 0.767, 0.835);
    c.bezierCurveTo(0.928, 0.76, 0.985, 0.64, 0.953, 0.46);
    c.closePath();
    const cheek = gradient(c, 0.4, 0.97, brass);
    c.fillStyle = cheek;
    c.fill();
    c.strokeStyle = '#715b36';
    c.lineWidth = 0.009;
    c.stroke();
    c.beginPath();
    c.moveTo(0.449, 1.194);
    c.bezierCurveTo(0.51, 0.938, 0.64, 0.88, 0.757, 0.812);
    c.strokeStyle = '#e2c792';
    c.lineWidth = 0.009;
    c.stroke();
    c.fillStyle = walnut;
    c.beginPath();
    c.ellipse(0.427, 1.262, 0.07, 0.022, 0, 0, tau);
    c.fill();
    c.strokeStyle = '#92724a';
    c.lineWidth = 0.009;
    c.stroke();
    c.restore();
  }
  turned(
    c,
    [
      [0.93, 0.035],
      [0.985, 0.05],
      [1.025, 0.053],
      [1.044, 0.079],
      [1.06, 0.078],
      [1.073, 0.058],
      [1.095, 0.052],
      [1.11, 0.062],
    ],
    br,
  );
  turned(
    c,
    [
      [1.095, 0.055],
      [1.113, 0.095],
      [1.13, 0.103],
      [1.16, 0.079],
      [1.174, 0.06],
      [1.19, 0.074],
      [1.2, 0.11],
      [1.215, 0.114],
    ],
    walnut,
  );
  turned(
    c,
    [
      [1.213, 0.108],
      [1.231, 0.143],
      [1.25, 0.219],
      [1.265, 0.248],
      [1.28, 0.266],
      [1.296, 0.26],
    ],
    br,
  );
  c.fillStyle = walnut;
  c.beginPath();
  c.ellipse(0, 1.296, 0.271, 0.026, 0, 0, tau);
  c.fill();
  c.stroke();
  c.fillStyle = br;
  c.beginPath();
  c.ellipse(0, 1.299, 0.263, 0.01, 0, 0, tau);
  c.fill();
  for (const s of [-1, 1]) {
    c.save();
    c.scale(s, 1);
    c.beginPath();
    c.moveTo(0.028, 1.065);
    c.bezierCurveTo(0.12, 1.035, 0.245, 1.025, 0.31, 0.936);
    c.lineTo(0.275, 0.921);
    c.bezierCurveTo(0.203, 0.994, 0.129, 1.001, 0.024, 1.018);
    c.closePath();
    c.fillStyle = br;
    c.fill();
    c.strokeStyle = '#725a34';
    c.lineWidth = 0.009;
    c.stroke();
    c.restore();
  }
  c.restore();
}
export function horizonRing(c: Ctx, cx: number, cy: number, r: number, front: boolean) {
  const width = 1.13 * r,
    height = 0.175 * r,
    y = cy + 0.38 * r,
    a = front ? 0 : Math.PI,
    b = front ? Math.PI : tau;
  const shades = gradient(c, cx - width, cx + width, brass);
  for (const [amount, stroke] of [
    [0.04, '#675139'],
    [0.03, shades],
    [0.006, '#ddc592'],
  ] as const) {
    c.beginPath();
    c.ellipse(cx, y, width, height, 0, a, b);
    c.strokeStyle = stroke;
    c.lineWidth = r * amount;
    c.stroke();
  }
  c.strokeStyle = '#78613e';
  c.lineWidth = Math.max(0.55, r * 0.0032);
  c.beginPath();
  for (let k = front ? 0 : 180; k <= (front ? 180 : 360); k += 2) {
    const t = (k * Math.PI) / 180,
      X = cx + width * Math.cos(t),
      Y = y + height * Math.sin(t);
    c.moveTo(X, Y - 0.012 * r);
    c.lineTo(X, Y + (k % 10 === 0 ? 0.011 : 0.001) * r);
  }
  c.stroke();
}
export function stud(c: Ctx, x: number, y: number, r: number) {
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.38, 0.1, x, y, r);
  g.addColorStop(0, '#fff0bf');
  g.addColorStop(0.35, '#e3c680');
  g.addColorStop(0.73, '#af8b4e');
  g.addColorStop(1, '#665134');
  c.fillStyle = g;
  c.strokeStyle = '#645132';
  c.lineWidth = 0.7;
  c.beginPath();
  c.arc(x, y, r, 0, tau);
  c.fill();
  c.stroke();
  line(
    c,
    x - r * 0.45,
    y + r * 0.24,
    x + r * 0.4,
    y - r * 0.23,
    '#75613dcc',
    Math.max(0.6, r * 0.14),
  );
}
