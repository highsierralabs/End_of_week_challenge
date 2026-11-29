// "Make it real": the print as files for a pen plotter, a cutter or a 3D printer. The pattern is
// traced exactly as one ink label per pixel (on the GPU, like everything else), then a worker
// cleans it, finds its outlines and writes the file.

import { type MaskShape } from '../core/fab/labels';
import { toHex } from '../core/inks';
import { BARE, OUTSIDE, type Palette } from '../core/types';
import { type Bench } from './bench';
import { download, h } from './dom';
import { type MakeKind, type MakeReply, type MakeRequest } from './fab.worker';
import { type PanelHost } from './panels';

const KINDS: readonly { id: MakeKind; title: string; note: string; solid: boolean }[] = [
  { id: 'outline', title: 'Pen plotter: outlines', note: 'An SVG of every boundary, each drawn once, ordered to save the pen travel.', solid: false },
  { id: 'hatch', title: 'Pen plotter: hatched colours', note: 'An SVG with a layer of hatching for each ink: one pen per layer.', solid: false },
  { id: 'layers', title: 'Cutter or laser: layers', note: 'An SVG with a layer of closed shapes for each colour, for vinyl, paper or veneer inlay.', solid: false },
  { id: 'inlay', title: '3D print: inlay tile', note: 'A zip of STL solids, one for each colour, flush on a base: for a printer that changes filament.', solid: true },
  { id: 'relief', title: '3D print: stepped tile', note: 'A zip with one STL, each colour at its own height, and the heights to change filament at: for a single nozzle.', solid: true },
];

const SHEETS = [
  { id: 'a5', title: 'A5, 210 mm', long: 210 },
  { id: 'a4', title: 'A4, 297 mm', long: 297 },
  { id: 'a3', title: 'A3, 420 mm', long: 420 },
  { id: 'letter', title: 'Fits US Letter, 279 mm', long: 279 },
] as const;

const SHAPES = [
  { id: 'coaster', title: 'Round coaster', size: 100 },
  { id: 'tile', title: 'Square tile', size: 100 },
  { id: 'bookmark', title: 'Bookmark', size: 160 },
  { id: 'sheet', title: 'The whole sheet', size: 150 },
] as const;

const DETAIL = [
  // plot and solid: twice the width in mm of the thinnest line kept (a band survives the
  // cleaning from two pixels wide, and there are four pixels to this measure).
  { id: 'fine', title: 'Fine', plot: 0.5, solid: 0.8 },
  { id: 'medium', title: 'Medium', plot: 0.9, solid: 1.2 },
  { id: 'bold', title: 'Bold', plot: 1.5, solid: 2 },
] as const;

const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

interface Plan {
  /** Part of the print to use, in sheet units. */
  rect: [number, number, number, number];
  width: number;
  height: number;
  widthMm: number;
  heightMm: number;
  shape: MaskShape;
}

function planFor(sheet: { w: number; h: number }, solid: boolean, sheetId: string, shapeId: string, sizeMm: number, feature: number): Plan {
  let rect: [number, number, number, number] = [0, 0, sheet.w, sheet.h];
  let longMm: number = SHEETS.find((s) => s.id === sheetId)?.long ?? 297;
  let shape: MaskShape = { kind: 'rect' };
  if (solid) {
    longMm = sizeMm;
    if (shapeId === 'coaster' || shapeId === 'tile') {
      rect = [(sheet.w - 1) / 2, (sheet.h - 1) / 2, 1, 1];
    } else if (shapeId === 'bookmark') {
      const bw = sheet.h * 45 / 160;
      rect = [(sheet.w - bw) / 2, 0, bw, sheet.h];
    }
  }
  const scale = longMm / Math.max(rect[2], rect[3]);
  const widthMm = rect[2] * scale;
  const heightMm = rect[3] * scale;
  // Four pixels to the smallest feature, within what a worker can trace in reasonable time.
  const pxPerMm = Math.min(4 / feature, 2048 / longMm);
  const width = Math.max(16, Math.round(widthMm * pxPerMm));
  const height = Math.max(16, Math.round(heightMm * pxPerMm));
  if (solid) {
    if (shapeId === 'coaster') shape = { kind: 'ellipse' };
    else if (shapeId === 'tile') shape = { kind: 'roundRect', radius: 6 * pxPerMm };
    else if (shapeId === 'bookmark') shape = { kind: 'roundRect', radius: 4 * pxPerMm, hole: { cx: width / 2, cy: 9 * pxPerMm, r: 2.5 * pxPerMm } };
  }
  return { rect, width, height, widthMm, heightMm, shape };
}

