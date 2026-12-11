import { PLANETS } from '../contracts.ts';
import type { Layer } from './mechanism.ts';

export type Art = Map<string, HTMLImageElement>;
const artNames = [...PLANETS, 'Sun', 'Zephyr', 'Pegasus', 'Armillary', 'Telescope'].map((s) =>
  s.toLowerCase(),
);
export async function loadPrints(signal: AbortSignal): Promise<Art> {
  const art: Art = new Map();
  await Promise.all(
    [...artNames, 'walnut'].map(async (name) => {
      if (signal.aborted) return;
      const img = new Image();
      img.decoding = 'async';
      img.src =
        name === 'walnut'
          ? new URL('./walnut.webp', import.meta.url).href
          : './art/' + name + '.webp';
      await img.decode();
      if (!signal.aborted) art.set(name, img);
    }),
  );
  return art;
}
export function surface(w: number, h: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  return { canvas, ctx };
}
function random(seed: number) {
  let x = seed >>> 0;
  return () => {
    x = (Math.imul(1664525, x) + 1013904223) >>> 0;
    return x / 4294967296;
  };
}
const noiseTiles = new Map<number, HTMLCanvasElement>();
function fibres(seed: number) {
  const old = noiseTiles.get(seed % 4);
  if (old) return old;
  const { canvas, ctx } = surface(128, 128),
    image = ctx.createImageData(128, 128),
    rng = random((seed % 4) + 77);
  for (let i = 0; i < image.data.length; i += 4) {
    const v = rng() < 0.5 ? 55 : 246;
    image.data[i] = v;
    image.data[i + 1] = v;
    image.data[i + 2] = v;
    image.data[i + 3] = Math.round(rng() * 40);
  }
  ctx.putImageData(image, 0, 0);
  noiseTiles.set(seed % 4, canvas);
  return canvas;
}
export function paper(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  base = '#f3e4bd',
  seed = 1,
) {
  const rng = random(seed);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);
  const wash = ctx.createRadialGradient(
    w * 0.44,
    h * 0.32,
    0,
    w * 0.52,
    h * 0.5,
    Math.max(w, h) * 0.72,
  );
  wash.addColorStop(0, 'rgba(255,250,219,.35)');
  wash.addColorStop(0.73, 'rgba(209,175,119,.09)');
  wash.addColorStop(1, 'rgba(121,82,37,.32)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = ctx.createPattern(fibres(seed), 'repeat')!;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 100; i++) {
    const x = rng() * w,
      y = rng() * h;
    ctx.fillStyle = 'rgba(113,73,37,' + (0.03 + rng() * 0.09) + ')';
    ctx.beginPath();
    ctx.ellipse(x, y, 0.6 + rng() * 2, 0.3 + rng(), rng() * 3, 0, 2 * Math.PI);
    ctx.fill();
  }
}
export function rule(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color = '#8d774c',
  width = 1,
) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.strokeRect(x, y, w, h);
}
export function letter(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  ink: string,
  align: CanvasTextAlign = 'center',
) {
  ctx.font = font;
  ctx.fillStyle = ink;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y);
}
export function figure(
  ctx: CanvasRenderingContext2D,
  art: Art,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const image = art.get(name);
  if (!image) return;
  const scale = Math.min(w / image.naturalWidth, h / image.naturalHeight);
  ctx.drawImage(
    image,
    x + (w - image.naturalWidth * scale) / 2,
    y + (h - image.naturalHeight * scale) / 2,
    image.naturalWidth * scale,
    image.naturalHeight * scale,
  );
}
function circle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  ink: string,
  w = 1,
) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 2 * Math.PI);
  ctx.strokeStyle = ink;
  ctx.lineWidth = w;
  ctx.stroke();
}
export function arcLetters(
  ctx: CanvasRenderingContext2D,
  text: string,
  c: number,
  r: number,
  angle: number,
  font: string,
  colour: string,
  tracking = 1,
) {
  ctx.font = font;
  ctx.fillStyle = colour;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const widths = [...text].map((s) => ctx.measureText(s).width + tracking);
  let a = angle - widths.reduce((s, n) => s + n, 0) / r / 2;
  [...text].forEach((s, i) => {
    const half = widths[i] / r / 2;
    a += half;
    ctx.save();
    ctx.translate(c + r * Math.sin(a), c - r * Math.cos(a));
    ctx.rotate(a);
    ctx.fillText(s, 0, 0);
    ctx.restore();
    a += half;
  });
}