/** Trace the print exactly as labels, a block at a time so no single draw holds the GPU long. */
async function traceLabels(bench: Bench, plan: Plan, alive: () => boolean, onProgress: (f: number) => void): Promise<Uint8Array | null> {
  const r = bench.renderer;
  const revision = bench.revision;
  const out = new Uint8Array(plan.width * plan.height);
  const sx = plan.rect[2] / plan.width;
  const sy = plan.rect[3] / plan.height;
  let block = Math.max(1024, Math.min(512 * 512, Math.floor(2.5e8 / r.costOf(1, 1))));
  let y = 0;
  while (y < plan.height) {
    const bh = Math.min(plan.height - y, Math.max(8, Math.min(512, Math.floor(Math.sqrt(block)))));
    let x = 0;
    while (x < plan.width) {
      if (!alive()) return null;
      if (r.isLost) throw new Error('The graphics card stopped answering.');
      if (bench.revision !== revision) throw new Error('The paper changed while it was being traced. Prepare the file again.');
      const bw = Math.min(plan.width - x, 2048, Math.max(8, Math.floor(block / bh)));
      const t0 = performance.now();
      const px = r.traceLabels([plan.rect[0] + x * sx, plan.rect[1] + y * sy, bw * sx, bh * sy], bw, bh, true);
      const ms = performance.now() - t0;
      for (let j = 0; j < bh; j++) out.set(px.subarray(j * bw, (j + 1) * bw), (y + j) * plan.width + x);
      if (ms > 60) block = Math.max(256, Math.floor(block * 0.6));
      else if (ms < 16) block = Math.min(1024 * 1024, Math.floor(block * 1.5));
      x += bw;
      onProgress((y * plan.width + x * bh) / (plan.width * plan.height));
      await frame();
    }
    y += bh;
  }
  return out;
}

/** Paint what the file holds: the cleaned pattern, as lines, flat colours or heights. */
function paintPreview(canvas: HTMLCanvasElement, labels: Uint8Array, width: number, height: number, palette: Palette, kind: MakeKind, levels: number[] | null): void {
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) return;
  const img = g.createImageData(width, height);
  const d = img.data;
  const maxLevel = levels ? Math.max(1, ...levels) : 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      const l = labels[i]!;
      if (l === OUTSIDE) continue;
      let rgb = l === BARE ? palette.paper : palette.inks[l]?.rgb ?? palette.paper;
      const right = x + 1 < width ? labels[i + 1]! : l;
      const below = y + 1 < height ? labels[i + width]! : l;
      const edge = right !== l || below !== l;
      let shade = 1;
      if (kind === 'outline') {
        const p = palette.paper;
        rgb = edge ? [40, 34, 28] : [p[0] + (rgb[0] - p[0]) * 0.22, p[1] + (rgb[1] - p[1]) * 0.22, p[2] + (rgb[2] - p[2]) * 0.22];
      } else if (kind === 'hatch') {
        // A coarse stand-in for the hatching: stripes of ink over paper.
        const on = l !== BARE && ((x + y * ((l % 2) * 2 - 1) + 4096) % 5) < 2;
        rgb = on ? rgb : palette.paper;
      } else if (kind === 'relief' && levels) {
        // Higher steps catch more light; an edge that drops away to the lower right is in shadow.
        shade = 0.9 + 0.1 * levels[l]! / maxLevel;
        const lr = right === OUTSIDE ? -1 : levels[right]!;
        const lb = below === OUTSIDE ? -1 : levels[below]!;
        if (lr < levels[l]! || lb < levels[l]!) shade *= 0.72;
      } else if (edge && kind === 'layers') {
        shade = 0.82;
      }
      d[i * 4] = rgb[0] * shade;
      d[i * 4 + 1] = rgb[1] * shade;
      d[i * 4 + 2] = rgb[2] * shade;
      d[i * 4 + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
}