export function discPrint(layer: Layer) {
  const size = 768,
    c = size / 2,
    r = c - 1,
    { canvas, ctx } = surface(size, size);
  const stock = [
    '#e4d6b8',
    '#f0d7a1',
    '#bdd1c0',
    '#e9c1a2',
    '#deb995',
    '#dbc799',
    '#b6cfbd',
    '#b6c7c2',
  ][layer.index];
  paper(ctx, size, size, stock, layer.index + 12);
  const scale = r / layer.rim;
  const border = r - 0.027 * scale;
  for (const [rad, col, lw] of [
    [border, '#736345', 2],
    [border - 5, '#f6e8c2', 2],
    [r - 0.27 * scale, layer.ink, 2],
    [r - 0.31 * scale, '#806d4c', 1],
    [r * 0.51, '#9e8c68', 1],
  ] as const) {
    if (rad > 0) circle(ctx, c, c, rad, col, lw);
  }
  ctx.save();
  ctx.translate(c, c);
  ctx.strokeStyle = '#63513a';
  for (let i = 0; i < 180; i++) {
    const a = (i * Math.PI) / 90;
    const long = i % 5 === 0 ? 7 : 2.6;
    ctx.lineWidth = i % 5 === 0 ? 1.35 : 0.8;
    ctx.beginPath();
    ctx.moveTo((r - 8) * Math.cos(a), (r - 8) * Math.sin(a));
    ctx.lineTo((r - 8 - long) * Math.cos(a), (r - 8 - long) * Math.sin(a));
    ctx.stroke();
  }
  for (let i = 0; i < 24; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 12);
    ctx.strokeStyle = i % 3 === 0 ? '#937d52aa' : '#8f805568';
    ctx.lineWidth = i % 3 === 0 ? 1.7 : 0.9;
    ctx.setLineDash(i % 3 === 0 ? [] : [3, 6]);
    ctx.beginPath();
    ctx.moveTo(0.13 * scale, 0);
    ctx.lineTo(r - 0.34 * scale, 0);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
  const fontSize = Math.max(15, Math.min(37, 0.13 * scale));
  for (let i = 0; i < 3; i++) {
    arcLetters(
      ctx,
      layer.ordinal + '   ·   ' + layer.body.toUpperCase(),
      c,
      r - 0.14 * scale,
      ((i * 120 - 39) * Math.PI) / 180,
      `500 ${fontSize}px Cinzel, Georgia`,
      '#443d2c',
      1.35,
    );
  }
  circle(ctx, c, c, 0.23 * scale, '#74603f', 2);
  return canvas;
}
export function basePrint() {
  const s = 1024,
    c = s / 2,
    r = c - 1,
    { canvas, ctx } = surface(s, s);
  paper(ctx, s, s, '#e9cb8c', 4);
  ctx.beginPath();
  ctx.arc(c, c, r - 6, 0, Math.PI * 2);
  ctx.fillStyle = '#183d4b';
  ctx.fill();
  for (const rr of [r - 9, r - 17, r - 53, r - 66])
    circle(ctx, c, c, rr, '#e2bd76', rr === r - 17 ? 2 : 1.6);
  const signs = [
    'ARIES',
    'TAURUS',
    'GEMINI',
    'CANCER',
    'LEO',
    'VIRGO',
    'LIBRA',
    'SCORPIO',
    'SAGITTARIUS',
    'CAPRICORN',
    'AQUARIUS',
    'PISCES',
  ];
  signs.forEach((s, i) =>
    arcLetters(
      ctx,
      s,
      c,
      r - 37,
      Math.PI / 2 - ((15 + i * 30) * Math.PI) / 180,
      '18px Cinzel,Georgia',
      '#f4dc9d',
      1.7,
    ),
  );
  for (let d = 0; d < 360; d++) {
    const a = (-d * Math.PI) / 180;
    const rr = d % 30 === 0 ? r - 49 : d % 5 === 0 ? r - 21 : r - 16;
    ctx.beginPath();
    ctx.moveTo(c + (r - 11) * Math.cos(a), c + (r - 11) * Math.sin(a));
    ctx.lineTo(c + rr * Math.cos(a), c + rr * Math.sin(a));
    ctx.strokeStyle = '#dfc48e';
    ctx.lineWidth = d % 5 === 0 ? 1.5 : 0.9;
    ctx.stroke();
  }
  return canvas;
}
export function frontPage(art: Art) {
  const w = 1024,
    h = 1104,
    { canvas, ctx } = surface(w, h);
  paper(ctx, w, h, '#ebddba', 11);
  for (const m of [22, 26, 33])
    rule(ctx, m, m, w - m * 2, h - m * 2, '#85714b', m === 26 ? 2.5 : 1.1);
  figure(ctx, art, 'zephyr', 40, 82, 178, 178);
  figure(ctx, art, 'pegasus', 806, 83, 179, 179);
  figure(ctx, art, 'telescope', 38, 844, 171, 178);
  figure(ctx, art, 'armillary', 798, 851, 180, 175);
  letter(ctx, 'TABULA PRIMA', 56, 55, '16px Cinzel,Georgia', '#5d543f', 'left');
  letter(ctx, 'Systema Solare', 512, 80, '58px "IM Fell English",Georgia', '#3a382d');
  letter(
    ctx,
    'A volvelle of the eight planets',
    512,
    128,
    'italic 27px "EB Garamond",Georgia',
    '#756449',
  );
  letter(
    ctx,
    'The several orbits upon a common pin.',
    512,
    1037,
    'italic 25px "EB Garamond",Georgia',
    '#69583c',
  );
  return canvas;
}
export function leatherPrint() {
  const { canvas, ctx } = surface(512, 512);
  ctx.fillStyle = '#294448';
  ctx.fillRect(0, 0, 512, 512);
  const rng = random(311);
  for (let i = 0; i < 12000; i++) {
    const x = rng() * 512,
      y = rng() * 512,
      sz = 0.4 + rng() * 3.1;
    ctx.strokeStyle = rng() < 0.55 ? '#07262465' : '#83908755';
    ctx.lineWidth = 0.5 + rng() * 0.6;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + sz * 0.3, y + sz * 0.8, x + sz, y + sz * 0.3);
    ctx.stroke();
  }
  for (const m of [8, 15, 19, 28])
    rule(ctx, m, m, 512 - 2 * m, 512 - 2 * m, '#b7a063', m === 15 ? 2 : 1);
  for (const xx of [39, 473])
    for (const yy of [39, 473]) {
      circle(ctx, xx, yy, 9, '#ba9d5b', 1);
      circle(ctx, xx, yy, 5, '#ba9d5b', 1);
    }
  return canvas;
}
export function foreEdge() {
  const { canvas, ctx } = surface(256, 128),
    rng = random(80);
  ctx.fillStyle = '#bfaa80';
  ctx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 128; i++) {
    const y = i + rng(),
      b = 43 + Math.round(rng() * 80);
    ctx.strokeStyle = 'rgba(' + b + ',' + (b - 9) + ',' + (b - 24) + ',' + rng() * 0.42 + ')';
    ctx.lineWidth = 0.4 + rng();
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(70, y + rng() * 1.2, 169, y - rng() * 1.8, 256, y);
    ctx.stroke();
  }
  return canvas;
}