export function openMake(host: PanelHost): void {
  const bench = host.bench;
  let kind: MakeKind = 'outline';
  let worker: Worker | null = null;
  let running = 0;
  let result: { blob: Blob; name: string } | null = null;

  const choice = h('div', { class: 'choice', role: 'group', 'aria-label': 'What to make' });
  const sheetSel = h('select', { id: 'mk-sheet', onchange: () => forget() }, ...SHEETS.map((s) => h('option', { value: s.id, selected: s.id === 'a4' }, s.title)));
  const shapeSel = h('select', { id: 'mk-shape', onchange: () => { sizeIn.value = String(SHAPES.find((s) => s.id === shapeSel.value)!.size); forget(); } },
    ...SHAPES.map((s) => h('option', { value: s.id }, s.title)));
  // The box shows the size that will be used: anything outside 30 to 300 mm is brought inside.
  const sizeOf = (): number => Math.min(300, Math.max(30, Math.round(Number(sizeIn.value)) || 100));
  const sizeIn = h('input', { id: 'mk-size', type: 'number', min: 30, max: 300, step: 5, value: 100, oninput: () => forget(), onchange: () => { sizeIn.value = String(sizeOf()); } });
  const detailSel = h('select', { id: 'mk-detail', onchange: () => forget() }, ...DETAIL.map((s) => h('option', { value: s.id, selected: s.id === 'medium' }, s.title)));
  const sheetField = h('div', { class: 'field' }, h('label', { for: 'mk-sheet' }, 'Sheet'), sheetSel);
  const shapeField = h('div', { class: 'field' }, h('label', { for: 'mk-shape' }, 'Shape'), shapeSel);
  const sizeField = h('div', { class: 'field' }, h('label', { for: 'mk-size' }, 'Longest side'), sizeIn, 'mm');
  const detailField = h('div', { class: 'field' }, h('label', { for: 'mk-detail' }, 'Detail'), detailSel);
  const go = h('button', { class: 'pill dark', onclick: () => void prepare() }, 'Prepare the file');
  const save = h('button', { class: 'pill dark', hidden: true, onclick: () => { if (result) { download(result.blob, result.name); host.audio().ui('save'); } } }, 'Download');
  const bar = h('i');
  const progress = h('div', { class: 'progress', hidden: true }, bar);
  const status = h('p', { class: 'report', 'aria-live': 'polite' });
  const preview = h('canvas', { class: 'preview', hidden: true, role: 'img', 'aria-label': 'The shapes the file is made from' });
  const report = h('p', { class: 'report' });

  /** Anything chosen differently makes whatever was prepared, or is being prepared, the wrong file: drop it. */
  const forget = (): void => {
    stop();
    result = null;
    save.hidden = true;
    preview.hidden = true;
    progress.hidden = true;
    status.textContent = '';
    status.classList.remove('error');
    report.textContent = '';
    go.textContent = 'Prepare the file';
  };
  const refresh = (): void => {
    const k = KINDS.find((x) => x.id === kind)!;
    for (const b of choice.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.id === kind));
    sheetField.hidden = k.solid;
    shapeField.hidden = !k.solid;
    sizeField.hidden = !k.solid;
    forget();
  };
  for (const k of KINDS) {
    choice.append(h('button', { 'data-id': k.id, onclick: () => { kind = k.id; refresh(); } }, h('b', {}, k.title), h('span', {}, k.note)));
  }

  const stop = (): void => {
    running++;
    worker?.terminate();
    worker = null;
  };

  async function prepare(): Promise<void> {
    stop();
    const mine = running;
    const revision = bench.revision;
    const k = KINDS.find((x) => x.id === kind)!;
    const detail = DETAIL.find((x) => x.id === detailSel.value) ?? DETAIL[1];
    const feature = k.solid ? detail.solid : detail.plot;
    const sizeMm = sizeOf();
    sizeIn.value = String(sizeMm);
    if (!bench.gestureCount) {
      status.textContent = 'The sheet is bare: there is nothing to make yet.';
      return;
    }
    const plan = planFor(bench.piece.sheet, k.solid, sheetSel.value, shapeSel.value, sizeMm, feature);
    result = null;
    save.hidden = true;
    preview.hidden = true;
    report.textContent = '';
    status.classList.remove('error');
    status.textContent = 'Tracing the pattern…';
    progress.hidden = false;
    bar.style.width = '0';
    try {
      const labels = await traceLabels(bench, plan, () => mine === running, (f) => { bar.style.width = `${(f * 60).toFixed(1)}%`; });
      if (!labels || mine !== running) return;
      const palette = bench.piece.palette;
      const req: MakeRequest = {
        kind, width: plan.width, height: plan.height, labels, palette,
        widthMm: plan.widthMm, heightMm: plan.heightMm, shape: plan.shape,
        modeRadius: 2, minArea: 12, baseMm: kind === 'relief' ? 1 : 1.2, inlayMm: 0.8, stepMm: 0.4,
      };
      const w = new Worker(new URL('./fab.worker.ts', import.meta.url), { type: 'module' });
      worker = w;
      const reply = await new Promise<MakeReply>((resolve, reject) => {
        w.onmessage = (e: MessageEvent<MakeReply>) => {
          if (e.data.type === 'progress') {
            status.textContent = e.data.text;
            bar.style.width = `${Math.min(96, parseFloat(bar.style.width) + 9)}%`;
          } else resolve(e.data);
        };
        w.onerror = (e) => reject(new Error(e.message || 'The file could not be prepared.'));
        w.postMessage(req, [labels.buffer]);
      });
      w.terminate();
      if (worker === w) worker = null;
      if (mine !== running) return;
      if (reply.type === 'error') throw new Error(reply.message);
      if (reply.type !== 'done') return;
      // The file is of the paper as it was when the work began.
      if (bench.revision !== revision) throw new Error('The paper changed while its file was being prepared. Prepare it again.');
      result = { blob: new Blob([reply.bytes], { type: reply.mime }), name: reply.fileName };
      paintPreview(preview, reply.preview, plan.width, plan.height, palette, kind, reply.levels);
      preview.hidden = false;
      status.textContent = `${reply.fileName}, ${result.blob.size > 1048576 ? `${(result.blob.size / 1048576).toFixed(1)} MB` : `${Math.ceil(result.blob.size / 1024)} kB`}. ${kind === 'hatch' ? 'The picture below shows which ink is hatched where, not the lines themselves.' : 'The picture below shows the shapes the file is made from.'}`;
      report.textContent = reply.report.join('\n');
      const used = new Set<number>(reply.preview);
      const names = [...used].filter((l) => l !== OUTSIDE && l !== BARE).map((l) => `${palette.inks[l]?.name ?? 'Ink'} ${toHex(palette.inks[l]?.rgb ?? [0, 0, 0])}`);
      if (names.length) report.textContent += `\nInks: ${names.join(', ')}${used.has(BARE) ? '; and the bare paper' : ''}`;
      if (bench.piece.lay) report.textContent += '\nThe sheet was rocked as it was laid: the shapes are bent as it bent them, but the bands of light and shade are shading, not shape, and are not in the file.';
      save.hidden = false;
      go.textContent = 'Prepare it again';
    } catch (e) {
      if (mine === running) {
        status.textContent = e instanceof Error ? e.message : String(e);
        status.classList.add('error');
      }
    } finally {
      if (mine === running) progress.hidden = true;
      bench.invalidate();
    }
  }

  const body = h('div', {},
    h('p', {}, 'The same pattern as shapes rather than pixels: outlines for a pen, layers for a blade, solids for a printer. Lines too fine to draw or print are smoothed away first, and a picture shows you what is left.'),
    choice, sheetField, shapeField, sizeField, detailField,
    h('div', { class: 'field' }, go, save),
    progress, status, preview, report,
    h('p', { class: 'fine' }, 'The files are checked by computation: shapes that share an edge share it exactly, and every solid is closed. None has been plotted, cut or printed.'));
  host.open('Make it real', body);
  host.onClose = stop;
  refresh();
}
